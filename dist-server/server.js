// server.ts
import "dotenv/config";
import express from "express";
import fs2 from "fs";
import path2 from "path";
import { fileURLToPath } from "url";

// src/server/routes/api.ts
import { Router } from "express";

// src/server/data/store.ts
import crypto from "crypto";
import fs from "fs";
import path from "path";
var DATA_DIR = path.resolve(process.cwd(), "src", "server", "data");
var BOOKS_SEED_PATH = path.join(DATA_DIR, "books.json");
var STUDENTS_SEED_PATH = path.join(DATA_DIR, "students.json");
var RUNTIME_DB_PATH = path.join(DATA_DIR, "db-runtime.json");
function hashPassword(password, salt) {
  const actualSalt = salt || crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, actualSalt, 64).toString("hex");
  return { hash: derived, salt: actualSalt };
}
function verifyPassword(password, hash, salt) {
  const derived = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(hash, "hex");
  if (derived.length !== stored.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, stored);
}
function toPublicStudent(student) {
  return {
    student_id: student.student_id,
    full_name: student.full_name,
    email: student.email,
    department: student.department,
    year: student.year
  };
}
var LibraryStore = class {
  constructor() {
    this.books = [];
    this.students = /* @__PURE__ */ new Map();
    this.reservationRequests = [];
    this.reservations = [];
    this.reservationLogs = [];
    this.lockQueue = Promise.resolve();
    this.persistEnabled = true;
    this.loadSeedStudents();
    this.loadRuntimeOrSeed();
  }
  loadSeedBooks() {
    const raw = fs.readFileSync(BOOKS_SEED_PATH, "utf-8");
    return JSON.parse(raw);
  }
  loadSeedStudents() {
    const raw = fs.readFileSync(STUDENTS_SEED_PATH, "utf-8");
    const records = JSON.parse(raw);
    this.students.clear();
    for (const rec of records) {
      const { hash, salt } = hashPassword(rec.demo_password);
      this.students.set(rec.student_id.toUpperCase(), {
        student_id: rec.student_id.toUpperCase(),
        full_name: rec.full_name,
        email: rec.email,
        department: rec.department,
        year: rec.year,
        password_hash: hash,
        password_salt: salt
      });
    }
  }
  loadRuntimeOrSeed() {
    if (this.persistEnabled && fs.existsSync(RUNTIME_DB_PATH)) {
      try {
        const raw = fs.readFileSync(RUNTIME_DB_PATH, "utf-8");
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.books) && parsed.books.length > 0) {
          this.books = parsed.books;
          this.reservationRequests = parsed.reservation_requests ?? [];
          this.reservations = parsed.reservations ?? [];
          this.reservationLogs = parsed.reservation_logs ?? [];
          return;
        }
      } catch {
      }
    }
    this.seedInitialState();
  }
  seedInitialState() {
    this.books = this.loadSeedBooks().map((book) => ({ ...book, keywords: [...book.keywords] }));
    this.reservationRequests = [];
    this.reservations = [
      {
        reservation_id: "RES-2026-0001",
        request_id: "REQ-SEED-0001",
        student_id: "STU1001",
        book_id: "BK-002",
        book_title: "Core Java Volume I: Fundamentals",
        book_author: "Cay S. Horstmann",
        book_category: "Java Programming",
        book_isbn: "978-0-13-767362-9",
        cover_image: "/src/assets/images/cover_java_prog_1798017520943.jpg",
        shelf_location: "Floor 2 \xB7 Stack A-15",
        status: "CONFIRMED",
        reserved_at: "2026-12-20T09:30:00.000Z",
        due_date: "2027-01-03T23:59:59.000Z"
      },
      {
        reservation_id: "RES-2026-0002",
        request_id: "REQ-SEED-0002",
        student_id: "STU1001",
        book_id: "BK-010",
        book_title: "Python for Data Analysis",
        book_author: "Wes McKinney",
        book_category: "Data Science",
        book_isbn: "978-1-09-810403-0",
        cover_image: "/src/assets/images/cover_python_data_1798017524531.jpg",
        shelf_location: "Floor 3 \xB7 Stack D-05",
        status: "CANCELLED",
        reserved_at: "2026-12-08T14:10:00.000Z",
        due_date: "2026-12-22T23:59:59.000Z",
        cancelled_at: "2026-12-11T16:45:00.000Z"
      }
    ];
    this.reservationLogs = [
      {
        log_id: "LOG-0001",
        timestamp: "2026-12-20T09:30:00.000Z",
        action: "RESERVATION_CONFIRMED",
        student_id: "STU1001",
        book_id: "BK-002",
        request_id: "REQ-SEED-0001",
        reservation_id: "RES-2026-0001",
        details: "Confirmed reservation for Core Java Volume I: Fundamentals."
      },
      {
        log_id: "LOG-0002",
        timestamp: "2026-12-11T16:45:00.000Z",
        action: "RESERVATION_CANCELLED",
        student_id: "STU1001",
        book_id: "BK-010",
        reservation_id: "RES-2026-0002",
        details: "Reservation cancelled by student; copy returned to catalog."
      }
    ];
    this.persist();
  }
  persist() {
    if (!this.persistEnabled) return;
    const payload = {
      books: this.books,
      reservation_requests: this.reservationRequests,
      reservations: this.reservations,
      reservation_logs: this.reservationLogs
    };
    const tempPath = `${RUNTIME_DB_PATH}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(payload, null, 2), "utf-8");
    fs.renameSync(tempPath, RUNTIME_DB_PATH);
  }
  async withLock(operation) {
    let release;
    const next = new Promise((resolve) => {
      release = resolve;
    });
    const prev = this.lockQueue;
    this.lockQueue = prev.then(() => next);
    await prev;
    try {
      return await operation();
    } finally {
      release();
    }
  }
  resetForTests() {
    this.persistEnabled = false;
    this.seedInitialState();
    this.reservations = [];
    this.reservationRequests = [];
    this.reservationLogs = [];
  }
  getAllBooks() {
    return this.books.map((b) => ({ ...b, keywords: [...b.keywords] }));
  }
  getBookById(bookId) {
    const normalized = bookId.trim().toUpperCase();
    const book = this.books.find((b) => b.book_id.toUpperCase() === normalized);
    return book ? { ...book, keywords: [...book.keywords] } : void 0;
  }
  updateBookCopiesUnsafe(bookId, newAvailableCopies) {
    const normalized = bookId.trim().toUpperCase();
    const book = this.books.find((b) => b.book_id.toUpperCase() === normalized);
    if (!book) return void 0;
    const clamped = Math.max(0, Math.min(book.total_copies, Math.floor(newAvailableCopies)));
    book.available_copies = clamped;
    this.persist();
    return { ...book, keywords: [...book.keywords] };
  }
  getStudentById(studentId) {
    return this.students.get(studentId.trim().toUpperCase());
  }
  getPublicStudentById(studentId) {
    const student = this.getStudentById(studentId);
    return student ? toPublicStudent(student) : void 0;
  }
  listDemoStudents() {
    return Array.from(this.students.values()).map(toPublicStudent);
  }
  addReservationRequestUnsafe(request) {
    this.reservationRequests.unshift(request);
    this.persist();
  }
  getReservationRequestById(requestId) {
    const normalized = requestId.trim().toUpperCase();
    const found = this.reservationRequests.find((r) => r.request_id.toUpperCase() === normalized);
    return found ? { ...found } : void 0;
  }
  updateReservationRequestUnsafe(request) {
    const idx = this.reservationRequests.findIndex((r) => r.request_id === request.request_id);
    if (idx !== -1) {
      this.reservationRequests[idx] = { ...request };
      this.persist();
    }
  }
  getStudentPendingRequests(studentId) {
    const normalized = studentId.trim().toUpperCase();
    const now = Date.now();
    return this.reservationRequests.filter((r) => r.student_id === normalized && r.status === "PENDING" && Date.parse(r.expires_at) > now).map((r) => ({ ...r }));
  }
  addReservationUnsafe(reservation) {
    this.reservations.unshift(reservation);
    this.persist();
  }
  getReservationById(reservationId) {
    const normalized = reservationId.trim().toUpperCase();
    const found = this.reservations.find((r) => r.reservation_id.toUpperCase() === normalized);
    return found ? { ...found } : void 0;
  }
  getStudentReservations(studentId) {
    const normalized = studentId.trim().toUpperCase();
    return this.reservations.filter((r) => r.student_id === normalized).map((r) => ({ ...r }));
  }
  hasActiveReservation(studentId, bookId) {
    const sid = studentId.trim().toUpperCase();
    const bid = bookId.trim().toUpperCase();
    return this.reservations.some(
      (r) => r.student_id === sid && r.book_id === bid && r.status === "CONFIRMED"
    );
  }
  updateReservationUnsafe(reservation) {
    const idx = this.reservations.findIndex((r) => r.reservation_id === reservation.reservation_id);
    if (idx !== -1) {
      this.reservations[idx] = { ...reservation };
      this.persist();
    }
  }
  addLogUnsafe(entry) {
    const log = {
      log_id: `LOG-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
      timestamp: (/* @__PURE__ */ new Date()).toISOString(),
      ...entry
    };
    this.reservationLogs.unshift(log);
    if (this.reservationLogs.length > 500) {
      this.reservationLogs = this.reservationLogs.slice(0, 500);
    }
    this.persist();
    return log;
  }
  getLogs(studentId) {
    if (!studentId) {
      return this.reservationLogs.map((l) => ({ ...l }));
    }
    const sid = studentId.trim().toUpperCase();
    return this.reservationLogs.filter((l) => l.student_id === sid).map((l) => ({ ...l }));
  }
  generateUniqueId(prefix) {
    const stamp = (/* @__PURE__ */ new Date()).toISOString().slice(2, 10).replace(/-/g, "");
    const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
    return `${prefix}-${stamp}-${suffix}`;
  }
};
var libraryStore = new LibraryStore();

