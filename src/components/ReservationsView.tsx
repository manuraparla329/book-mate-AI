import {useEffect, useState} from 'react';
import {CheckCircle2, Trash2} from 'lucide-react';
import {api, ApiError} from '../api/client.ts';
import type {
  PublicStudent,
  Reservation,
  ReservationLogEntry,
  ReservationRequest,
} from '../types.ts';

interface ReservationsViewProps {
  token: string;
  student: PublicStudent;
  refreshTick: number;
  onInventoryChanged: () => void;
  onBrowseCatalog: () => void;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function ReservationsView({
  token,
  student,
  refreshTick,
  onInventoryChanged,
  onBrowseCatalog,
}: ReservationsViewProps) {
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [pending, setPending] = useState<ReservationRequest[]>([]);
  const [logs, setLogs] = useState<ReservationLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{type: 'success' | 'error'; text: string} | null>(null);

  async function loadData() {
    setLoading(true);
    try {
      const data = await api.getStudentReservations(token, student.student_id);
      setReservations(data.reservations);
      setPending(data.pending_requests);
      setLogs(data.logs);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to load reservations.',
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [student.student_id, refreshTick]);

  async function handleConfirmPending(requestId: string) {
    setBusyId(requestId);
    setFeedback(null);
    try {
      const res = await api.confirmReservation(token, requestId);
      setFeedback({type: 'success', text: res.message});
      await loadData();
      onInventoryChanged();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Could not confirm reservation.',
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleRejectPending(requestId: string) {
    setBusyId(requestId);
    setFeedback(null);
    try {
      const res = await api.rejectReservation(token, requestId);
      setFeedback({type: 'success', text: res.message});
      await loadData();
      onInventoryChanged();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Could not decline request.',
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancel(reservationId: string) {
    setBusyId(reservationId);
    setFeedback(null);
    try {
      const res = await api.cancelReservation(token, reservationId);
      setFeedback({type: 'success', text: res.message});
      await loadData();
      onInventoryChanged();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Could not cancel reservation.',
      });
    } finally {
      setBusyId(null);
    }
  }

  const activeReservations = reservations.filter((r) => r.status === 'CONFIRMED');
  const historyReservations = reservations.filter((r) => r.status !== 'CONFIRMED');

  return (
    <div className="space-y-9">
      <div className="pb-5 border-b border-[#E2E7E1] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[#1D2420] tracking-tight">
            My Reservations
          </h1>
          <p className="mt-1 text-sm text-[#526058]">
            Manage pending confirmations, active pickups, and your complete borrowing history.
          </p>
        </div>
        <div className="font-mono text-xs text-[#6B7971]">
          Account {student.student_id}
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 text-sm border flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-[#EDF4EE] border-[#CFE0D1] text-[#174D3B]'
              : 'bg-[#FDF1F0] border-[#EBCBC8] text-[#9A342D]'
          }`}
        >
          {feedback.type === 'success' && <CheckCircle2 className="h-4 w-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Pending confirmations */}
      {pending.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-xl font-semibold text-[#1D2420]">
            Awaiting Your Confirmation ({pending.length})
          </h2>
          <div className="divide-y divide-[#DCE7DD] rounded-xl bg-[#EDF4EE] border border-[#CFE0D1]">
            {pending.map((req) => (
              <div
                key={req.request_id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 sm:p-5"
              >
                <div className="min-w-0">
                  <div className="font-mono text-[11px] text-[#4B6156]">
                    {req.request_id} · {req.book_id}
                    {req.is_alternative ? ' · Alternative choice' : ''}
                  </div>
                  <div className="mt-0.5 font-display text-lg font-semibold text-[#1D2420]">
                    {req.book_title}
                  </div>
                  <div className="text-xs text-[#526058]">
                    Created {formatDateTime(req.created_at)} · No copy reserved yet
                  </div>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    disabled={busyId === req.request_id}
                    onClick={() => void handleRejectPending(req.request_id)}
                    className="rounded-lg bg-white border border-[#C8D6CA] px-3.5 py-2 text-xs font-medium text-[#1D2420] hover:bg-[#F7F8F5] cursor-pointer"
                  >
                    Decline
                  </button>
                  <button
                    type="button"
                    disabled={busyId === req.request_id}
                    onClick={() => void handleConfirmPending(req.request_id)}
                    className="rounded-lg bg-[#174D3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#113B2D] cursor-pointer"
                  >
                    {busyId === req.request_id ? 'Confirming...' : 'Confirm Reservation'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Active Reservations */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-semibold text-[#1D2420]">
          Active Reservations ({activeReservations.length})
        </h2>

        {loading ? (
          <div className="h-32 rounded-xl bg-white border border-[#E2E7E1] animate-pulse" />
        ) : activeReservations.length === 0 ? (
          <div className="rounded-xl bg-white border border-[#E2E7E1] px-6 py-10 text-center">
            <p className="text-sm text-[#526058]">
              You have no active book reservations right now.
            </p>
            <button
              type="button"
              onClick={onBrowseCatalog}
              className="mt-4 rounded-lg bg-[#174D3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#113B2D] cursor-pointer"
            >
              Browse Catalog
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl bg-white border border-[#E2E7E1]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E7E1] text-xs font-medium text-[#526058]">
                  <th className="py-3.5 px-4">Reservation ID</th>
                  <th className="py-3.5 px-4">Book</th>
                  <th className="py-3.5 px-4">Shelf</th>
                  <th className="py-3.5 px-4">Reserved</th>
                  <th className="py-3.5 px-4">Pickup / Due</th>
                  <th className="py-3.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEFE9] text-sm">
                {activeReservations.map((res) => (
                  <tr key={res.reservation_id} className="hover:bg-[#F9FAF8]">
                    <td className="py-3.5 px-4 font-mono text-xs font-medium text-[#174D3B] whitespace-nowrap">
                      {res.reservation_id}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-[#1D2420]">{res.book_title}</div>
                      <div className="text-xs text-[#526058]">
                        {res.book_author} · {res.book_id}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#526058] whitespace-nowrap">
                      {res.shelf_location}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#526058] tabular-nums whitespace-nowrap">
                      {formatDate(res.reserved_at)}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#1D2420] tabular-nums whitespace-nowrap">
                      {formatDate(res.due_date)}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={busyId === res.reservation_id}
                        onClick={() => void handleCancel(res.reservation_id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#EBCBC8] px-3 py-1.5 text-xs font-medium text-[#9A342D] hover:bg-[#FDF1F0] disabled:opacity-50 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{busyId === res.reservation_id ? 'Cancelling...' : 'Cancel'}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* History */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-semibold text-[#1D2420]">
          Reservation History
        </h2>
        {historyReservations.length === 0 ? (
          <p className="text-sm text-[#6B7971]">No past or cancelled reservations yet.</p>
        ) : (
          <div className="divide-y divide-[#ECEFE9] rounded-xl bg-white border border-[#E2E7E1]">
            {historyReservations.map((res) => (
              <div
                key={res.reservation_id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3.5 text-sm"
              >
                <div>
                  <div className="font-medium text-[#1D2420]">{res.book_title}</div>
                  <div className="text-xs text-[#6B7971]">
                    <span className="font-mono">{res.reservation_id}</span> · Reserved{' '}
                    {formatDate(res.reserved_at)}
                    {res.cancelled_at ? ` · Cancelled ${formatDate(res.cancelled_at)}` : ''}
                  </div>
                </div>
                <span className="text-xs font-medium text-[#6B7971]">Cancelled</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Audit log */}
      {logs.length > 0 && (
        <section className="space-y-3 pt-4 border-t border-[#E2E7E1]">
          <h2 className="text-sm font-semibold text-[#1D2420]">Verification & Activity Log</h2>
          <div className="divide-y divide-[#ECEFE9] rounded-xl bg-white border border-[#E2E7E1]">
            {logs.slice(0, 8).map((log) => (
              <div
                key={log.log_id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 px-4 py-2.5 text-xs"
              >
                <span className="text-[#38443D]">{log.details}</span>
                <span className="font-mono text-[11px] text-[#6B7971] whitespace-nowrap">
                  {formatDateTime(log.timestamp)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
