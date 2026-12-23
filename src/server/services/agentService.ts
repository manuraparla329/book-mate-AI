import {GoogleGenAI} from '@google/genai';
import {libraryStore} from '../data/store.ts';
import {
  check_availability,
  create_reservation_request,
  recommend_similar_books,
  search_books,
  smart_book_finder,
} from '../tools/libraryTools.ts';
import type {AgentResponse, AgentToolTrace, Book} from '../types.ts';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.length < 10) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {headers: {'User-Agent': 'aistudio-build'}},
  });
}

async function maybePolishWithGemini(
  studentMessage: string,
  baseMessage: string,
  contextSummary: string,
): Promise<{text: string; mode: 'gemini' | 'rule-based'}> {
  const ai = getGeminiClient();
  if (!ai) {
    return {text: baseMessage, mode: 'rule-based'};
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Student query: "${studentMessage}"\n\nVerified library backend state:\n${contextSummary}\n\nDraft response to polish clearly and concisely (max 2-3 friendly sentences):\n${baseMessage}`,
      system_instruction:
        'You are BookMate AI, a warm, precise university library assistant. Write plain text only with no markdown formatting (no asterisks or bullet syntax). Keep every fact, book title, copy count, and confirmation requirement strictly accurate. Never say a book is already reserved unless confirmed. Do not invent books or copy counts.',
      generation_config: {thinking_level: 'low'},
      store: false,
    });
    const output = interaction.output_text?.trim();
    if (output && output.length > 0) {
      return {text: output, mode: 'gemini'};
    }
  } catch {
    // Graceful fallback to rule-based agent when optional Gemini key is unavailable or errors
  }

  return {text: baseMessage, mode: 'rule-based'};
}

function isSmartFinderIntent(query: string): boolean {
  const lower = query.toLowerCase();
  return (
    /i am studying|i'm studying|studying |suggest books|beginner|learning path|where should i start|recommend books for|course books|study plan|books to learn/i.test(
      lower,
    )
  );
}

function suggestRelatedTerms(query: string): string[] {
  const lower = query.toLowerCase();
  const base = [
    'Java Programming',
    'Python Programming',
    'Data Science',
    'Machine Learning',
    'Database Management',
    'Operating Systems',
    'Web Development',
    'Linear Algebra',
  ];
  if (lower.includes('code') || lower.includes('program')) {
    return ['Java Programming', 'Python Programming', 'Data Structures', 'Web Development'];
  }
  if (lower.includes('data') || lower.includes('stat')) {
    return ['Data Science', 'Statistics for Data Science', 'Machine Learning', 'Python Programming'];
  }
  if (lower.includes('ai') || lower.includes('bot') || lower.includes('neural')) {
    return ['Artificial Intelligence', 'Machine Learning', 'Natural Language Processing', 'Linear Algebra'];
  }
  return base.slice(0, 5);
}

/**
 * Pick the most relevant single target book when a student asks for a title specifically,
 * while also honoring unavailable exact/strong matches (e.g. "Java: The Complete Reference").
 */
function selectPrimaryBook(query: string, matches: Book[]): Book {
  const lower = query.toLowerCase().trim();
  const exactTitle = matches.find((b) => b.title.toLowerCase() === lower);
  if (exactTitle) return exactTitle;

  const exactId = matches.find((b) => b.book_id.toLowerCase() === lower);
  if (exactId) return exactId;

  // If the student specifically says "unavailable" or asks for a title fragment that matches an unavailable book
  const mentionsUnavailable = /\bunavailable|complete reference|clrs|deep learning foundations|discrete math|post-quantum|lattice|archive\b/i.test(
    lower,
  );
  if (mentionsUnavailable) {
    const unavailableMatch = matches.find((b) => b.available_copies === 0);
    if (unavailableMatch) return unavailableMatch;
  }

  return matches[0];
}

/**
 * Implements the EXACT 8-step critical agent decision workflow:
 *  Step 1: Receive student's book query.
 *  Step 2: Call search_books(query).
 *  Step 3: If not found, explain no matching title and suggest related search terms.
 *  Step 4: If found, call check_availability(book_id).
 *  Step 5: If available, display info, create a pending confirmation request (if signed in), and wait for explicit confirmation.
 *  Step 6: If unavailable, call recommend_similar_books(book_id), show alternatives, and wait for explicit confirmation.
 *  Step 7 & 8: Executed strictly via POST /api/reservations/:id/confirm and /reject.
 */
export async function runLibraryAgent(
  query: string,
  studentId?: string,
  explicitBookId?: string,
): Promise<AgentResponse> {
  const cleanQuery = (query ?? '').trim();
  const toolTrace: AgentToolTrace[] = [];

  // Handle Smart Book Finder intent (e.g. "I am studying Data Science. Suggest books for beginners.")
  if (!explicitBookId && isSmartFinderIntent(cleanQuery)) {
    const finderResult = smart_book_finder(cleanQuery);
    toolTrace.push({
      tool: 'smart_book_finder',
      input: {query: cleanQuery},
      summary: `Curated ${finderResult.recommendations.length} available titles for ${finderResult.detected_topic} (${finderResult.detected_level}).`,
    });

    const polished = await maybePolishWithGemini(
      cleanQuery,
      finderResult.summary,
      `Topic: ${finderResult.detected_topic}. Available recommended titles: ${finderResult.recommendations.map((r) => `${r.book.title} (${r.availability.available_copies}/${r.availability.total_copies})`).join(', ')}.`,
    );

    return {
      message: polished.text,
      ai_mode: polished.mode,
      decision: 'SMART_FINDER',
      smart_finder: {...finderResult, ai_mode: polished.mode},
      tool_trace: toolTrace,
    };
  }

  if (!cleanQuery && !explicitBookId) {
    return {
      message:
        'Ask me for a book title, author, subject, or study goal—for example, "Find Java programming books", "Check availability for Java: The Complete Reference", or "I am studying Data Science. Suggest books for beginners."',
      ai_mode: 'rule-based',
      decision: 'GENERAL_HELP',
      suggested_terms: [
        'Effective Java',
        'Java: The Complete Reference',
        'Python Programming',
        'I am studying Data Science. Suggest books for beginners.',
      ],
      tool_trace: [],
    };
  }

  // Step 2: search_books(query)
  const searchKey = explicitBookId || cleanQuery;
  const availableOnlyFilter =
    !explicitBookId && /\bavailable\b/i.test(cleanQuery) && !/\bunavailable\b/i.test(cleanQuery);
  const matches = search_books(searchKey, {availableOnly: availableOnlyFilter});

  toolTrace.push({
    tool: 'search_books',
    input: {query: searchKey, availableOnly: availableOnlyFilter},
    summary: `Found ${matches.length} matching book${matches.length === 1 ? '' : 's'}.`,
  });

  // Step 3: Not found
  if (matches.length === 0) {
    const suggested = suggestRelatedTerms(cleanQuery);
    const baseMessage = `No matching title or subject was found for "${cleanQuery}" in our catalog. Try searching one of these related terms below.`;
    const polished = await maybePolishWithGemini(
      cleanQuery,
      baseMessage,
      `0 matches found. Suggested terms: ${suggested.join(', ')}`,
    );

    return {
      message: polished.text,
      ai_mode: polished.mode,
      decision: 'NOT_FOUND',
      suggested_terms: suggested,
      tool_trace: toolTrace,
    };
  }

  // Step 4: check_availability(book_id) for primary match (and matched list)
  const primaryBook = selectPrimaryBook(cleanQuery, matches);
  const availability = check_availability(primaryBook.book_id);

  libraryStore.withLock(() => {
    libraryStore.addLogUnsafe({
      action: 'AVAILABILITY_CHECKED',
      student_id: studentId,
      book_id: primaryBook.book_id,
      details: `Live availability check: ${availability.available_copies}/${availability.total_copies} copies available.`,
    });
  }).catch(() => {});

  toolTrace.push({
    tool: 'check_availability',
    input: {book_id: primaryBook.book_id},
    summary: `${primaryBook.title}: ${availability.available_copies}/${availability.total_copies} available (${availability.status}).`,
  });

  const matchedWithAvailability = matches.slice(0, 5).map((book) => ({
    book,
    availability:
      book.book_id === primaryBook.book_id ? availability : check_availability(book.book_id),
  }));

  // Step 5: Book IS available — display info and wait for EXPLICIT confirmation
  if (availability.is_available) {
    let pendingRequest = undefined;
    if (studentId) {
      const hasDuplicate = libraryStore.hasActiveReservation(studentId, primaryBook.book_id);
      if (!hasDuplicate) {
        const created = await create_reservation_request(primaryBook.book_id, studentId, {
          isAlternative: false,
          note: `Requested via assistant query: "${cleanQuery}"`,
        });
        pendingRequest = created.request;
        toolTrace.push({
          tool: 'create_pending_request',
          input: {book_id: primaryBook.book_id, student_id: studentId},
          summary: `Created pending confirmation ${created.request.request_id}. No copy deducted yet.`,
        });
      }
    }

    const moreMatchesText =
      matches.length > 1
        ? ` I also found ${matches.length - 1} other matching title${matches.length - 1 === 1 ? '' : 's'} below.`
        : '';

    const baseMessage = pendingRequest
      ? `"${primaryBook.title}" by ${primaryBook.author} is currently available (${availability.available_copies} of ${availability.total_copies} copies on ${availability.shelf_location}). Would you like me to reserve this book? Nothing will be reserved until you click Confirm Reservation.${moreMatchesText}`
      : `"${primaryBook.title}" by ${primaryBook.author} is available (${availability.available_copies} of ${availability.total_copies} copies on ${availability.shelf_location}). Sign in or click Reserve on any title below to review and confirm your reservation.${moreMatchesText}`;

    const polished = await maybePolishWithGemini(
      cleanQuery,
      baseMessage,
      `Primary book: ${primaryBook.title} (${primaryBook.book_id}), ${availability.available_copies}/${availability.total_copies} available, location ${availability.shelf_location}. Pending confirmation created: ${Boolean(pendingRequest)}.`,
    );

    return {
      message: polished.text,
      ai_mode: polished.mode,
      decision: 'FOUND_AVAILABLE',
      requested_book: primaryBook,
      requested_availability: availability,
      matched_books: matchedWithAvailability,
      pending_request: pendingRequest,
      tool_trace: toolTrace,
    };
  }

  // Step 6: Book is UNAVAILABLE — find similar available alternatives, NEVER auto-reserve!
  const alternatives = recommend_similar_books(primaryBook.book_id, 4);
  toolTrace.push({
    tool: 'recommend_similar_books',
    input: {book_id: primaryBook.book_id},
    summary: `Found ${alternatives.length} similar available alternative${alternatives.length === 1 ? '' : 's'} (excluded original & unavailable titles).`,
  });

  if (alternatives.length === 0) {
    const baseMessage = `"${primaryBook.title}" (${primaryBook.book_id}) is currently unavailable (0 of ${availability.total_copies} copies available). I checked the catalog for similar available titles, and there are no suitable available alternatives right now. No reservation has been made.`;
    const polished = await maybePolishWithGemini(
      cleanQuery,
      baseMessage,
      `Book ${primaryBook.title} unavailable (0/${availability.total_copies}). Similar available alternatives: 0.`,
    );

    return {
      message: polished.text,
      ai_mode: polished.mode,
      decision: 'FOUND_UNAVAILABLE_NO_ALTERNATIVES',
      requested_book: primaryBook,
      requested_availability: availability,
      matched_books: matchedWithAvailability,
      alternatives: [],
      tool_trace: toolTrace,
    };
  }

  const baseMessage = `"${primaryBook.title}" is currently unavailable (0 of ${availability.total_copies} copies on shelf). I found ${alternatives.length} similar available book${alternatives.length === 1 ? '' : 's'} you might like instead. I have NOT reserved anything automatically—would you like to request one of these alternatives and confirm it?`;

  const polished = await maybePolishWithGemini(
    cleanQuery,
    baseMessage,
    `Requested book "${primaryBook.title}" is unavailable (0/${availability.total_copies}). Available alternatives: ${alternatives.map((a) => `${a.book.title} (${a.availability.available_copies}/${a.availability.total_copies})`).join(', ')}. Student MUST explicitly choose and confirm before reservation.`,
  );

  return {
    message: polished.text,
    ai_mode: polished.mode,
    decision: 'FOUND_UNAVAILABLE_WITH_ALTERNATIVES',
    requested_book: primaryBook,
    requested_availability: availability,
    matched_books: matchedWithAvailability,
    alternatives,
    tool_trace: toolTrace,
  };
}