// src/server/services/agentService.ts
import { GoogleGenAI } from "@google/genai";

// src/server/tools/libraryTools.ts
var STOP_WORDS = /* @__PURE__ */ new Set([
  "find",
  "show",
  "me",
  "the",
  "a",
  "an",
  "for",
  "in",
  "of",
  "to",
  "and",
  "or",
  "with",
  "about",
  "related",
  "books",
  "book",
  "textbook",
  "textbooks",
  "please",
  "can",
  "you",
  "i",
  "am",
  "want",
  "need",
  "looking",
  "available",
  "check",
  "availability",
  "reserve",
  "borrow",
  "suggest",
  "recommend",
  "studying",
  "learn",
  "learning",
  "guide",
  "some",
  "good",
  "best",
  "do",
  "have",
  "is",
  "are",
  "there",
  "any",
  "on",
  "my",
  "like",
  "copy",
  "copies",
  "give"
]);
function tokenize(text) {
  return text.toLowerCase().replace(/[^a-z0-9+#.\s-]/g, " ").split(/\s+/).map((t) => t.trim()).filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}
function getAvailabilityStatus(book) {
  if (book.available_copies <= 0) return "unavailable";
  if (book.available_copies <= Math.max(1, Math.floor(book.total_copies * 0.4))) {
    return "limited";
  }
  return "available";
}
var LibraryError = class extends Error {
  constructor(message, statusCode, code, extra) {
    super(message);
    this.name = "LibraryError";
    this.statusCode = statusCode;
    this.code = code;
    this.extra = extra;
  }
};
function search_books(query, options) {
  const allBooks = libraryStore.getAllBooks();
  const normalizedCategory = options?.category?.trim().toLowerCase();
  const availableOnly = Boolean(options?.availableOnly);
  let pool = allBooks.filter((book) => {
    if (availableOnly && book.available_copies <= 0) return false;
    if (normalizedCategory && normalizedCategory !== "all") {
      if (book.category.toLowerCase() !== normalizedCategory) return false;
    }
    return true;
  });
  const rawQuery = (query ?? "").trim();
  if (!rawQuery) {
    return pool;
  }
  const lowerQuery = rawQuery.toLowerCase();
  const meaningfulTokens = tokenize(rawQuery);
  const tokens = meaningfulTokens.length > 0 ? meaningfulTokens : lowerQuery.split(/\s+/).filter(Boolean);
  const scored = [];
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
      scored.push({ book, score });
    }
  }
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.book.title.localeCompare(b.book.title);
  });
  return scored.map((entry) => entry.book);
}
function check_availability(book_id) {
  if (!book_id || typeof book_id !== "string" || !book_id.trim()) {
    throw new LibraryError("A valid book_id is required.", 400, "INVALID_BOOK_ID");
  }
  const book = libraryStore.getBookById(book_id);
  if (!book) {
    throw new LibraryError(`Book "${book_id}" was not found in the catalog.`, 404, "BOOK_NOT_FOUND");
  }
  const result = {
    book_id: book.book_id,
    title: book.title,
    total_copies: book.total_copies,
    available_copies: Math.max(0, book.available_copies),
    is_available: book.available_copies > 0,
    status: getAvailabilityStatus(book),
    shelf_location: book.shelf_location,
    checked_at: (/* @__PURE__ */ new Date()).toISOString()
  };
  return result;
}
function recommend_similar_books(book_id, limit = 4) {
  const origin = libraryStore.getBookById(book_id);
  if (!origin) {
    throw new LibraryError(`Book "${book_id}" was not found.`, 404, "BOOK_NOT_FOUND");
  }
  const originKeywords = new Set(origin.keywords.map((k) => k.toLowerCase()));
  const originTitleTokens = new Set(tokenize(origin.title));
  const originCategory = origin.category.toLowerCase();
  const genericTags = /* @__PURE__ */ new Set([
    "beginner",
    "intermediate",
    "advanced",
    "programming",
    "fundamentals",
    "intro",
    "foundation",
    "reference",
    "complete",
    "computer science",
    "software engineering"
  ]);
  const candidates = [];
  for (const candidate of libraryStore.getAllBooks()) {
    if (candidate.book_id === origin.book_id) continue;
    if (candidate.available_copies <= 0) continue;
    let score = 0;
    const reasons = [];
    const sameCategory = candidate.category.toLowerCase() === originCategory;
    if (sameCategory) {
      score += 45;
      reasons.push(`Same category (${candidate.category})`);
    }
    const sharedDomainKeywords = [];
    const sharedGenericKeywords = [];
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
      reasons.push(`Shared topics: ${sharedDomainKeywords.slice(0, 3).join(", ")}`);
    }
    if (sharedGenericKeywords.length > 0 && (sameCategory || sharedDomainKeywords.length > 0)) {
      score += Math.min(sharedGenericKeywords.length * 4, 8);
    }
    const titleOverlap = tokenize(candidate.title).filter((t) => originTitleTokens.has(t));
    if (titleOverlap.length > 0) {
      score += titleOverlap.length * 10;
      if (reasons.length === 0) {
        reasons.push(`Related subject: ${titleOverlap.slice(0, 2).join(", ")}`);
      }
    }
    if (score >= 16) {
      candidates.push({
        book: candidate,
        availability: check_availability(candidate.book_id),
        match_score: Math.min(100, score),
        match_reasons: reasons.slice(0, 2)
      });
    }
  }
  candidates.sort((a, b) => {
    if (b.match_score !== a.match_score) return b.match_score - a.match_score;
    return b.availability.available_copies - a.availability.available_copies;
  });
  return candidates.slice(0, limit);
}
async function create_reservation_request(book_id, student_id, options) {
  return libraryStore.withLock(() => {
    const normalizedStudentId = (student_id ?? "").trim().toUpperCase();
    const student = libraryStore.getStudentById(normalizedStudentId);
    if (!student) {
      libraryStore.addLogUnsafe({
        action: "INVALID_STUDENT_REJECTED",
        student_id: normalizedStudentId || "MISSING",
        book_id,
        details: "Rejected reservation request because student ID does not exist."
      });
      throw new LibraryError(
        `Student ID "${student_id}" is not registered in the library system.`,
        404,
        "INVALID_STUDENT"
      );
    }
    const book = libraryStore.getBookById(book_id);
    if (!book) {
      throw new LibraryError(`Book "${book_id}" was not found.`, 404, "BOOK_NOT_FOUND");
    }
    const availability = check_availability(book.book_id);
    if (!availability.is_available) {
      const alternatives = recommend_similar_books(book.book_id, 4);
      throw new LibraryError(
        `"${book.title}" is currently unavailable (0 of ${book.total_copies} copies available). Please select an available alternative instead.`,
        409,
        "BOOK_UNAVAILABLE",
        { book, availability, alternatives }
      );
    }
    if (libraryStore.hasActiveReservation(normalizedStudentId, book.book_id)) {
      throw new LibraryError(
        `You already have an active reservation for "${book.title}".`,
        409,
        "DUPLICATE_RESERVATION"
      );
    }
    const existingPending = libraryStore.getStudentPendingRequests(normalizedStudentId).find((r) => r.book_id === book.book_id);
    if (existingPending) {
      return { request: existingPending, book, availability };
    }
    const now = /* @__PURE__ */ new Date();
    const expires = new Date(now.getTime() + 15 * 60 * 1e3);
    const request = {
      request_id: libraryStore.generateUniqueId("REQ"),
      student_id: normalizedStudentId,
      book_id: book.book_id,
      book_title: book.title,
      requested_for_original_book_id: options?.originalBookId,
      is_alternative: Boolean(options?.isAlternative),
      status: "PENDING",
      created_at: now.toISOString(),
      expires_at: expires.toISOString(),
      note: options?.note
    };
    libraryStore.addReservationRequestUnsafe(request);
    libraryStore.addLogUnsafe({
      action: "REQUEST_CREATED",
      student_id: normalizedStudentId,
      book_id: book.book_id,
      request_id: request.request_id,
      details: options?.isAlternative ? `Pending confirmation created for alternative book "${book.title}".` : `Pending confirmation created for "${book.title}".`
    });
    return { request, book, availability };
  });
}
async function reserve_book(book_id, student_id, confirmation_request_id) {
  return libraryStore.withLock(() => {
    const normalizedStudentId = (student_id ?? "").trim().toUpperCase();
    const student = libraryStore.getStudentById(normalizedStudentId);
    if (!student) {
      libraryStore.addLogUnsafe({
        action: "INVALID_STUDENT_REJECTED",
        student_id: normalizedStudentId || "MISSING",
        book_id,
        details: "Rejected reserve_book call because student ID does not exist."
      });
      throw new LibraryError(
        `Student ID "${student_id}" is invalid or not found.`,
        404,
        "INVALID_STUDENT"
      );
    }
    if (!confirmation_request_id || !confirmation_request_id.trim()) {
      libraryStore.addLogUnsafe({
        action: "DIRECT_RESERVATION_BLOCKED",
        student_id: normalizedStudentId,
        book_id,
        details: "Blocked direct reserve_book call missing server-side pending confirmation request."
      });
      throw new LibraryError(
        "Explicit student confirmation via a valid pending reservation request is required before reserving any book.",
        403,
        "CONFIRMATION_REQUIRED"
      );
    }
    const request = libraryStore.getReservationRequestById(confirmation_request_id);
    if (!request) {
      libraryStore.addLogUnsafe({
        action: "DIRECT_RESERVATION_BLOCKED",
        student_id: normalizedStudentId,
        book_id,
        request_id: confirmation_request_id,
        details: "Blocked reservation attempt referencing non-existent request ID."
      });
      throw new LibraryError(
        "No matching pending reservation request was found. Please initiate a reservation request first.",
        403,
        "INVALID_CONFIRMATION_REQUEST"
      );
    }
    if (request.student_id !== normalizedStudentId) {
      throw new LibraryError(
        "You are not authorized to confirm another student\u2019s reservation request.",
        403,
        "UNAUTHORIZED_REQUEST"
      );
    }
    const normalizedBookId = (book_id || request.book_id).trim().toUpperCase();
    if (request.book_id !== normalizedBookId) {
      throw new LibraryError(
        "Confirmation request does not match the specified book ID.",
        400,
        "BOOK_MISMATCH"
      );
    }
    if (request.status === "CONFIRMED") {
      throw new LibraryError(
        "This reservation request has already been confirmed.",
        409,
        "ALREADY_CONFIRMED"
      );
    }
    if (request.status === "REJECTED") {
      throw new LibraryError(
        "This reservation request was previously declined and cannot be confirmed.",
        409,
        "REQUEST_REJECTED"
      );
    }
    if (request.status !== "PENDING") {
      throw new LibraryError(
        `Reservation request cannot be confirmed (current status: ${request.status}).`,
        409,
        "REQUEST_NOT_PENDING"
      );
    }
    if (Date.now() > Date.parse(request.expires_at)) {
      const expired = {
        ...request,
        status: "EXPIRED",
        resolved_at: (/* @__PURE__ */ new Date()).toISOString()
      };
      libraryStore.updateReservationRequestUnsafe(expired);
      throw new LibraryError(
        "This reservation confirmation request has expired. Please request the book again.",
        409,
        "REQUEST_EXPIRED"
      );
    }
    const book = libraryStore.getBookById(normalizedBookId);
    if (!book) {
      throw new LibraryError(`Book "${normalizedBookId}" was not found.`, 404, "BOOK_NOT_FOUND");
    }
    if (libraryStore.hasActiveReservation(normalizedStudentId, book.book_id)) {
      throw new LibraryError(
        `Duplicate reservation prevented: you already have an active reservation for "${book.title}".`,
        409,
        "DUPLICATE_RESERVATION"
      );
    }
    if (book.available_copies <= 0) {
      const failedRequest = {
        ...request,
        status: "FAILED_UNAVAILABLE",
        resolved_at: (/* @__PURE__ */ new Date()).toISOString()
      };
      libraryStore.updateReservationRequestUnsafe(failedRequest);
      const updatedAvailability = check_availability(book.book_id);
      const alternatives = recommend_similar_books(book.book_id, 4);
      libraryStore.addLogUnsafe({
        action: "REQUEST_FAILED_UNAVAILABLE",
        student_id: normalizedStudentId,
        book_id: book.book_id,
        request_id: request.request_id,
        details: `Book "${book.title}" became unavailable before confirmation.`
      });
      throw new LibraryError(
        `"${book.title}" became unavailable before your confirmation could be completed. No reservation was created.`,
        409,
        "BECAME_UNAVAILABLE",
        { availability: updatedAvailability, alternatives }
      );
    }
    const updatedBook = libraryStore.updateBookCopiesUnsafe(
      book.book_id,
      book.available_copies - 1
    );
    if (!updatedBook) {
      throw new LibraryError("Failed to update book inventory.", 500, "INVENTORY_ERROR");
    }
    const now = /* @__PURE__ */ new Date();
    const due = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1e3);
    const reservationId = libraryStore.generateUniqueId("RES");
    const reservation = {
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
      status: "CONFIRMED",
      reserved_at: now.toISOString(),
      due_date: due.toISOString()
    };
    const confirmedRequest = {
      ...request,
      status: "CONFIRMED",
      resolved_at: now.toISOString(),
      reservation_id: reservationId
    };
    libraryStore.addReservationUnsafe(reservation);
    libraryStore.updateReservationRequestUnsafe(confirmedRequest);
    libraryStore.addLogUnsafe({
      action: "RESERVATION_CONFIRMED",
      student_id: normalizedStudentId,
      book_id: updatedBook.book_id,
      request_id: request.request_id,
      reservation_id: reservationId,
      details: `Confirmed reservation ${reservationId} for "${updatedBook.title}". Remaining copies: ${updatedBook.available_copies}/${updatedBook.total_copies}.`
    });
    return {
      reservation,
      availability: check_availability(updatedBook.book_id),
      request: confirmedRequest
    };
  });
}
async function reject_reservation_request(request_id, student_id) {
  return libraryStore.withLock(() => {
    const normalizedStudentId = (student_id ?? "").trim().toUpperCase();
    const request = libraryStore.getReservationRequestById(request_id);
    if (!request) {
      throw new LibraryError("Reservation request not found.", 404, "REQUEST_NOT_FOUND");
    }
    if (request.student_id !== normalizedStudentId) {
      throw new LibraryError(
        "You are not authorized to decline this reservation request.",
        403,
        "UNAUTHORIZED_REQUEST"
      );
    }
    if (request.status !== "PENDING") {
      throw new LibraryError(
        `This request is already finalized (${request.status}).`,
        409,
        "REQUEST_NOT_PENDING"
      );
    }
    const rejected = {
      ...request,
      status: "REJECTED",
      resolved_at: (/* @__PURE__ */ new Date()).toISOString()
    };
    libraryStore.updateReservationRequestUnsafe(rejected);
    libraryStore.addLogUnsafe({
      action: "REQUEST_REJECTED",
      student_id: normalizedStudentId,
      book_id: request.book_id,
      request_id: request.request_id,
      details: `Student declined reservation for "${request.book_title}". Inventory unchanged.`
    });
    return rejected;
  });
}
async function cancel_reservation(reservation_id, student_id) {
  return libraryStore.withLock(() => {
    const normalizedStudentId = (student_id ?? "").trim().toUpperCase();
    const reservation = libraryStore.getReservationById(reservation_id);
    if (!reservation) {
      throw new LibraryError("Reservation not found.", 404, "RESERVATION_NOT_FOUND");
    }
    if (reservation.student_id !== normalizedStudentId) {
      throw new LibraryError(
        "You are not authorized to cancel another student\u2019s reservation.",
        403,
        "UNAUTHORIZED_RESERVATION"
      );
    }
    if (reservation.status === "CANCELLED") {
      throw new LibraryError("This reservation has already been cancelled.", 409, "ALREADY_CANCELLED");
    }
    const cancelled = {
      ...reservation,
      status: "CANCELLED",
      cancelled_at: (/* @__PURE__ */ new Date()).toISOString()
    };
    libraryStore.updateReservationUnsafe(cancelled);
    const book = libraryStore.getBookById(reservation.book_id);
    if (book) {
      libraryStore.updateBookCopiesUnsafe(book.book_id, book.available_copies + 1);
    }
    libraryStore.addLogUnsafe({
      action: "RESERVATION_CANCELLED",
      student_id: normalizedStudentId,
      book_id: reservation.book_id,
      reservation_id: reservation.reservation_id,
      details: `Student cancelled reservation ${reservation.reservation_id}; copy returned to inventory.`
    });
    return {
      reservation: cancelled,
      availability: check_availability(reservation.book_id)
    };
  });
}
var CURRICULUM_PLANS = [
  {
    topic: "Data Science",
    match: /\b(data\s*science|data\s*analyst|analytics|data\s*scientist)\b/i,
    tracks: [
      {
        bookId: "BK-004",
        roleLabel: "Step 1 \xB7 Coding Foundation",
        reason: "Builds essential Python programming skills needed for data pipelines and notebooks."
      },
      {
        bookId: "BK-008",
        roleLabel: "Step 2 \xB7 Core Data Science",
        reason: "Introduces exploratory analysis, visualization, wrangling, and reproducible workflows."
      },
      {
        bookId: "BK-011",
        roleLabel: "Step 3 \xB7 Machine Learning Basics",
        reason: "Covers supervised/unsupervised modeling and evaluation metrics in clear language."
      },
      {
        bookId: "BK-009",
        roleLabel: "Step 4 \xB7 Statistics & Probability",
        reason: "Strengthens statistical inference, regression, and hypothesis testing fundamentals."
      }
    ]
  },
  {
    topic: "Java & Backend Development",
    match: /\b(java|jvm|backend|object[\s-]*oriented|oop)\b/i,
    tracks: [
      {
        bookId: "BK-002",
        roleLabel: "Step 1 \xB7 Language Core",
        reason: "Clear foundation in Java syntax, classes, interfaces, and collections."
      },
      {
        bookId: "BK-006",
        roleLabel: "Step 2 \xB7 Data Structures in Java",
        reason: "Connects trees, graphs, sorting, and algorithmic thinking with Java code."
      },
      {
        bookId: "BK-001",
        roleLabel: "Step 3 \xB7 Idiomatic Best Practices",
        reason: "Teaches clean API design, generics, streams, and concurrency patterns."
      },
      {
        bookId: "BK-016",
        roleLabel: "Step 4 \xB7 Database & SQL",
        reason: "Essential relational query design for production backend services."
      }
    ]
  },
  {
    topic: "Artificial Intelligence & Machine Learning",
    match: /\b(artificial\s*intelligence|machine\s*learning|\bai\b|\bml\b|nlp|deep\s*learning)\b/i,
    tracks: [
      {
        bookId: "BK-004",
        roleLabel: "Step 1 \xB7 Python Foundations",
        reason: "Prepares you with the primary programming language for AI/ML coursework."
      },
      {
        bookId: "BK-021",
        roleLabel: "Step 2 \xB7 Linear Algebra",
        reason: "Vector spaces, matrices, and eigenvalues power modern machine learning models."
      },
      {
        bookId: "BK-011",
        roleLabel: "Step 3 \xB7 Machine Learning Basics",
        reason: "Concise roadmap through core supervised and unsupervised algorithms."
      },
      {
        bookId: "BK-013",
        roleLabel: "Step 4 \xB7 Comprehensive AI",
        reason: "Covers intelligent agents, search, probabilistic reasoning, and robotics."
      }
    ]
  },
  {
    topic: "Web Development",
    match: /\b(web\s*dev|web\s*development|full[\s-]*stack|frontend|html|css|javascript|react|node)\b/i,
    tracks: [
      {
        bookId: "BK-019",
        roleLabel: "Step 1 \xB7 Full-Stack Essentials",
        reason: "Covers HTML5, CSS, REST APIs, and responsive server-client architecture."
      },
      {
        bookId: "BK-020",
        roleLabel: "Step 2 \xB7 Modern JavaScript",
        reason: "Deepens understanding of async workflows, DOM manipulation, and Node.js."
      },
      {
        bookId: "BK-016",
        roleLabel: "Step 3 \xB7 SQL & Storage",
        reason: "Teaches indexing and schema modeling for reliable web application backends."
      },
      {
        bookId: "BK-018",
        roleLabel: "Step 4 \xB7 HTTP & Networking",
        reason: "Demystifies HTTP, DNS, TLS security, and how browsers talk to servers."
      }
    ]
  },
  {
    topic: "Computer Science Systems & Databases",
    match: /\b(systems|operating\s*system|database|dbms|sql|network|computer\s*science|\bcs\b|software)\b/i,
    tracks: [
      {
        bookId: "BK-015",
        roleLabel: "Step 1 \xB7 Database Systems",
        reason: "Relational algebra, normalization, transactions, and recovery foundations."
      },
      {
        bookId: "BK-017",
        roleLabel: "Step 2 \xB7 Operating Systems",
        reason: "Processes, threads, scheduling, synchronization, and virtual memory."
      },
      {
        bookId: "BK-018",
        roleLabel: "Step 3 \xB7 Computer Networks",
        reason: "Top-down walkthrough of TCP/UDP, routing, and network security."
      },
      {
        bookId: "BK-006",
        roleLabel: "Step 4 \xB7 Algorithms & Structures",
        reason: "Builds strong problem-solving intuition across core computer science exams."
      }
    ]
  }
];
function smart_book_finder(query) {
  const cleanQuery = (query ?? "").trim();
  const lower = cleanQuery.toLowerCase();
  let detectedLevel = "all";
  if (/\b(beginners?|starters?|intro|introduction|first|new to|basics?|fundamentals?)\b/i.test(lower)) {
    detectedLevel = "beginner";
  } else if (/\b(intermediate|mid|second year|practical)\b/i.test(lower)) {
    detectedLevel = "intermediate";
  } else if (/\b(advanced|deep|graduate|research|theory)\b/i.test(lower)) {
    detectedLevel = "advanced";
  }
  const matchedPlan = CURRICULUM_PLANS.find((plan) => plan.match.test(cleanQuery));
  const recommendations = [];
  const unavailableMatches = [];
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
          why_recommended: item.reason
        });
      } else {
        unavailableMatches.push({ book, availability });
      }
    }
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
              role_label: "Recommended Alternative",
              why_recommended: `Available substitute for ${unavailable.book.title}.`
            });
          }
        }
      }
    }
    const levelLabel = detectedLevel === "all" ? "recommended" : detectedLevel;
    return {
      query: cleanQuery,
      detected_topic: matchedPlan.topic,
      detected_level: detectedLevel,
      summary: `Here is a curated ${levelLabel} reading path for ${matchedPlan.topic}. Live shelf availability has been verified for every title below. Select any book to review details and explicitly confirm a reservation.`,
      recommendations,
      unavailable_matches: unavailableMatches,
      ai_mode: "rule-based"
    };
  }
  const matches = search_books(cleanQuery);
  const sorted = [...matches].sort((a, b) => {
    const aLevelMatch = detectedLevel !== "all" && a.level === detectedLevel ? 1 : 0;
    const bLevelMatch = detectedLevel !== "all" && b.level === detectedLevel ? 1 : 0;
    if (bLevelMatch !== aLevelMatch) return bLevelMatch - aLevelMatch;
    return b.available_copies - a.available_copies;
  });
  for (const book of sorted) {
    const availability = check_availability(book.book_id);
    if (availability.is_available && recommendations.length < 4) {
      recommendations.push({
        book,
        availability,
        role_label: `${book.level.charAt(0).toUpperCase() + book.level.slice(1)} \xB7 ${book.category}`,
        why_recommended: `Matches your goal with live copies ready on ${book.shelf_location}.`
      });
    } else if (!availability.is_available) {
      unavailableMatches.push({ book, availability });
    }
  }
  const detectedTopic = sorted[0]?.category || "General Library Catalog";
  const summary = recommendations.length > 0 ? `Found ${recommendations.length} available ${detectedLevel === "all" ? "study" : detectedLevel} recommendation${recommendations.length === 1 ? "" : "s"} related to "${cleanQuery}". Live availability is verified \u2014 nothing is reserved until you confirm.` : `No currently available books matched "${cleanQuery}". Try broader terms such as Data Science, Python Programming, Java Programming, Mathematics, or Web Development.`;
  return {
    query: cleanQuery,
    detected_topic: detectedTopic,
    detected_level: detectedLevel,
    summary,
    recommendations,
    unavailable_matches: unavailableMatches,
    ai_mode: "rule-based"
  };
}

