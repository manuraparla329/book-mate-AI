import {CheckCircle2, ShieldAlert, X} from 'lucide-react';
import type {AvailabilityResult, Book, Reservation, ReservationRequest} from '../types.ts';
import {AvailabilityText, BookCover} from './BookCover.tsx';

export interface PendingConfirmationState {
  book: Book;
  availability: AvailabilityResult;
  request: ReservationRequest;
  confirmedReservation?: Reservation;
  rejected?: boolean;
  error?: string;
  alternatives?: Array<{
    book: Book;
    availability: AvailabilityResult;
    match_reasons: string[];
  }>;
  busy?: boolean;
}

interface ConfirmationDialogProps {
  state: PendingConfirmationState | null;
  onConfirm: (requestId: string) => void;
  onReject: (requestId: string) => void;
  onClose: () => void;
  onViewReservations: () => void;
  onChooseAlternative: (book: Book, originalBookId: string) => void;
}

export function ConfirmationDialog({
  state,
  onConfirm,
  onReject,
  onClose,
  onViewReservations,
  onChooseAlternative,
}: ConfirmationDialogProps) {
  if (!state) return null;

  const {book, availability, request, confirmedReservation, rejected, error, alternatives, busy} =
    state;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0E241C]/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Confirm book reservation"
    >
      <div className="relative w-full max-w-lg rounded-2xl bg-white border border-[#E2E7E1] shadow-2xl p-6 sm:p-7">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close confirmation dialog"
          className="absolute right-4 top-4 rounded-lg p-2 text-[#526058] hover:bg-[#F7F8F5] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>

        {confirmedReservation ? (
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#174D3B]">
              <CheckCircle2 className="h-5 w-5" />
              <span>Reservation Confirmed</span>
            </div>
            <h3 className="font-display text-2xl font-semibold text-[#1D2420]">
              Your copy is held for pickup.
            </h3>
            <p className="text-sm text-[#526058]">
              Show your reservation ID at the circulation desk ({confirmedReservation.shelf_location}).
            </p>
            <div className="rounded-xl bg-[#EDF4EE] border border-[#D4E3D6] p-4 space-y-2 text-sm">
              <div className="flex justify-between gap-4">
                <span className="text-[#526058]">Reservation ID</span>
                <span className="font-mono font-semibold text-[#174D3B]">
                  {confirmedReservation.reservation_id}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-[#526058]">Book</span>
                <span className="font-medium text-[#1D2420] text-right">
                  {confirmedReservation.book_title}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-[#526058]">Copies Remaining</span>
                <span className="font-mono text-[#1D2420] tabular-nums">
                  {availability.available_copies}/{availability.total_copies}
                </span>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[#D4DDD5] px-4 py-2 text-sm font-medium text-[#1D2420] hover:bg-[#F7F8F5] cursor-pointer"
              >
                Done
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onViewReservations();
                }}
                className="rounded-lg bg-[#174D3B] px-4 py-2 text-sm font-semibold text-white hover:bg-[#113B2D] cursor-pointer"
              >
                View My Reservations
              </button>
            </div>
          </div>
        ) : rejected ? (
          <div className="space-y-4">
            <h3 className="font-display text-2xl font-semibold text-[#1D2420]">
              Reservation Declined
            </h3>
            <p className="text-sm text-[#526058]">
              No reservation was created for “{book.title}”, and available copy count remains{' '}
              <span className="font-mono text-[#1D2420] tabular-nums">
                {availability.available_copies}/{availability.total_copies}
              </span>
              .
            </p>
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-[#174D3B] px-4 py-2 text-sm font-semibold text-white hover:bg-[#113B2D] cursor-pointer"
              >
                Continue Browsing
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div>
              <div className="text-xs font-medium text-[#B5944D]">
                {request.is_alternative
                  ? 'Alternative Book Confirmation Required'
                  : 'Explicit Confirmation Required'}
              </div>
              <h3 className="mt-1 font-display text-2xl font-semibold text-[#1D2420] pr-6">
                Confirm Reservation?
              </h3>
              <p className="mt-1.5 text-sm text-[#526058]">
                No copy has been reserved yet. The backend will re-verify live availability only
                when you click Confirm.
              </p>
            </div>

            <div className="flex gap-4 rounded-xl bg-[#F7F8F5] border border-[#E2E7E1] p-4">
              <BookCover book={book} size="sm" />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="font-mono text-[11px] text-[#6B7971]">
                  {book.book_id} · Request {request.request_id}
                </div>
                <div className="font-display text-base font-semibold text-[#1D2420] leading-snug">
                  {book.title}
                </div>
                <div className="text-xs text-[#526058]">{book.author}</div>
                <div className="pt-1">
                  <AvailabilityText
                    availableCopies={availability.available_copies}
                    totalCopies={availability.total_copies}
                  />
                </div>
              </div>
            </div>

            {error && (
              <div className="rounded-lg bg-[#FDF1F0] border border-[#EBCBC8] px-4 py-3 text-sm text-[#9A342D] flex gap-2.5">
                <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <p>{error}</p>
                  {alternatives && alternatives.length > 0 && (
                    <div className="mt-3 space-y-1.5">
                      <p className="text-xs font-semibold text-[#1D2420]">
                        Available alternatives instead:
                      </p>
                      {alternatives.slice(0, 3).map((alt) => (
                        <button
                          key={alt.book.book_id}
                          type="button"
                          onClick={() => onChooseAlternative(alt.book, book.book_id)}
                          className="block text-left text-xs font-medium text-[#174D3B] hover:underline cursor-pointer"
                        >
                          {alt.book.title} ({alt.availability.available_copies} available)
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => onReject(request.request_id)}
                className="rounded-lg border border-[#D4DDD5] px-4 py-2.5 text-sm font-medium text-[#1D2420] hover:bg-[#F7F8F5] disabled:opacity-50 cursor-pointer"
              >
                Decline
              </button>
              <button
                type="button"
                disabled={busy || Boolean(error)}
                onClick={() => onConfirm(request.request_id)}
                className="rounded-lg bg-[#174D3B] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#113B2D] disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Verifying & Reserving...' : 'Confirm Reservation'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
