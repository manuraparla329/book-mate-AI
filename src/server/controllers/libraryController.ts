import type {Request, Response} from 'express';
import {libraryStore} from '../data/store.ts';
import type {AuthenticatedRequest} from '../middleware/auth.ts';
import {runLibraryAgent} from '../services/agentService.ts';
import {authenticateStudent, revokeSession} from '../services/authService.ts';
import {
  LibraryError,
  cancel_reservation,
  check_availability,
  create_reservation_request,
  recommend_similar_books,
  reject_reservation_request,
  reserve_book,
  search_books,
  smart_book_finder,
} from '../tools/libraryTools.ts';

function handleError(res: Response, err: unknown): void {
  if (err instanceof LibraryError) {
    res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
      ...(err.extra ?? {}),
    });
    return;
  }
  console.error('Unhandled API error:', err);
  res.status(500).json({
    error: 'An unexpected server error occurred. Please try again.',
    code: 'INTERNAL_ERROR',
  });
}

// ---------- Auth ----------
export function login(req: Request, res: Response): void {
  const studentId = typeof req.body?.student_id === 'string' ? req.body.student_id.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!studentId || !password) {
    res.status(400).json({
      error: 'Please enter both your Student ID and password.',
      code: 'MISSING_CREDENTIALS',
    });
    return;
  }

  const result = authenticateStudent(studentId, password);
  if (!result) {
    res.status(401).json({
      error: 'Invalid Student ID or password. Use one of the demo student accounts listed on this page.',
      code: 'INVALID_CREDENTIALS',
    });
    return;
  }

  res.status(200).json({
    token: result.token,
    student: result.student,
  });
}

export function logout(req: AuthenticatedRequest, res: Response): void {
  revokeSession(req.token);
  res.status(200).json({success: true});
}

export function getMe(req: AuthenticatedRequest, res: Response): void {
  res.status(200).json({student: req.student});
}

export function listDemoAccounts(_req: Request, res: Response): void {
  res.status(200).json({
    accounts: libraryStore.listDemoStudents(),
    demo_password_hint: 'library2026',
  });
}

// ---------- Dashboard ----------
export function getDashboard(req: AuthenticatedRequest, res: Response): void {
  try {
    const books = libraryStore.getAllBooks();
    const totalBooks = books.length;
    const availableTitles = books.filter((b) => b.available_copies > 0).length;
    const totalCopies = books.reduce((sum, b) => sum + b.total_copies, 0);
    const availableCopies = books.reduce((sum, b) => sum + Math.max(0, b.available_copies), 0);

    const categoryMap = new Map<string, {category: string; total_books: number; available_books: number}>();
    for (const book of books) {
      const existing = categoryMap.get(book.category) ?? {
        category: book.category,
        total_books: 0,
        available_books: 0,
      };
      existing.total_books += 1;
      if (book.available_copies > 0) existing.available_books += 1;
      categoryMap.set(book.category, existing);
    }

    const categories = Array.from(categoryMap.values()).sort((a, b) => b.total_books - a.total_books);
    const recentlyAdded = [...books]
      .sort((a, b) => b.added_date.localeCompare(a.added_date))
      .slice(0, 6);

    const studentReservations = req.student
      ? libraryStore.getStudentReservations(req.student.student_id)
      : [];
    const activeReservationsCount = studentReservations.filter((r) => r.status === 'CONFIRMED').length;
    const pendingRequestsCount = req.student
      ? libraryStore.getStudentPendingRequests(req.student.student_id).length
      : 0;

    res.status(200).json({
      stats: {
        total_books: totalBooks,
        available_titles: availableTitles,
        total_copies: totalCopies,
        available_copies: availableCopies,
        my_active_reservations: activeReservationsCount,
        pending_confirmations: pendingRequestsCount,
      },
      recently_added: recentlyAdded,
      popular_categories: categories,
      ai_mode:
        process.env.GEMINI_API_KEY &&
        process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY' &&
        process.env.GEMINI_API_KEY.trim().length > 10
          ? 'gemini'
          : 'rule-based',
    });
  } catch (err) {
    handleError(res, err);
  }
}

// ---------- Books ----------
export function getBooks(req: Request, res: Response): void {
  try {
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const availableOnly = req.query.available === 'true';
    const books = search_books('', {category, availableOnly});
    const categories = Array.from(new Set(libraryStore.getAllBooks().map((b) => b.category))).sort();
    res.status(200).json({books, categories, count: books.length});
  } catch (err) {
    handleError(res, err);
  }
}

export function searchBooksHandler(req: Request, res: Response): void {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const availableOnly = req.query.available === 'true';
    const books = search_books(q, {category, availableOnly});
    res.status(200).json({query: q, books, count: books.length});
  } catch (err) {
    handleError(res, err);
  }
}

export function getBookById(req: Request, res: Response): void {
  try {
    const id = String(req.params.id ?? '');
    const book = libraryStore.getBookById(id);
    if (!book) {
      res.status(404).json({error: `Book "${id}" was not found.`, code: 'BOOK_NOT_FOUND'});
      return;
    }
    const availability = check_availability(book.book_id);
    const similar = recommend_similar_books(book.book_id, 4);
    res.status(200).json({book, availability, similar});
  } catch (err) {
    handleError(res, err);
  }
}

export function getBookAvailability(req: Request, res: Response): void {
  try {
    const availability = check_availability(String(req.params.id ?? ''));
    res.status(200).json(availability);
  } catch (err) {
    handleError(res, err);
  }
}

export function getSimilarBooks(req: Request, res: Response): void {
  try {
    const bookId = String(req.params.id ?? '');
    const alternatives = recommend_similar_books(bookId, 4);
    res.status(200).json({book_id: bookId.toUpperCase(), alternatives, count: alternatives.length});
  } catch (err) {
    handleError(res, err);
  }
}