// src/server/services/agentService.ts
function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY" || apiKey.length < 10) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } }
  });
}
async function maybePolishWithGemini(studentMessage, baseMessage, contextSummary) {
  const ai = getGeminiClient();
  if (!ai) {
    return { text: baseMessage, mode: "rule-based" };
  }
  try {
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: `Student query: "${studentMessage}"

Verified library backend state:
${contextSummary}

Draft response to polish clearly and concisely (max 2-3 friendly sentences):
${baseMessage}`,
      system_instruction: "You are BookMate AI, a warm, precise university library assistant. Write plain text only with no markdown formatting (no asterisks or bullet syntax). Keep every fact, book title, copy count, and confirmation requirement strictly accurate. Never say a book is already reserved unless confirmed. Do not invent books or copy counts.",
      generation_config: { thinking_level: "low" },
      store: false
    });
    const output = interaction.output_text?.trim();
    if (output && output.length > 0) {
      return { text: output, mode: "gemini" };
    }
  } catch {
  }
  return { text: baseMessage, mode: "rule-based" };
}
function isSmartFinderIntent(query) {
  const lower = query.toLowerCase();
  return /i am studying|i'm studying|studying |suggest books|beginner|learning path|where should i start|recommend books for|course books|study plan|books to learn/i.test(
    lower
  );
}
function suggestRelatedTerms(query) {
  const lower = query.toLowerCase();
  const base = [
    "Java Programming",
    "Python Programming",
    "Data Science",
    "Machine Learning",
    "Database Management",
    "Operating Systems",
    "Web Development",
    "Linear Algebra"
  ];
  if (lower.includes("code") || lower.includes("program")) {
    return ["Java Programming", "Python Programming", "Data Structures", "Web Development"];
  }
  if (lower.includes("data") || lower.includes("stat")) {
    return ["Data Science", "Statistics for Data Science", "Machine Learning", "Python Programming"];
  }
  if (lower.includes("ai") || lower.includes("bot") || lower.includes("neural")) {
    return ["Artificial Intelligence", "Machine Learning", "Natural Language Processing", "Linear Algebra"];
  }
  return base.slice(0, 5);
}
function selectPrimaryBook(query, matches) {
  const lower = query.toLowerCase().trim();
  const exactTitle = matches.find((b) => b.title.toLowerCase() === lower);
  if (exactTitle) return exactTitle;
  const exactId = matches.find((b) => b.book_id.toLowerCase() === lower);
  if (exactId) return exactId;
  const mentionsUnavailable = /\bunavailable|complete reference|clrs|deep learning foundations|discrete math|post-quantum|lattice|archive\b/i.test(
    lower
  );
  if (mentionsUnavailable) {
    const unavailableMatch = matches.find((b) => b.available_copies === 0);
    if (unavailableMatch) return unavailableMatch;
  }
  return matches[0];
}
async function runLibraryAgent(query, studentId, explicitBookId) {
  const cleanQuery = (query ?? "").trim();
  const toolTrace = [];
  if (!explicitBookId && isSmartFinderIntent(cleanQuery)) {
    const finderResult = smart_book_finder(cleanQuery);
    toolTrace.push({
      tool: "smart_book_finder",
      input: { query: cleanQuery },
      summary: `Curated ${finderResult.recommendations.length} available titles for ${finderResult.detected_topic} (${finderResult.detected_level}).`
    });
    const polished2 = await maybePolishWithGemini(
      cleanQuery,
      finderResult.summary,
      `Topic: ${finderResult.detected_topic}. Available recommended titles: ${finderResult.recommendations.map((r) => `${r.book.title} (${r.availability.available_copies}/${r.availability.total_copies})`).join(", ")}.`
    );
    return {
      message: polished2.text,
      ai_mode: polished2.mode,
      decision: "SMART_FINDER",
      smart_finder: { ...finderResult, ai_mode: polished2.mode },
      tool_trace: toolTrace
    };
  }
  if (!cleanQuery && !explicitBookId) {
    return {
      message: 'Ask me for a book title, author, subject, or study goal\u2014for example, "Find Java programming books", "Check availability for Java: The Complete Reference", or "I am studying Data Science. Suggest books for beginners."',
      ai_mode: "rule-based",
      decision: "GENERAL_HELP",
      suggested_terms: [
        "Effective Java",
        "Java: The Complete Reference",
        "Python Programming",
        "I am studying Data Science. Suggest books for beginners."
      ],
      tool_trace: []
    };
  }
  const searchKey = explicitBookId || cleanQuery;
  const availableOnlyFilter = !explicitBookId && /\bavailable\b/i.test(cleanQuery) && !/\bunavailable\b/i.test(cleanQuery);
  const matches = search_books(searchKey, { availableOnly: availableOnlyFilter });
  toolTrace.push({
    tool: "search_books",
    input: { query: searchKey, availableOnly: availableOnlyFilter },
    summary: `Found ${matches.length} matching book${matches.length === 1 ? "" : "s"}.`
  });
  if (matches.length === 0) {
    const suggested = suggestRelatedTerms(cleanQuery);
    const baseMessage2 = `No matching title or subject was found for "${cleanQuery}" in our catalog. Try searching one of these related terms below.`;
    const polished2 = await maybePolishWithGemini(
      cleanQuery,
      baseMessage2,
      `0 matches found. Suggested terms: ${suggested.join(", ")}`
    );
    return {
      message: polished2.text,
      ai_mode: polished2.mode,
      decision: "NOT_FOUND",
      suggested_terms: suggested,
      tool_trace: toolTrace
    };
  }
  const primaryBook = selectPrimaryBook(cleanQuery, matches);
  const availability = check_availability(primaryBook.book_id);
  libraryStore.withLock(() => {
    libraryStore.addLogUnsafe({
      action: "AVAILABILITY_CHECKED",
      student_id: studentId,
      book_id: primaryBook.book_id,
      details: `Live availability check: ${availability.available_copies}/${availability.total_copies} copies available.`
    });
  }).catch(() => {
  });
  toolTrace.push({
    tool: "check_availability",
    input: { book_id: primaryBook.book_id },
    summary: `${primaryBook.title}: ${availability.available_copies}/${availability.total_copies} available (${availability.status}).`
  });
  const matchedWithAvailability = matches.slice(0, 5).map((book) => ({
    book,
    availability: book.book_id === primaryBook.book_id ? availability : check_availability(book.book_id)
  }));
  if (availability.is_available) {
    let pendingRequest = void 0;
    if (studentId) {
      const hasDuplicate = libraryStore.hasActiveReservation(studentId, primaryBook.book_id);
      if (!hasDuplicate) {
        const created = await create_reservation_request(primaryBook.book_id, studentId, {
          isAlternative: false,
          note: `Requested via assistant query: "${cleanQuery}"`
        });
        pendingRequest = created.request;
        toolTrace.push({
          tool: "create_pending_request",
          input: { book_id: primaryBook.book_id, student_id: studentId },
          summary: `Created pending confirmation ${created.request.request_id}. No copy deducted yet.`
        });
      }
    }
    const moreMatchesText = matches.length > 1 ? ` I also found ${matches.length - 1} other matching title${matches.length - 1 === 1 ? "" : "s"} below.` : "";
    const baseMessage2 = pendingRequest ? `"${primaryBook.title}" by ${primaryBook.author} is currently available (${availability.available_copies} of ${availability.total_copies} copies on ${availability.shelf_location}). Would you like me to reserve this book? Nothing will be reserved until you click Confirm Reservation.${moreMatchesText}` : `"${primaryBook.title}" by ${primaryBook.author} is available (${availability.available_copies} of ${availability.total_copies} copies on ${availability.shelf_location}). Sign in or click Reserve on any title below to review and confirm your reservation.${moreMatchesText}`;
    const polished2 = await maybePolishWithGemini(
      cleanQuery,
      baseMessage2,
      `Primary book: ${primaryBook.title} (${primaryBook.book_id}), ${availability.available_copies}/${availability.total_copies} available, location ${availability.shelf_location}. Pending confirmation created: ${Boolean(pendingRequest)}.`
    );
    return {
      message: polished2.text,
      ai_mode: polished2.mode,
      decision: "FOUND_AVAILABLE",
      requested_book: primaryBook,
      requested_availability: availability,
      matched_books: matchedWithAvailability,
      pending_request: pendingRequest,
      tool_trace: toolTrace
    };
  }
  const alternatives = recommend_similar_books(primaryBook.book_id, 4);
  toolTrace.push({
    tool: "recommend_similar_books",
    input: { book_id: primaryBook.book_id },
    summary: `Found ${alternatives.length} similar available alternative${alternatives.length === 1 ? "" : "s"} (excluded original & unavailable titles).`
  });
  if (alternatives.length === 0) {
    const baseMessage2 = `"${primaryBook.title}" (${primaryBook.book_id}) is currently unavailable (0 of ${availability.total_copies} copies available). I checked the catalog for similar available titles, and there are no suitable available alternatives right now. No reservation has been made.`;
    const polished2 = await maybePolishWithGemini(
      cleanQuery,
      baseMessage2,
      `Book ${primaryBook.title} unavailable (0/${availability.total_copies}). Similar available alternatives: 0.`
    );
    return {
      message: polished2.text,
      ai_mode: polished2.mode,
      decision: "FOUND_UNAVAILABLE_NO_ALTERNATIVES",
      requested_book: primaryBook,
      requested_availability: availability,
      matched_books: matchedWithAvailability,
      alternatives: [],
      tool_trace: toolTrace
    };
  }
  const baseMessage = `"${primaryBook.title}" is currently unavailable (0 of ${availability.total_copies} copies on shelf). I found ${alternatives.length} similar available book${alternatives.length === 1 ? "" : "s"} you might like instead. I have NOT reserved anything automatically\u2014would you like to request one of these alternatives and confirm it?`;
  const polished = await maybePolishWithGemini(
    cleanQuery,
    baseMessage,
    `Requested book "${primaryBook.title}" is unavailable (0/${availability.total_copies}). Available alternatives: ${alternatives.map((a) => `${a.book.title} (${a.availability.available_copies}/${a.availability.total_copies})`).join(", ")}. Student MUST explicitly choose and confirm before reservation.`
  );
  return {
    message: polished.text,
    ai_mode: polished.mode,
    decision: "FOUND_UNAVAILABLE_WITH_ALTERNATIVES",
    requested_book: primaryBook,
    requested_availability: availability,
    matched_books: matchedWithAvailability,
    alternatives,
    tool_trace: toolTrace
  };
}

