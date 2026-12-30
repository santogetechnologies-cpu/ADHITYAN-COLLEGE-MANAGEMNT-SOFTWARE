import { useState, useEffect, useCallback } from 'react';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  QrCode,
  Search,
  BookOpen,
  User,
  Clock,
  CheckCircle,
  AlertTriangle,
  Eye,
  Mail,
  Phone,
  Loader2,
  DollarSign,
} from 'lucide-react';
import { QRScannerDialog } from './QRScannerDialog';
import { BookIssueDialog } from './BookIssueDialog';
import { BookReturnDialog } from './BookReturnDialog';
import { format } from 'date-fns';
import { db } from '@/services/supabase/database';
import { supabase } from '@/lib/supabase';
import { toast } from 'sonner';
import { libraryService } from '@/services/libraryService';

const IS_UUID = (v?: string | null): v is string =>
  !!v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

const safeFormatDate = (value?: string | null): string => {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : format(d, 'PPP');
};

const deriveAcademicInfo = (className?: string | null, department?: string | null, currentSemester?: number | null) => {
  const rawClass = String(className || '').trim();
  const rawDept = String(department || '').trim();
  const semMatch = rawClass.match(/sem(?:ester)?\s*(\d+)/i);
  const semNum =
    typeof currentSemester === 'number' && Number.isFinite(currentSemester) && currentSemester > 0
      ? currentSemester
      : semMatch
        ? Number(semMatch[1])
        : null;
  const yearNum = semNum ? Math.ceil(semNum / 2) : null;
  const baseCourse = rawClass
    .replace(/\s*\(\s*semester\s*\d+\s*\)\s*/gi, '')
    .replace(/\s*-\s*year\s*\d+.*$/i, '')
    .trim();
  return {
    department: rawDept || baseCourse || '—',
    course: baseCourse || rawDept || '—',
    semester: semNum ? `Semester ${semNum}` : '—',
    year: yearNum ? `Year ${yearNum}` : '—',
  };
};

interface ReturnMetadata {
  condition?: 'good' | 'damaged' | 'lost';
  notes?: string;
  overdueFine?: number;
  conditionCharge?: number;
  additionalFine?: number;
  additionalFineReason?: string;
  totalFine?: number;
  daysOverdue?: number;
  returnDate?: string;
  recordedAt?: string;
}

interface ResolvedStudentInfo {
  name: string;
  studentId: string;
  rollNo?: string;
  department: string;
  course: string;
  year: string;
  semester: string;
  email: string;
  phone: string;
}

interface IssuedBookItem {
  id: string | number;
  source: 'book_issues' | 'library_circulation';
  bookTitle: string;
  bookId: string;
  studentName: string;
  studentId: string;
  userId?: string;
  rollNo: string;
  class: string;
  issueDate: string;
  dueDate: string;
  returnDate: string | null;
  status: 'Issued' | 'Overdue' | 'Returned' | string;
  daysOverdue: number;
  renewCount: number;
  fineAmount: number;
  returnMetadata?: ReturnMetadata | null;
}

