import {libraryStore} from '../data/store.ts';
import type {
  AvailabilityResult,
  AvailabilityStatus,
  Book,
  BookLevel,
  Reservation,
  ReservationRequest,
  SimilarBookRecommendation,
  SmartFinderRecommendation,
  SmartFinderResult,
} from '../types.ts';

const STOP_WORDS = new Set([
  'find',
  'show',
  'me',
  'the',
  'a',
  'an',
  'for',
  'in',
  'of',
  'to',
  'and',
  'or',
  'with',
  'about',
  'related',
  'books',
  'book',
  'textbook',
  'textbooks',
  'please',
  'can',
  'you',
  'i',
  'am',
  'want',
  'need',
  'looking',
  'available',
  'check',
  'availability',
  'reserve',
  'borrow',
  'suggest',
  'recommend',
  'studying',
  'learn',
  'learning',
  'guide',
  'some',
  'good',
  'best',
  'do',
  'have',
  'is',
  'are',
  'there',
  'any',
  'on',
  'my',
  'like',
  'copy',
  'copies',
  'give',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9+#.\s-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

function getAvailabilityStatus(book: Book): AvailabilityStatus {
  if (book.available_copies <= 0) return 'unavailable';
  if (book.available_copies <= Math.max(1, Math.floor(book.total_copies * 0.4))) {
    return 'limited';
  }
  return 'available';
}

export class LibraryError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly extra?: Record<string, unknown>;

  constructor(
    message: string,
    statusCode: number,
    code: string,
    extra?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'LibraryError';
    this.statusCode = statusCode;
    this.code = code;
    this.extra = extra;
  }
}

/**
 * REQUIRED AGENT TOOL 1: search_books(query)
 * Search books by title, author, category, ISBN, book ID, and keywords.
 * Handles empty results and blank queries gracefully.
 */
export function search_books(
  query: string,
  options?: {category?: string; availableOnly?: boolean},
): Book[] {
  const allBooks = libraryStore.getAllBooks();
  const normalizedCategory = options?.category?.trim().toLowerCase();
  const availableOnly = Boolean(options?.availableOnly);

  let pool = allBooks.filter((book) => {
    if (availableOnly && book.available_copies <= 0) return false;
    if (normalizedCategory && normalizedCategory !== 'all') {
      if (book.category.toLowerCase() !== normalizedCategory) return false;
    }
    return true;
  });

  const rawQuery = (query ?? '').trim();
  if (!rawQuery) {
    return pool;
  }

  const lowerQuery = rawQuery.toLowerCase();
  const meaningfulTokens = tokenize(rawQuery);
  const tokens = meaningfulTokens.length > 0 ? meaningfulTokens : lowerQuery.split(/\s+/).filter(Boolean);

  const scored: Array<{book: Book; score: number}> = [];

  for (const book of pool) {
    const idLower = book.book_id.toLowerCase();
    const titleLower = book.title.toLowerCase();
    const authorLower = book.author.toLowerCase();
    const categoryLower = book.category.toLowerCase();
    const isbnLower = book.isbn.toLowerCase();
    const descLower = book.description.toLowerCase();
    const keywordsLower = book.keywords.map((k) => k.toLowerCase());

    let score = 0;

    if (idLower === lowerQuery || isbnLower === lowerQuery) {
      score += 120;
    }
    if (titleLower === lowerQuery) {
      score += 100;
    } else if (titleLower.includes(lowerQuery) && lowerQuery.length >= 3) {
      score += 55;
    }
    if (lowerQuery.length >= 3 && categoryLower.includes(lowerQuery)) {
      score += 40;
    }
    if (lowerQuery.length >= 3 && authorLower.includes(lowerQuery)) {
      score += 38;
    }

    for (const token of tokens) {
      let tokenMatched = false;
      if (titleLower.includes(token)) {
        score += 22;
        tokenMatched = true;
      }
      if (idLower === token) {
        score += 50;
        tokenMatched = true;
      }
      if (categoryLower.includes(token)) {
        score += 16;
        tokenMatched = true;
      }
      if (authorLower.includes(token)) {
        score += 14;
        tokenMatched = true;
      }
      if (keywordsLower.some((kw) => kw === token || kw.includes(token))) {
        score += 12;
        tokenMatched = true;
      }
      if (!tokenMatched && descLower.includes(token)) {
        score += 4;
      }
    }

    if (score > 0) {
      scored.push({book, score});
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.book.title.localeCompare(b.book.title);
  });

  return scored.map((entry) => entry.book);
}

/**
 * REQUIRED AGENT TOOL 2: check_availability(book_id)
 * Always reads live inventory from the store and never trusts cached search results.
 */
export function check_availability(book_id: string): AvailabilityResult {
  if (!book_id || typeof book_id !== 'string' || !book_id.trim()) {
    throw new LibraryError('A valid book_id is required.', 400, 'INVALID_BOOK_ID');
  }

  const book = libraryStore.getBookById(book_id);
  if (!book) {
    throw new LibraryError(`Book "${book_id}" was not found in the catalog.`, 404, 'BOOK_NOT_FOUND');
  }

  const result: AvailabilityResult = {
    book_id: book.book_id,
    title: book.title,
    total_copies: book.total_copies,
    available_copies: Math.max(0, book.available_copies),
    is_available: book.available_copies > 0,
    status: getAvailabilityStatus(book),
    shelf_location: book.shelf_location,
    checked_at: new Date().toISOString(),
  };

  return result;
}

/**
 * REQUIRED AGENT TOOL 4: Similar-book recommendation function.
 * Matches by category, subject, and keywords.
 * Strictly excludes unavailable books and never returns the original book itself.
 */
export function recommend_similar_books(
  book_id: string,
  limit = 4,
): SimilarBookRecommendation[] {
  const origin = libraryStore.getBookById(book_id);
  if (!origin) {
    throw new LibraryError(`Book "${book_id}" was not found.`, 404, 'BOOK_NOT_FOUND');
  }

  const originKeywords = new Set(origin.keywords.map((k) => k.toLowerCase()));
  const originTitleTokens = new Set(tokenize(origin.title));
  const originCategory = origin.category.toLowerCase();

  const genericTags = new Set([
    'beginner',
    'intermediate',
    'advanced',
    'programming',
    'fundamentals',
    'intro',
    'foundation',
    'reference',
    'complete',
    'computer science',
    'software engineering',
  ]);

  const candidates: SimilarBookRecommendation[] = [];

  for (const candidate of libraryStore.getAllBooks()) {
    // Rule: Exclude the original book and exclude unavailable books
    if (candidate.book_id === origin.book_id) continue;
    if (candidate.available_copies <= 0) continue;

    let score = 0;
    const reasons: string[] = [];

    const sameCategory = candidate.category.toLowerCase() === originCategory;
    if (sameCategory) {
      score += 45;
      reasons.push(`Same category (${candidate.category})`);
    }

    const sharedDomainKeywords: string[] = [];
    const sharedGenericKeywords: string[] = [];
    for (const kw of candidate.keywords) {
      const lower = kw.toLowerCase();
      if (originKeywords.has(lower)) {
        if (genericTags.has(lower)) {
          sharedGenericKeywords.push(kw);
        } else {
          sharedDomainKeywords.push(kw);
        }
      }
    }

    if (sharedDomainKeywords.length > 0) {
      score += sharedDomainKeywords.length * 16;
      reasons.push(`Shared topics: ${sharedDomainKeywords.slice(0, 3).join(', ')}`);
    }

    if (sharedGenericKeywords.length > 0 && (sameCategory || sharedDomainKeywords.length > 0)) {
      score += Math.min(sharedGenericKeywords.length * 4, 8);
    }

    const titleOverlap = tokenize(candidate.title).filter((t) => originTitleTokens.has(t));
    if (titleOverlap.length > 0) {
      score += titleOverlap.length * 10;
      if (reasons.length === 0) {
        reasons.push(`Related subject: ${titleOverlap.slice(0, 2).join(', ')}`);
      }
    }

    // Require genuine topical overlap (same category OR at least 1 domain keyword OR meaningful title overlap)
    if (score >= 16) {
      candidates.push({
        book: candidate,
        availability: check_availability(candidate.book_id),
        match_score: Math.min(100, score),
        match_reasons: reasons.slice(0, 2),
      });
    }
  }

  candidates.sort((a, b) => {
    if (b.match_score !== a.match_score) return b.match_score - a.match_score;
    return b.availability.available_copies - a.availability.available_copies;
  });

  return candidates.slice(0, limit);
}

/**
 * Step 5/6 helper: Create a server-side PENDING reservation confirmation request.
 * Inventory is NOT modified here—only after explicit student confirmation.
 */
export async function create_reservation_request(
  book_id: string,
  student_id: string,
  options?: {originalBookId?: string; isAlternative?: boolean; note?: string},
): Promise<{
  request: ReservationRequest;
  book: Book;
  availability: AvailabilityResult;
}> {
  return libraryStore.withLock(() => {
    const normalizedStudentId = (student_id ?? '').trim().toUpperCase();
    const student = libraryStore.getStudentById(normalizedStudentId);
    if (!student) {
      libraryStore.addLogUnsafe({
        action: 'INVALID_STUDENT_REJECTED',
        student_id: normalizedStudentId || 'MISSING',
        book_id,
        details: 'Rejected reservation request because student ID does not exist.',
      });
      throw new LibraryError(
        `Student ID "${student_id}" is not registered in the library system.`,
        404,
        'INVALID_STUDENT',
      );
    }

    const book = libraryStore.getBookById(book_id);
    if (!book) {
      throw new LibraryError(`Book "${book_id}" was not found.`, 404, 'BOOK_NOT_FOUND');
    }

    // Fresh server-side availability check
    const availability = check_availability(book.book_id);

    if (!availability.is_available) {
      const alternatives = recommend_similar_books(book.book_id, 4);
      throw new LibraryError(
        `"${book.title}" is currently unavailable (0 of ${book.total_copies} copies available). Please select an available alternative instead.`,
        409,
        'BOOK_UNAVAILABLE',
        {book, availability, alternatives},
      );
    }

    if (libraryStore.hasActiveReservation(normalizedStudentId, book.book_id)) {
      throw new LibraryError(
        `You already have an active reservation for "${book.title}".`,
        409,
        'DUPLICATE_RESERVATION',
      );
    }

    // Reuse an unexpired identical pending request if one exists
    const existingPending = libraryStore
      .getStudentPendingRequests(normalizedStudentId)
      .find((r) => r.book_id === book.book_id);

    if (existingPending) {
      return {request: existingPending, book, availability};
    }

    const now = new Date();
    const expires = new Date(now.getTime() + 15 * 60 * 1000);
    const request: ReservationRequest = {
      request_id: libraryStore.generateUniqueId('REQ'),
      student_id: normalizedStudentId,
      book_id: book.book_id,
      book_title: book.title,
      requested_for_original_book_id: options?.originalBookId,
      is_alternative: Boolean(options?.isAlternative),
      status: 'PENDING',
      created_at: now.toISOString(),
      expires_at: expires.toISOString(),
      note: options?.note,
    };

    libraryStore.addReservationRequestUnsafe(request);
    libraryStore.addLogUnsafe({
      action: 'REQUEST_CREATED',
      student_id: normalizedStudentId,
      book_id: book.book_id,
      request_id: request.request_id,
      details: options?.isAlternative
        ? `Pending confirmation created for alternative book "${book.title}".`
        : `Pending confirmation created for "${book.title}".`,
    });

    return {request, book, availability};
  });
}

/**
 * REQUIRED AGENT TOOL 3: reserve_book(book_id, student_id, confirmation_request_id)
 * CRITICAL ENFORCEMENT:
 *   1. Verifies the student exists.
 *   2. Requires a valid server-side PENDING confirmation request owned by that student for that exact book.
 *   3. Checks availability again on the server inside a lock.
 *   4. Prevents duplicate, expired, rejected, or direct unconfirmed reservations.
 *   5. Decreases available_copies ONLY after reservation succeeds (never below 0).
 *   6. Generates a unique reservation ID and logs the transaction.
 */
export async function reserve_book(
  book_id: string,
  student_id: string,
  confirmation_request_id?: string,
): Promise<{
  reservation: Reservation;
  availability: AvailabilityResult;
  request: ReservationRequest;
}> {
  return libraryStore.withLock(() => {
    const normalizedStudentId = (student_id ?? '').trim().toUpperCase();
    const student = libraryStore.getStudentById(normalizedStudentId);
    if (!student) {
      libraryStore.addLogUnsafe({
        action: 'INVALID_STUDENT_REJECTED',
        student_id: normalizedStudentId || 'MISSING',
        book_id,
        details: 'Rejected reserve_book call because student ID does not exist.',
      });
      throw new LibraryError(
        `Student ID "${student_id}" is invalid or not found.`,
        404,
        'INVALID_STUDENT',
      );
    }

    if (!confirmation_request_id || !confirmation_request_id.trim()) {
      libraryStore.addLogUnsafe({
        action: 'DIRECT_RESERVATION_BLOCKED',
        student_id: normalizedStudentId,
        book_id,
        details: 'Blocked direct reserve_book call missing server-side pending confirmation request.',
      });
      throw new LibraryError(
        'Explicit student confirmation via a valid pending reservation request is required before reserving any book.',
        403,
        'CONFIRMATION_REQUIRED',
      );
    }

    const request = libraryStore.getReservationRequestById(confirmation_request_id);
    if (!request) {
      libraryStore.addLogUnsafe({
        action: 'DIRECT_RESERVATION_BLOCKED',
        student_id: normalizedStudentId,
        book_id,
        request_id: confirmation_request_id,
        details: 'Blocked reservation attempt referencing non-existent request ID.',
      });
      throw new LibraryError(
        'No matching pending reservation request was found. Please initiate a reservation request first.',
        403,
        'INVALID_CONFIRMATION_REQUEST',
      );
    }

    if (request.student_id !== normalizedStudentId) {
      throw new LibraryError(
        'You are not authorized to confirm another student’s reservation request.',
        403,
        'UNAUTHORIZED_REQUEST',
      );
    }

    const normalizedBookId = (book_id || request.book_id).trim().toUpperCase();
    if (request.book_id !== normalizedBookId) {
      throw new LibraryError(
        'Confirmation request does not match the specified book ID.',
        400,
        'BOOK_MISMATCH',
      );
    }

    if (request.status === 'CONFIRMED') {
      throw new LibraryError(
        'This reservation request has already been confirmed.',
        409,
        'ALREADY_CONFIRMED',
      );
    }

    if (request.status === 'REJECTED') {
      throw new LibraryError(
        'This reservation request was previously declined and cannot be confirmed.',
        409,
        'REQUEST_REJECTED',
      );
    }

    if (request.status !== 'PENDING') {
      throw new LibraryError(
        `Reservation request cannot be confirmed (current status: ${request.status}).`,
        409,
        'REQUEST_NOT_PENDING',
      );
    }

    if (Date.now() > Date.parse(request.expires_at)) {
      const expired: ReservationRequest = {
        ...request,
        status: 'EXPIRED',
        resolved_at: new Date().toISOString(),
      };
      libraryStore.updateReservationRequestUnsafe(expired);
      throw new LibraryError(
        'This reservation confirmation request has expired. Please request the book again.',
        409,
        'REQUEST_EXPIRED',
      );
    }

    // Re-check book existence and live availability atomically
    const book = libraryStore.getBookById(normalizedBookId);
    if (!book) {
      throw new LibraryError(`Book "${normalizedBookId}" was not found.`, 404, 'BOOK_NOT_FOUND');
    }

    if (libraryStore.hasActiveReservation(normalizedStudentId, book.book_id)) {
      throw new LibraryError(
        `Duplicate reservation prevented: you already have an active reservation for "${book.title}".`,
        409,
        'DUPLICATE_RESERVATION',
      );
    }

    if (book.available_copies <= 0) {
      const failedRequest: ReservationRequest = {
        ...request,
        status: 'FAILED_UNAVAILABLE',
        resolved_at: new Date().toISOString(),
      };
      libraryStore.updateReservationRequestUnsafe(failedRequest);
      const updatedAvailability = check_availability(book.book_id);
      const alternatives = recommend_similar_books(book.book_id, 4);
      libraryStore.addLogUnsafe({
        action: 'REQUEST_FAILED_UNAVAILABLE',
        student_id: normalizedStudentId,
        book_id: book.book_id,
        request_id: request.request_id,
        details: `Book "${book.title}" became unavailable before confirmation.`,
      });
      throw new LibraryError(
        `"${book.title}" became unavailable before your confirmation could be completed. No reservation was created.`,
        409,
        'BECAME_UNAVAILABLE',
        {availability: updatedAvailability, alternatives},
      );
    }

    // Atomic decrement — guaranteed non-negative inside lock
    const updatedBook = libraryStore.updateBookCopiesUnsafe(
      book.book_id,
      book.available_copies - 1,
    );
    if (!updatedBook) {
      throw new LibraryError('Failed to update book inventory.', 500, 'INVENTORY_ERROR');
    }

    const now = new Date();
    const due = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
    const reservationId = libraryStore.generateUniqueId('RES');

    const reservation: Reservation = {
      reservation_id: reservationId,
      request_id: request.request_id,
      student_id: normalizedStudentId,
      book_id: updatedBook.book_id,
      book_title: updatedBook.title,
      book_author: updatedBook.author,
      book_category: updatedBook.category,
      book_isbn: updatedBook.isbn,
      cover_image: updatedBook.cover_image,
      shelf_location: updatedBook.shelf_location,
      status: 'CONFIRMED',
      reserved_at: now.toISOString(),
      due_date: due.toISOString(),
    };

    const confirmedRequest: ReservationRequest = {
      ...request,
      status: 'CONFIRMED',
      resolved_at: now.toISOString(),
      reservation_id: reservationId,
    };

    libraryStore.addReservationUnsafe(reservation);
    libraryStore.updateReservationRequestUnsafe(confirmedRequest);
    libraryStore.addLogUnsafe({
      action: 'RESERVATION_CONFIRMED',
      student_id: normalizedStudentId,
      book_id: updatedBook.book_id,
      request_id: request.request_id,
      reservation_id: reservationId,
      details: `Confirmed reservation ${reservationId} for "${updatedBook.title}". Remaining copies: ${updatedBook.available_copies}/${updatedBook.total_copies}.`,
    });

    return {
      reservation,
      availability: check_availability(updatedBook.book_id),
      request: confirmedRequest,
    };
  });
}

export async function reject_reservation_request(
  request_id: string,
  student_id: string,
): Promise<ReservationRequest> {
  return libraryStore.withLock(() => {
    const normalizedStudentId = (student_id ?? '').trim().toUpperCase();
    const request = libraryStore.getReservationRequestById(request_id);
    if (!request) {
      throw new LibraryError('Reservation request not found.', 404, 'REQUEST_NOT_FOUND');
    }
    if (request.student_id !== normalizedStudentId) {
      throw new LibraryError(
        'You are not authorized to decline this reservation request.',
        403,
        'UNAUTHORIZED_REQUEST',
      );
    }
    if (request.status !== 'PENDING') {
      throw new LibraryError(
        `This request is already finalized (${request.status}).`,
        409,
        'REQUEST_NOT_PENDING',
      );
    }

    const rejected: ReservationRequest = {
      ...request,
      status: 'REJECTED',
      resolved_at: new Date().toISOString(),
    };

    libraryStore.updateReservationRequestUnsafe(rejected);
    libraryStore.addLogUnsafe({
      action: 'REQUEST_REJECTED',
      student_id: normalizedStudentId,
      book_id: request.book_id,
      request_id: request.request_id,
      details: `Student declined reservation for "${request.book_title}". Inventory unchanged.`,
    });

    return rejected;
  });
}

export async function cancel_reservation(
  reservation_id: string,
  student_id: string,
): Promise<{reservation: Reservation; availability: AvailabilityResult}> {
  return libraryStore.withLock(() => {
    const normalizedStudentId = (student_id ?? '').trim().toUpperCase();
    const reservation = libraryStore.getReservationById(reservation_id);
    if (!reservation) {
      throw new LibraryError('Reservation not found.', 404, 'RESERVATION_NOT_FOUND');
    }
    if (reservation.student_id !== normalizedStudentId) {
      throw new LibraryError(
        'You are not authorized to cancel another student’s reservation.',
        403,
        'UNAUTHORIZED_RESERVATION',
      );
    }
    if (reservation.status === 'CANCELLED') {
      throw new LibraryError('This reservation has already been cancelled.', 409, 'ALREADY_CANCELLED');
    }

    const cancelled: Reservation = {
      ...reservation,
      status: 'CANCELLED',
      cancelled_at: new Date().toISOString(),
    };
    libraryStore.updateReservationUnsafe(cancelled);

    const book = libraryStore.getBookById(reservation.book_id);
    if (book) {
      libraryStore.updateBookCopiesUnsafe(book.book_id, book.available_copies + 1);
    }

    libraryStore.addLogUnsafe({
      action: 'RESERVATION_CANCELLED',
      student_id: normalizedStudentId,
      book_id: reservation.book_id,
      reservation_id: reservation.reservation_id,
      details: `Student cancelled reservation ${reservation.reservation_id}; copy returned to inventory.`,
    });

    return {
      reservation: cancelled,
      availability: check_availability(reservation.book_id),
    };
  });
}

interface CurriculumPlan {
  topic: string;
  match: RegExp;
  tracks: Array<{bookId: string; roleLabel: string; reason: string}>;
}

const CURRICULUM_PLANS: CurriculumPlan[] = [
  {
    topic: 'Data Science',
    match: /\b(data\s*science|data\s*analyst|analytics|data\s*scientist)\b/i,
    tracks: [
      {
        bookId: 'BK-004',
        roleLabel: 'Step 1 · Coding Foundation',
        reason: 'Builds essential Python programming skills needed for data pipelines and notebooks.',
      },
      {
        bookId: 'BK-008',
        roleLabel: 'Step 2 · Core Data Science',
        reason: 'Introduces exploratory analysis, visualization, wrangling, and reproducible workflows.',
      },
      {
        bookId: 'BK-011',
        roleLabel: 'Step 3 · Machine Learning Basics',
        reason: 'Covers supervised/unsupervised modeling and evaluation metrics in clear language.',
      },
      {
        bookId: 'BK-009',
        roleLabel: 'Step 4 · Statistics & Probability',
        reason: 'Strengthens statistical inference, regression, and hypothesis testing fundamentals.',
      },
    ],
  },
  {
    topic: 'Java & Backend Development',
    match: /\b(java|jvm|backend|object[\s-]*oriented|oop)\b/i,
    tracks: [
      {
        bookId: 'BK-002',
        roleLabel: 'Step 1 · Language Core',
        reason: 'Clear foundation in Java syntax, classes, interfaces, and collections.',
      },
      {
        bookId: 'BK-006',
        roleLabel: 'Step 2 · Data Structures in Java',
        reason: 'Connects trees, graphs, sorting, and algorithmic thinking with Java code.',
      },
      {
        bookId: 'BK-001',
        roleLabel: 'Step 3 · Idiomatic Best Practices',
        reason: 'Teaches clean API design, generics, streams, and concurrency patterns.',
      },
      {
        bookId: 'BK-016',
        roleLabel: 'Step 4 · Database & SQL',
        reason: 'Essential relational query design for production backend services.',
      },
    ],
  },
  {
    topic: 'Artificial Intelligence & Machine Learning',
    match: /\b(artificial\s*intelligence|machine\s*learning|\bai\b|\bml\b|nlp|deep\s*learning)\b/i,
    tracks: [
      {
        bookId: 'BK-004',
        roleLabel: 'Step 1 · Python Foundations',
        reason: 'Prepares you with the primary programming language for AI/ML coursework.',
      },
      {
        bookId: 'BK-021',
        roleLabel: 'Step 2 · Linear Algebra',
        reason: 'Vector spaces, matrices, and eigenvalues power modern machine learning models.',
      },
      {
        bookId: 'BK-011',
        roleLabel: 'Step 3 · Machine Learning Basics',
        reason: 'Concise roadmap through core supervised and unsupervised algorithms.',
      },
      {
        bookId: 'BK-013',
        roleLabel: 'Step 4 · Comprehensive AI',
        reason: 'Covers intelligent agents, search, probabilistic reasoning, and robotics.',
      },
    ],
  },
  {
    topic: 'Web Development',
    match: /\b(web\s*dev|web\s*development|full[\s-]*stack|frontend|html|css|javascript|react|node)\b/i,
    tracks: [
      {
        bookId: 'BK-019',
        roleLabel: 'Step 1 · Full-Stack Essentials',
        reason: 'Covers HTML5, CSS, REST APIs, and responsive server-client architecture.',
      },
      {
        bookId: 'BK-020',
        roleLabel: 'Step 2 · Modern JavaScript',
        reason: 'Deepens understanding of async workflows, DOM manipulation, and Node.js.',
      },
      {
        bookId: 'BK-016',
        roleLabel: 'Step 3 · SQL & Storage',
        reason: 'Teaches indexing and schema modeling for reliable web application backends.',
      },
      {
        bookId: 'BK-018',
        roleLabel: 'Step 4 · HTTP & Networking',
        reason: 'Demystifies HTTP, DNS, TLS security, and how browsers talk to servers.',
      },
    ],
  },
  {
    topic: 'Computer Science Systems & Databases',
    match: /\b(systems|operating\s*system|database|dbms|sql|network|computer\s*science|\bcs\b|software)\b/i,
    tracks: [
      {
        bookId: 'BK-015',
        roleLabel: 'Step 1 · Database Systems',
        reason: 'Relational algebra, normalization, transactions, and recovery foundations.',
      },
      {
        bookId: 'BK-017',
        roleLabel: 'Step 2 · Operating Systems',
        reason: 'Processes, threads, scheduling, synchronization, and virtual memory.',
      },
      {
        bookId: 'BK-018',
        roleLabel: 'Step 3 · Computer Networks',
        reason: 'Top-down walkthrough of TCP/UDP, routing, and network security.',
      },
      {
        bookId: 'BK-006',
        roleLabel: 'Step 4 · Algorithms & Structures',
        reason: 'Builds strong problem-solving intuition across core computer science exams.',
      },
    ],
  },
];

/**
 * SMART BOOK FINDER: Recommends a curated, study-ready reading path based on a student's
 * academic goal (e.g., "I am studying Data Science. Suggest books for beginners.").
 * Checks live availability on every recommended book and never auto-reserves.
 */
export function smart_book_finder(query: string): SmartFinderResult {
  const cleanQuery = (query ?? '').trim();
  const lower = cleanQuery.toLowerCase();

  let detectedLevel: BookLevel | 'all' = 'all';
  if (/\b(beginners?|starters?|intro|introduction|first|new to|basics?|fundamentals?)\b/i.test(lower)) {
    detectedLevel = 'beginner';
  } else if (/\b(intermediate|mid|second year|practical)\b/i.test(lower)) {
    detectedLevel = 'intermediate';
  } else if (/\b(advanced|deep|graduate|research|theory)\b/i.test(lower)) {
    detectedLevel = 'advanced';
  }

  const matchedPlan = CURRICULUM_PLANS.find((plan) => plan.match.test(cleanQuery));

  const recommendations: SmartFinderRecommendation[] = [];
  const unavailableMatches: Array<{book: Book; availability: AvailabilityResult}> = [];

  if (matchedPlan) {
    for (const item of matchedPlan.tracks) {
      const book = libraryStore.getBookById(item.bookId);
      if (!book) continue;
      const availability = check_availability(book.book_id);
      if (availability.is_available) {
        recommendations.push({
          book,
          availability,
          role_label: item.roleLabel,
          why_recommended: item.reason,
        });
      } else {
        unavailableMatches.push({book, availability});
      }
    }

    // If any book in the plan was unavailable, fill with similar available books
    if (recommendations.length < 4) {
      const used = new Set(recommendations.map((r) => r.book.book_id));
      for (const unavailable of unavailableMatches) {
        const alts = recommend_similar_books(unavailable.book.book_id, 2);
        for (const alt of alts) {
          if (!used.has(alt.book.book_id) && recommendations.length < 4) {
            used.add(alt.book.book_id);
            recommendations.push({
              book: alt.book,
              availability: alt.availability,
              role_label: 'Recommended Alternative',
              why_recommended: `Available substitute for ${unavailable.book.title}.`,
            });
          }
        }
      }
    }

    const levelLabel = detectedLevel === 'all' ? 'recommended' : detectedLevel;
    return {
      query: cleanQuery,
      detected_topic: matchedPlan.topic,
      detected_level: detectedLevel,
      summary: `Here is a curated ${levelLabel} reading path for ${matchedPlan.topic}. Live shelf availability has been verified for every title below. Select any book to review details and explicitly confirm a reservation.`,
      recommendations,
      unavailable_matches: unavailableMatches,
      ai_mode: 'rule-based',
    };
  }

  // Fallback topical search for any custom subject (e.g., Physics, Engineering, Math)
  const matches = search_books(cleanQuery);
  const sorted = [...matches].sort((a, b) => {
    const aLevelMatch = detectedLevel !== 'all' && a.level === detectedLevel ? 1 : 0;
    const bLevelMatch = detectedLevel !== 'all' && b.level === detectedLevel ? 1 : 0;
    if (bLevelMatch !== aLevelMatch) return bLevelMatch - aLevelMatch;
    return b.available_copies - a.available_copies;
  });

  for (const book of sorted) {
    const availability = check_availability(book.book_id);
    if (availability.is_available && recommendations.length < 4) {
      recommendations.push({
        book,
        availability,
        role_label: `${book.level.charAt(0).toUpperCase() + book.level.slice(1)} · ${book.category}`,
        why_recommended: `Matches your goal with live copies ready on ${book.shelf_location}.`,
      });
    } else if (!availability.is_available) {
      unavailableMatches.push({book, availability});
    }
  }

  const detectedTopic = sorted[0]?.category || 'General Library Catalog';
  const summary =
    recommendations.length > 0
      ? `Found ${recommendations.length} available ${detectedLevel === 'all' ? 'study' : detectedLevel} recommendation${recommendations.length === 1 ? '' : 's'} related to "${cleanQuery}". Live availability is verified — nothing is reserved until you confirm.`
      : `No currently available books matched "${cleanQuery}". Try broader terms such as Data Science, Python Programming, Java Programming, Mathematics, or Web Development.`;

  return {
    query: cleanQuery,
    detected_topic: detectedTopic,
    detected_level: detectedLevel,
    summary,
    recommendations,
    unavailable_matches: unavailableMatches,
    ai_mode: 'rule-based',
  };
}
