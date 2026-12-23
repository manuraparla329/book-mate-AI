import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  Book,
  PublicStudent,
  Reservation,
  ReservationLogEntry,
  ReservationRequest,
  RuntimeDatabase,
  StoredStudent,
  StudentRecord,
} from '../types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'src', 'server', 'data');
const BOOKS_SEED_PATH = path.join(DATA_DIR, 'books.json');
const STUDENTS_SEED_PATH = path.join(DATA_DIR, 'students.json');
const RUNTIME_DB_PATH = path.join(DATA_DIR, 'db-runtime.json');

function hashPassword(password: string, salt?: string): {hash: string; salt: string} {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return {hash: derived, salt: actualSalt};
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(hash, 'hex');
  if (derived.length !== stored.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, stored);
}

export function toPublicStudent(student: StoredStudent): PublicStudent {
  return {
    student_id: student.student_id,
    full_name: student.full_name,
    email: student.email,
    department: student.department,
    year: student.year,
  };
}

/**
 * MongoDB-ready Repository / Store.
 * Currently persists to JSON files with an in-process serialized lock to guarantee
 * atomic inventory updates (available_copies can never drop below zero).
 * To migrate to MongoDB, replace these methods with Mongoose/MongoClient calls
 * using transactions / findOneAndUpdate({ book_id, available_copies: { $gt: 0 } }).
 */
class LibraryStore {
  private books: Book[] = [];
  private students: Map<string, StoredStudent> = new Map();
  private reservationRequests: ReservationRequest[] = [];
  private reservations: Reservation[] = [];
  private reservationLogs: ReservationLogEntry[] = [];
  private lockQueue: Promise<unknown> = Promise.resolve();
  private persistEnabled = true;

  constructor() {
    this.loadSeedStudents();
    this.loadRuntimeOrSeed();
  }

  private loadSeedBooks(): Book[] {
    const raw = fs.readFileSync(BOOKS_SEED_PATH, 'utf-8');
    return JSON.parse(raw) as Book[];
  }

  private loadSeedStudents(): void {
    const raw = fs.readFileSync(STUDENTS_SEED_PATH, 'utf-8');
    const records = JSON.parse(raw) as StudentRecord[];
    this.students.clear();
    for (const rec of records) {
      const {hash, salt} = hashPassword(rec.demo_password);
      this.students.set(rec.student_id.toUpperCase(), {
        student_id: rec.student_id.toUpperCase(),
        full_name: rec.full_name,
        email: rec.email,
        department: rec.department,
        year: rec.year,
        password_hash: hash,
        password_salt: salt,
      });
    }
  }

  private loadRuntimeOrSeed(): void {
    if (this.persistEnabled && fs.existsSync(RUNTIME_DB_PATH)) {
      try {
        const raw = fs.readFileSync(RUNTIME_DB_PATH, 'utf-8');
        const parsed = JSON.parse(raw) as RuntimeDatabase;
        if (Array.isArray(parsed.books) && parsed.books.length > 0) {
          this.books = parsed.books;
          this.reservationRequests = parsed.reservation_requests ?? [];
          this.reservations = parsed.reservations ?? [];
          this.reservationLogs = parsed.reservation_logs ?? [];
          return;
        }
      } catch {
        // Fall through to seed reset if runtime file is corrupt
      }
    }
    this.seedInitialState();
  }

  private seedInitialState(): void {
    this.books = this.loadSeedBooks().map((book) => ({...book, keywords: [...book.keywords]}));
    this.reservationRequests = [];
    this.reservations = [
      {
        reservation_id: 'RES-2026-0001',
        request_id: 'REQ-SEED-0001',
        student_id: 'STU1001',
        book_id: 'BK-002',
        book_title: 'Core Java Volume I: Fundamentals',
        book_author: 'Cay S. Horstmann',
        book_category: 'Java Programming',
        book_isbn: '978-0-13-767362-9',
        cover_image: '/src/assets/images/cover_java_prog_1798017520943.jpg',
        shelf_location: 'Floor 2 · Stack A-15',
        status: 'CONFIRMED',
        reserved_at: '2026-12-20T09:30:00.000Z',
        due_date: '2027-01-03T23:59:59.000Z',
      },
      {
        reservation_id: 'RES-2026-0002',
        request_id: 'REQ-SEED-0002',
        student_id: 'STU1001',
        book_id: 'BK-010',
        book_title: 'Python for Data Analysis',
        book_author: 'Wes McKinney',
        book_category: 'Data Science',
        book_isbn: '978-1-09-810403-0',
        cover_image: '/src/assets/images/cover_python_data_1798017524531.jpg',
        shelf_location: 'Floor 3 · Stack D-05',
        status: 'CANCELLED',
        reserved_at: '2026-12-08T14:10:00.000Z',
        due_date: '2026-12-22T23:59:59.000Z',
        cancelled_at: '2026-12-11T16:45:00.000Z',
      },
    ];
    this.reservationLogs = [
      {
        log_id: 'LOG-0001',
        timestamp: '2026-12-20T09:30:00.000Z',
        action: 'RESERVATION_CONFIRMED',
        student_id: 'STU1001',
        book_id: 'BK-002',
        request_id: 'REQ-SEED-0001',
        reservation_id: 'RES-2026-0001',
        details: 'Confirmed reservation for Core Java Volume I: Fundamentals.',
      },
      {
        log_id: 'LOG-0002',
        timestamp: '2026-12-11T16:45:00.000Z',
        action: 'RESERVATION_CANCELLED',
        student_id: 'STU1001',
        book_id: 'BK-010',
        reservation_id: 'RES-2026-0002',
        details: 'Reservation cancelled by student; copy returned to catalog.',
      },
    ];
    this.persist();
  }

