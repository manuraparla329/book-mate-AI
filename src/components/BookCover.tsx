import {useState} from 'react';
import {BookOpen} from 'lucide-react';
import type {Book} from '../types.ts';

interface BookCoverProps {
  book: Pick<Book, 'title' | 'author' | 'book_id' | 'cover_image' | 'accent_tone' | 'edition'>;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const FALLBACK_BG: Record<Book['accent_tone'], string> = {
  forest: 'from-[#174D3B] to-[#0F3226]',
  sage: 'from-[#5F806B] to-[#2F4A3B]',
  charcoal: 'from-[#2D3532] to-[#1A201E]',
  stone: 'from-[#525E57] to-[#2D3631]',
  pine: 'from-[#1B4A3E] to-[#102E26]',
};

export function BookCover({book, size = 'md', className = ''}: BookCoverProps) {
  const [imageFailed, setImageFailed] = useState(false);

  const dims =
    size === 'sm'
      ? 'w-14 h-20 rounded-md'
      : size === 'lg'
        ? 'w-full max-w-[260px] aspect-[3/4] rounded-xl'
        : 'w-full aspect-[3/4] rounded-lg';

  return (
    <div
      className={`relative overflow-hidden bg-gradient-to-br ${FALLBACK_BG[book.accent_tone]} shadow-[0_6px_18px_-8px_rgba(23,77,59,0.28)] shrink-0 ${dims} ${className}`}
    >
      {!imageFailed && (
        <img
          src={book.cover_image}
          alt={`Hardcover edition for ${book.title}`}
          referrerPolicy="no-referrer"
          onError={() => setImageFailed(true)}
          className="h-full w-full object-cover"
        />
      )}

      {/* Subtle spine lighting & measured typographic label scrim for authentic volume identity */}
      <div className="pointer-events-none absolute inset-y-0 left-0 w-2 bg-gradient-to-r from-black/35 to-transparent" />
      {size !== 'sm' && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#10201A]/92 via-[#10201A]/65 to-transparent px-3 pb-3 pt-8 text-white">
          <div className="font-mono text-[10px] tracking-wide text-[#E7D39F]">{book.book_id}</div>
          <div
            className={`mt-0.5 font-display font-semibold leading-tight text-white ${
              size === 'lg' ? 'text-base line-clamp-3' : 'text-xs line-clamp-2'
            }`}
          >
            {book.title}
          </div>
          {size === 'lg' && (
            <div className="mt-1 text-[11px] text-white/80 truncate">{book.author}</div>
          )}
        </div>
      )}
      {imageFailed && size === 'sm' && (
        <div className="absolute inset-0 flex items-center justify-center text-[#DCEBDD]">
          <BookOpen className="h-5 w-5" />
        </div>
      )}
    </div>
  );
}

export function AvailabilityText({
  availableCopies,
  totalCopies,
  compact = false,
}: {
  availableCopies: number;
  totalCopies: number;
  compact?: boolean;
}) {
  if (availableCopies <= 0) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9A342D] tabular-nums">
        <span>Unavailable</span>
        {!compact && (
          <>
            <span aria-hidden="true" className="text-[#C8BCB9]">
              ·
            </span>
            <span className="text-[#6F5350]">0/{totalCopies} copies</span>
          </>
        )}
      </span>
    );
  }

  const limited = availableCopies <= Math.max(1, Math.floor(totalCopies * 0.4));
  if (limited) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8C6214] tabular-nums">
        <span>Limited</span>
        {!compact && (
          <>
            <span aria-hidden="true" className="text-[#CEBEA0]">
              ·
            </span>
            <span className="text-[#6B5A3A]">
              {availableCopies}/{totalCopies} copies
            </span>
          </>
        )}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#174D3B] tabular-nums">
      <span>Available</span>
      {!compact && (
        <>
          <span aria-hidden="true" className="text-[#B4C8B8]">
            ·
          </span>
          <span className="text-[#4B6156]">
            {availableCopies}/{totalCopies} copies
          </span>
        </>
      )}
    </span>
  );
}
