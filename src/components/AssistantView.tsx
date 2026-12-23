import {FormEvent, useEffect, useRef, useState} from 'react';
import {CheckCircle2, ChevronDown, ChevronUp, Send} from 'lucide-react';
import {api, ApiError} from '../api/client.ts';
import type {AgentResponse, Book, Reservation, ReservationRequest} from '../types.ts';
import {AvailabilityText, BookCover} from './BookCover.tsx';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  agentData?: AgentResponse;
  requestStatus?: Record<
    string,
    {status: 'CONFIRMED' | 'REJECTED' | 'ERROR'; text: string; reservation?: Reservation}
  >;
}

interface AssistantViewProps {
  token: string;
  initialPrompt: string | null;
  onInitialPromptConsumed: () => void;
  onSelectBook: (book: Book) => void;
  onRequestReserve: (book: Book, options?: {originalBookId?: string; isAlternative?: boolean}) => void;
  onInventoryChanged: () => void;
}

const SAMPLE_PROMPTS = [
  'Find Java programming books.',
  'Java: The Complete Reference',
  'Show available Python books.',
  'Find books related to Data Science.',
  'Post-Quantum Lattice Cryptography Archive',
  'I am studying Data Science. Suggest books for beginners.',
];

export function AssistantView({
  token,
  initialPrompt,
  onInitialPromptConsumed,
  onSelectBook,
  onRequestReserve,
  onInventoryChanged,
}: AssistantViewProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Hello! Ask me to search for a book, check live availability, find available alternatives when a title is checked out, or suggest beginner books for a subject. I will always ask for your explicit confirmation before reserving any copy.',
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [expandedTraceId, setExpandedTraceId] = useState<string | null>(null);
  const [busyRequestId, setBusyRequestId] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({behavior: 'smooth'});
  }, [messages, sending]);

  useEffect(() => {
    if (initialPrompt) {
      const prompt = initialPrompt;
      onInitialPromptConsumed();
      void sendQuery(prompt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt]);

  async function sendQuery(rawQuery: string) {
    const query = rawQuery.trim();
    if (!query || sending) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: query,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setSending(true);

    try {
      const res = await api.chatWithAgent(token, {query});
      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
        role: 'assistant',
        text: res.message,
        agentData: res,
        requestStatus: {},
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          text:
            err instanceof ApiError
              ? err.message
              : 'Sorry, I could not reach the library assistant right now. Please try again.',
        },
      ]);
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendQuery(input);
  }

  async function handleConfirmPending(msgId: string, req: ReservationRequest) {
    setBusyRequestId(req.request_id);
    try {
      const res = await api.confirmReservation(token, req.request_id);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                requestStatus: {
                  ...m.requestStatus,
                  [req.request_id]: {
                    status: 'CONFIRMED',
                    text: `Confirmed! Reservation ID: ${res.reservation.reservation_id}. Copies remaining: ${res.availability.available_copies}/${res.availability.total_copies}.`,
                    reservation: res.reservation,
                  },
                },
              }
            : m,
        ),
      );
      onInventoryChanged();
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                requestStatus: {
                  ...m.requestStatus,
                  [req.request_id]: {
                    status: 'ERROR',
                    text:
                      err instanceof ApiError
                        ? err.message
                        : 'Could not confirm this reservation.',
                  },
                },
              }
            : m,
        ),
      );
    } finally {
      setBusyRequestId(null);
    }
  }

  async function handleRejectPending(msgId: string, req: ReservationRequest) {
    setBusyRequestId(req.request_id);
    try {
      const res = await api.rejectReservation(token, req.request_id);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                requestStatus: {
                  ...m.requestStatus,
                  [req.request_id]: {
                    status: 'REJECTED',
                    text: res.message,
                  },
                },
              }
            : m,
        ),
      );
      onInventoryChanged();
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                requestStatus: {
                  ...m.requestStatus,
                  [req.request_id]: {
                    status: 'ERROR',
                    text: err instanceof ApiError ? err.message : 'Unable to decline request.',
                  },
                },
              }
            : m,
        ),
      );
    } finally {
      setBusyRequestId(null);
    }
  }

  return (
    <div className="flex flex-col h-[calc(100vh-140px)] min-h-[600px] max-h-[920px]">
      <div className="pb-4 border-b border-[#E2E7E1] shrink-0">
        <h1 className="font-display text-3xl font-semibold text-[#1D2420] tracking-tight">
          AI Library Assistant
        </h1>
        <p className="mt-1 text-sm text-[#526058]">
          Natural-language search with live availability checks, alternative suggestions, and
          confirmation-enforced reservations.
        </p>
      </div>

      {/* Prompt starters */}
      <div className="py-3 flex gap-2 overflow-x-auto shrink-0 border-b border-[#E7ECE6]">
        {SAMPLE_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            disabled={sending}
            onClick={() => void sendQuery(prompt)}
            className="rounded-lg bg-white border border-[#D4DDD5] px-3 py-1.5 text-xs font-medium text-[#1D2420] hover:bg-[#EDF4EE] hover:border-[#174D3B]/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Message thread */}
      <div className="flex-1 overflow-y-auto py-6 space-y-6 pr-1">
        {messages.map((msg) => {
          const data = msg.agentData;
          const pendingReq = data?.pending_request;
          const reqState = pendingReq ? msg.requestStatus?.[pendingReq.request_id] : undefined;

          return (
            <div
              key={msg.id}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`w-full ${
                  msg.role === 'user'
                    ? 'max-w-lg rounded-2xl bg-[#174D3B] px-5 py-3.5 text-sm text-white'
                    : 'max-w-3xl space-y-4'
                }`}
              >
                {msg.role === 'user' ? (
                  <p className="leading-relaxed">{msg.text}</p>
                ) : (
                  <div className="rounded-2xl bg-white border border-[#E2E7E1] p-5 space-y-4">
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-xs font-semibold text-[#174D3B]">BookMate AI</span>
                      {data && (
                        <span className="text-[11px] text-[#6B7971]">
                          {data.ai_mode === 'gemini' ? 'Gemini-enhanced' : 'Rule-based agent'}
                        </span>
                      )}
                    </div>

                    <p className="text-sm leading-relaxed text-[#26302B]">{msg.text}</p>

                    {/* Pending Explicit Confirmation Block */}
                    {pendingReq && data?.requested_book && data.requested_availability && (
                      <div className="rounded-xl bg-[#EDF4EE] border border-[#CFE0D1] p-4 space-y-3">
                        <div className="flex gap-3 items-start">
                          <BookCover book={data.requested_book} size="sm" />
                          <div className="min-w-0 flex-1">
                            <div className="font-mono text-[11px] text-[#4B6156]">
                              {data.requested_book.book_id} · Pending {pendingReq.request_id}
                            </div>
                            <button
                              type="button"
                              onClick={() => onSelectBook(data.requested_book!)}
                              className="text-left font-display text-base font-semibold text-[#1D2420] hover:text-[#174D3B] cursor-pointer"
                            >
                              {data.requested_book.title}
                            </button>
                            <div className="text-xs text-[#526058]">
                              {data.requested_book.author} · {data.requested_availability.shelf_location}
                            </div>
                            <div className="mt-1">
                              <AvailabilityText
                                availableCopies={data.requested_availability.available_copies}
                                totalCopies={data.requested_availability.total_copies}
                              />
                            </div>
                          </div>
                        </div>

                        {reqState ? (
                          <div
                            className={`rounded-lg px-3.5 py-2.5 text-xs font-medium flex items-center gap-2 ${
                              reqState.status === 'CONFIRMED'
                                ? 'bg-white text-[#174D3B] border border-[#C9DEC9]'
                                : reqState.status === 'ERROR'
                                  ? 'bg-[#FDF1F0] text-[#9A342D] border border-[#EBCBC8]'
                                  : 'bg-white text-[#526058] border border-[#E2E7E1]'
                            }`}
                          >
                            {reqState.status === 'CONFIRMED' && (
                              <CheckCircle2 className="h-4 w-4 shrink-0" />
                            )}
                            <span>{reqState.text}</span>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center gap-2.5 pt-1">
                            <button
                              type="button"
                              disabled={busyRequestId === pendingReq.request_id}
                              onClick={() => void handleConfirmPending(msg.id, pendingReq)}
                              className="rounded-lg bg-[#174D3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#113B2D] disabled:opacity-50 cursor-pointer"
                            >
                              {busyRequestId === pendingReq.request_id
                                ? 'Confirming...'
                                : 'Confirm Reservation'}
                            </button>
                            <button
                              type="button"
                              disabled={busyRequestId === pendingReq.request_id}
                              onClick={() => void handleRejectPending(msg.id, pendingReq)}
                              className="rounded-lg bg-white border border-[#C8D6CA] px-4 py-2 text-xs font-medium text-[#1D2420] hover:bg-[#F7F8F5] disabled:opacity-50 cursor-pointer"
                            >
                              Decline
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Unavailable notice + Similar Available Alternatives */}
                    {data?.decision === 'FOUND_UNAVAILABLE_WITH_ALTERNATIVES' &&
                      data.alternatives && (
                        <div className="space-y-3 pt-1">
                          {data.requested_book && (
                            <div className="rounded-lg bg-[#FAF2F1] border border-[#EBD5D2] px-4 py-2.5 text-xs text-[#7D302A]">
                              Requested: <span className="font-semibold">{data.requested_book.title}</span>{' '}
                              ({data.requested_book.book_id}) — 0 of {data.requested_availability?.total_copies}{' '}
                              copies available.
                            </div>
                          )}
                          <div className="text-xs font-semibold text-[#1D2420]">
                            Similar Available Books (choose one to request confirmation)
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {data.alternatives.map((alt) => (
                              <div
                                key={alt.book.book_id}
                                className="flex gap-3 rounded-xl border border-[#E2E7E1] bg-[#FBFDFB] p-3"
                              >
                                <button
                                  type="button"
                                  onClick={() => onSelectBook(alt.book)}
                                  className="shrink-0 cursor-pointer"
                                >
                                  <BookCover book={alt.book} size="sm" />
                                </button>
                                <div className="min-w-0 flex-1 flex flex-col justify-between">
                                  <div>
                                    <button
                                      type="button"
                                      onClick={() => onSelectBook(alt.book)}
                                      className="text-left text-sm font-semibold text-[#1D2420] hover:text-[#174D3B] line-clamp-1 cursor-pointer"
                                    >
                                      {alt.book.title}
                                    </button>
                                    <div className="text-[11px] text-[#526058] truncate">
                                      {alt.book.author}
                                    </div>
                                    <div className="mt-1">
                                      <AvailabilityText
                                        availableCopies={alt.availability.available_copies}
                                        totalCopies={alt.availability.total_copies}
                                      />
                                    </div>
                                    {alt.match_reasons[0] && (
                                      <div className="mt-1 text-[11px] text-[#6B7971] truncate">
                                        {alt.match_reasons[0]}
                                      </div>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onRequestReserve(alt.book, {
                                        originalBookId: data.requested_book?.book_id,
                                        isAlternative: true,
                                      })
                                    }
                                    className="mt-2 self-start text-xs font-semibold text-[#174D3B] hover:underline cursor-pointer"
                                  >
                                    Request This Alternative
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                    {/* Smart Finder inline cards */}
                    {data?.smart_finder && data.smart_finder.recommendations.length > 0 && (
                      <div className="space-y-3 pt-1">
                        <div className="text-xs font-semibold text-[#174D3B]">
                          Smart Book Finder · {data.smart_finder.detected_topic}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {data.smart_finder.recommendations.map((rec) => (
                            <div
                              key={rec.book.book_id}
                              className="flex gap-3 rounded-xl border border-[#E2E7E1] bg-[#FBFDFB] p-3"
                            >
                              <BookCover book={rec.book} size="sm" />
                              <div className="min-w-0 flex-1 flex flex-col justify-between">
                                <div>
                                  <div className="text-[11px] font-medium text-[#B5944D]">
                                    {rec.role_label}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => onSelectBook(rec.book)}
                                    className="text-left text-sm font-semibold text-[#1D2420] hover:text-[#174D3B] line-clamp-1 cursor-pointer"
                                  >
                                    {rec.book.title}
                                  </button>
                                  <div className="mt-0.5">
                                    <AvailabilityText
                                      availableCopies={rec.availability.available_copies}
                                      totalCopies={rec.availability.total_copies}
                                    />
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => onRequestReserve(rec.book)}
                                  className="mt-2 self-start text-xs font-semibold text-[#174D3B] hover:underline cursor-pointer"
                                >
                                  Select & Reserve
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Additional matches for available search */}
                    {data?.decision === 'FOUND_AVAILABLE' &&
                      data.matched_books &&
                      data.matched_books.length > 1 && (
                        <div className="space-y-2 pt-1">
                          <div className="text-xs font-semibold text-[#526058]">
                            Other matching titles
                          </div>
                          <div className="divide-y divide-[#ECEFE9] rounded-xl border border-[#E2E7E1] bg-[#FBFDFB]">
                            {data.matched_books.slice(1).map(({book, availability}) => (
                              <div
                                key={book.book_id}
                                className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                              >
                                <div className="min-w-0">
                                  <button
                                    type="button"
                                    onClick={() => onSelectBook(book)}
                                    className="text-left text-sm font-medium text-[#1D2420] hover:text-[#174D3B] truncate block cursor-pointer"
                                  >
                                    {book.title}
                                  </button>
                                  <div className="text-xs text-[#6B7971] truncate">
                                    {book.author} · {book.book_id}
                                  </div>
                                </div>
                                <div className="flex items-center gap-3 shrink-0">
                                  <AvailabilityText
                                    availableCopies={availability.available_copies}
                                    totalCopies={availability.total_copies}
                                    compact
                                  />
                                  {availability.is_available && (
                                    <button
                                      type="button"
                                      onClick={() => onRequestReserve(book)}
                                      className="text-xs font-semibold text-[#174D3B] hover:underline cursor-pointer"
                                    >
                                      Reserve
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                    {/* Suggested terms when not found */}
                    {data?.suggested_terms && data.suggested_terms.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {data.suggested_terms.map((term) => (
                          <button
                            key={term}
                            type="button"
                            onClick={() => void sendQuery(term)}
                            className="rounded-lg bg-[#EDF4EE] px-3 py-1.5 text-xs font-medium text-[#174D3B] hover:bg-[#DCEBDD] cursor-pointer"
                          >
                            {term}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Collapsible tool execution trace */}
                    {data && data.tool_trace.length > 0 && (
                      <div className="pt-2 border-t border-[#F0F3EF]">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedTraceId((prev) => (prev === msg.id ? null : msg.id))
                          }
                          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#6B7971] hover:text-[#174D3B] cursor-pointer"
                        >
                          <span>
                            Agent steps ({data.tool_trace.length})
                          </span>
                          {expandedTraceId === msg.id ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                        </button>
                        {expandedTraceId === msg.id && (
                          <ol className="mt-2 space-y-1.5 text-[11px] text-[#526058]">
                            {data.tool_trace.map((step, i) => (
                              <li key={i} className="flex flex-wrap gap-x-2">
                                <span className="font-mono text-[#174D3B]">{step.tool}</span>
                                <span aria-hidden="true">·</span>
                                <span>{step.summary}</span>
                              </li>
                            ))}
                          </ol>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {sending && (
          <div className="flex justify-start">
            <div className="rounded-2xl bg-white border border-[#E2E7E1] px-5 py-3.5 text-sm text-[#526058]">
              Searching catalog and checking live shelf availability...
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Input composer */}
      <form
        onSubmit={handleSubmit}
        className="pt-4 border-t border-[#E2E7E1] flex gap-3 shrink-0"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder='Ask BookMate AI (e.g., "Find Java programming books.")'
          className="flex-1 rounded-xl border border-[#D4DDD5] bg-white px-4 py-3 text-sm text-[#1D2420] placeholder:text-[#8A988F] focus:border-[#174D3B] focus:outline-none focus:ring-2 focus:ring-[#174D3B]/15"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="inline-flex items-center gap-2 rounded-xl bg-[#174D3B] px-5 py-3 text-sm font-semibold text-white hover:bg-[#113B2D] disabled:opacity-50 transition-colors cursor-pointer"
        >
          <span>Send</span>
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
