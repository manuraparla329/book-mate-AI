import {useEffect, useState} from 'react';
import {
  BookmarkCheck,
  Compass,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  Search,
  X,
} from 'lucide-react';
import {api, ApiError} from './api/client.ts';
import {AssistantView} from './components/AssistantView.tsx';
import {BookDetailModal} from './components/BookDetailModal.tsx';
import {CatalogView} from './components/CatalogView.tsx';
import {
  ConfirmationDialog,
  type PendingConfirmationState,
} from './components/ConfirmationDialog.tsx';
import {DashboardView} from './components/DashboardView.tsx';
import {LoginView} from './components/LoginView.tsx';
import {ReservationsView} from './components/ReservationsView.tsx';
import {SmartFinderView} from './components/SmartFinderView.tsx';
import type {AppView, Book, DashboardData, PublicStudent} from './types.ts';

const NAV_ITEMS: Array<{id: AppView; label: string; icon: typeof LayoutDashboard}> = [
  {id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard},
  {id: 'search', label: 'Book Search', icon: Search},
  {id: 'assistant', label: 'AI Assistant', icon: MessageSquareText},
  {id: 'smart-finder', label: 'Smart Book Finder', icon: Compass},
  {id: 'reservations', label: 'My Reservations', icon: BookmarkCheck},
];

