import {FormEvent, useEffect, useState} from 'react';
import {ArrowRight, Compass} from 'lucide-react';
import {api} from '../api/client.ts';
import type {Book, SmartFinderResult} from '../types.ts';
import {AvailabilityText, BookCover} from './BookCover.tsx';

interface SmartFinderViewProps {
  initialQuery: string | null;
  onInitialQueryConsumed: () => void;
  refreshTick: number;
  onSelectBook: (book: Book) => void;
  onRequestReserve: (book: Book) => void;
}

const EXAMPLE_GOALS = [
  'I am studying Data Science. Suggest books for beginners.',
  'I am learning Java and backend development for my sophomore project.',
  'Recommend beginner books for Artificial Intelligence and Machine Learning.',
  'I want to build full-stack web applications. Where should I start?',
  'Suggest core computer science books for systems and databases.',
];

export function SmartFinderView({
  initialQuery,
  onInitialQueryConsumed,
  refreshTick,
  onSelectBook,
  onRequestReserve,
}: SmartFinderViewProps) {
  const [query, setQuery] = useState(
    'I am studying Data Science. Suggest books for beginners.',
  );
  const [result, setResult] = useState<SmartFinderResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function runFinder(raw: string) {
    const clean = raw.trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    setQuery(clean);
    try {
      const data = await api.runSmartBookFinder(clean);
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate recommendations.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (initialQuery) {
      const q = initialQuery;
      onInitialQueryConsumed();
      void runFinder(q);
    } else if (!result) {
      void runFinder(query);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery]);

  useEffect(() => {
    if (result?.query) {
      void runFinder(result.query);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshTick]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void runFinder(query);
  }

  return (
    <div className="space-y-8">
      <div className="pb-5 border-b border-[#E2E7E1]">
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#B5944D]">
          <Compass className="h-4 w-4" />
          <span>Curated Study Advisor</span>
        </div>
        <h1 className="mt-2 font-display text-3xl font-semibold text-[#1D2420] tracking-tight">
          Smart Book Finder
        </h1>
        <p className="mt-1.5 text-sm text-[#526058] max-w-2xl">
          Describe what you are studying and your experience level. BookMate AI recommends a
          sequenced list of books, verifies live copy availability, and lets you choose which
          edition to request and confirm.
        </p>
      </div>

      {/* Input box */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-white border border-[#E2E7E1] p-5 sm:p-6 space-y-4"
      >
        <label htmlFor="smart-finder-input" className="block text-sm font-medium text-[#1D2420]">
          What are you studying?
        </label>
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            id="smart-finder-input"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g., I am studying Data Science. Suggest books for beginners."
            className="flex-1 rounded-lg border border-[#D4DDD5] bg-[#FBFDFB] px-4 py-3 text-sm text-[#1D2420] placeholder:text-[#8A988F] focus:border-[#174D3B] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#174D3B]/15"
          />
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#174D3B] px-5 py-3 text-sm font-semibold text-white hover:bg-[#113B2D] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>{loading ? 'Finding Books...' : 'Find Reading Path'}</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          {EXAMPLE_GOALS.map((goal) => (
            <button
              key={goal}
              type="button"
              onClick={() => void runFinder(goal)}
              className="rounded-lg bg-[#EDF4EE] px-3 py-1.5 text-xs text-[#174D3B] hover:bg-[#DCEBDD] transition-colors text-left cursor-pointer"
            >
              {goal}
            </button>
          ))}
        </div>
      </form>

      {error && (
        <div className="rounded-lg bg-[#FDF1F0] border border-[#EBCBC8] px-4 py-3 text-sm text-[#9A342D]">
          {error}
        </div>
      )}

      {/* Results */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {Array.from({length: 4}).map((_, i) => (
            <div key={i} className="h-44 rounded-xl bg-white border border-[#E2E7E1] animate-pulse" />
          ))}
        </div>
      ) : (
        result && (
          <div className="space-y-6">
            <div className="rounded-xl bg-[#EDF4EE] border border-[#D4E3D6] px-5 py-4">
              <div className="text-xs font-medium text-[#174D3B]">
                {result.detected_topic}
                {result.detected_level !== 'all' ? ` · ${result.detected_level} track` : ''}
              </div>
              <p className="mt-1 text-sm text-[#26352C] leading-relaxed">{result.summary}</p>
            </div>

            {result.recommendations.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {result.recommendations.map((rec) => (
                  <article
                    key={rec.book.book_id}
                    className="flex gap-4 rounded-xl bg-white border border-[#E2E7E1] p-5 hover:border-[#174D3B]/35 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectBook(rec.book)}
                      className="shrink-0 cursor-pointer"
                    >
                      <BookCover book={rec.book} size="sm" className="w-24 h-32" />
                    </button>

                    <div className="min-w-0 flex-1 flex flex-col justify-between">
                      <div>
                        <div className="text-xs font-semibold text-[#B5944D]">
                          {rec.role_label}
                        </div>
                        <button
                          type="button"
                          onClick={() => onSelectBook(rec.book)}
                          className="mt-1 text-left font-display text-lg font-semibold text-[#1D2420] leading-snug hover:text-[#174D3B] cursor-pointer"
                        >
                          {rec.book.title}
                        </button>
                        <div className="mt-0.5 text-xs text-[#526058] truncate">
                          {rec.book.author} · {rec.book.book_id}
                        </div>
                        <p className="mt-2 text-xs text-[#425249] leading-relaxed">
                          {rec.why_recommended}
                        </p>
                      </div>

                      <div className="mt-4 pt-3 border-t border-[#ECEFE9] flex items-center justify-between gap-3">
                        <AvailabilityText
                          availableCopies={rec.availability.available_copies}
                          totalCopies={rec.availability.total_copies}
                        />
                        <button
                          type="button"
                          onClick={() => onRequestReserve(rec.book)}
                          className="rounded-lg bg-[#174D3B] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#113B2D] whitespace-nowrap cursor-pointer"
                        >
                          Choose & Reserve
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="rounded-xl bg-white border border-[#E2E7E1] px-6 py-10 text-center text-sm text-[#526058]">
                No available books matched that specific goal yet. Try one of the suggested study
                paths above.
              </div>
            )}

            {result.unavailable_matches.length > 0 && (
              <div className="pt-4 border-t border-[#E2E7E1]">
                <h3 className="text-xs font-semibold text-[#6B7971]">
                  Currently checked out (replaced with available editions above)
                </h3>
                <ul className="mt-2 space-y-1 text-xs text-[#6B7971]">
                  {result.unavailable_matches.map((u) => (
                    <li key={u.book.book_id}>
                      {u.book.title} ({u.book.book_id}) · 0/{u.availability.total_copies} available
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )
      )}
    </div>
  );
}