export const BookTracking = () => {
  const [scannerOpen, setScannerOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [classFilter, setClassFilter] = useState('all');
  const [dateRangeFilter, setDateRangeFilter] = useState('all');
  const [totalBooksCount, setTotalBooksCount] = useState<number>(0);

  const [issuedBooks, setIssuedBooks] = useState<IssuedBookItem[]>([]);
  const [reservations, setReservations] = useState<any[]>([]);
  const [detailsItem, setDetailsItem] = useState<IssuedBookItem | null>(null);
  const [detailsStudent, setDetailsStudent] = useState<ResolvedStudentInfo | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);

  const fetchTrackingData = useCallback(async () => {
    try {
      const sb: any = supabase;
      const [dbBooks, dbIssued, dbCirc, metaRes] = await Promise.all([
        db.getLibraryBooks(),
        db.getIssuedBooks(),
        db.getLibraryCirculation(),
        sb.from('app_settings').select('value').eq('key', 'library_return_metadata').maybeSingle(),
      ]);

      const metaMap: Record<string, ReturnMetadata> =
        !metaRes?.error && metaRes?.data?.value && typeof metaRes.data.value === 'object'
          ? (metaRes.data.value as Record<string, ReturnMetadata>)
          : {};

      if (dbBooks && dbBooks.length > 0) {
        setTotalBooksCount(dbBooks.reduce((sum, b) => sum + (b.total_copies || 1), 0));
      } else {
        setTotalBooksCount(0);
      }

      // Build live lookup maps from library_books so Book Name & Book ID always resolve from the catalog
      const bookById = new Map<string, any>();
      const bookByTitle = new Map<string, any>();
      for (const bk of dbBooks || []) {
        if (bk.id) bookById.set(String(bk.id), bk);
        if ((bk as any).accession_no) bookById.set(String((bk as any).accession_no).trim().toLowerCase(), bk);
        if (bk.isbn) bookById.set(String(bk.isbn).trim().toLowerCase(), bk);
        if (bk.title) bookByTitle.set(String(bk.title).trim().toLowerCase(), bk);
      }
      const resolveBook = (bookId?: string | null, bookCode?: string | null, bookTitle?: string | null) => {
        const rawId = String(bookId || '').trim();
        const rawCode = String(bookCode || '').trim();
        const rawTitle = String(bookTitle || '').trim();
        return (
          (rawId && bookById.get(rawId)) ||
          (rawId && bookById.get(rawId.toLowerCase())) ||
          (rawCode && bookById.get(rawCode.toLowerCase())) ||
          (rawTitle && bookByTitle.get(rawTitle.toLowerCase())) ||
          null
        );
      };

      const fromBookIssues: IssuedBookItem[] = (dbIssued || []).map(b => {
        const isRet = b.status === 'Returned' || !!b.return_date;
        const meta = metaMap[String(b.id)] || null;
        const daysOverdue = isRet
          ? Number(meta?.daysOverdue ?? b.days_overdue ?? 0)
          : Math.max(0, Math.floor((new Date().getTime() - new Date(b.due_date).getTime()) / (1000 * 3600 * 24)));
        const effectiveStatus = isRet ? 'Returned' : (daysOverdue > 0 ? 'Overdue' : 'Issued');
        const matched = resolveBook(b.book_id, b.book_code, b.book_title);
        const resolvedTitle = matched?.title || b.book_title || 'Library Book';
        const resolvedBookId =
          b.book_code ||
          matched?.accession_no ||
          matched?.isbn ||
          matched?.id?.slice(0, 8).toUpperCase() ||
          b.book_id ||
          '—';
        return {
          id: b.id,
          source: 'book_issues',
          bookTitle: resolvedTitle,
          bookId: String(resolvedBookId),
          studentName: b.student_name || 'Borrower',
          studentId: b.student_id || '',
          userId: (b as any).user_id || undefined,
          rollNo: b.roll_no || b.student_id || 'N/A',
          class: b.class_name || 'General',
          issueDate: b.issue_date,
          dueDate: b.due_date,
          returnDate: b.return_date || null,
          status: effectiveStatus,
          daysOverdue,
          renewCount: b.renew_count || 0,
          fineAmount: Number((b as any).fine_amount ?? meta?.totalFine ?? 0),
          returnMetadata: meta,
        };
      });

      const fromCirculation: IssuedBookItem[] = (dbCirc || []).map(c => {
        const isRet = c.status === 'Returned' || !!c.return_date;
        const meta = metaMap[String(c.id)] || null;
        const daysOverdue = isRet
          ? Number(meta?.daysOverdue ?? c.overdue_days ?? 0)
          : Math.max(0, Math.floor((new Date().getTime() - new Date(c.due_date).getTime()) / (1000 * 3600 * 24)));
        const effectiveStatus = isRet ? 'Returned' : (daysOverdue > 0 ? 'Overdue' : 'Issued');
        const matched = resolveBook(c.book_id, c.accession_no, c.book_title);
        const resolvedTitle = matched?.title || c.book_title || 'Library Book';
        const resolvedBookId =
          c.accession_no ||
          matched?.accession_no ||
          matched?.isbn ||
          matched?.id?.slice(0, 8).toUpperCase() ||
          c.book_id ||
          '—';
        return {
          id: c.id,
          source: 'library_circulation',
          bookTitle: resolvedTitle,
          bookId: String(resolvedBookId),
          studentName: c.user_name || 'Borrower',
          studentId: c.user_id || '',
          userId: c.user_id || undefined,
          rollNo: c.user_role || 'Member',
          class: c.user_role || 'General',
          issueDate: c.issue_date,
          dueDate: c.due_date,
          returnDate: c.return_date || null,
          status: effectiveStatus,
          daysOverdue,
          renewCount: 0,
          fineAmount: Number(c.fine_amount ?? meta?.totalFine ?? 0),
          returnMetadata: meta,
        };
      });

      const combined = [...fromBookIssues, ...fromCirculation].sort(
        (a, b) => new Date(b.issueDate || 0).getTime() - new Date(a.issueDate || 0).getTime()
      );
      setIssuedBooks(combined);
    } catch (err) {
      console.error('Failed to load library tracking records:', err);
    }
  }, []);

  useEffect(() => {
    fetchTrackingData();
  }, [fetchTrackingData]);

  // Fetch complete actual student details from Supabase when View Details opens
  useEffect(() => {
    if (!detailsItem) {
      setDetailsStudent(null);
      setDetailsError(null);
      setDetailsLoading(false);
      return;
    }

    let cancelled = false;
    const loadStudentDetails = async () => {
      setDetailsLoading(true);
      setDetailsError(null);
      try {
        const sb: any = supabase;
        const candidates = [detailsItem.studentId, detailsItem.userId, detailsItem.rollNo]
          .map((v) => String(v || '').trim())
          .filter((v) => v && !['stu', 'n/a', 'null', 'undefined', 'member', 'student'].includes(v.toLowerCase()));

        let row: any = null;
        for (const token of candidates) {
          const safe = token.replace(/[,()]/g, '').trim();
          if (!safe) continue;
          let query = sb
            .from('students')
            .select('id, user_id, student_id, roll_number, name, email, phone, department, class_name, current_semester, status')
            .limit(1);

          if (IS_UUID(safe)) {
            query = query.or(`id.eq.${safe},user_id.eq.${safe}`);
          } else {
            query = query.or(`student_id.ilike.${safe},roll_number.ilike.${safe},email.ilike.${safe}`);
          }

          const { data, error } = await query;
          if (error) throw new Error(error.message || 'Failed to fetch student details.');
          if (Array.isArray(data) && data.length > 0) {
            row = data[0];
            break;
          }
        }

        if (!row && detailsItem.studentName && detailsItem.studentName !== 'Borrower') {
          const { data } = await sb
            .from('students')
            .select('id, user_id, student_id, roll_number, name, email, phone, department, class_name, current_semester, status')
            .ilike('name', detailsItem.studentName.trim())
            .limit(1);
          if (Array.isArray(data) && data.length > 0) {
            row = data[0];
          }
        }

        if (cancelled) return;
        if (row) {
          const acad = deriveAcademicInfo(row.class_name, row.department, row.current_semester);
          setDetailsStudent({
            name: row.name || detailsItem.studentName,
            studentId: row.student_id || detailsItem.studentId || '—',
            rollNo: row.roll_number || undefined,
            department: acad.department,
            course: acad.course,
            year: acad.year,
            semester: acad.semester,
            email: row.email || '—',
            phone: row.phone || '—',
          });
        } else {
          const acad = deriveAcademicInfo(detailsItem.class, null, null);
          setDetailsStudent({
            name: detailsItem.studentName,
            studentId: detailsItem.studentId || '—',
            rollNo: detailsItem.rollNo && detailsItem.rollNo !== 'N/A' ? detailsItem.rollNo : undefined,
            department: acad.department,
            course: acad.course,
            year: acad.year,
            semester: acad.semester,
            email: '—',
            phone: '—',
          });
        }
      } catch (err: any) {
        if (cancelled) return;
        setDetailsError(err?.message || 'Unable to load student details.');
        const acad = deriveAcademicInfo(detailsItem.class, null, null);
        setDetailsStudent({
          name: detailsItem.studentName,
          studentId: detailsItem.studentId || '—',
          rollNo: detailsItem.rollNo && detailsItem.rollNo !== 'N/A' ? detailsItem.rollNo : undefined,
          department: acad.department,
          course: acad.course,
          year: acad.year,
          semester: acad.semester,
          email: '—',
          phone: '—',
        });
      } finally {
        if (!cancelled) setDetailsLoading(false);
      }
    };

    void loadStudentDetails();
    return () => {
      cancelled = true;
    };
  }, [detailsItem]);

  // Real-time synchronization for book checkouts, returns, and catalog adjustments
  useRealtimeSubscription({ table: 'book_issues', onChange: fetchTrackingData, onReconnect: fetchTrackingData });
  useRealtimeSubscription({ table: 'library_circulation', onChange: fetchTrackingData, onReconnect: fetchTrackingData });
  useRealtimeSubscription({ table: 'library_books', onChange: fetchTrackingData, onReconnect: fetchTrackingData });

  // The dialogs save through the server; the list is simply reloaded from the database
  // (no optimistic rows, no second write).
  const handleBookIssued = () => { void fetchTrackingData(); };
  const handleBookReturned = () => { void fetchTrackingData(); };

  const handleRenew = async (book: IssuedBookItem) => {
    try {
      if (book.source === 'library_circulation') {
        const ok = await db.renewLibraryCirculation(String(book.id), 14);
        if (!ok) throw new Error('Could not renew this circulation record');
        toast.success(`Renewed "${book.bookTitle}" for 14 days`);
      } else {
        const r = await libraryService.renewBook(String(book.id));
        toast.success(`Renewed "${book.bookTitle}" until ${r.due_date}`);
      }
      await fetchTrackingData();
    } catch (err: any) {
      toast.error(err?.message || 'Could not renew this book');
    }
  };

  const handleCirculationReturn = async (book: IssuedBookItem) => {
    try {
      const fine = book.daysOverdue * 5;
      const ok = await db.returnLibraryBook(String(book.id), fine > 0, book.daysOverdue, fine);
      if (!ok) throw new Error('Failed to return book');
      toast.success(fine > 0 ? `Returned "${book.bookTitle}" (Fine: ₹${fine})` : `Returned "${book.bookTitle}"`);
      await fetchTrackingData();
    } catch (err: any) {
      toast.error(err?.message || 'Could not process return');
    }
  };

  const handleCodeScanned = (code: string, type: 'book' | 'student') => {
    console.log('Scanned:', code, type);
    toast.info(`Scanned ${type}: ${code}`);
  };

  const getStatusBadge = (status: string, daysOverdue: number) => {
    switch (status) {
      case 'Issued':
        return <Badge variant="default">Issued</Badge>;
      case 'Overdue':
        return <Badge variant="destructive" className="flex items-center gap-1">
          <AlertTriangle className="h-3 w-3" />
          Overdue ({daysOverdue} days)
        </Badge>;
      case 'Returned':
        return <Badge variant="secondary" className="flex items-center gap-1">
          <CheckCircle className="h-3 w-3" />
          Returned
        </Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  // Filtered books
  const filteredBooks = issuedBooks.filter(book => {
    const matchesSearch = 
      book.bookTitle.toLowerCase().includes(searchTerm.toLowerCase()) ||
      book.studentName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      book.bookId.toLowerCase().includes(searchTerm.toLowerCase());
    
    const matchesStatus = 
      statusFilter === 'all' || 
      book.status.toLowerCase() === statusFilter.toLowerCase();

    const matchesClass = 
      classFilter === 'all' || 
      book.class.toLowerCase().includes(classFilter.toLowerCase());

    const issueMs = book.issueDate ? new Date(book.issueDate).getTime() : 0;
    const nowMs = Date.now();
    const matchesDate =
      dateRangeFilter === 'all' ||
      (dateRangeFilter === 'today' && book.issueDate === format(new Date(), 'yyyy-MM-dd')) ||
      (dateRangeFilter === 'week' && issueMs >= nowMs - 7 * 86400000) ||
      (dateRangeFilter === 'month' && issueMs >= nowMs - 30 * 86400000);

    return matchesSearch && matchesStatus && matchesClass && matchesDate;
  });

  const activeIssuedCount = issuedBooks.filter(b => b.status === 'Issued').length;
  const overdueCount = issuedBooks.filter(b => b.status === 'Overdue').length;
  const returnedCount = issuedBooks.filter(b => b.status === 'Returned').length;

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-semibold">Book Tracking System</h2>
          <p className="text-muted-foreground">Issue, return, and track books with QR/RFID integration</p>
        </div>
        <div className="flex gap-2">
          <Button 
            variant="outline" 
            className="flex items-center gap-2"
            onClick={() => setScannerOpen(true)}
          >
            <QrCode className="h-4 w-4" />
            QR Scanner
          </Button>
          
          <BookIssueDialog onBookIssued={handleBookIssued}>
            <Button className="flex items-center gap-2">
              <BookOpen className="h-4 w-4" />
              Issue Book
            </Button>
          </BookIssueDialog>
        </div>
      </div>

      {/* Quick Actions / Statistics */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-6 text-center">
            <BookOpen className="h-8 w-8 mx-auto text-primary mb-2" />
            <p className="text-2xl font-bold">{totalBooksCount.toLocaleString()}</p>
            <p className="text-sm text-muted-foreground">Total Books</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6 text-center">
            <User className="h-8 w-8 mx-auto text-success mb-2" />
            <p className="text-2xl font-bold">{activeIssuedCount}</p>
            <p className="text-sm text-muted-foreground">Books Issued</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6 text-center">
            <Clock className="h-8 w-8 mx-auto text-warning mb-2" />
            <p className="text-2xl font-bold">{overdueCount}</p>
            <p className="text-sm text-muted-foreground">Overdue</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6 text-center">
            <CheckCircle className="h-8 w-8 mx-auto text-success mb-2" />
            <p className="text-2xl font-bold">{returnedCount}</p>
            <p className="text-sm text-muted-foreground">Returned Today</p>
          </CardContent>
        </Card>
      </div>

      {/* Search and Filters */}
      <Card>
        <CardContent className="p-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="space-y-2">
              <Label htmlFor="searchBook">Search</Label>
              <div className="relative">
                <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input 
                  id="searchBook" 
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Book title, student name..." 
                  className="pl-9" 
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Status</Label>
              <select 
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full h-10 px-3 py-2 border border-input rounded-md bg-background text-sm"
              >
                <option value="all">All Status</option>
                <option value="issued">Issued</option>
                <option value="overdue">Overdue</option>
                <option value="returned">Returned</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label>Semester</Label>
              <select 
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="w-full h-10 px-3 py-2 border border-input rounded-md bg-background text-sm"
              >
                <option value="all">All Semesters</option>
                <option value="Semester 1">Semester 1</option>
                <option value="Semester 2">Semester 2</option>
                <option value="Semester 3">Semester 3</option>
                <option value="Semester 4">Semester 4</option>
                <option value="Semester 5">Semester 5</option>
                <option value="Semester 6">Semester 6</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label>Date Range</Label>
              <select
                value={dateRangeFilter}
                onChange={(e) => setDateRangeFilter(e.target.value)}
                className="w-full h-10 px-3 py-2 border border-input rounded-md bg-background text-sm"
              >
                <option value="all">All Dates</option>
                <option value="today">Today</option>
                <option value="week">This Week</option>
                <option value="month">This Month</option>
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Issued Books Table */}
      <Card>
        <CardHeader>
          <CardTitle>Current Issues & Returns</CardTitle>
          <CardDescription>Track all book issues and returns</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Book Details</TableHead>
                <TableHead>Student Details</TableHead>
                <TableHead>Issue Date</TableHead>
                <TableHead>Due Date</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredBooks.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-6 text-muted-foreground">
                    No matching book issues found.
                  </TableCell>
                </TableRow>
              ) : (
                filteredBooks.map((book) => (
                  <TableRow key={book.id}>
                    <TableCell>
                      <div>
                        <p className="font-medium">{book.bookTitle}</p>
                        <p className="text-sm text-muted-foreground">ID: {book.bookId}</p>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div>
                        <p className="font-medium">{book.studentName}</p>
                        <p className="text-sm text-muted-foreground">
                          {book.rollNo} • {book.class}
                        </p>
                      </div>
                    </TableCell>
                    <TableCell>{book.issueDate}</TableCell>
                    <TableCell>{book.dueDate}</TableCell>
                    <TableCell>
                      {getStatusBadge(book.status, book.daysOverdue)}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-2">
                        {(book.status === 'Issued' || book.status === 'Overdue') && (
                          <>
                            {book.source === 'library_circulation' ? (
                              <Button variant="outline" size="sm" onClick={() => handleCirculationReturn(book)}>
                                Return
                              </Button>
                            ) : (
                              <BookReturnDialog initialIssue={book} onBookReturned={handleBookReturned}>
                                <Button variant="outline" size="sm">
                                  Return
                                </Button>
                              </BookReturnDialog>
                            )}
                            <Button variant="outline" size="sm" onClick={() => handleRenew(book)}>
                              Renew
                            </Button>
                          </>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setDetailsItem(book)}
                          className="gap-1.5"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View Details
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Reservations */}
      <Card>
        <CardHeader>
          <CardTitle>Book Reservations</CardTitle>
          <CardDescription>Manage book reservations and waiting lists</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Position</TableHead>
                <TableHead>Book Details</TableHead>
                <TableHead>Student Details</TableHead>
                <TableHead>Reserved Date</TableHead>
                <TableHead>Expected Available</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {reservations.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-6 text-muted-foreground">
                    No active book reservations at this time.
                  </TableCell>
                </TableRow>
              ) : (
                reservations.map((reservation) => (
                <TableRow key={reservation.id}>
                  <TableCell>
                    <Badge variant="outline">#{reservation.position}</Badge>
                  </TableCell>
                  <TableCell>
                    <div>
                      <p className="font-medium">{reservation.bookTitle}</p>
                      <p className="text-sm text-muted-foreground">ID: {reservation.bookId}</p>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div>
                      <p className="font-medium">{reservation.studentName}</p>
                      <p className="text-sm text-muted-foreground">
                        {reservation.rollNo} • {reservation.class}
                      </p>
                    </div>
                  </TableCell>
                  <TableCell>{reservation.reservationDate}</TableCell>
                  <TableCell>{reservation.expectedAvailable}</TableCell>
                  <TableCell>
                    <Badge variant="default">{reservation.status}</Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" onClick={() => toast.success(`Notification sent to ${reservation.studentName}`)}>
                        Notify
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => toast.info('Reservation cancelled')}>
                        Cancel
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              )))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <QRScannerDialog
        open={scannerOpen}
        onOpenChange={setScannerOpen}
        onCodeScanned={handleCodeScanned}
        mode="general"
      />

      {/* Complete Issue / Return View Details Dialog */}
      <Dialog open={Boolean(detailsItem)} onOpenChange={(open) => !open && setDetailsItem(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between gap-3 pr-6">
              <span className="flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-primary" />
                {detailsItem?.status === 'Returned' ? 'Book Return Details' : 'Book Issue Details'}
              </span>
              {detailsItem && getStatusBadge(detailsItem.status, detailsItem.daysOverdue)}
            </DialogTitle>
            <DialogDescription>
              Complete book, student, condition, return notes, and fine summary fetched from Supabase.
            </DialogDescription>
          </DialogHeader>

          {detailsItem && (
            <div className="space-y-4">
              {/* Book & Student Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-1">
                  <Label className="text-xs font-medium text-muted-foreground">Book Details</Label>
                  <p className="font-semibold text-sm">{detailsItem.bookTitle}</p>
                  <p className="text-xs text-muted-foreground font-mono">Book ID: {detailsItem.bookId}</p>
                  <p className="text-[11px] text-muted-foreground">
                    Renewals: {detailsItem.renewCount}
                  </p>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-1">
                  <Label className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                    <User className="h-3.5 w-3.5" />
                    Student Details
                  </Label>
                  {detailsLoading ? (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground pt-1">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Loading student record...
                    </div>
                  ) : (
                    <>
                      <p className="font-semibold text-sm">
                        {detailsStudent?.name || detailsItem.studentName}
                      </p>
                      <p className="text-xs text-muted-foreground font-mono">
                        Student ID: {detailsStudent?.studentId || detailsItem.studentId || '—'}
                      </p>
                      {detailsStudent?.rollNo && detailsStudent.rollNo !== detailsStudent.studentId && (
                        <p className="text-xs text-muted-foreground font-mono">
                          Roll No: {detailsStudent.rollNo}
                        </p>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Academic & Contact Info */}
              {!detailsLoading && detailsStudent && (
                <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2.5 text-xs">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <Label className="text-[11px] text-muted-foreground">Department</Label>
                      <p className="font-medium mt-0.5">{detailsStudent.department}</p>
                    </div>
                    <div>
                      <Label className="text-[11px] text-muted-foreground">Course</Label>
                      <p className="font-medium mt-0.5">{detailsStudent.course}</p>
                    </div>
                    <div>
                      <Label className="text-[11px] text-muted-foreground">Year</Label>
                      <p className="font-medium mt-0.5">{detailsStudent.year}</p>
                    </div>
                    <div>
                      <Label className="text-[11px] text-muted-foreground">Semester</Label>
                      <p className="font-medium mt-0.5">{detailsStudent.semester}</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                    <p className="flex items-center gap-1.5 text-slate-700 min-w-0">
                      <Mail className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{detailsStudent.email}</span>
                    </p>
                    <p className="flex items-center gap-1.5 text-slate-700">
                      <Phone className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      <span>{detailsStudent.phone}</span>
                    </p>
                  </div>
                </div>
              )}

              {detailsError && (
                <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
                  Could not load full student record: {detailsError}
                </p>
              )}

              {/* Dates */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-lg border border-slate-200 p-3 text-xs">
                <div>
                  <Label className="text-[11px] text-muted-foreground">Issue Date</Label>
                  <p className="font-semibold mt-0.5">{safeFormatDate(detailsItem.issueDate)}</p>
                </div>
                <div>
                  <Label className="text-[11px] text-muted-foreground">Due Date</Label>
                  <p className="font-semibold mt-0.5">{safeFormatDate(detailsItem.dueDate)}</p>
                </div>
                <div>
                  <Label className="text-[11px] text-muted-foreground">Actual Return Date</Label>
                  <p className="font-semibold mt-0.5">
                    {detailsItem.returnDate ? safeFormatDate(detailsItem.returnDate) : 'Not returned yet'}
                  </p>
                </div>
              </div>

              {/* Book Condition & Return Notes */}
              <div className="rounded-lg border border-slate-200 p-3 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <Label className="text-xs font-semibold">Book Condition Assessment</Label>
                  {detailsItem.returnMetadata?.condition ? (
                    <Badge
                      variant="outline"
                      className={
                        detailsItem.returnMetadata.condition === 'good'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 capitalize'
                          : detailsItem.returnMetadata.condition === 'damaged'
                            ? 'bg-amber-50 text-amber-700 border-amber-200 capitalize'
                            : 'bg-rose-50 text-rose-700 border-rose-200 capitalize'
                      }
                    >
                      {detailsItem.returnMetadata.condition}
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-slate-500">
                      {detailsItem.status === 'Returned' ? 'Not recorded' : 'Pending return'}
                    </Badge>
                  )}
                </div>

                <div className="pt-2 border-t border-slate-100">
                  <Label className="text-[11px] text-muted-foreground">Return Notes</Label>
                  <p className="mt-1 text-slate-700 whitespace-pre-wrap">
                    {detailsItem.returnMetadata?.notes
                      ? detailsItem.returnMetadata.notes
                      : detailsItem.status === 'Returned'
                        ? 'No return notes recorded.'
                        : 'Book has not been returned yet.'}
                  </p>
                </div>
              </div>

              {/* Fine Calculation */}
              <div className="rounded-lg border border-slate-200 p-3 space-y-2 text-xs">
                <p className="font-semibold flex items-center gap-1.5 text-sm">
                  <DollarSign className="h-4 w-4 text-primary" />
                  Fine Calculation
                </p>

                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    Overdue Fine ({detailsItem.daysOverdue} day{detailsItem.daysOverdue === 1 ? '' : 's'} × ₹5)
                  </span>
                  <span className="font-medium">
                    ₹{detailsItem.returnMetadata?.overdueFine ?? detailsItem.daysOverdue * 5}
                  </span>
                </div>

                {detailsItem.returnMetadata?.conditionCharge ? (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground capitalize">
                      {detailsItem.returnMetadata.condition === 'lost'
                        ? 'Book replacement charge'
                        : 'Damage charge'}
                    </span>
                    <span className="font-medium">₹{detailsItem.returnMetadata.conditionCharge}</span>
                  </div>
                ) : null}

                {detailsItem.returnMetadata?.additionalFine ? (
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">
                      Additional Fine
                      {detailsItem.returnMetadata.additionalFineReason
                        ? ` (${detailsItem.returnMetadata.additionalFineReason})`
                        : ''}
                    </span>
                    <span className="font-medium">₹{detailsItem.returnMetadata.additionalFine}</span>
                  </div>
                ) : null}

                <div className="flex justify-between items-center pt-2 border-t text-sm font-bold">
                  <span>Total Fine</span>
                  <span className="text-primary">
                    ₹{detailsItem.fineAmount ?? detailsItem.returnMetadata?.totalFine ?? 0}
                  </span>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};
