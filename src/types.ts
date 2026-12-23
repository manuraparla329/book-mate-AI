export type {
  AgentResponse,
  AgentToolTrace,
  AvailabilityResult,
  AvailabilityStatus,
  Book,
  BookLevel,
  PublicStudent,
  Reservation,
  ReservationLogEntry,
  ReservationRequest,
  ReservationRequestStatus,
  ReservationStatus,
  SimilarBookRecommendation,
  SmartFinderRecommendation,
  SmartFinderResult,
} from './server/types.ts';

export interface DashboardData {
  stats: {
    total_books: number;
    available_titles: number;
    total_copies: number;
    available_copies: number;
    my_active_reservations: number;
    pending_confirmations: number;
  };
  recently_added: import('./server/types.ts').Book[];
  popular_categories: Array<{
    category: string;
    total_books: number;
    available_books: number;
  }>;
  ai_mode: 'gemini' | 'rule-based';
}

export type AppView =
  | 'dashboard'
  | 'search'
  | 'assistant'
  | 'smart-finder'
  | 'reservations';
