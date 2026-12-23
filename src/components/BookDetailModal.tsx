import {useEffect, useState} from 'react';
import {MapPin, X} from 'lucide-react';
import {api} from '../api/client.ts';
import type {AvailabilityResult, Book, SimilarBookRecommendation} from '../types.ts';
import {AvailabilityText, BookCover} from './BookCover.tsx';

interface BookDetailModalProps {
  bookId: string | null;
  onClose: () => void;
  onRequestReserve: (book: Book, options?: {originalBookId?: string; isAlternative?: boolean}) => void;
  onSelectBook: (book: Book) => void;
}

export function BookDetailModal({
  bookId,
  onClose,
  onRequestReserve,
  onSelectBook,
}: BookDetailModalProps) {
  const [loading, setLoading] = useState(false);
  const [book, setBook] = useState<Book | null>(null);
  const [availability, setAvailability] = useState<AvailabilityResult | null>(null);
  const [similar, setSimilar] = useState<SimilarBookRecommendation[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!bookId) {
      setBook(null);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getBookById(bookId)
      .then((res) => {
        if (!active) return;
        setBook(res.book);
        setAvailability(res.availability);
        setSimilar(res.similar);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load book details.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [bookId]);

  if (!bookId) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E241C]/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Book details"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white border border-[#E2E7E1] shadow-2xl p-6 sm:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close details"
          className="absolute right-4 top-4 rounded-lg p-2 text-[#526058] hover:bg-[#F7F8F5] hover:text-[#1D2420] cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        {loading && (
          <div className="py-16 text-center text-sm text-[#526058]">
            Checking live shelf availability...
          </div>
        )}

        {error && !loading && (
          <div className="py-12 text-center text-sm text-[#9A342D]">{error}</div>
        )}

        {book && availability && !loading && (
          <div className="space-y-8">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 items-start">
              <div className="sm:col-span-4 flex justify-center sm:justify-start">
                <BookCover book={book} size="lg" />
              </div>

              <div className="sm:col-span-8 pr-6">
                <div className="font-mono text-xs text-[#6B7971]">
                  {book.book_id} · {book.category} · {book.edition}
                </div>
                <h2 className="mt-2 font-display text-2xl sm:text-3xl font-semibold text-[#1D2420] leading-tight">
                  {book.title}
                </h2>
                <p className="mt-1 text-sm text-[#526058]">by {book.author}</p>

                <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
                  <AvailabilityText
                    availableCopies={availability.available_copies}
                    totalCopies={availability.total_copies}
                  />
                  <span className="inline-flex items-center gap-1.5 text-xs text-[#526058]">
                    <MapPin className="h-3.5 w-3.5 text-[#B5944D]" />
                    {availability.shelf_location}
                  </span>
                </div>

                <p className="mt-4 text-sm leading-relaxed text-[#38443D]">{book.description}</p>

                {/* Tabular metadata */}
                <dl className="mt-5 grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-3 pt-4 border-t border-[#E7ECE6] text-xs">
                  <div>
                    <dt className="text-[#6B7971]">ISBN</dt>
                    <dd className="mt-0.5 font-mono text-[#1D2420] tabular-nums">{book.isbn}</dd>
                  </div>
                  <div>
                    <dt className="text-[#6B7971]">Copies Available</dt>
                    <dd className="mt-0.5 font-mono font-medium text-[#1D2420] tabular-nums">
                      {availability.available_copies} of {availability.total_copies}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#6B7971]">Level & Length</dt>
                    <dd className="mt-0.5 text-[#1D2420] capitalize tabular-nums">
                      {book.level} · {book.pages} pages
                    </dd>
                  </div>
                </dl>

                {/* Action */}
                <div className="mt-6 flex flex-wrap items-center gap-3">
                  {availability.is_available ? (
                    <button
                      type="button"
                      onClick={() => onRequestReserve(book)}
                      className="rounded-lg bg-[#174D3B] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#113B2D] transition-colors cursor-pointer"
                    >
                      Reserve Book
                    </button>
                  ) : (
                    <span className="text-sm font-medium text-[#9A342D]">
                      All copies are currently checked out. Select an available alternative below.
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-lg border border-[#D4DDD5] px-4 py-2.5 text-sm font-medium text-[#1D2420] hover:bg-[#F7F8F5] cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>

            {/* Similar available recommendations */}
            <div className="pt-6 border-t border-[#E2E7E1]">
              <h3 className="font-display text-lg font-semibold text-[#1D2420]">
                {availability.is_available
                  ? 'Similar Available Books'
                  : 'Available Alternatives You Can Reserve'}
              </h3>
              <p className="mt-1 text-xs text-[#526058]">
                {availability.is_available
                  ? 'Related titles currently ready on shelf.'
                  : 'BookMate AI never reserves an alternative automatically—choose one explicitly to continue.'}
              </p>

              {similar.length === 0 ? (
                <p className="mt-4 rounded-lg bg-[#F7F8F5] px-4 py-3 text-sm text-[#526058]">
                  No suitable similar available books are currently on shelf for this title.
                </p>
              ) : (
                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {similar.map((item) => (
                    <div
                      key={item.book.book_id}
                      className="flex gap-3 rounded-xl border border-[#E2E7E1] p-3.5 hover:border-[#174D3B]/35 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectBook(item.book)}
                        className="shrink-0 cursor-pointer"
                      >
                        <BookCover book={item.book} size="sm" />
                      </button>
                      <div className="min-w-0 flex-1 flex flex-col justify-between">
                        <div>
                          <button
                            type="button"
                            onClick={() => onSelectBook(item.book)}
                            className="text-left text-sm font-semibold text-[#1D2420] hover:text-[#174D3B] line-clamp-1 cursor-pointer"
                          >
                            {item.book.title}
                          </button>
                          <div className="text-xs text-[#526058] truncate">{item.book.author}</div>
                          <div className="mt-1">
                            <AvailabilityText
                              availableCopies={item.availability.available_copies}
                              totalCopies={item.availability.total_copies}
                            />
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onRequestReserve(item.book, {
                              originalBookId: book.book_id,
                              isAlternative: !availability.is_available,
                            })
                          }
                          className="mt-2 self-start text-xs font-semibold text-[#174D3B] hover:underline cursor-pointer"
                        >
                          {availability.is_available
                            ? 'Request this book'
                            : 'Select this alternative'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
