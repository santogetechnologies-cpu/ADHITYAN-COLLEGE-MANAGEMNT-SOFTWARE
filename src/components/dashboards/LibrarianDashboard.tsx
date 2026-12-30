import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { 
  BookOpen, 
  Library, 
  Search, 
  Plus, 
  RefreshCw, 
  CheckCircle2, 
  Clock, 
  AlertCircle, 
  QrCode, 
  UserCheck,
  BookmarkCheck,
  Calendar,
  Tag,
  Pencil,
  Trash2,
  Loader2
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { db } from '@/services/supabase/database';
import { supabase } from '@/lib/supabase';
import { LibraryCirculation, LibraryBook, Profile } from '@/types/database.types';
import { InstitutionName } from '@/lib/institution';
import { toast } from 'sonner';
import { BooksCatalogueGallery } from '@/components/library/BooksCatalogueGallery';

const IS_UUID = (v?: string | null): v is string => !!v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

const computeLiveOverdue = (c: LibraryCirculation) => {
  if (c.return_date) {
    return { days: Number(c.overdue_days || 0), fine: Number(c.fine_amount || 0) };
  }
  const dueMs = new Date(c.due_date).getTime();
  const days = Number.isFinite(dueMs) ? Math.max(0, Math.floor((Date.now() - dueMs) / 86400000)) : 0;
  const fine = Math.max(Number(c.fine_amount || 0), days * 5);
  return { days, fine };
};

export default function LibrarianDashboard() {
  const navigate = useNavigate();
  const [circulations, setCirculations] = useState<LibraryCirculation[]>([]);
  const [books, setBooks] = useState<LibraryBook[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'all' | 'active' | 'overdue' | 'catalog'>('all');
  const [issueModalOpen, setIssueModalOpen] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const [matchedBorrower, setMatchedBorrower] = useState<Profile | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupResolvedQuery, setLookupResolvedQuery] = useState('');
  const lookupSeqRef = useRef(0);
  const [genres, setGenres] = useState<string[]>(['Textbook', 'Reference', 'E-Resource', 'Research Paper']);
  const [genreModalOpen, setGenreModalOpen] = useState(false);
  const [newGenreName, setNewGenreName] = useState('');
  const [savingGenres, setSavingGenres] = useState(false);
  const [bookModalOpen, setBookModalOpen] = useState(false);
  const [editingBook, setEditingBook] = useState<LibraryBook | null>(null);
  const [savingBook, setSavingBook] = useState(false);
  const [bookForm, setBookForm] = useState({
    title: '',
    author: '',
    isbn: '',
    category: 'Textbook',
    subject: 'General Science',
    type: 'Physical',
    total_copies: '' as string | number,
  });

  // Issue book form
  const [formData, setFormData] = useState({
    selected_book_id: '',
    book_title: '',
    accession_no: '',
    user_name: '',
    roll_number: '',
    user_role: 'Student',
    due_days: 14 as string | number,
  });

  const isRefreshingRef = useRef(false);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = useCallback(async (options?: { manual?: boolean }) => {
    if (isRefreshingRef.current) return;
    isRefreshingRef.current = true;
    const isManual = Boolean(options?.manual);
    try {
      if (isManual) setRefreshing(true);
      else setLoading(true);

      const results = await Promise.allSettled([
        db.getLibraryCirculation(),
        db.getLibraryBooks(),
        db.getAllProfiles(),
        db.getStudentDirectory(),
        db.getLibraryStaffDirectory(),
        db.getLibraryGenres(),
      ]);

      const [circRes, booksRes, profilesRes, studentDirRes, staffDirRes, genreRes] = results;
      const errors: string[] = [];

      if (circRes.status === 'fulfilled') setCirculations(circRes.value || []);
      else errors.push('circulation records');

      if (booksRes.status === 'fulfilled') setBooks(booksRes.value || []);
      else errors.push('books catalogue');

      const studentDir = studentDirRes.status === 'fulfilled' ? studentDirRes.value || [] : [];
      const staffDir = staffDirRes.status === 'fulfilled' ? staffDirRes.value || [] : [];
      const profilesData = profilesRes.status === 'fulfilled' ? profilesRes.value || [] : [];

      if (profilesRes.status !== 'fulfilled' && studentDirRes.status !== 'fulfilled') {
        errors.push('student & staff directory');
      } else if (profilesRes.status !== 'fulfilled') {
        errors.push('staff profiles');
      } else if (studentDirRes.status !== 'fulfilled') {
        errors.push('student directory');
      }

      const staffMap = new Map(staffDir.map(s => [s.user_id, s]));
      const studentMap = new Map(studentDir.map(s => [s.id, s]));
      const seenProfileIds = new Set<string>();
      const seenStudentIds = new Set<string>();

      const mergedProfiles: Profile[] = profilesData
        .filter(p => p.role !== 'parent')
        .map(p => {
          seenProfileIds.add(p.id);
          const st = studentMap.get(p.id);
          const sf = staffMap.get(p.id);
          const sid = (p as any).student_id || (st as any)?.student_id || null;
          if (sid) seenStudentIds.add(String(sid).toLowerCase());
          return {
            ...p,
            student_id: sid,
            roll_number: (p as any).roll_number || (st as any)?.roll_number || sid || null,
            employee_code: sf?.employee_code || (p as any).login_id || null,
            department: p.department || sf?.department || st?.department || '',
            class_name: p.class_name || st?.class_name || '',
          } as Profile;
        });

      // Ensure ALL students from `students` table are searchable even when `profiles` is RLS-restricted.
      for (const st of studentDir) {
        const sid = (st as any).student_id ? String((st as any).student_id).toLowerCase() : '';
        if ((st.id && seenProfileIds.has(st.id)) || (sid && seenStudentIds.has(sid))) {
          continue;
        }
        mergedProfiles.push({
          ...st,
          role: 'student',
          student_id: (st as any).student_id || null,
          roll_number: (st as any).roll_number || (st as any).student_id || null,
        } as Profile);
      }

      setProfiles(mergedProfiles);

      if (genreRes.status === 'fulfilled') {
        setGenres(genreRes.value || ['Textbook', 'Reference', 'E-Resource', 'Research Paper']);
      }

      if (errors.length > 0) {
        console.warn('Partial failure loading library data:', errors.join(', '));
        if (isManual) {
          toast.error(`Some data could not be refreshed: ${errors.join(', ')}. Existing data was kept.`);
        }
      } else if (isManual) {
        toast.success('Library data refreshed.');
      }
    } catch (err: any) {
      console.warn('Failed to load library circulation data:', err);
      toast.error(err?.message || 'Failed to refresh library data. Existing data was kept.');
    } finally {
      isRefreshingRef.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const findStudentByStudentId = useCallback((studentId: string): Profile | null => {
    const q = studentId.trim().toLowerCase();
    if (!q) return null;
    const students = profiles.filter(p => p.role === 'student');
    return (
      students.find(p => (p as any).student_id && String((p as any).student_id).trim().toLowerCase() === q) ||
      students.find(p => (p as any).roll_number && String((p as any).roll_number).trim().toLowerCase() === q) ||
      students.find(p => p.email && p.email.trim().toLowerCase() === q) ||
      students.find(p => p.id && p.id.toLowerCase() === q) ||
      null
    );
  }, [profiles]);

  const findStaffByStaffId = useCallback((staffId: string): Profile | null => {
    const q = staffId.trim().toLowerCase();
    if (!q) return null;
    const staff = profiles.filter(p => p.role !== 'student' && p.role !== 'parent');
    return (
      staff.find(p =>
        ((p as any).employee_code && String((p as any).employee_code).toLowerCase() === q) ||
        ((p as any).login_id && String((p as any).login_id).toLowerCase() === q) ||
        (p.email && p.email.toLowerCase() === q) ||
        p.id.toLowerCase() === q
      ) || null
    );
  }, [profiles]);

  const handleIdentifierChange = (val: string, roleOverride?: string) => {
    const activeRole = roleOverride ?? formData.user_role;
    const isStudent = activeRole === 'Student';
    const match = isStudent ? findStudentByStudentId(val) : findStaffByStaffId(val);
    setLookupError(null);
    setLookupLoading(false);
    setLookupResolvedQuery(match ? val.trim() : '');
    setMatchedBorrower(match);
    setFormData(prev => ({
      ...prev,
      roll_number: val,
      user_role: activeRole,
      user_name: match ? (match.name || '') : '',
      due_days: isStudent ? 14 : 30,
    }));
  };

  // Live Supabase fallback lookup when a Student ID is entered and not found in the preloaded list
  useEffect(() => {
    if (!issueModalOpen || formData.user_role !== 'Student') return;
    const raw = formData.roll_number.trim();
    if (!raw) {
      setLookupLoading(false);
      setLookupError(null);
      setLookupResolvedQuery('');
      return;
    }

    const localMatch = findStudentByStudentId(raw);
    if (localMatch) {
      setMatchedBorrower(localMatch);
      setLookupLoading(false);
      setLookupError(null);
      setLookupResolvedQuery(raw);
      setFormData(prev => (prev.user_name === (localMatch.name || '') ? prev : { ...prev, user_name: localMatch.name || '' }));
      return;
    }

    const seq = ++lookupSeqRef.current;
    setLookupLoading(true);
    setLookupError(null);

    const timer = window.setTimeout(async () => {
      try {
        const sb: any = supabase;
        const safe = raw.replace(/[,()]/g, '').trim();
        let query = sb
          .from('students')
          .select('id, user_id, student_id, roll_number, name, email, phone, department, class_name, status')
          .limit(5);

        if (IS_UUID(safe)) {
          query = query.or(`id.eq.${safe},user_id.eq.${safe}`);
        } else {
          query = query.or(`student_id.ilike.${safe},roll_number.ilike.${safe},email.ilike.${safe}`);
        }

        const { data, error } = await query;
        if (seq !== lookupSeqRef.current) return;
        if (error) {
          throw new Error(error.message || 'Unable to query student records.');
        }

        const row = Array.isArray(data) && data.length > 0 ? data[0] : null;
        if (row) {
          const resolved: Profile = {
            id: row.user_id || '',
            name: row.name || '',
            email: row.email || '',
            phone: row.phone || '',
            role: 'student',
            department: row.department || '',
            class_name: row.class_name || '',
            status: row.status || 'active',
            student_id: row.student_id || '',
            roll_number: row.roll_number || row.student_id || '',
          } as Profile;
          setMatchedBorrower(resolved);
          setFormData(prev => ({ ...prev, user_name: resolved.name || '' }));
        } else {
          setMatchedBorrower(null);
        }
        setLookupResolvedQuery(raw);
      } catch (err: any) {
        if (seq !== lookupSeqRef.current) return;
        setMatchedBorrower(null);
        setLookupError(err?.message || 'Failed to look up Student ID in Supabase.');
        setLookupResolvedQuery(raw);
      } finally {
        if (seq === lookupSeqRef.current) {
          setLookupLoading(false);
        }
      }
    }, 250);

    return () => window.clearTimeout(timer);
  }, [issueModalOpen, formData.user_role, formData.roll_number, findStudentByStudentId]);

  const handleReturnBook = async (id: string, overdueDays: number, fine: number) => {
    const success = await db.returnLibraryBook(id, fine > 0, overdueDays, fine);
    if (success) {
      toast.success(fine > 0 ? `Book returned (Fine: ₹${fine})` : 'Book returned successfully');
      await loadData();
    } else {
      toast.error('Failed to process book return');
    }
  };

  const handleAddGenre = async () => {
    const trimmed = newGenreName.trim();
    if (!trimmed) return;
    if (genres.some(g => g.toLowerCase() === trimmed.toLowerCase())) {
      toast.info(`Genre "${trimmed}" already exists`);
      return;
    }
    setSavingGenres(true);
    const updated = [...genres, trimmed];
    const ok = await db.saveLibraryGenres(updated);
    setSavingGenres(false);
    if (ok) {
      setGenres(updated);
      setNewGenreName('');
      toast.success(`Added genre "${trimmed}"`);
    } else {
      toast.error('Failed to save genre');
    }
  };

  const handleDeleteGenre = async (genre: string) => {
    setSavingGenres(true);
    const updated = genres.filter(g => g !== genre);
    const ok = await db.saveLibraryGenres(updated);
    setSavingGenres(false);
    if (ok) {
      setGenres(updated);
      toast.success(`Removed genre "${genre}"`);
    } else {
      toast.error('Failed to remove genre');
    }
  };

  const openAddBookModal = () => {
    setEditingBook(null);
    setBookForm({
      title: '',
      author: '',
      isbn: '',
      category: genres[0] || 'Textbook',
      subject: 'General Science',
      type: 'Physical',
      total_copies: 10,
    });
    setBookModalOpen(true);
  };

  const openEditBookModal = (b: LibraryBook) => {
    setEditingBook(b);
    setBookForm({
      title: b.title || '',
      author: b.author || '',
      isbn: b.isbn || '',
      category: b.category || genres[0] || 'Textbook',
      subject: b.subject || 'General Science',
      type: b.type || 'Physical',
      total_copies: Number(b.total_copies ?? 1),
    });
    setBookModalOpen(true);
  };

  const handleSaveBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookForm.title.trim() || !bookForm.author.trim()) {
      toast.error('Title and Author are required');
      return;
    }
    setSavingBook(true);
    try {
      if (editingBook) {
        const diff = bookForm.total_copies - Number(editingBook.total_copies ?? 0);
        const nextAvail = Math.max(0, Math.min(bookForm.total_copies, Number(editingBook.available_copies ?? 0) + diff));
        const res = await db.updateLibraryBook(editingBook.id, {
          title: bookForm.title.trim(),
          author: bookForm.author.trim(),
          isbn: bookForm.isbn.trim() || editingBook.isbn,
          category: bookForm.category,
          subject: bookForm.subject.trim() || 'General Science',
          type: bookForm.type as any,
          total_copies: bookForm.total_copies,
          available_copies: nextAvail,
          status: nextAvail > 0 ? 'Available' : 'Issued',
        });
        if (!res) throw new Error('Update failed');
        toast.success(`Updated "${bookForm.title.trim()}"`);
      } else {
        const code = `BK${Date.now().toString().slice(-4)}`;
        const res = await db.addLibraryBook({
          book_code: code,
          title: bookForm.title.trim(),
          author: bookForm.author.trim(),
          isbn: bookForm.isbn.trim() || `978-0-${Date.now().toString().slice(-6)}`,
          category: bookForm.category,
          subject: bookForm.subject.trim() || 'General Science',
          class_level: 'All Classes',
          type: bookForm.type as any,
          status: 'Available',
          total_copies: bookForm.total_copies,
          available_copies: bookForm.total_copies,
          published_year: new Date().getFullYear(),
          publisher: 'Adithyan College Central Library',
        });
        if (!res) throw new Error('Insert failed');
        toast.success(`Added "${bookForm.title.trim()}" to catalog`);
      }
      setBookModalOpen(false);
      await loadData();
    } catch (err: any) {
      toast.error(err?.message || 'Could not save book');
    } finally {
      setSavingBook(false);
    }
  };

  const handleRenewBook = async (id: string, title: string) => {
    const success = await db.renewLibraryCirculation(id, 14);
    if (success) {
      toast.success(`Renewed "${title}" for 14 days`);
      await loadData();
    } else {
      toast.error('Could not renew this issue');
    }
  };

  const handleIssueBook = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIssuing(true);
      const today = new Date();
      const dueDate = new Date(today.getTime() + formData.due_days * 86400000);

      const isStudent = formData.user_role === 'Student';
      const matchedProfile = matchedBorrower || (isStudent ? findStudentByStudentId(formData.roll_number) : findStaffByStaffId(formData.roll_number));
      const resolvedUserId = matchedProfile?.id && IS_UUID(matchedProfile.id) ? matchedProfile.id : undefined;
      const resolvedBookId = IS_UUID(formData.selected_book_id) ? formData.selected_book_id : undefined;

      const newCirc: Partial<LibraryCirculation> = {
        book_id: resolvedBookId,
        book_title: formData.book_title,
        accession_no: formData.accession_no || `ACC-${Date.now().toString().slice(-6)}`,
        user_id: resolvedUserId,
        user_name: formData.user_name || matchedProfile?.name || 'Borrower',
        user_role: formData.user_role,
        issue_date: today.toISOString().split('T')[0],
        due_date: dueDate.toISOString().split('T')[0],
        overdue_days: 0,
        fine_amount: 0,
        fine_paid: false,
        status: 'Issued'
      };

      const res = await db.issueLibraryCirculation(newCirc);
      if (res) {
        toast.success(`Issued "${newCirc.book_title}" to ${newCirc.user_name}`);
        await loadData();
        setMatchedBorrower(null);
        setFormData({
          selected_book_id: '',
          book_title: '',
          accession_no: '',
          user_name: '',
          roll_number: '',
          user_role: 'Student',
          due_days: 14,
        });
        setIssueModalOpen(false);
      } else {
        toast.error('Failed to issue book. Check permissions or fields.');
      }
    } catch (err: any) {
      console.error('Error issuing book:', err);
      toast.error(err?.message || 'Error issuing book');
    } finally {
      setIssuing(false);
    }
  };

  const activeIssues = useMemo(() => circulations.filter(c => !c.return_date), [circulations]);
  const overdueIssues = useMemo(() => activeIssues.filter(c => computeLiveOverdue(c).days > 0), [activeIssues]);

  const filtered = useMemo(() => {
    let base = circulations;
    if (activeTab === 'active') base = activeIssues;
    if (activeTab === 'overdue') base = overdueIssues;
    if (!searchQuery) return base;
    const q = searchQuery.toLowerCase();
    return base.filter(c => 
      c.book_title.toLowerCase().includes(q) ||
      c.accession_no.toLowerCase().includes(q) ||
      c.user_name.toLowerCase().includes(q)
    );
  }, [circulations, activeIssues, overdueIssues, activeTab, searchQuery]);

  const filteredCatalog = useMemo(() => {
    if (!searchQuery) return books;
    const q = searchQuery.toLowerCase();
    return books.filter(b =>
      b.title.toLowerCase().includes(q) ||
      (b.author || '').toLowerCase().includes(q) ||
      (b.book_code || '').toLowerCase().includes(q) ||
      (b.isbn || '').toLowerCase().includes(q)
    );
  }, [books, searchQuery]);

  return (
    <div className="space-y-6">
      {/* Top Directorate Banner */}
      <div className="bg-white p-5 border border-slate-200/80 rounded-2xl shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center space-x-3">
          <div className="w-11 h-11 rounded-xl bg-[#071E47] text-white flex items-center justify-center font-bold text-base shadow-xs">
            <Library className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Central Library & Resource Circulation Desk
            </h1>
            <p className="text-xs text-slate-500">
              <InstitutionName /> | Central Medical & Clinical Resource Library
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-end">
          <Button variant="outline" size="sm" onClick={() => setGenreModalOpen(true)} className="h-9 text-xs">
            <Tag className="w-3.5 h-3.5 mr-1.5" /> Manage Genres ({genres.length})
          </Button>
          <Button variant="outline" size="sm" onClick={openAddBookModal} className="h-9 text-xs">
            <Plus className="w-3.5 h-3.5 mr-1.5" /> Add Book
          </Button>
          <Button variant="outline" size="sm" onClick={() => navigate('/library-management')} className="h-9 text-xs">
            <BookOpen className="w-3.5 h-3.5 mr-1.5" /> Full Library System
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadData({ manual: true })}
            disabled={refreshing || loading}
            className="h-9 text-xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${refreshing || loading ? 'animate-spin' : ''}`} />
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </Button>
          <Button
            size="sm"
            onClick={() => { setMatchedBorrower(null); setIssueModalOpen(true); }}
            className="h-9 text-xs font-semibold bg-[#1D61E7] hover:bg-blue-700 text-white shadow-xs"
          >
            <Plus className="w-3.5 h-3.5 mr-1.5" /> Issue Book / Journal
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="bg-white border-slate-200/80 shadow-2xs">
          <CardContent className="p-4 space-y-1">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium uppercase tracking-wider">Total Cataloged Volumes</span>
              <BookOpen className="w-4 h-4 text-primary" />
            </div>
            <div className="text-2xl font-black text-slate-900">{books.reduce((s, b: any) => s + Number(b.total_copies ?? b.copies ?? 1), 0)}</div>
            <span className="text-[11px] text-slate-500">{books.length} titles</span>
          </CardContent>
        </Card>

        <Card className="bg-white border-slate-200/80 shadow-2xs">
          <CardContent className="p-4 space-y-1">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium uppercase tracking-wider">Currently Issued</span>
              <Clock className="w-4 h-4 text-blue-600" />
            </div>
            <div className="text-2xl font-black text-slate-900">{activeIssues.length}</div>
            <span className="text-[11px] text-slate-500">To Students & Faculty</span>
          </CardContent>
        </Card>

        <Card className="bg-white border-slate-200/80 shadow-2xs">
          <CardContent className="p-4 space-y-1">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium uppercase tracking-wider">Overdue Alerts</span>
              <AlertCircle className="w-4 h-4 text-rose-600" />
            </div>
            <div className="text-2xl font-black text-rose-700">{overdueIssues.length}</div>
            <span className="text-[11px] text-slate-500">₹ 5 / day fine applicable</span>
          </CardContent>
        </Card>

        <Card className="bg-white border-slate-200/80 shadow-2xs">
          <CardContent className="p-4 space-y-1">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium uppercase tracking-wider">Digital IEEE / DELNET</span>
              <BookmarkCheck className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-black text-emerald-800">Active</div>
            <span className="text-[11px] text-emerald-600 font-semibold">Campus Intranet Access</span>
          </CardContent>
        </Card>
      </div>

      {/* Circulation & Catalog Section */}
      <Card className="bg-white border-slate-200/80 shadow-2xs">
        <CardHeader className="pb-3 border-b border-slate-100 flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base font-bold text-slate-900">
                {activeTab === 'catalog'
                  ? `Books Catalogue (${books.length})`
                  : `Library Book Circulation Ledger (${filtered.length})`}
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                {activeTab === 'catalog'
                  ? 'Browse available, issued, and out-of-stock books with cover artwork and detailed catalog information.'
                  : 'Track active issues, renewals, return dates, borrower authorizations, and overdue fines.'}
              </CardDescription>
            </div>

            {activeTab !== 'catalog' && (
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <Input
                  placeholder="Search by accession # / title / borrower..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9 h-8 text-xs bg-slate-50/50"
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {([
              { key: 'all', label: `All Circulation (${circulations.length})` },
              { key: 'active', label: `Active Issues (${activeIssues.length})` },
              { key: 'overdue', label: `Overdue (${overdueIssues.length})` },
              { key: 'catalog', label: `Catalog (${books.length})` },
            ] as const).map(tab => (
              <Button
                key={tab.key}
                type="button"
                variant={activeTab === tab.key ? 'default' : 'outline'}
                size="sm"
                onClick={() => setActiveTab(tab.key)}
                className="h-7 text-[11px]"
              >
                {tab.label}
              </Button>
            ))}
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {activeTab === 'catalog' ? (
            <BooksCatalogueGallery books={books} />
          ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold tracking-wider">
                <tr>
                  <th className="p-3">Accession No.</th>
                  <th className="p-3">Book Title</th>
                  <th className="p-3">Borrower Details</th>
                  <th className="p-3">Issue Date</th>
                  <th className="p-3">Due Date</th>
                  <th className="p-3">Overdue Fine</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((c) => {
                  const isReturned = !!c.return_date;
                  const live = computeLiveOverdue(c);
                  const isOverdue = !isReturned && live.days > 0;
                  const matchedBook = books.find(
                    (bk) =>
                      (c.book_id && bk.id === c.book_id) ||
                      (c.accession_no && (bk as any).accession_no === c.accession_no) ||
                      (c.book_title && bk.title?.trim().toLowerCase() === c.book_title.trim().toLowerCase())
                  );
                  const displayBookId =
                    c.accession_no ||
                    (matchedBook as any)?.accession_no ||
                    matchedBook?.isbn ||
                    matchedBook?.id?.slice(0, 8).toUpperCase() ||
                    c.book_id ||
                    '—';
                  const displayBookTitle = matchedBook?.title || c.book_title || '—';
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="p-3 font-mono font-bold text-slate-900">
                        {displayBookId}
                      </td>
                      <td className="p-3 font-semibold text-slate-900 max-w-xs truncate">
                        {displayBookTitle}
                      </td>
                      <td className="p-3">
                        <div className="font-bold text-slate-900">{c.user_name}</div>
                        <div className="text-[10px] text-slate-500">{c.user_role}</div>
                      </td>
                      <td className="p-3 font-mono text-slate-600 text-[11px]">{c.issue_date}</td>
                      <td className="p-3 font-mono text-slate-600 text-[11px]">{c.due_date}</td>
                      <td className="p-3 font-mono text-xs">
                        {live.fine > 0 ? (
                          <span className="font-bold text-rose-600">₹ {live.fine} ({live.days}d)</span>
                        ) : (
                          <span className="text-slate-400">₹ 0</span>
                        )}
                      </td>
                      <td className="p-3">
                        <Badge
                          className={`text-[10px] font-semibold ${
                            isReturned
                              ? 'bg-slate-100 text-slate-700 border-slate-200'
                              : isOverdue
                              ? 'bg-rose-100 text-rose-800 border-rose-200'
                              : 'bg-emerald-100 text-emerald-800 border-emerald-200'
                          }`}
                        >
                          {isReturned ? 'Returned' : isOverdue ? 'Overdue' : 'Active Issue'}
                        </Badge>
                      </td>
                      <td className="p-3 text-right">
                        {!isReturned && (
                          <div className="flex justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleRenewBook(c.id, c.book_title)}
                              className="h-7 px-2 text-[11px]"
                            >
                              Renew +14d
                            </Button>
                            <Button
                              size="sm"
                              onClick={() => handleReturnBook(c.id, live.days, live.fine)}
                              className="h-7 px-2.5 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                            >
                              <CheckCircle2 className="w-3 h-3 mr-1" />
                              Return Book
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          )}
        </CardContent>
      </Card>

      {/* Issue Book Modal */}
      <Dialog open={issueModalOpen} onOpenChange={setIssueModalOpen}>
        <DialogContent className="max-w-md bg-white p-6 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center space-x-2">
              <BookOpen className="w-4 h-4 text-primary" />
              <span>Issue Library Book / Volume</span>
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleIssueBook} className="space-y-3 pt-2 text-xs">
            {books.length > 0 && (
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Select Library Catalog Title</label>
                <select
                  value={formData.selected_book_id}
                  onChange={(e) => {
                    const bk = books.find(b => b.id === e.target.value);
                    if (bk) {
                      setFormData(prev => ({
                        ...prev,
                        selected_book_id: bk.id,
                        book_title: bk.title,
                        accession_no: bk.book_code || bk.isbn || prev.accession_no || `ACC-${Date.now().toString().slice(-6)}`
                      }));
                    } else {
                      setFormData(prev => ({ ...prev, selected_book_id: '' }));
                    }
                  }}
                  className="w-full h-8 px-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">-- Choose from available catalog ({books.length} titles) --</option>
                  {books.map(b => (
                    <option key={b.id} value={b.id} disabled={(b.available_copies ?? 0) <= 0}>
                      {b.title} (Available: {b.available_copies ?? 0}/{b.total_copies ?? 1}) {(b.available_copies ?? 0) <= 0 ? '[OUT OF STOCK]' : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Accession Barcode #</label>
              <Input
                required
                value={formData.accession_no}
                onChange={(e) => setFormData({ ...formData, accession_no: e.target.value })}
                className="h-8 text-xs font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Book Title</label>
              <Input
                required
                value={formData.book_title}
                onChange={(e) => setFormData({ ...formData, book_title: e.target.value })}
                className="h-8 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Borrower Role</label>
                <select
                  value={formData.user_role}
                  onChange={(e) => handleIdentifierChange(formData.roll_number, e.target.value)}
                  className="w-full h-8 px-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Student">Student (14 Days)</option>
                  <option value="Teacher">Teaching Faculty (30 Days)</option>
                  <option value="Staff">Non-Teaching Staff</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Loan Duration (Days)</label>
                <Input
                  type="number"
                  min={1}
                  required
                  placeholder="Days"
                  value={formData.due_days}
                  onChange={(e) => setFormData({ ...formData, due_days: e.target.value })}
                  className="h-8 text-xs font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">
                  {formData.user_role === 'Student' ? 'Student ID' : 'Staff ID'}
                </label>
                <Input
                  required
                  placeholder={formData.user_role === 'Student' ? 'Enter Student ID (e.g. 001, STU-2026-001)' : 'Enter Staff ID (e.g. 012) or Email'}
                  value={formData.roll_number}
                  onChange={(e) => handleIdentifierChange(e.target.value)}
                  className="h-8 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Borrower Name</label>
                <Input
                  required
                  placeholder="Auto-fetched from ID"
                  value={formData.user_name}
                  onChange={(e) => setFormData({ ...formData, user_name: e.target.value })}
                  className="h-8 text-xs"
                />
              </div>
            </div>

            {formData.roll_number.trim() && (
              lookupLoading ? (
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-600 text-[11px] flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-primary shrink-0" />
                  Searching student records in Supabase...
                </div>
              ) : lookupError ? (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[11px] flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>Lookup failed: {lookupError}</span>
                </div>
              ) : matchedBorrower ? (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <UserCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                      <p className="font-semibold text-xs truncate">{matchedBorrower.name}</p>
                    </div>
                    <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 text-[10px] shrink-0">
                      Verified
                    </Badge>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] text-emerald-800 pl-6">
                    {(matchedBorrower as any).student_id && (
                      <p>ID: <span className="font-mono font-medium">{(matchedBorrower as any).student_id}</span></p>
                    )}
                    {(matchedBorrower as any).roll_number && (matchedBorrower as any).roll_number !== (matchedBorrower as any).student_id && (
                      <p>Roll No: <span className="font-mono font-medium">{(matchedBorrower as any).roll_number}</span></p>
                    )}
                    {matchedBorrower.class_name && (
                      <p>Class: <span className="font-medium">{matchedBorrower.class_name}</span></p>
                    )}
                    {matchedBorrower.department && (
                      <p>Dept: <span className="font-medium">{matchedBorrower.department}</span></p>
                    )}
                    {matchedBorrower.email && (
                      <p className="truncate">Email: <span className="font-medium">{matchedBorrower.email}</span></p>
                    )}
                    {matchedBorrower.phone && (
                      <p>Phone: <span className="font-medium">{matchedBorrower.phone}</span></p>
                    )}
                  </div>
                </div>
              ) : (formData.user_role !== 'Student' || lookupResolvedQuery === formData.roll_number.trim()) ? (
                <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px]">
                  {formData.user_role === 'Student'
                    ? `No student matched Student ID "${formData.roll_number.trim()}".`
                    : `No staff member matched Staff ID "${formData.roll_number.trim()}".`}
                </div>
              ) : null
            )}

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIssueModalOpen(false)} className="h-8 text-xs">
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={issuing} className="h-8 text-xs bg-[#1D61E7] text-white">
                {issuing ? 'Processing...' : 'Authorize & Issue'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Manage Book Genres Modal */}
      <Dialog open={genreModalOpen} onOpenChange={setGenreModalOpen}>
        <DialogContent className="max-w-md bg-white p-6 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Tag className="w-4 h-4 text-primary" />
              <span>Manage Book Genres</span>
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2 text-xs">
            <div className="flex gap-2">
              <Input
                placeholder="New genre name (e.g. Clinical Anatomy, Fiction)"
                value={newGenreName}
                onChange={(e) => setNewGenreName(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddGenre(); } }}
                className="h-8 text-xs"
              />
              <Button type="button" size="sm" disabled={savingGenres || !newGenreName.trim()} onClick={handleAddGenre} className="h-8 text-xs">
                <Plus className="w-3.5 h-3.5 mr-1" /> Add
              </Button>
            </div>
            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {genres.map((g) => (
                <div key={g} className="flex items-center justify-between px-3 py-2 border rounded-lg bg-slate-50/70">
                  <span className="font-medium text-slate-800">{g}</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={savingGenres || genres.length <= 1}
                    onClick={() => handleDeleteGenre(g)}
                    className="h-6 w-6 p-0 text-rose-600 hover:text-rose-700"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Add / Edit Book Modal */}
      <Dialog open={bookModalOpen} onOpenChange={setBookModalOpen}>
        <DialogContent className="max-w-md bg-white p-6 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-primary" />
              <span>{editingBook ? 'Edit Library Book' : 'Add Library Book'}</span>
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveBook} className="space-y-3 pt-2 text-xs">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Book Title *</label>
              <Input required value={bookForm.title} onChange={(e) => setBookForm({ ...bookForm, title: e.target.value })} className="h-8 text-xs" />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Author(s) *</label>
              <Input required value={bookForm.author} onChange={(e) => setBookForm({ ...bookForm, author: e.target.value })} className="h-8 text-xs" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Genre *</label>
                <select
                  value={bookForm.category}
                  onChange={(e) => setBookForm({ ...bookForm, category: e.target.value })}
                  className="w-full h-8 px-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  {genres.map(g => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Format Type</label>
                <select
                  value={bookForm.type}
                  onChange={(e) => setBookForm({ ...bookForm, type: e.target.value })}
                  className="w-full h-8 px-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Physical">Physical</option>
                  <option value="Digital">Digital</option>
                  <option value="Interactive">Interactive</option>
                  <option value="Audio">Audio</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">ISBN</label>
                <Input value={bookForm.isbn} onChange={(e) => setBookForm({ ...bookForm, isbn: e.target.value })} className="h-8 text-xs font-mono" />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Total Copies</label>
                <Input type="number" min={1} required placeholder="Copies" value={bookForm.total_copies} onChange={(e) => setBookForm({ ...bookForm, total_copies: e.target.value })} className="h-8 text-xs font-mono" />
              </div>
            </div>
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setBookModalOpen(false)} className="h-8 text-xs">Cancel</Button>
              <Button type="submit" size="sm" disabled={savingBook} className="h-8 text-xs bg-[#1D61E7] text-white">
                {savingBook ? 'Saving...' : (editingBook ? 'Save Changes' : 'Add Book')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

