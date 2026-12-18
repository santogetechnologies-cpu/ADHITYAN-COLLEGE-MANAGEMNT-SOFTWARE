import { useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  BookOpen,
  Search,
  CheckCircle2,
  Clock,
  XCircle,
  Tag,
  User,
  Hash,
  Building2,
  Calendar,
  Layers,
  GraduationCap,
  Sparkles,
} from 'lucide-react';
import type { LibraryBook } from '@/types/database.types';

export type CatalogueBook = LibraryBook & {
  cover_url?: string | null;
  cover_image_url?: string | null;
  image_url?: string | null;
  description?: string | null;
};

export type BookAvailabilityState = 'Available' | 'Issued' | 'Out of Stock';

export function getBookAvailability(book: CatalogueBook): BookAvailabilityState {
  const total = Number(book.total_copies ?? 0);
  const available = Number(book.available_copies ?? 0);
  const status = String(book.status || '').trim();

  if (total <= 0) return 'Out of Stock';
  if (available > 0 && status !== 'Issued') return 'Available';
  if (status === 'Issued' || (total > 0 && available <= 0)) {
    return status === 'Issued' || total > 0 ? 'Issued' : 'Out of Stock';
  }
  return 'Out of Stock';
}

const COVER_PALETTES = [
  'from-slate-900 via-blue-950 to-indigo-900',
  'from-emerald-950 via-teal-900 to-slate-900',
  'from-indigo-950 via-violet-900 to-slate-900',
  'from-amber-950 via-orange-900 to-slate-900',
  'from-cyan-950 via-sky-900 to-slate-900',
];

function getPaletteForBook(book: CatalogueBook): string {
  const seed = String(book.book_code || book.title || '');
  let sum = 0;
  for (let i = 0; i < seed.length; i += 1) sum += seed.charCodeAt(i);
  return COVER_PALETTES[sum % COVER_PALETTES.length];
}

function AvailabilityBadge({ state }: { state: BookAvailabilityState }) {
  if (state === 'Available') {
    return (
      <Badge className="bg-emerald-500/95 text-white border-emerald-400/50 shadow-xs text-[10px] font-semibold gap-1">
        <CheckCircle2 className="w-3 h-3" />
        Available
      </Badge>
    );
  }
  if (state === 'Issued') {
    return (
      <Badge className="bg-amber-500/95 text-white border-amber-400/50 shadow-xs text-[10px] font-semibold gap-1">
        <Clock className="w-3 h-3" />
        Issued
      </Badge>
    );
  }
  return (
    <Badge className="bg-rose-600/95 text-white border-rose-400/50 shadow-xs text-[10px] font-semibold gap-1">
      <XCircle className="w-3 h-3" />
      Out of Stock
    </Badge>
  );
}

function BookCoverVisual({ book }: { book: CatalogueBook }) {
  const [imgFailed, setImgFailed] = useState(false);
  const coverUrl = book.cover_url || book.cover_image_url || book.image_url;
  const palette = getPaletteForBook(book);

  if (coverUrl && !imgFailed) {
    return (
      <img
        src={coverUrl}
        alt={book.title}
        onError={() => setImgFailed(true)}
        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
      />
    );
  }

  return (
    <div className={`w-full h-full bg-gradient-to-br ${palette} p-4 flex flex-col justify-between text-white relative overflow-hidden`}>
      <div className="absolute -right-8 -top-8 w-28 h-28 rounded-full bg-white/5 blur-sm" />
      <div className="absolute -left-6 -bottom-6 w-24 h-24 rounded-full bg-white/5 blur-sm" />
      <div className="relative flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-white/75">
        <span>{book.book_code || 'CAT'}</span>
        <BookOpen className="w-4 h-4 text-white/80" />
      </div>
      <div className="relative my-auto py-2">
        <div className="w-8 h-0.5 bg-white/40 mb-2 rounded-full" />
        <h4 className="font-bold text-sm leading-snug line-clamp-3 text-white drop-shadow-xs">
          {book.title}
        </h4>
      </div>
      <div className="relative text-[11px] text-white/80 truncate border-t border-white/15 pt-2">
        {book.author || 'Library Author'}
      </div>
    </div>
  );
}

