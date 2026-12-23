import {FormEvent, useState} from 'react';
import {ArrowRight, Compass, Search, Sparkles} from 'lucide-react';
import type {AppView, Book, DashboardData, PublicStudent} from '../types.ts';
import {AvailabilityText, BookCover} from './BookCover.tsx';

interface DashboardViewProps {
  student: PublicStudent;
  data: DashboardData | null;
  loading: boolean;
  onNavigate: (view: AppView) => void;
  onSearchSubmit: (query: string) => void;
  onCategoryClick: (category: string) => void;
  onOpenSmartFinder: (query: string) => void;
  onSelectBook: (book: Book) => void;
}

const HERO_IMAGE = '/src/assets/images/library_hero_hall_1798017521611.jpg';

export function DashboardView({
  student,
  data,
  loading,
  onNavigate,
  onSearchSubmit,
  onCategoryClick,
  onOpenSmartFinder,
  onSelectBook,
}: DashboardViewProps) {
  const [quickQuery, setQuickQuery] = useState('');

  function handleQuickSearch(e: FormEvent) {
    e.preventDefault();
    onSearchSubmit(quickQuery.trim());
  }

  const firstName = student.full_name.split(' ')[0];

  return (
    <div className="space-y-10">
      {/* Editorial welcome header with integrated search */}
      <section className="relative overflow-hidden rounded-2xl bg-[#174D3B] text-white">
        <img
          src={HERO_IMAGE}
          alt="University library reading room"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-30"
        />
        <div className="relative z-10 px-6 py-9 sm:px-10 sm:py-11">
          <p className="text-xs font-medium tracking-wide text-[#E7D39F]">
            {student.department} · {student.year}
          </p>
          <h1 className="mt-2 font-display text-3xl sm:text-4xl font-semibold leading-tight tracking-tight text-white max-w-2xl">
            Welcome back, {firstName}. What are you studying today?
          </h1>

          <form
            onSubmit={handleQuickSearch}
            className="mt-6 flex flex-col sm:flex-row gap-3 max-w-2xl"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#526058]" />
              <input
                type="text"
                value={quickQuery}
                onChange={(e) => setQuickQuery(e.target.value)}
                placeholder="Search by book title, author, subject, or Book ID..."
                className="w-full rounded-lg bg-white pl-10 pr-4 py-3 text-sm text-[#1D2420] placeholder:text-[#6B7971] focus:outline-none focus:ring-2 focus:ring-[#DFC483]"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#DFC483] px-5 py-3 text-sm font-semibold text-[#132A21] transition-colors hover:bg-[#E7D39F] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Search Books</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#DCEBDD]">
            <span>Try asking Smart Book Finder:</span>
            <button
              type="button"
              onClick={() =>
                onOpenSmartFinder('I am studying Data Science. Suggest books for beginners.')
              }
              className="underline decoration-[#DFC483]/70 underline-offset-4 hover:text-white transition-colors cursor-pointer"
            >
              Data Science for beginners
            </button>
            <button
              type="button"
              onClick={() => onSearchSubmit('Java')}
              className="underline decoration-[#DFC483]/70 underline-offset-4 hover:text-white transition-colors cursor-pointer"
            >
              Java programming books
            </button>
            <button
              type="button"
              onClick={() => onNavigate('assistant')}
              className="underline decoration-[#DFC483]/70 underline-offset-4 hover:text-white transition-colors cursor-pointer"
            >
              Open AI Library Assistant
            </button>
          </div>
        </div>
      </section>

      {/* Clean single-row 4-column KPI strip separated by hairlines */}
      <section aria-label="Library overview statistics" className="grid grid-cols-2 lg:grid-cols-4 bg-white rounded-xl border border-[#E2E7E1] divide-y lg:divide-y-0 lg:divide-x divide-[#E2E7E1]">
        <div className="p-6">
          <div className="text-xs font-medium text-[#526058]">Total Books</div>
          <div className="mt-2 font-display text-3xl font-semibold text-[#1D2420] tabular-nums">
            {loading || !data ? '—' : data.stats.total_books}
          </div>
          <div className="mt-1 text-xs text-[#6B7971] tabular-nums">
            {loading || !data ? 'Loading catalog...' : `${data.stats.total_copies} total physical copies`}
          </div>
        </div>
        <div className="p-6">
          <div className="text-xs font-medium text-[#526058]">Available Books</div>
          <div className="mt-2 font-display text-3xl font-semibold text-[#174D3B] tabular-nums">
            {loading || !data ? '—' : data.stats.available_titles}
          </div>
          <div className="mt-1 text-xs text-[#6B7971] tabular-nums">
            {loading || !data ? 'Checking shelves...' : `${data.stats.available_copies} copies ready on shelf`}
          </div>
        </div>
        <div className="p-6">
          <div className="text-xs font-medium text-[#526058]">My Reservations</div>
          <div className="mt-2 font-display text-3xl font-semibold text-[#1D2420] tabular-nums">
            {loading || !data ? '—' : data.stats.my_active_reservations}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('reservations')}
            className="mt-1 text-xs font-medium text-[#174D3B] hover:underline cursor-pointer"
          >
            View reservation history
          </button>
        </div>
        <div className="p-6">
          <div className="text-xs font-medium text-[#526058]">Awaiting Confirmation</div>
          <div className="mt-2 font-display text-3xl font-semibold text-[#8C6214] tabular-nums">
            {loading || !data ? '—' : data.stats.pending_confirmations}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('reservations')}
            className="mt-1 text-xs font-medium text-[#526058] hover:text-[#174D3B] hover:underline cursor-pointer"
          >
            Review pending requests
          </button>
        </div>
      </section>

      {/* Smart Book Finder Spotlight */}
      <section className="rounded-xl bg-[#EDF4EE] border border-[#D4E3D6] p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#174D3B]">
            <Compass className="h-4 w-4 text-[#B5944D]" />
            <span>Smart Book Finder</span>
          </div>
          <h2 className="mt-2 font-display text-2xl font-semibold text-[#1D2420]">
            Tell us your subject. We’ll assemble a study-ready reading path.
          </h2>
          <p className="mt-2 text-sm text-[#425249] leading-relaxed">
            Describe your coursework—for example, “I am studying Data Science. Suggest books for
            beginners.”—and BookMate AI recommends Python, Data Science, Machine Learning, and
            Statistics books with live shelf availability.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            onOpenSmartFinder('I am studying Data Science. Suggest books for beginners.')
          }
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#174D3B] px-5 py-3 text-sm font-semibold text-white hover:bg-[#113B2D] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Sparkles className="h-4 w-4 text-[#DFC483]" />
          <span>Try Smart Book Finder</span>
        </button>
      </section>

      {/* Recently Added Books */}
      <section>
        <div className="flex items-end justify-between gap-4 pb-4 border-b border-[#E2E7E1]">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#1D2420]">
              Recently Added Books
            </h2>
            <p className="mt-1 text-sm text-[#526058]">
              New editions ready for live inspection and confirmation-based reservation.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('search')}
            className="text-sm font-medium text-[#174D3B] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Browse full catalog
          </button>
        </div>

        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {loading || !data
            ? Array.from({length: 6}).map((_, i) => (
                <div
                  key={i}
                  className="h-48 rounded-xl bg-white border border-[#E2E7E1] animate-pulse"
                />
              ))
            : data.recently_added.map((book) => (
                <button
                  key={book.book_id}
                  type="button"
                  onClick={() => onSelectBook(book)}
                  className="group flex gap-4 rounded-xl bg-white border border-[#E2E7E1] p-4 text-left transition-all hover:border-[#174D3B]/40 hover:shadow-[0_8px_24px_-14px_rgba(23,77,59,0.22)] cursor-pointer"
                >
                  <BookCover book={book} size="sm" className="w-20 h-28" />
                  <div className="flex flex-col justify-between min-w-0 flex-1 py-0.5">
                    <div>
                      <div className="font-mono text-[11px] text-[#6B7971]">
                        {book.book_id} · {book.category}
                      </div>
                      <h3 className="mt-1 font-display text-base font-semibold text-[#1D2420] leading-snug line-clamp-2 group-hover:text-[#174D3B] transition-colors">
                        {book.title}
                      </h3>
                      <p className="mt-0.5 text-xs text-[#526058] truncate">{book.author}</p>
                    </div>
                    <div className="pt-2">
                      <AvailabilityText
                        availableCopies={book.available_copies}
                        totalCopies={book.total_copies}
                      />
                    </div>
                  </div>
                </button>
              ))}
        </div>
      </section>

      {/* Popular Categories */}
      <section>
        <div className="pb-4 border-b border-[#E2E7E1]">
          <h2 className="font-display text-2xl font-semibold text-[#1D2420]">
            Popular Categories
          </h2>
          <p className="mt-1 text-sm text-[#526058]">
            Jump directly into a department collection.
          </p>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-1">
          {data?.popular_categories.map((cat) => (
            <button
              key={cat.category}
              type="button"
              onClick={() => onCategoryClick(cat.category)}
              className="flex items-center justify-between gap-4 py-3.5 border-b border-[#E7ECE6] text-left group cursor-pointer"
            >
              <span className="text-sm font-medium text-[#1D2420] group-hover:text-[#174D3B] transition-colors truncate">
                {cat.category}
              </span>
              <span className="text-xs text-[#526058] tabular-nums whitespace-nowrap shrink-0">
                {cat.available_books}/{cat.total_books} available
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
