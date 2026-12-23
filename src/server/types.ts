export type BookLevel = 'beginner' | 'intermediate' | 'advanced';

export type AvailabilityStatus = 'available' | 'limited' | 'unavailable';

export interface Book {
  book_id: string;
  title: string;
  author: string;
  category: string;
  isbn: string;
  description: string;
  total_copies: number;
  available_copies: number;
  keywords: string[];
  cover_image: string;
  added_date: string;
  shelf_location: string;
  edition: string;
  level: BookLevel;
  pages: number;
  accent_tone: 'forest' | 'sage' | 'charcoal' | 'stone' | 'pine';
}

export interface StudentRecord {
  student_id: string;
  full_name: string;
  email: string;
  department: string;
  year: string;
  demo_password: string;
}

export interface StoredStudent extends Omit<StudentRecord, 'demo_password'> {
  password_hash: string;
  password_salt: string;
}

export interface PublicStudent {
  student_id: string;
  full_name: string;
  email: string;
  department: string;
  year: string;
}

export type ReservationRequestStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'REJECTED'
  | 'EXPIRED'
  | 'FAILED_UNAVAILABLE';

export interface ReservationRequest {
  request_id: string;
  student_id: string;
  book_id: string;
  book_title: string;
  requested_for_original_book_id?: string;
  is_alternative: boolean;
  status: ReservationRequestStatus;
  created_at: string;
  expires_at: string;
  resolved_at?: string;
  reservation_id?: string;
  note?: string;
}

export type ReservationStatus = 'CONFIRMED' | 'CANCELLED';

export interface Reservation {
  reservation_id: string;
  request_id: string;
  student_id: string;
  book_id: string;
  book_title: string;
  book_author: string;
  book_category: string;
  book_isbn: string;
  cover_image: string;
  shelf_location: string;
  status: ReservationStatus;
  reserved_at: string;
  due_date: string;
  cancelled_at?: string;
}

export interface ReservationLogEntry {
  log_id: string;
  timestamp: string;
  action:
    | 'REQUEST_CREATED'
    | 'REQUEST_REJECTED'
    | 'REQUEST_FAILED_UNAVAILABLE'
    | 'RESERVATION_CONFIRMED'
    | 'RESERVATION_CANCELLED'
    | 'DIRECT_RESERVATION_BLOCKED'
    | 'INVALID_STUDENT_REJECTED'
    | 'AVAILABILITY_CHECKED'
    | 'SIMILAR_BOOKS_RECOMMENDED';
  student_id?: string;
  book_id?: string;
  request_id?: string;
  reservation_id?: string;
  details: string;
}

export interface AvailabilityResult {
  book_id: string;
  title: string;
  total_copies: number;
  available_copies: number;
  is_available: boolean;
  status: AvailabilityStatus;
  shelf_location: string;
  checked_at: string;
}

export interface SimilarBookRecommendation {
  book: Book;
  availability: AvailabilityResult;
  match_score: number;
  match_reasons: string[];
}

export interface SmartFinderRecommendation {
  book: Book;
  availability: AvailabilityResult;
  role_label: string;
  why_recommended: string;
}

export interface SmartFinderResult {
  query: string;
  detected_topic: string;
  detected_level: BookLevel | 'all';
  summary: string;
  recommendations: SmartFinderRecommendation[];
  unavailable_matches: Array<{
    book: Book;
    availability: AvailabilityResult;
  }>;
  ai_mode: 'gemini' | 'rule-based';
}

export interface AgentToolTrace {
  tool:
    | 'search_books'
    | 'check_availability'
    | 'recommend_similar_books'
    | 'smart_book_finder'
    | 'create_pending_request';
  input: Record<string, unknown>;
  summary: string;
}

export interface AgentResponse {
  message: string;
  ai_mode: 'gemini' | 'rule-based';
  decision:
    | 'FOUND_AVAILABLE'
    | 'FOUND_UNAVAILABLE_WITH_ALTERNATIVES'
    | 'FOUND_UNAVAILABLE_NO_ALTERNATIVES'
    | 'NOT_FOUND'
    | 'SMART_FINDER'
    | 'RESERVATION_EXPLAINED'
    | 'GENERAL_HELP';
  requested_book?: Book;
  requested_availability?: AvailabilityResult;
  matched_books?: Array<{
    book: Book;
    availability: AvailabilityResult;
  }>;
  alternatives?: SimilarBookRecommendation[];
  pending_request?: ReservationRequest;
  suggested_terms?: string[];
  smart_finder?: SmartFinderResult;
  tool_trace: AgentToolTrace[];
}

export interface RuntimeDatabase {
  books: Book[];
  reservation_requests: ReservationRequest[];
  reservations: Reservation[];
  reservation_logs: ReservationLogEntry[];
}