export default function App() {
  const [token, setToken] = useState<string | null>(null);
  const [student, setStudent] = useState<PublicStudent | null>(null);
  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  // Cross-view handoff states
  const [searchSeedQuery, setSearchSeedQuery] = useState('');
  const [searchSeedCategory, setSearchSeedCategory] = useState('All');
  const [assistantInitialPrompt, setAssistantInitialPrompt] = useState<string | null>(null);
  const [smartFinderInitialQuery, setSmartFinderInitialQuery] = useState<string | null>(null);

  // Modals
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<PendingConfirmationState | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  function showToast(message: string) {
    setToast(message);
    setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 4000);
  }

  useEffect(() => {
    if (!token || !student) return;
    let active = true;
    setDashboardLoading(true);
    api
      .getDashboard(token)
      .then((res) => {
        if (active) setDashboard(res);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setDashboardLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, student, refreshTick]);

  function triggerRefresh() {
    setRefreshTick((t) => t + 1);
  }

  function handleLoginSuccess(newToken: string, loggedInStudent: PublicStudent) {
    setToken(newToken);
    setStudent(loggedInStudent);
    setActiveView('dashboard');
  }

  async function handleLogout() {
    await api.logout(token);
    setToken(null);
    setStudent(null);
    setDashboard(null);
    setConfirmation(null);
    setSelectedBookId(null);
  }

  function navigateTo(view: AppView) {
    setActiveView(view);
    setMobileMenuOpen(false);
  }

  function handleSearchSubmit(query: string) {
    setSearchSeedCategory('All');
    setSearchSeedQuery(query);
    navigateTo('search');
  }

  function handleCategoryClick(category: string) {
    setSearchSeedQuery('');
    setSearchSeedCategory(category);
    navigateTo('search');
  }

  function handleOpenSmartFinder(query: string) {
    setSmartFinderInitialQuery(query);
    navigateTo('smart-finder');
  }

  function handleFindSimilar(book: Book) {
    setAssistantInitialPrompt(book.title);
    navigateTo('assistant');
  }

  async function handleRequestReserve(
    book: Book,
    options?: {originalBookId?: string; isAlternative?: boolean},
  ) {
    if (!token) return;
    try {
      const res = await api.requestReservation(token, {
        book_id: book.book_id,
        original_book_id: options?.originalBookId,
        is_alternative: options?.isAlternative,
      });
      setSelectedBookId(null);
      setConfirmation({
        book: res.book,
        availability: res.availability,
        request: res.pending_request,
      });
      triggerRefresh();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'BOOK_UNAVAILABLE') {
          setSelectedBookId(book.book_id);
          showToast(err.message);
          return;
        }
        showToast(err.message);
      } else {
        showToast('Could not create reservation request. Please try again.');
      }
    }
  }

  async function handleConfirmReservation(requestId: string) {
    if (!token || !confirmation) return;
    setConfirmation((prev) => (prev ? {...prev, busy: true, error: undefined} : null));
    try {
      const res = await api.confirmReservation(token, requestId);
      setConfirmation({
        book: confirmation.book,
        availability: res.availability,
        request: res.request,
        confirmedReservation: res.reservation,
        busy: false,
      });
      triggerRefresh();
    } catch (err) {
      if (err instanceof ApiError) {
        setConfirmation((prev) =>
          prev
            ? {
                ...prev,
                busy: false,
                error: err.message,
                availability:
                  (err.data.availability as PendingConfirmationState['availability']) ??
                  prev.availability,
                alternatives:
                  (err.data.alternatives as PendingConfirmationState['alternatives']) ?? undefined,
              }
            : null,
        );
      } else {
        setConfirmation((prev) =>
          prev ? {...prev, busy: false, error: 'Failed to confirm reservation.'} : null,
        );
      }
    }
  }

  async function handleRejectReservation(requestId: string) {
    if (!token || !confirmation) return;
    setConfirmation((prev) => (prev ? {...prev, busy: true} : null));
    try {
      const res = await api.rejectReservation(token, requestId);
      setConfirmation((prev) =>
        prev
          ? {
              ...prev,
              busy: false,
              rejected: true,
              request: res.request,
              availability: res.availability,
            }
          : null,
      );
      triggerRefresh();
    } catch {
      setConfirmation(null);
    }
  }

  if (!student || !token) {
    return <LoginView onLoginSuccess={handleLoginSuccess} />;
  }

  const activeNavLabel = NAV_ITEMS.find((n) => n.id === activeView)?.label ?? 'Dashboard';

  return (
    <div className="min-h-screen bg-[#F7F8F5] text-[#1D2420] flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-[#E2E7E1]">
        <div className="h-16 px-6 flex items-center border-b border-[#E7ECE6]">
          <button
            type="button"
            onClick={() => navigateTo('dashboard')}
            className="font-display text-xl font-semibold tracking-tight text-[#174D3B] whitespace-nowrap cursor-pointer"
          >
            BookMate AI
          </button>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 px-4 py-6 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`w-full flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#EDF4EE] text-[#174D3B]'
                    : 'text-[#4B5851] hover:bg-[#F4F6F3] hover:text-[#1D2420]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#E7ECE6] space-y-3">
          <div className="px-2">
            <div className="text-sm font-semibold text-[#1D2420] truncate">
              {student.full_name}
            </div>
            <div className="font-mono text-xs text-[#6B7971]">{student.student_id}</div>
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="w-full flex items-center gap-2.5 rounded-lg px-3.5 py-2 text-sm font-medium text-[#526058] hover:bg-[#F4F6F3] hover:text-[#1D2420] transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-[#0E241C]/45"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="h-full w-72 bg-white border-r border-[#E2E7E1] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-16 px-5 flex items-center justify-between border-b border-[#E7ECE6]">
              <span className="font-display text-xl font-semibold text-[#174D3B]">
                BookMate AI
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation"
                className="p-2 text-[#526058]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 px-4 py-5 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`w-full flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium cursor-pointer ${
                      active ? 'bg-[#EDF4EE] text-[#174D3B]' : 'text-[#4B5851] hover:bg-[#F4F6F3]'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-[#E7ECE6]">
              <div className="text-sm font-semibold text-[#1D2420]">{student.full_name}</div>
              <div className="font-mono text-xs text-[#6B7971] mb-3">{student.student_id}</div>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="flex items-center gap-2 text-sm font-medium text-[#526058] hover:text-[#1D2420]"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main content shell */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Clean single-row top bar */}
        <header className="sticky top-0 z-30 h-16 bg-[#F7F8F5]/95 backdrop-blur-sm border-b border-[#E2E7E1] px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden rounded-lg p-2 text-[#1D2420] hover:bg-white cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="text-sm text-[#526058] truncate whitespace-nowrap">
              <span className="hidden sm:inline">University Library</span>
              <span className="hidden sm:inline mx-2 text-[#C3CCC4]">/</span>
              <span className="font-medium text-[#1D2420]">{activeNavLabel}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigateTo('assistant')}
            className="rounded-lg bg-[#174D3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#113B2D] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Ask Assistant
          </button>
        </header>

        <main className="flex-1 px-4 py-7 sm:px-8 sm:py-8 max-w-[1280px] w-full mx-auto">
          {activeView === 'dashboard' && (
            <DashboardView
              student={student}
              data={dashboard}
              loading={dashboardLoading}
              onNavigate={navigateTo}
              onSearchSubmit={handleSearchSubmit}
              onCategoryClick={handleCategoryClick}
              onOpenSmartFinder={handleOpenSmartFinder}
              onSelectBook={(book) => setSelectedBookId(book.book_id)}
            />
          )}

          {activeView === 'search' && (
            <CatalogView
              initialQuery={searchSeedQuery}
              initialCategory={searchSeedCategory}
              refreshTick={refreshTick}
              onSelectBook={(book) => setSelectedBookId(book.book_id)}
              onRequestReserve={(book) => void handleRequestReserve(book)}
              onFindSimilar={handleFindSimilar}
            />
          )}

          {activeView === 'assistant' && (
            <AssistantView
              token={token}
              initialPrompt={assistantInitialPrompt}
              onInitialPromptConsumed={() => setAssistantInitialPrompt(null)}
              onSelectBook={(book) => setSelectedBookId(book.book_id)}
              onRequestReserve={(book, opts) => void handleRequestReserve(book, opts)}
              onInventoryChanged={triggerRefresh}
            />
          )}

          {activeView === 'smart-finder' && (
            <SmartFinderView
              initialQuery={smartFinderInitialQuery}
              onInitialQueryConsumed={() => setSmartFinderInitialQuery(null)}
              refreshTick={refreshTick}
              onSelectBook={(book) => setSelectedBookId(book.book_id)}
              onRequestReserve={(book) => void handleRequestReserve(book)}
            />
          )}

          {activeView === 'reservations' && (
            <ReservationsView
              token={token}
              student={student}
              refreshTick={refreshTick}
              onInventoryChanged={triggerRefresh}
              onBrowseCatalog={() => navigateTo('search')}
            />
          )}
        </main>
      </div>

      {/* Book details modal */}
      <BookDetailModal
        bookId={selectedBookId}
        onClose={() => setSelectedBookId(null)}
        onRequestReserve={(book, opts) => void handleRequestReserve(book, opts)}
        onSelectBook={(book) => setSelectedBookId(book.book_id)}
      />

      {/* Explicit Confirmation dialog */}
      <ConfirmationDialog
        state={confirmation}
        onConfirm={(reqId) => void handleConfirmReservation(reqId)}
        onReject={(reqId) => void handleRejectReservation(reqId)}
        onClose={() => setConfirmation(null)}
        onViewReservations={() => navigateTo('reservations')}
        onChooseAlternative={(book, origId) =>
          void handleRequestReserve(book, {originalBookId: origId, isAlternative: true})
        }
      />

      {/* Non-blocking feedback toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-[70] max-w-sm rounded-xl bg-[#1D2420] px-4 py-3 text-xs font-medium text-white shadow-xl"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