// src/server/services/authService.ts
import crypto2 from "crypto";
var SESSION_TTL_MS = 24 * 60 * 60 * 1e3;
var sessions = /* @__PURE__ */ new Map();
function authenticateStudent(studentId, password) {
  if (!studentId || !password) return null;
  const record = libraryStore.getStudentById(studentId);
  if (!record) return null;
  const valid = verifyPassword(password, record.password_hash, record.password_salt);
  if (!valid) return null;
  const token = crypto2.randomBytes(32).toString("hex");
  const now = Date.now();
  sessions.set(token, {
    student_id: record.student_id,
    created_at: now,
    expires_at: now + SESSION_TTL_MS
  });
  return {
    token,
    student: toPublicStudent(record)
  };
}
function resolveSession(token) {
  if (!token) return null;
  const entry = sessions.get(token);
  if (!entry) return null;
  if (Date.now() > entry.expires_at) {
    sessions.delete(token);
    return null;
  }
  const student = libraryStore.getPublicStudentById(entry.student_id);
  if (!student) {
    sessions.delete(token);
    return null;
  }
  return student;
}
function revokeSession(token) {
  if (token) {
    sessions.delete(token);
  }
}

// src/server/controllers/libraryController.ts
function handleError(res, err) {
  if (err instanceof LibraryError) {
    res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
      ...err.extra ?? {}
    });
    return;
  }
  console.error("Unhandled API error:", err);
  res.status(500).json({
    error: "An unexpected server error occurred. Please try again.",
    code: "INTERNAL_ERROR"
  });
}
function login(req, res) {
  const studentId = typeof req.body?.student_id === "string" ? req.body.student_id.trim() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!studentId || !password) {
    res.status(400).json({
      error: "Please enter both your Student ID and password.",
      code: "MISSING_CREDENTIALS"
    });
    return;
  }
  const result = authenticateStudent(studentId, password);
  if (!result) {
    res.status(401).json({
      error: "Invalid Student ID or password. Use one of the demo student accounts listed on this page.",
      code: "INVALID_CREDENTIALS"
    });
    return;
  }
  res.status(200).json({
    token: result.token,
    student: result.student
  });
}
function logout(req, res) {
  revokeSession(req.token);
  res.status(200).json({ success: true });
}
function getMe(req, res) {
  res.status(200).json({ student: req.student });
}
function listDemoAccounts(_req, res) {
  res.status(200).json({
    accounts: libraryStore.listDemoStudents(),
    demo_password_hint: "library2026"
  });
}
function getDashboard(req, res) {
  try {
    const books = libraryStore.getAllBooks();
    const totalBooks = books.length;
    const availableTitles = books.filter((b) => b.available_copies > 0).length;
    const totalCopies = books.reduce((sum, b) => sum + b.total_copies, 0);
    const availableCopies = books.reduce((sum, b) => sum + Math.max(0, b.available_copies), 0);
    const categoryMap = /* @__PURE__ */ new Map();
    for (const book of books) {
      const existing = categoryMap.get(book.category) ?? {
        category: book.category,
        total_books: 0,
        available_books: 0
      };
      existing.total_books += 1;
      if (book.available_copies > 0) existing.available_books += 1;
      categoryMap.set(book.category, existing);
    }
    const categories = Array.from(categoryMap.values()).sort((a, b) => b.total_books - a.total_books);
    const recentlyAdded = [...books].sort((a, b) => b.added_date.localeCompare(a.added_date)).slice(0, 6);
    const studentReservations = req.student ? libraryStore.getStudentReservations(req.student.student_id) : [];
    const activeReservationsCount = studentReservations.filter((r) => r.status === "CONFIRMED").length;
    const pendingRequestsCount = req.student ? libraryStore.getStudentPendingRequests(req.student.student_id).length : 0;
    res.status(200).json({
      stats: {
        total_books: totalBooks,
        available_titles: availableTitles,
        total_copies: totalCopies,
        available_copies: availableCopies,
        my_active_reservations: activeReservationsCount,
        pending_confirmations: pendingRequestsCount
      },
      recently_added: recentlyAdded,
      popular_categories: categories,
      ai_mode: process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== "MY_GEMINI_API_KEY" && process.env.GEMINI_API_KEY.trim().length > 10 ? "gemini" : "rule-based"
    });
  } catch (err) {
    handleError(res, err);
  }
}
function getBooks(req, res) {
  try {
    const category = typeof req.query.category === "string" ? req.query.category : void 0;
    const availableOnly = req.query.available === "true";
    const books = search_books("", { category, availableOnly });
    const categories = Array.from(new Set(libraryStore.getAllBooks().map((b) => b.category))).sort();
    res.status(200).json({ books, categories, count: books.length });
  } catch (err) {
    handleError(res, err);
  }
}
function searchBooksHandler(req, res) {
  try {
    const q = typeof req.query.q === "string" ? req.query.q : "";
    const category = typeof req.query.category === "string" ? req.query.category : void 0;
    const availableOnly = req.query.available === "true";
    const books = search_books(q, { category, availableOnly });
    res.status(200).json({ query: q, books, count: books.length });
  } catch (err) {
    handleError(res, err);
  }
}
function getBookById(req, res) {
  try {
    const id = String(req.params.id ?? "");
    const book = libraryStore.getBookById(id);
    if (!book) {
      res.status(404).json({ error: `Book "${id}" was not found.`, code: "BOOK_NOT_FOUND" });
      return;
    }
    const availability = check_availability(book.book_id);
    const similar = recommend_similar_books(book.book_id, 4);
    res.status(200).json({ book, availability, similar });
  } catch (err) {
    handleError(res, err);
  }
}
function getBookAvailability(req, res) {
  try {
    const availability = check_availability(String(req.params.id ?? ""));
    res.status(200).json(availability);
  } catch (err) {
    handleError(res, err);
  }
}
function getSimilarBooks(req, res) {
  try {
    const bookId = String(req.params.id ?? "");
    const alternatives = recommend_similar_books(bookId, 4);
    res.status(200).json({ book_id: bookId.toUpperCase(), alternatives, count: alternatives.length });
  } catch (err) {
    handleError(res, err);
  }
}
async function blockDirectReservation(req, res) {
  const bookId = typeof req.body?.book_id === "string" ? req.body.book_id : void 0;
  await libraryStore.withLock(() => {
    libraryStore.addLogUnsafe({
      action: "DIRECT_RESERVATION_BLOCKED",
      student_id: req.student?.student_id || (typeof req.body?.student_id === "string" ? req.body.student_id : "UNKNOWN"),
      book_id: bookId,
      details: "Blocked direct POST /api/reservations bypass attempt without pending confirmation."
    });
  });
  res.status(403).json({
    error: "Direct reservation is not permitted. Create a pending request via POST /api/reservations/request and confirm it explicitly via POST /api/reservations/:id/confirm.",
    code: "CONFIRMATION_REQUIRED"
  });
}
async function requestReservation(req, res) {
  try {
    const bookId = typeof req.body?.book_id === "string" ? req.body.book_id.trim() : "";
    const requestedStudentId = typeof req.body?.student_id === "string" ? req.body.student_id.trim().toUpperCase() : void 0;
    const originalBookId = typeof req.body?.original_book_id === "string" ? req.body.original_book_id.trim() : void 0;
    const isAlternative = Boolean(req.body?.is_alternative);
    const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 240) : void 0;
    if (!bookId) {
      res.status(400).json({ error: "book_id is required.", code: "MISSING_BOOK_ID" });
      return;
    }
    const activeStudentId = req.student.student_id;
    if (requestedStudentId && requestedStudentId !== activeStudentId) {
      res.status(403).json({
        error: "You can only request reservations for your own signed-in student account.",
        code: "STUDENT_ID_MISMATCH"
      });
      return;
    }
    const result = await create_reservation_request(bookId, activeStudentId, {
      originalBookId,
      isAlternative,
      note
    });
    res.status(201).json({
      message: `Availability verified for "${result.book.title}". Please confirm explicitly to complete your reservation.`,
      pending_request: result.request,
      book: result.book,
      availability: result.availability
    });
  } catch (err) {
    handleError(res, err);
  }
}
async function confirmReservation(req, res) {
  try {
    const requestId = String(req.params.id ?? "").trim();
    if (!requestId) {
      res.status(400).json({ error: "A valid pending request ID is required.", code: "MISSING_REQUEST_ID" });
      return;
    }
    const existing = libraryStore.getReservationRequestById(requestId);
    if (!existing) {
      res.status(404).json({
        error: "Pending reservation request not found. Reservations require an active server-side request.",
        code: "REQUEST_NOT_FOUND"
      });
      return;
    }
    const result = await reserve_book(existing.book_id, req.student.student_id, requestId);
    res.status(200).json({
      message: `Reservation confirmed! Your reservation ID is ${result.reservation.reservation_id}.`,
      reservation: result.reservation,
      availability: result.availability,
      request: result.request
    });
  } catch (err) {
    handleError(res, err);
  }
}
async function rejectReservation(req, res) {
  try {
    const requestId = String(req.params.id ?? "").trim();
    const rejected = await reject_reservation_request(requestId, req.student.student_id);
    const availability = check_availability(rejected.book_id);
    res.status(200).json({
      message: `No problem\u2014"${rejected.book_title}" was not reserved and no copies were deducted.`,
      request: rejected,
      availability
    });
  } catch (err) {
    handleError(res, err);
  }
}
function getStudentReservations(req, res) {
  const paramStudentId = String(req.params.id ?? "").trim().toUpperCase();
  if (!paramStudentId) {
    res.status(400).json({ error: "Student ID is required.", code: "INVALID_STUDENT_ID" });
    return;
  }
  if (req.student.student_id !== paramStudentId) {
    res.status(403).json({
      error: "You can only view reservations belonging to your own student account.",
      code: "FORBIDDEN"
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
    logs
  });
}
async function deleteReservation(req, res) {
  try {
    const reservationId = String(req.params.id ?? "").trim();
    const result = await cancel_reservation(reservationId, req.student.student_id);
    res.status(200).json({
      message: `Reservation ${result.reservation.reservation_id} has been cancelled and the copy returned to the shelf.`,
      reservation: result.reservation,
      availability: result.availability
    });
  } catch (err) {
    handleError(res, err);
  }
}
async function chatWithAgent(req, res) {
  try {
    const query = typeof req.body?.query === "string" ? req.body.query.trim() : "";
    const bookId = typeof req.body?.book_id === "string" ? req.body.book_id.trim() : void 0;
    if (query.length > 500) {
      res.status(400).json({ error: "Please keep your query under 500 characters.", code: "QUERY_TOO_LONG" });
      return;
    }
    const response = await runLibraryAgent(query, req.student?.student_id, bookId);
    res.status(200).json(response);
  } catch (err) {
    handleError(res, err);
  }
}
function runSmartBookFinder(req, res) {
  try {
    const query = typeof req.body?.query === "string" ? req.body.query.trim() : "";
    if (!query) {
      res.status(400).json({
        error: "Describe what you are studying so Smart Book Finder can curate recommendations.",
        code: "MISSING_QUERY"
      });
      return;
    }
    const result = smart_book_finder(query.slice(0, 400));
    res.status(200).json(result);
  } catch (err) {
    handleError(res, err);
  }
}

// src/server/middleware/auth.ts
function extractBearerToken(req) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) return void 0;
  return header.slice(7).trim() || void 0;
}
function optionalAuth(req, _res, next) {
  const token = extractBearerToken(req);
  const student = resolveSession(token);
  if (student) {
    req.student = student;
    req.token = token;
  }
  next();
}
function requireAuth(req, res, next) {
  const token = extractBearerToken(req);
  const student = resolveSession(token);
  if (!student) {
    res.status(401).json({
      error: "Authentication required. Please sign in with your Student ID and password.",
      code: "UNAUTHORIZED"
    });
    return;
  }
  req.student = student;
  req.token = token;
  next();
}