  private persist(): void {
    if (!this.persistEnabled) return;
    const payload: RuntimeDatabase = {
      books: this.books,
      reservation_requests: this.reservationRequests,
      reservations: this.reservations,
      reservation_logs: this.reservationLogs,
    };
    const tempPath = `${RUNTIME_DB_PATH}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(payload, null, 2), 'utf-8');
    fs.renameSync(tempPath, RUNTIME_DB_PATH);
  }

  public async withLock<T>(operation: () => T | Promise<T>): Promise<T> {
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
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

  public resetForTests(): void {
    this.persistEnabled = false;
    this.seedInitialState();
    // Clear seed reservations for clean deterministic test assertions
    this.reservations = [];
    this.reservationRequests = [];
    this.reservationLogs = [];
  }

  public getAllBooks(): Book[] {
    return this.books.map((b) => ({...b, keywords: [...b.keywords]}));
  }

  public getBookById(bookId: string): Book | undefined {
    const normalized = bookId.trim().toUpperCase();
    const book = this.books.find((b) => b.book_id.toUpperCase() === normalized);
    return book ? {...book, keywords: [...book.keywords]} : undefined;
  }

  public updateBookCopiesUnsafe(bookId: string, newAvailableCopies: number): Book | undefined {
    const normalized = bookId.trim().toUpperCase();
    const book = this.books.find((b) => b.book_id.toUpperCase() === normalized);
    if (!book) return undefined;
    const clamped = Math.max(0, Math.min(book.total_copies, Math.floor(newAvailableCopies)));
    book.available_copies = clamped;
    this.persist();
    return {...book, keywords: [...book.keywords]};
  }

  public getStudentById(studentId: string): StoredStudent | undefined {
    return this.students.get(studentId.trim().toUpperCase());
  }

  public getPublicStudentById(studentId: string): PublicStudent | undefined {
    const student = this.getStudentById(studentId);
    return student ? toPublicStudent(student) : undefined;
  }

  public listDemoStudents(): PublicStudent[] {
    return Array.from(this.students.values()).map(toPublicStudent);
  }

  public addReservationRequestUnsafe(request: ReservationRequest): void {
    this.reservationRequests.unshift(request);
    this.persist();
  }

  public getReservationRequestById(requestId: string): ReservationRequest | undefined {
    const normalized = requestId.trim().toUpperCase();
    const found = this.reservationRequests.find((r) => r.request_id.toUpperCase() === normalized);
    return found ? {...found} : undefined;
  }

  public updateReservationRequestUnsafe(request: ReservationRequest): void {
    const idx = this.reservationRequests.findIndex((r) => r.request_id === request.request_id);
    if (idx !== -1) {
      this.reservationRequests[idx] = {...request};
      this.persist();
    }
  }

  public getStudentPendingRequests(studentId: string): ReservationRequest[] {
    const normalized = studentId.trim().toUpperCase();
    const now = Date.now();
    return this.reservationRequests
      .filter((r) => r.student_id === normalized && r.status === 'PENDING' && Date.parse(r.expires_at) > now)
      .map((r) => ({...r}));
  }

  public addReservationUnsafe(reservation: Reservation): void {
    this.reservations.unshift(reservation);
    this.persist();
  }

  public getReservationById(reservationId: string): Reservation | undefined {
    const normalized = reservationId.trim().toUpperCase();
    const found = this.reservations.find((r) => r.reservation_id.toUpperCase() === normalized);
    return found ? {...found} : undefined;
  }

  public getStudentReservations(studentId: string): Reservation[] {
    const normalized = studentId.trim().toUpperCase();
    return this.reservations.filter((r) => r.student_id === normalized).map((r) => ({...r}));
  }

  public hasActiveReservation(studentId: string, bookId: string): boolean {
    const sid = studentId.trim().toUpperCase();
    const bid = bookId.trim().toUpperCase();
    return this.reservations.some(
      (r) => r.student_id === sid && r.book_id === bid && r.status === 'CONFIRMED',
    );
  }

  public updateReservationUnsafe(reservation: Reservation): void {
    const idx = this.reservations.findIndex((r) => r.reservation_id === reservation.reservation_id);
    if (idx !== -1) {
      this.reservations[idx] = {...reservation};
      this.persist();
    }
  }

  public addLogUnsafe(
    entry: Omit<ReservationLogEntry, 'log_id' | 'timestamp'>,
  ): ReservationLogEntry {
    const log: ReservationLogEntry = {
      log_id: `LOG-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };
    this.reservationLogs.unshift(log);
    if (this.reservationLogs.length > 500) {
      this.reservationLogs = this.reservationLogs.slice(0, 500);
    }
    this.persist();
    return log;
  }

  public getLogs(studentId?: string): ReservationLogEntry[] {
    if (!studentId) {
      return this.reservationLogs.map((l) => ({...l}));
    }
    const sid = studentId.trim().toUpperCase();
    return this.reservationLogs.filter((l) => l.student_id === sid).map((l) => ({...l}));
  }

  public generateUniqueId(prefix: string): string {
    const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, '');
    const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
    return `${prefix}-${stamp}-${suffix}`;
  }
}

export const libraryStore = new LibraryStore();
