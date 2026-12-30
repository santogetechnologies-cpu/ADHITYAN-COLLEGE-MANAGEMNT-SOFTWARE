import { useState, useEffect } from 'react';
import { db } from '@/services/supabase/database';
import { supabase } from '@/lib/supabase';
import { libraryService } from '@/services/libraryService';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { QRScannerDialog } from './QRScannerDialog';
import { BookOpen, User, CalendarIcon, AlertTriangle, CheckCircle } from 'lucide-react';
import { format, addDays } from 'date-fns';
import { cn } from '@/lib/utils';
import { toast } from '@/hooks/use-toast';

interface BookIssueDialogProps {
  children: React.ReactNode;
  onBookIssued?: (issueData: any) => void;
}

export const BookIssueDialog = ({ children, onBookIssued }: BookIssueDialogProps) => {
  const [submitting, setSubmitting] = useState(false);
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<'scan' | 'details' | 'confirm'>('scan');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerMode, setScannerMode] = useState<'book' | 'student'>('book');
  const [issueDate, setIssueDate] = useState<Date>(new Date());
  
  const [bookData, setBookData] = useState<{
    id: string;
    title: string;
    author: string;
    isbn: string;
    available: boolean;
    rawId?: string;
  } | null>(null);
  
  const [studentData, setStudentData] = useState<{
    id: string;
    name: string;
    class: string;
    rollNo: string;
    currentBooks: number;
    maxBooks: number;
  } | null>(null);

  const [availableBooks, setAvailableBooks] = useState<any[]>([]);
  const [availableStudents, setAvailableStudents] = useState<any[]>([]);
  const [activeIssueCounts, setActiveIssueCounts] = useState<Record<string, number>>({});
  const [borrowerQuery, setBorrowerQuery] = useState('');

  useEffect(() => {
    async function loadLibraryData() {
      try {
        const [books, profiles, studentRowsRes, staffDir, issues] = await Promise.all([
          db.getLibraryBooks(),
          db.getAllProfiles(),
          supabase
            .from('students')
            .select('id, user_id, student_id, roll_number, name, email, department, class_name'),
          db.getLibraryStaffDirectory(),
          db.getIssuedBooks(),
        ]);
        const staffMap = new Map((staffDir || []).map(s => [s.user_id, s]));
        const studentRows = !studentRowsRes.error && Array.isArray(studentRowsRes.data) ? studentRowsRes.data : [];
        const studentByUserId = new Map<string, any>();
        for (const sr of studentRows) {
          if (sr.user_id) studentByUserId.set(sr.user_id, sr);
        }

        const mergedProfiles = (profiles || [])
          .filter(p => ['student', 'teacher', 'staff', 'librarian'].includes(p.role))
          .map(p => {
            const s = staffMap.get(p.id);
            const sr = studentByUserId.get(p.id);
            return {
              ...p,
              student_id: (p as any).student_id || sr?.student_id || sr?.roll_number || undefined,
              roll_number: (p as any).roll_number || sr?.roll_number || sr?.student_id || undefined,
              class_name: p.class_name || sr?.class_name || undefined,
              department: p.department || sr?.department || s?.department || undefined,
              ...(s ? { employee_code: s.employee_code } : {}),
            };
          });

        // Include students table rows that don't yet have a matching profile in memory
        const existingIds = new Set(mergedProfiles.map(p => p.id));
        for (const sr of studentRows) {
          const targetId = sr.user_id || sr.id;
          if (!existingIds.has(targetId)) {
            existingIds.add(targetId);
            mergedProfiles.push({
              id: targetId,
              name: sr.name || 'Student',
              role: 'student',
              email: sr.email || '',
              student_id: sr.student_id || sr.roll_number || undefined,
              roll_number: sr.roll_number || sr.student_id || undefined,
              class_name: sr.class_name || undefined,
              department: sr.department || undefined,
            } as any);
          }
        }

        setAvailableBooks(books || []);
        setAvailableStudents(mergedProfiles);
        const counts: Record<string, number> = {};
        (issues || []).filter(i => i.status === 'Issued' || i.status === 'Overdue').forEach((i: any) => {
          const uid = i.user_id || i.student_id;
          if (uid) counts[uid] = (counts[uid] || 0) + 1;
        });
        setActiveIssueCounts(counts);
      } catch (err) {
        console.warn('Library lookup data warning:', err);
      }
    }
    loadLibraryData();
  }, [open]);

  const handleCodeScanned = (code: string, type: 'book' | 'student') => {
    if (type === 'book') {
      const book = availableBooks.find(b => 
        b.book_code?.toLowerCase() === code.toLowerCase() || 
        b.id === code || 
        b.title?.toLowerCase().includes(code.toLowerCase())
      );
      if (book) {
        setBookData({
          id: book.book_code || book.id,
          title: book.title,
          author: book.author,
          isbn: book.isbn || 'N/A',
          available: book.status === 'Available' || (book.available_copies || 0) > 0,
          rawId: book.id,
        });
        if (scannerMode === 'book') {
          setScannerMode('student');
          setScannerOpen(true);
        }
      } else {
        toast({
          title: "Book Not Found",
          description: `No book matches code "${code}" in library database.`,
          variant: "destructive"
        });
      }
    } else if (type === 'student') {
      const student = availableStudents.find(s => 
        s.id === code || 
        s.roll_number?.toLowerCase() === code.toLowerCase() || 
        s.name?.toLowerCase().includes(code.toLowerCase())
      );
      if (student) {
        setStudentData({
          id: student.id,
          name: student.name,
          class: student.class_name || 'Class',
          rollNo: student.roll_number || 'N/A',
          currentBooks: 0,
          maxBooks: 5,
        });
        setStep('details');
      } else {
        toast({
          title: "Student Not Found",
          description: `No registered student matches identifier "${code}".`,
          variant: "destructive"
        });
      }
    }
  };

  const openScanner = (mode: 'book' | 'student') => {
    setScannerMode(mode);
    setScannerOpen(true);
  };

  const handleManualBookInput = (bookId: string) => {
    const trimmed = bookId.trim();
    if (!trimmed) return;
    const book = availableBooks.find(b => 
      b.book_code?.toLowerCase() === trimmed.toLowerCase() || 
      b.id === trimmed || 
      b.title?.toLowerCase().includes(trimmed.toLowerCase())
    );
    if (book) {
      setBookData({
        id: book.book_code || book.id,
        title: book.title,
        author: book.author,
        isbn: book.isbn || 'N/A',
        available: book.status === 'Available' || (book.available_copies || 0) > 0,
        rawId: book.id,
      });
    } else {
      toast({
        title: "Book Not Found",
        description: `No book matches code "${trimmed}" in library catalog.`,
        variant: "destructive"
      });
    }
  };

  const matchesExactId = (s: any, q: string) =>
    [s.student_id, s.roll_number, s.login_id, s.employee_code, s.email, s.id]
      .some((v) => String(v || '').trim().toLowerCase() === q);

  const findBorrowerMatch = (query: string) => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return null;
    return (
      availableStudents.find(s => matchesExactId(s, trimmed)) ||
      availableStudents.find(s => s.name?.toLowerCase().includes(trimmed)) ||
      null
    );
  };

  const applyBorrowerMatch = (borrower: any) => {
    setStudentData({
      id: borrower.id,
      name: borrower.name,
      class: borrower.class_name || borrower.department || borrower.role || 'Member',
      rollNo: borrower.roll_number || borrower.student_id || borrower.login_id || borrower.email || 'N/A',
      currentBooks: activeIssueCounts[borrower.id] || 0,
      maxBooks: borrower.role === 'teacher' ? 10 : 5,
    });
  };

  const handleManualStudentInput = async (studentId: string) => {
    const trimmed = studentId.trim();
    if (!trimmed) return;
    const borrower = findBorrowerMatch(trimmed);
    if (borrower) {
      applyBorrowerMatch(borrower);
      setStep('details');
      return;
    }

    // Live Supabase fallback lookup if not yet in cached list
    try {
      const safe = trimmed.replace(/[(),]/g, '');
      const { data: stu } = await supabase
        .from('students')
        .select('id, user_id, student_id, roll_number, name, email, department, class_name')
        .or(`student_id.ilike.${safe},roll_number.ilike.${safe},email.ilike.${safe},name.ilike.%${safe}%`)
        .limit(1)
        .maybeSingle();

      if (stu) {
        applyBorrowerMatch({
          id: stu.user_id || stu.id,
          name: stu.name || 'Student',
          role: 'student',
          student_id: stu.student_id || stu.roll_number,
          roll_number: stu.roll_number || stu.student_id,
          class_name: stu.class_name,
          department: stu.department,
          email: stu.email,
        });
        setStep('details');
        return;
      }

      const { data: prof } = await supabase
        .from('profiles')
        .select('id, name, role, student_id, roll_number, login_id, email, department, class_name')
        .or(`student_id.ilike.${safe},roll_number.ilike.${safe},login_id.ilike.${safe},email.ilike.${safe},name.ilike.%${safe}%`)
        .limit(1)
        .maybeSingle();

      if (prof) {
        applyBorrowerMatch(prof);
        setStep('details');
        return;
      }
    } catch {
      // Fall through to not-found toast
    }

    toast({
      title: "Borrower Not Found",
      description: `No registered student or staff matches "${trimmed}".`,
      variant: "destructive"
    });
  };

  const handleIssueBook = async () => {
    if (bookData && studentData) {
      const issueData = {
        book_id: bookData.rawId,
        book_title: bookData.title,
        book_code: bookData.id,
        student_id: studentData.id,
        student_name: studentData.name,
        roll_no: studentData.rollNo,
        class_name: studentData.class,
        issue_date: format(issueDate, 'yyyy-MM-dd'),
        due_date: format(addDays(issueDate, 14), 'yyyy-MM-dd'),
        status: 'Issued' as const,
        days_overdue: 0,
        renew_count: 0
      };

      if (!bookData.rawId || !studentData.id) {
        toast({ title: "Cannot issue", description: "Select a catalogued book and a registered student first.", variant: "destructive" });
        return;
      }
      if (submitting) return;
      setSubmitting(true);
      try {
        // One atomic server call (checks stock + authorisation, decrements copies, records the issue).
        // No fallback to a direct insert: that would skip the stock check.
        await libraryService.issueBook(bookData.rawId, studentData.id, issueData.due_date);
        toast({ title: "Book Issued Successfully", description: `Issued "${bookData.title}" to ${studentData.name}.` });
        onBookIssued?.(issueData);
        resetDialog();
        setOpen(false);
      } catch (err: any) {
        // keep the dialog open so the librarian can correct it
        toast({ title: "Issue Failed", description: err.message || "Could not issue book.", variant: "destructive" });
      } finally {
        setSubmitting(false);
      }
    }
  };

  const resetDialog = () => {
    setStep('scan');
    setBookData(null);
    setStudentData(null);
    setBorrowerQuery('');
    setIssueDate(new Date());
    setScannerMode('book');
  };

  const canIssue = () => {
    if (!bookData || !studentData) return false;
    if (!bookData.available) return false;
    if (studentData.currentBooks >= studentData.maxBooks) return false;
    return true;
  };

  return (
    <>
      <Dialog open={open} onOpenChange={(newOpen) => {
        setOpen(newOpen);
        if (!newOpen) resetDialog();
      }}>
        <DialogTrigger asChild>
          {children}
        </DialogTrigger>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <BookOpen className="h-5 w-5" />
              Issue New Book
            </DialogTitle>
            <DialogDescription>
              Scan or enter book and student details to issue a book
            </DialogDescription>
          </DialogHeader>

          {step === 'scan' && (
            <div className="space-y-6">
              {/* Book Selection */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg flex items-center gap-2">
                    <BookOpen className="h-5 w-5" />
                    Select Book
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  {bookData ? (
                    <div className="flex items-center justify-between p-4 border rounded-lg bg-muted/50">
                      <div>
                        <h4 className="font-semibold">{bookData.title}</h4>
                        <p className="text-sm text-muted-foreground">
                          ID: {bookData.id} • Author: {bookData.author}
                        </p>
                        <Badge variant={bookData.available ? 'default' : 'destructive'}>
                          {bookData.available ? 'Available' : 'Not Available'}
                        </Badge>
                      </div>
                      <Button variant="outline" onClick={() => setBookData(null)}>
                        Change
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex gap-2">
                        <Input 
                          placeholder="Enter Book ID or Title" 
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              handleManualBookInput((e.target as HTMLInputElement).value);
                            }
                          }}
                        />
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Search books by code or title in the library catalog.
                      </p>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Student Selection */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg flex items-center gap-2">
                    <User className="h-5 w-5" />
                    Select Student
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  {studentData ? (
                    <div className="flex items-center justify-between p-4 border rounded-lg bg-muted/50">
                      <div>
                        <h4 className="font-semibold">{studentData.name}</h4>
                        <p className="text-sm text-muted-foreground">
                          {studentData.rollNo} • {studentData.class}
                        </p>
                        <Badge variant="outline">
                          {studentData.currentBooks}/{studentData.maxBooks} books
                        </Badge>
                      </div>
                      <Button variant="outline" onClick={() => setStudentData(null)}>
                        Change
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex gap-2">
                        <Input 
                          placeholder="Enter Student ID or Staff ID" 
                          value={borrowerQuery}
                          onChange={(e) => {
                            const val = e.target.value;
                            setBorrowerQuery(val);
                            const q = val.trim().toLowerCase();
                            if (!q) return;
                            const exact = availableStudents.find(s => matchesExactId(s, q));
                            if (exact) {
                              applyBorrowerMatch(exact);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              void handleManualStudentInput((e.target as HTMLInputElement).value);
                            }
                          }}
                        />
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Auto-fetches registered students by Student ID and staff by Staff ID / Email.
                      </p>
                    </div>
                  )}
                </CardContent>
              </Card>

              {bookData && studentData && (
                <Button className="w-full" onClick={() => setStep('details')}>
                  Continue to Issue Details
                </Button>
              )}
            </div>
          )}

          {step === 'details' && bookData && studentData && (
            <div className="space-y-6">
              {/* Issue Summary */}
              <Card>
                <CardHeader>
                  <CardTitle>Issue Summary</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label className="text-sm font-medium">Book</Label>
                      <div className="mt-1">
                        <p className="font-semibold">{bookData.title}</p>
                        <p className="text-sm text-muted-foreground">ID: {bookData.id}</p>
                      </div>
                    </div>
                    <div>
                      <Label className="text-sm font-medium">Student</Label>
                      <div className="mt-1">
                        <p className="font-semibold">{studentData.name}</p>
                        <p className="text-sm text-muted-foreground">{studentData.rollNo}</p>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label>Issue Date</Label>
                      <Popover>
                        <PopoverTrigger asChild>
                          <Button
                            variant="outline"
                            className={cn(
                              "w-full justify-start text-left font-normal mt-2",
                              !issueDate && "text-muted-foreground"
                            )}
                          >
                            <CalendarIcon className="mr-2 h-4 w-4" />
                            {issueDate ? format(issueDate, "PPP") : <span>Select date</span>}
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                          <Calendar
                            mode="single"
                            selected={issueDate}
                            onSelect={(date) => date && setIssueDate(date)}
                            initialFocus
                          />
                        </PopoverContent>
                      </Popover>
                    </div>
                    <div>
                      <Label>Due Date</Label>
                      <Input 
                        value={issueDate ? format(addDays(issueDate, 14), "PPP") : ''} 
                        readOnly 
                        className="mt-2"
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Validation Checks */}
              <Card>
                <CardHeader>
                  <CardTitle>Issue Validation</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex items-center gap-2">
                    {bookData.available ? (
                      <CheckCircle className="h-4 w-4 text-green-500" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 text-red-500" />
                    )}
                    <span className={bookData.available ? 'text-green-700' : 'text-red-700'}>
                      Book is {bookData.available ? 'available' : 'not available'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {studentData.currentBooks < studentData.maxBooks ? (
                      <CheckCircle className="h-4 w-4 text-green-500" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 text-red-500" />
                    )}
                    <span className={studentData.currentBooks < studentData.maxBooks ? 'text-green-700' : 'text-red-700'}>
                      Student has {studentData.currentBooks}/{studentData.maxBooks} books 
                      {studentData.currentBooks < studentData.maxBooks ? ' (can issue more)' : ' (limit reached)'}
                    </span>
                  </div>
                </CardContent>
              </Card>

              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" onClick={() => setStep('scan')}>
                  Back
                </Button>
                <Button 
                  className="flex-1" 
                  onClick={handleIssueBook}
                  disabled={!canIssue() || submitting}
                >
                  Issue Book
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <QRScannerDialog
        open={scannerOpen}
        onOpenChange={setScannerOpen}
        onCodeScanned={handleCodeScanned}
        mode="issue"
      />
    </>
  );
};