// src/server/routes/api.ts
var apiRouter = Router();
apiRouter.post("/auth/login", login);
apiRouter.post("/auth/logout", optionalAuth, logout);
apiRouter.get("/auth/me", requireAuth, getMe);
apiRouter.get("/auth/demo-accounts", listDemoAccounts);
apiRouter.get("/dashboard", optionalAuth, getDashboard);
apiRouter.get("/books", getBooks);
apiRouter.get("/books/search", searchBooksHandler);
apiRouter.get("/books/:id", getBookById);
apiRouter.get("/books/:id/availability", getBookAvailability);
apiRouter.get("/books/:id/similar", getSimilarBooks);
apiRouter.post("/reservations", optionalAuth, blockDirectReservation);
apiRouter.post("/reservations/request", requireAuth, requestReservation);
apiRouter.post("/reservations/:id/confirm", requireAuth, confirmReservation);
apiRouter.post("/reservations/:id/reject", requireAuth, rejectReservation);
apiRouter.delete("/reservations/:id", requireAuth, deleteReservation);
apiRouter.get("/students/:id/reservations", requireAuth, getStudentReservations);
apiRouter.post("/agent/chat", optionalAuth, chatWithAgent);
apiRouter.post("/smart-finder", runSmartBookFinder);

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path2.dirname(__filename);
async function startServer() {
  const app = express();
  const port = Number(process.env.PORT || 3e3);
  const isProd = process.env.NODE_ENV === "production";
  app.use(express.json({ limit: "1mb" }));
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "bookmate-ai" });
  });
  app.use("/api", apiRouter);
  app.use("/api/*", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found.", code: "NOT_FOUND" });
  });
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path2.resolve(__dirname, fs2.existsSync(path2.resolve(__dirname, "dist")) ? "dist" : "../dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path2.join(distDir, "index.html"));
    });
  }
  app.listen(port, "0.0.0.0", () => {
    console.log(`BookMate AI server listening on http://localhost:${port}`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start BookMate AI server:", err);
  process.exit(1);
});