interface BooksCatalogueGalleryProps {
  books: CatalogueBook[];
}

export function BooksCatalogueGallery({ books }: BooksCatalogueGalleryProps) {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedAvailability, setSelectedAvailability] = useState<string>('all');
  const [selectedBook, setSelectedBook] = useState<CatalogueBook | null>(null);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const b of books) {
      const cat = String(b.category || 'General').trim();
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [books]);

  const filteredBooks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return books.filter((b) => {
      const cat = String(b.category || 'General').trim();
      const avail = getBookAvailability(b);
      const catMatch = selectedCategory === 'all' || cat === selectedCategory;
      const availMatch = selectedAvailability === 'all' || avail === selectedAvailability;
      const searchMatch =
        !q ||
        b.title.toLowerCase().includes(q) ||
        (b.author || '').toLowerCase().includes(q) ||
        (b.book_code || '').toLowerCase().includes(q) ||
        (b.isbn || '').toLowerCase().includes(q) ||
        (b.subject || '').toLowerCase().includes(q) ||
        cat.toLowerCase().includes(q);
      return catMatch && availMatch && searchMatch;
    });
  }, [books, search, selectedCategory, selectedAvailability]);

  return (
    <div className="p-4 sm:p-6 space-y-6 bg-slate-50/50">
      {/* Prominent Search & Filter Bar */}
      <div className="rounded-2xl bg-white border border-slate-200/80 p-4 shadow-2xs space-y-4">
        <div className="flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search books by title, author, ISBN, subject, or book code…"
              className="pl-10 h-11 text-sm bg-slate-50/70 border-slate-200 rounded-xl focus-visible:ring-blue-600"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', 'Available', 'Issued', 'Out of Stock'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setSelectedAvailability(status)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all border ${
                  selectedAvailability === status
                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {status === 'all' ? 'All Status' : status}
              </button>
            ))}
          </div>
        </div>

        {/* Category Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
          <span className="text-[11px] font-semibold text-slate-500 mr-1 inline-flex items-center gap-1">
            <Tag className="w-3 h-3" /> Categories:
          </span>
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors ${
              selectedCategory === 'all'
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            All ({books.length})
          </button>
          {categories.map(([cat, count]) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                selectedCategory === cat
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {cat} ({count})
            </button>
          ))}
        </div>
      </div>

      {/* Bookstore Card Grid */}
      {filteredBooks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center space-y-2">
          <BookOpen className="w-10 h-10 mx-auto text-slate-300" />
          <p className="text-sm font-semibold text-slate-700">No books match your current search or filter</p>
          <p className="text-xs text-slate-500">Try clearing the search bar or switching categories.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {filteredBooks.map((book) => {
            const availState = getBookAvailability(book);
            return (
              <button
                key={book.id}
                type="button"
                onClick={() => setSelectedBook(book)}
                className="group text-left rounded-2xl border border-slate-200/90 bg-white overflow-hidden shadow-2xs transition-all duration-300 hover:-translate-y-1 hover:shadow-lg focus:outline-none focus:ring-2 focus:ring-blue-600 flex flex-col"
              >
                {/* Book Cover */}
                <div className="relative h-52 w-full overflow-hidden bg-slate-100">
                  <BookCoverVisual book={book} />
                  <div className="absolute top-3 right-3">
                    <AvailabilityBadge state={availState} />
                  </div>
                  <div className="absolute bottom-2.5 left-3">
                    <Badge variant="secondary" className="bg-white/90 backdrop-blur-xs text-slate-800 text-[10px] font-semibold">
                      {book.category || 'General'}
                    </Badge>
                  </div>
                </div>

                {/* Book Metadata */}
                <div className="p-4 flex-1 flex flex-col justify-between space-y-3 w-full">
                  <div className="space-y-1">
                    <h3 className="font-bold text-sm text-slate-900 line-clamp-2 group-hover:text-blue-700 transition-colors">
                      {book.title}
                    </h3>
                    <p className="text-xs text-slate-600 inline-flex items-center gap-1.5 truncate w-full">
                      <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{book.author || 'Unknown Author'}</span>
                    </p>
                  </div>

                  <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                    <span className="font-mono font-semibold text-slate-700">{book.book_code || '—'}</span>
                    <span>
                      {book.available_copies ?? 0} / {book.total_copies ?? 1} copies
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Read-Only Detailed Book View Panel */}
      <Dialog open={!!selectedBook} onOpenChange={(open) => !open && setSelectedBook(null)}>
        <DialogContent className="sm:max-w-2xl overflow-hidden p-0">
          {selectedBook && (
            <div className="grid grid-cols-1 sm:grid-cols-5">
              {/* Left Cover Column */}
              <div className="sm:col-span-2 h-60 sm:h-full min-h-[260px] relative bg-slate-100">
                <BookCoverVisual book={selectedBook} />
                <div className="absolute top-3 left-3">
                  <AvailabilityBadge state={getBookAvailability(selectedBook)} />
                </div>
              </div>

              {/* Right Details Column */}
              <div className="sm:col-span-3 p-6 space-y-4">
                <DialogHeader className="text-left space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className="text-[10px] font-semibold">
                      {selectedBook.category || 'General'}
                    </Badge>
                    <Badge variant="secondary" className="text-[10px] font-semibold">
                      {selectedBook.type || 'Physical'}
                    </Badge>
                  </div>
                  <DialogTitle className="text-lg font-bold text-slate-900 leading-snug">
                    {selectedBook.title}
                  </DialogTitle>
                  <DialogDescription className="text-xs text-slate-600 flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-slate-400" />
                    <span>By {selectedBook.author || 'Unknown Author'}</span>
                  </DialogDescription>
                </DialogHeader>

                <div className="grid grid-cols-2 gap-3 text-xs pt-2 border-t border-slate-100">
                  <div className="space-y-0.5">
                    <span className="text-[11px] text-slate-400 inline-flex items-center gap-1">
                      <Hash className="w-3 h-3" /> Book Code
                    </span>
                    <div className="font-mono font-semibold text-slate-800">{selectedBook.book_code || '—'}</div>
                  </div>
                  <div className="space-y-0.5">
                    <span className="text-[11px] text-slate-400 inline-flex items-center gap-1">
                      <Sparkles className="w-3 h-3" /> ISBN
                    </span>
                    <div className="font-mono font-semibold text-slate-800">{selectedBook.isbn || '—'}</div>
                  </div>
                  <div className="space-y-0.5">
                    <span className="text-[11px] text-slate-400 inline-flex items-center gap-1">
                      <BookOpen className="w-3 h-3" /> Subject
                    </span>
                    <div className="font-medium text-slate-800">{selectedBook.subject || '—'}</div>
                  </div>
                  <div className="space-y-0.5">
                    <span className="text-[11px] text-slate-400 inline-flex items-center gap-1">
                      <GraduationCap className="w-3 h-3" /> Class Level
                    </span>
                    <div className="font-medium text-slate-800">{selectedBook.class_level || 'All Classes'}</div>
                  </div>
                  <div className="space-y-0.5">
                    <span className="text-[11px] text-slate-400 inline-flex items-center gap-1">
                      <Building2 className="w-3 h-3" /> Publisher
                    </span>
                    <div className="font-medium text-slate-800">{selectedBook.publisher || '—'}</div>
                  </div>
                  <div className="space-y-0.5">
                    <span className="text-[11px] text-slate-400 inline-flex items-center gap-1">
                      <Calendar className="w-3 h-3" /> Published Year
                    </span>
                    <div className="font-medium text-slate-800">{selectedBook.published_year || '—'}</div>
                  </div>
                  <div className="space-y-0.5 col-span-2">
                    <span className="text-[11px] text-slate-400 inline-flex items-center gap-1">
                      <Layers className="w-3 h-3" /> Stock Availability
                    </span>
                    <div className="font-semibold text-slate-900">
                      {selectedBook.available_copies ?? 0} available out of {selectedBook.total_copies ?? 1} total copies
                    </div>
                  </div>
                </div>

                {selectedBook.description && (
                  <p className="text-xs text-slate-600 leading-relaxed pt-2 border-t border-slate-100">
                    {selectedBook.description}
                  </p>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
