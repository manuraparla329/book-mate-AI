import {useEffect, useState} from 'react';
import {RotateCcw, Search} from 'lucide-react';
import {api} from '../api/client.ts';
import type {Book} from '../types.ts';
import {AvailabilityText, BookCover} from './BookCover.tsx';

interface CatalogViewProps {
  initialQuery: string;
  initialCategory: string;
  refreshTick: number;
  onSelectBook: (book: Book) => void;
  onRequestReserve: (book: Book) => void;
  onFindSimilar: (book: Book) => void;
}

export function CatalogView({
  initialQuery,
  initialCategory,
  refreshTick,
  onSelectBook,
  onRequestReserve,
  onFindSimilar,
}: CatalogViewProps) {
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState(initialCategory || 'All');
  const [availableOnly, setAvailableOnly] = useState(false);
  const [books, setBooks] = useState<Book[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    setCategory(initialCategory || 'All');
  }, [initialCategory]);

  useEffect(() => {
    let active = true;
    api
      .getBooks()
      .then((res) => {
        if (active) setCategories(res.categories);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    const timer = setTimeout(async () => {
      try {
        const res = await api.searchBooks(query.trim(), {
          category: category === 'All' ? undefined : category,
          available: availableOnly,
        });
        if (active) setBooks(res.books);
      } catch {
        if (active) setError('Could not load catalog results right now.');
      } finally {
        if (active) setLoading(false);
      }
    }, 150);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, category, availableOnly, refreshTick]);

  function handleReset() {
    setQuery('');
    setCategory('All');
    setAvailableOnly(false);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#E2E7E1]">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[#1D2420] tracking-tight">
            Book Search & Catalog
          </h1>
          <p className="mt-1 text-sm text-[#526058]">
            Search by title, author, subject, ISBN, or Book ID with live copy availability.
          </p>
        </div>
        <div className="text-sm text-[#526058] tabular-nums whitespace-nowrap shrink-0">
          {loading ? 'Searching...' : `${books.length} book${books.length === 1 ? '' : 's'} shown`}
        </div>
      </div>

      {/* Filter toolbar */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
        <div className="relative md:col-span-6">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7971]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Java, Python, Joshua Bloch, Data Science, BK-003..."
            className="w-full rounded-lg border border-[#D4DDD5] bg-white pl-10 pr-4 py-2.5 text-sm text-[#1D2420] placeholder:text-[#8A988F] focus:border-[#174D3B] focus:outline-none focus:ring-2 focus:ring-[#174D3B]/15"
          />
        </div>

        <div className="md:col-span-3">
          <select
            aria-label="Filter by category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full rounded-lg border border-[#D4DDD5] bg-white px-3.5 py-2.5 text-sm text-[#1D2420] focus:border-[#174D3B] focus:outline-none focus:ring-2 focus:ring-[#174D3B]/15"
          >
            <option value="All">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-3 flex items-center justify-between md:justify-end gap-3">
          <button
            type="button"
            onClick={() => setAvailableOnly((prev) => !prev)}
            className={`px-3.5 py-2.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              availableOnly
                ? 'bg-[#174D3B] text-white border-[#174D3B]'
                : 'bg-white text-[#1D2420] border-[#D4DDD5] hover:bg-[#EDF4EE]'
            }`}
          >
            {availableOnly ? 'Available Only: On' : 'Available Only'}
          </button>
          {(query || category !== 'All' || availableOnly) && (
            <button
              type="button"
              onClick={handleReset}
              aria-label="Reset filters"
              className="p-2.5 rounded-lg border border-[#D4DDD5] bg-white text-[#526058] hover:text-[#174D3B] hover:border-[#174D3B]/40 cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-lg bg-[#FDF1F0] border border-[#EBCBC8] px-4 py-3 text-sm text-[#9A342D]">
          {error}
        </div>
      )}

      {/* Results grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {Array.from({length: 8}).map((_, i) => (
            <div key={i} className="h-80 rounded-xl bg-white border border-[#E2E7E1] animate-pulse" />
          ))}
        </div>
      ) : books.length === 0 ? (
        <div className="rounded-2xl bg-white border border-[#E2E7E1] px-6 py-14 text-center">
          <h3 className="font-display text-xl font-semibold text-[#1D2420]">
            No matching books found
          </h3>
          <p className="mt-2 text-sm text-[#526058] max-w-md mx-auto">
            We couldn’t find any books matching “{query}” with the active filters. Try clearing
            filters or exploring one of these subjects.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            {['Java', 'Python', 'Data Science', 'Machine Learning', 'Web Development'].map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => {
                  setCategory('All');
                  setAvailableOnly(false);
                  setQuery(term);
                }}
                className="rounded-lg bg-[#EDF4EE] px-3.5 py-2 text-xs font-medium text-[#174D3B] hover:bg-[#DCEBDD] transition-colors cursor-pointer"
              >
                {term}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {books.map((book) => {
            const isAvailable = book.available_copies > 0;
            return (
              <article
                key={book.book_id}
                className="flex flex-col rounded-xl bg-white border border-[#E2E7E1] p-4 transition-all hover:border-[#174D3B]/35 hover:shadow-[0_10px_28px_-16px_rgba(23,77,59,0.25)]"
              >
                <button
                  type="button"
                  onClick={() => onSelectBook(book)}
                  className="text-left cursor-pointer"
                >
                  <BookCover book={book} size="md" />
                </button>

                <div className="mt-4 flex flex-col flex-1">
                  <div className="font-mono text-[11px] text-[#6B7971]">
                    {book.book_id} · {book.category}
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectBook(book)}
                    className="mt-1 text-left font-display text-base font-semibold text-[#1D2420] leading-snug hover:text-[#174D3B] transition-colors line-clamp-2 cursor-pointer"
                  >
                    {book.title}
                  </button>
                  <p className="mt-0.5 text-xs text-[#526058] truncate">{book.author}</p>

                  <div className="mt-3">
                    <AvailabilityText
                      availableCopies={book.available_copies}
                      totalCopies={book.total_copies}
                    />
                  </div>

                  <div className="mt-4 pt-3 border-t border-[#ECEFE9] flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectBook(book)}
                      className="flex-1 rounded-lg border border-[#D4DDD5] px-3 py-2 text-xs font-medium text-[#1D2420] hover:bg-[#F7F8F5] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Details
                    </button>
                    {isAvailable ? (
                      <button
                        type="button"
                        onClick={() => onRequestReserve(book)}
                        className="flex-1 rounded-lg bg-[#174D3B] px-3 py-2 text-xs font-semibold text-white hover:bg-[#113B2D] transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Reserve
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onFindSimilar(book)}
                        className="flex-1 rounded-lg bg-[#EDF4EE] px-3 py-2 text-xs font-semibold text-[#174D3B] hover:bg-[#DCEBDD] transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Alternatives
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