// ---------- Reservations (Confirmation-Enforced!) ----------
export async function blockDirectReservation(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  const bookId = typeof req.body?.book_id === 'string' ? req.body.book_id : undefined;
  await libraryStore.withLock(() => {
    libraryStore.addLogUnsafe({
      action: 'DIRECT_RESERVATION_BLOCKED',
      student_id: req.student?.student_id || (typeof req.body?.student_id === 'string' ? req.body.student_id : 'UNKNOWN'),
      book_id: bookId,
      details: 'Blocked direct POST /api/reservations bypass attempt without pending confirmation.',
    });
  });

  res.status(403).json({
    error:
      'Direct reservation is not permitted. Create a pending request via POST /api/reservations/request and confirm it explicitly via POST /api/reservations/:id/confirm.',
    code: 'CONFIRMATION_REQUIRED',
  });
}

export async function requestReservation(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  try {
    const bookId = typeof req.body?.book_id === 'string' ? req.body.book_id.trim() : '';
    const requestedStudentId =
      typeof req.body?.student_id === 'string' ? req.body.student_id.trim().toUpperCase() : undefined;
    const originalBookId =
      typeof req.body?.original_book_id === 'string' ? req.body.original_book_id.trim() : undefined;
    const isAlternative = Boolean(req.body?.is_alternative);
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 240) : undefined;

    if (!bookId) {
      res.status(400).json({error: 'book_id is required.', code: 'MISSING_BOOK_ID'});
      return;
    }

    const activeStudentId = req.student!.student_id;
    if (requestedStudentId && requestedStudentId !== activeStudentId) {
      res.status(403).json({
        error: 'You can only request reservations for your own signed-in student account.',
        code: 'STUDENT_ID_MISMATCH',
      });
      return;
    }

    const result = await create_reservation_request(bookId, activeStudentId, {
      originalBookId,
      isAlternative,
      note,
    });

    res.status(201).json({
      message: `Availability verified for "${result.book.title}". Please confirm explicitly to complete your reservation.`,
      pending_request: result.request,
      book: result.book,
      availability: result.availability,
    });
  } catch (err) {
    handleError(res, err);
  }
}

export async function confirmReservation(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  try {
    const requestId = String(req.params.id ?? '').trim();
    if (!requestId) {
      res.status(400).json({error: 'A valid pending request ID is required.', code: 'MISSING_REQUEST_ID'});
      return;
    }

    const existing = libraryStore.getReservationRequestById(requestId);
    if (!existing) {
      res.status(404).json({
        error: 'Pending reservation request not found. Reservations require an active server-side request.',
        code: 'REQUEST_NOT_FOUND',
      });
      return;
    }

    const result = await reserve_book(existing.book_id, req.student!.student_id, requestId);

    res.status(200).json({
      message: `Reservation confirmed! Your reservation ID is ${result.reservation.reservation_id}.`,
      reservation: result.reservation,
      availability: result.availability,
      request: result.request,
    });
  } catch (err) {
    handleError(res, err);
  }
}

export async function rejectReservation(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  try {
    const requestId = String(req.params.id ?? '').trim();
    const rejected = await reject_reservation_request(requestId, req.student!.student_id);
    const availability = check_availability(rejected.book_id);

    res.status(200).json({
      message: `No problem—"${rejected.book_title}" was not reserved and no copies were deducted.`,
      request: rejected,
      availability,
    });
  } catch (err) {
    handleError(res, err);
  }
}

export function getStudentReservations(
  req: AuthenticatedRequest,
  res: Response,
): void {
  const paramStudentId = String(req.params.id ?? '').trim().toUpperCase();
  if (!paramStudentId) {
    res.status(400).json({error: 'Student ID is required.', code: 'INVALID_STUDENT_ID'});
    return;
  }

  if (req.student!.student_id !== paramStudentId) {
    res.status(403).json({
      error: 'You can only view reservations belonging to your own student account.',
      code: 'FORBIDDEN',
    });
    return;
  }

  const reservations = libraryStore.getStudentReservations(paramStudentId);
  const pendingRequests = libraryStore.getStudentPendingRequests(paramStudentId);
  const logs = libraryStore.getLogs(paramStudentId).slice(0, 30);

  res.status(200).json({
    student_id: paramStudentId,
    reservations,
    pending_requests: pendingRequests,
    logs,
  });
}

export async function deleteReservation(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  try {
    const reservationId = String(req.params.id ?? '').trim();
    const result = await cancel_reservation(reservationId, req.student!.student_id);
    res.status(200).json({
      message: `Reservation ${result.reservation.reservation_id} has been cancelled and the copy returned to the shelf.`,
      reservation: result.reservation,
      availability: result.availability,
    });
  } catch (err) {
    handleError(res, err);
  }
}

// ---------- AI Agent & Smart Book Finder ----------
export async function chatWithAgent(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  try {
    const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    const bookId = typeof req.body?.book_id === 'string' ? req.body.book_id.trim() : undefined;

    if (query.length > 500) {
      res.status(400).json({error: 'Please keep your query under 500 characters.', code: 'QUERY_TOO_LONG'});
      return;
    }

    const response = await runLibraryAgent(query, req.student?.student_id, bookId);
    res.status(200).json(response);
  } catch (err) {
    handleError(res, err);
  }
}

export function runSmartBookFinder(req: Request, res: Response): void {
  try {
    const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    if (!query) {
      res.status(400).json({
        error: 'Describe what you are studying so Smart Book Finder can curate recommendations.',
        code: 'MISSING_QUERY',
      });
      return;
    }
    const result = smart_book_finder(query.slice(0, 400));
    res.status(200).json(result);
  } catch (err) {
    handleError(res, err);
  }
}
