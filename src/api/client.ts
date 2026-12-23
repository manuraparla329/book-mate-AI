import type {
  AgentResponse,
  AvailabilityResult,
  Book,
  DashboardData,
  PublicStudent,
  Reservation,
  ReservationLogEntry,
  ReservationRequest,
  SimilarBookRecommendation,
  SmartFinderResult,
} from '../types.ts';

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly data: Record<string, unknown>;

  constructor(message: string, status: number, code: string, data: Record<string, unknown> = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

async function requestJson<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) ?? {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  let payload: Record<string, unknown> = {};
  try {
    payload = (await response.json()) as Record<string, unknown>;
  } catch {
    payload = {};
  }

  if (!response.ok) {
    throw new ApiError(
      typeof payload.error === 'string' ? payload.error : 'Request failed. Please try again.',
      response.status,
      typeof payload.code === 'string' ? payload.code : 'REQUEST_FAILED',
      payload,
    );
  }

  return payload as T;
}

export const api = {
  async listDemoAccounts(): Promise<{accounts: PublicStudent[]; demo_password_hint: string}> {
    return requestJson('/api/auth/demo-accounts');
  },

  async login(
    student_id: string,
    password: string,
  ): Promise<{token: string; student: PublicStudent}> {
    return requestJson('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({student_id, password}),
    });
  },

  async logout(token: string | null): Promise<void> {
    if (!token) return;
    await requestJson('/api/auth/logout', {method: 'POST'}, token).catch(() => {});
  },

  async getDashboard(token: string | null): Promise<DashboardData> {
    return requestJson('/api/dashboard', {}, token);
  },

  async getBooks(params?: {category?: string; available?: boolean}): Promise<{
    books: Book[];
    categories: string[];
    count: number;
  }> {
    const qs = new URLSearchParams();
    if (params?.category && params.category !== 'All') qs.set('category', params.category);
    if (params?.available) qs.set('available', 'true');
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestJson(`/api/books${suffix}`);
  },

  async searchBooks(
    q: string,
    params?: {category?: string; available?: boolean},
  ): Promise<{query: string; books: Book[]; count: number}> {
    const qs = new URLSearchParams();
    qs.set('q', q);
    if (params?.category && params.category !== 'All') qs.set('category', params.category);
    if (params?.available) qs.set('available', 'true');
    return requestJson(`/api/books/search?${qs.toString()}`);
  },

  async getBookById(id: string): Promise<{
    book: Book;
    availability: AvailabilityResult;
    similar: SimilarBookRecommendation[];
  }> {
    return requestJson(`/api/books/${encodeURIComponent(id)}`);
  },

  async getBookAvailability(id: string): Promise<AvailabilityResult> {
    return requestJson(`/api/books/${encodeURIComponent(id)}/availability`);
  },

  async requestReservation(
    token: string,
    payload: {book_id: string; original_book_id?: string; is_alternative?: boolean; note?: string},
  ): Promise<{
    message: string;
    pending_request: ReservationRequest;
    book: Book;
    availability: AvailabilityResult;
  }> {
    return requestJson(
      '/api/reservations/request',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token,
    );
  },

  async confirmReservation(
    token: string,
    requestId: string,
  ): Promise<{
    message: string;
    reservation: Reservation;
    availability: AvailabilityResult;
    request: ReservationRequest;
  }> {
    return requestJson(
      `/api/reservations/${encodeURIComponent(requestId)}/confirm`,
      {method: 'POST'},
      token,
    );
  },

  async rejectReservation(
    token: string,
    requestId: string,
  ): Promise<{
    message: string;
    request: ReservationRequest;
    availability: AvailabilityResult;
  }> {
    return requestJson(
      `/api/reservations/${encodeURIComponent(requestId)}/reject`,
      {method: 'POST'},
      token,
    );
  },

  async getStudentReservations(
    token: string,
    studentId: string,
  ): Promise<{
    student_id: string;
    reservations: Reservation[];
    pending_requests: ReservationRequest[];
    logs: ReservationLogEntry[];
  }> {
    return requestJson(
      `/api/students/${encodeURIComponent(studentId)}/reservations`,
      {},
      token,
    );
  },

  async cancelReservation(
    token: string,
    reservationId: string,
  ): Promise<{
    message: string;
    reservation: Reservation;
    availability: AvailabilityResult;
  }> {
    return requestJson(
      `/api/reservations/${encodeURIComponent(reservationId)}`,
      {method: 'DELETE'},
      token,
    );
  },

  async chatWithAgent(
    token: string | null,
    payload: {query: string; book_id?: string},
  ): Promise<AgentResponse> {
    return requestJson(
      '/api/agent/chat',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token,
    );
  },

  async runSmartBookFinder(query: string): Promise<SmartFinderResult> {
    return requestJson('/api/smart-finder', {
      method: 'POST',
      body: JSON.stringify({query}),
    });
  },
};
