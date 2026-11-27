import { useState, useEffect, useCallback } from 'react';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { QrCode, Search, BookOpen, User, Clock, CheckCircle, AlertTriangle } from 'lucide-react';
import { QRScannerDialog } from './QRScannerDialog';
import { BookIssueDialog } from './BookIssueDialog';
import { BookReturnDialog } from './BookReturnDialog';
import { format } from 'date-fns';
import { db } from '@/services/supabase/database';
import { toast } from 'sonner';
import { libraryService } from '@/services/libraryService';

interface IssuedBookItem {
  id: string | number;
  source: 'book_issues' | 'library_circulation';
  bookTitle: string;
  bookId: string;
  studentName: string;
  studentId: string;
  rollNo: string;
  class: string;
  issueDate: string;
  dueDate: string;
  returnDate: string | null;
  status: 'Issued' | 'Overdue' | 'Returned' | string;
  daysOverdue: number;
  renewCount: number;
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

  const fetchTrackingData = useCallback(async () => {
    try {
      const [dbBooks, dbIssued, dbCirc] = await Promise.all([
        db.getLibraryBooks(),
        db.getIssuedBooks(),
        db.getLibraryCirculation(),
      ]);

      if (dbBooks && dbBooks.length > 0) {
        setTotalBooksCount(dbBooks.reduce((sum, b) => sum + (b.total_copies || 1), 0));
      } else {
        setTotalBooksCount(0);
      }

      const fromBookIssues: IssuedBookItem[] = (dbIssued || []).map(b => {
        const isRet = b.status === 'Returned' || !!b.return_date;
        const daysOverdue = isRet
          ? 0
          : Math.max(0, Math.floor((new Date().getTime() - new Date(b.due_date).getTime()) / (1000 * 3600 * 24)));
        const effectiveStatus = isRet ? 'Returned' : (daysOverdue > 0 ? 'Overdue' : 'Issued');
        return {
          id: b.id,
          source: 'book_issues',
          bookTitle: b.book_title || 'Library Book',
          bookId: b.book_code || b.book_id || 'BK000',
          studentName: b.student_name || 'Borrower',
          studentId: b.student_id || '',
          rollNo: b.roll_no || b.student_id || 'N/A',
          class: b.class_name || 'General',
          issueDate: b.issue_date,
          dueDate: b.due_date,
          returnDate: b.return_date || null,
          status: effectiveStatus,
          daysOverdue,
          renewCount: b.renew_count || 0
        };
      });

      const fromCirculation: IssuedBookItem[] = (dbCirc || []).map(c => {
        const isRet = c.status === 'Returned' || !!c.return_date;
        const daysOverdue = isRet
          ? Number(c.overdue_days || 0)
          : Math.max(0, Math.floor((new Date().getTime() - new Date(c.due_date).getTime()) / (1000 * 3600 * 24)));
        const effectiveStatus = isRet ? 'Returned' : (daysOverdue > 0 ? 'Overdue' : 'Issued');
        return {
          id: c.id,
          source: 'library_circulation',
          bookTitle: c.book_title || 'Library Book',
          bookId: c.accession_no || c.book_id || 'ACC',
          studentName: c.user_name || 'Borrower',
          studentId: c.user_id || '',
          rollNo: c.user_role || 'Member',
          class: c.user_role || 'General',
          issueDate: c.issue_date,
          dueDate: c.due_date,
          returnDate: c.return_date || null,
          status: effectiveStatus,
          daysOverdue,
          renewCount: 0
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
                      <div className="flex gap-2">
                        {book.status === 'Issued' || book.status === 'Overdue' ? (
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
                        ) : (
                          <Button variant="outline" size="sm" onClick={() => toast.info(`Returned on ${book.returnDate || 'N/A'}`)}>
                            View Details
                          </Button>
                        )}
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
    </div>
  );
};
