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
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { QRScannerDialog } from './QRScannerDialog';
import { BookOpen, User, QrCode, AlertTriangle, CheckCircle, Clock, DollarSign, Mail, Phone, Loader2 } from 'lucide-react';
import { format, differenceInDays } from 'date-fns';
import { toast } from '@/hooks/use-toast';

const IS_UUID = (v?: string | null): v is string =>
  !!v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

const safeFormatDate = (value?: string | null): string => {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : format(d, 'PPP');
};

const deriveAcademicDetails = (className?: string | null, department?: string | null, currentSemester?: number | null) => {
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

interface ResolvedStudentDetails {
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

interface BookReturnDialogProps {
  children: React.ReactNode;
  onBookReturned?: (returnData: any) => void;
  initialIssue?: {
    id: string | number;
    bookId?: string;
    bookTitle?: string;
    studentId?: string;
    studentName?: string;
    rollNo?: string;
    class?: string;
    issueDate?: string;
    dueDate?: string;
    daysOverdue?: number;
  };
}

export const BookReturnDialog = ({ children, onBookReturned, initialIssue }: BookReturnDialogProps) => {
  const [submitting, setSubmitting] = useState(false);
  const [open, setOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [step, setStep] = useState<'scan' | 'details' | 'confirm'>('scan');
  const [bookCondition, setBookCondition] = useState<'good' | 'damaged' | 'lost'>('good');
  const [returnNotes, setReturnNotes] = useState('');
  const [chargeFine, setChargeFine] = useState(false);
  const [customFine, setCustomFine] = useState('');
  const [customFineReason, setCustomFineReason] = useState('');
  const [studentDetails, setStudentDetails] = useState<ResolvedStudentDetails | null>(null);
  const [studentLoading, setStudentLoading] = useState(false);
  const [studentLookupError, setStudentLookupError] = useState<string | null>(null);
  
  const [issuedBookData, setIssuedBookData] = useState<{
    id: string;
    title: string;
    author: string;
    studentId: string;
    studentName: string;
    rollNo: string;
    class: string;
    issueDate: string;
    dueDate: string;
    daysOverdue: number;
    fine: number;
    issueId?: string;
  } | null>(null);

  const [activeIssues, setActiveIssues] = useState<any[]>([]);

  useEffect(() => {
    if (!open) return;
    if (initialIssue) {
      const diff = initialIssue.dueDate
        ? Math.max(0, differenceInDays(new Date(), new Date(initialIssue.dueDate)))
        : (initialIssue.daysOverdue ?? 0);
      setIssuedBookData({
        id: initialIssue.bookId || String(initialIssue.id),
        title: initialIssue.bookTitle || 'Library Book',
        author: 'Library Reference',
        studentId: initialIssue.studentId || 'STU',
        studentName: initialIssue.studentName || 'Borrower',
        rollNo: initialIssue.rollNo || 'N/A',
        class: initialIssue.class || 'General',
        issueDate: initialIssue.issueDate || '',
        dueDate: initialIssue.dueDate || '',
        daysOverdue: diff,
        fine: diff * 5,
        issueId: String(initialIssue.id),
      });
      setStep('details');
    }
    async function loadIssues() {
      try {
        // db.getBookIssues() does not exist (the call threw and the list stayed empty, so no book could ever
        // be found for return). Overdue books must be returnable too: they are the ones that carry fines.
        const issues = await db.getIssuedBooks();
        setActiveIssues((issues || []).filter(i => i.status === 'Issued' || i.status === 'Overdue'));
      } catch (err) {
        console.warn('Load active issues warning:', err);
      }
    }
    loadIssues();
  }, [open, initialIssue]);

  // Fetch complete actual student details from Supabase whenever the return dialog has an issued record.
  useEffect(() => {
    if (!open || !issuedBookData) {
      setStudentDetails(null);
      setStudentLookupError(null);
      setStudentLoading(false);
      return;
    }

    let cancelled = false;
    const fetchStudent = async () => {
      setStudentLoading(true);
      setStudentLookupError(null);
      try {
        const sb: any = supabase;
        const candidates = [issuedBookData.studentId, issuedBookData.rollNo]
          .map((v) => String(v || '').trim())
          .filter((v) => v && !['stu', 'n/a', 'null', 'undefined'].includes(v.toLowerCase()));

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
          if (error) {
            throw new Error(error.message || 'Unable to load student details.');
          }
          if (Array.isArray(data) && data.length > 0) {
            row = data[0];
            break;
          }
        }

        // Fallback: try matching by exact student name only if ID lookups returned nothing.
        if (!row && issuedBookData.studentName && issuedBookData.studentName !== 'Borrower') {
          const safeName = issuedBookData.studentName.trim();
          const { data } = await sb
            .from('students')
            .select('id, user_id, student_id, roll_number, name, email, phone, department, class_name, current_semester, status')
            .ilike('name', safeName)
            .limit(1);
          if (Array.isArray(data) && data.length > 0) {
            row = data[0];
          }
        }

        if (cancelled) return;
        if (row) {
          const acad = deriveAcademicDetails(row.class_name, row.department, row.current_semester);
          setStudentDetails({
            name: row.name || issuedBookData.studentName,
            studentId: row.student_id || issuedBookData.studentId || '—',
            rollNo: row.roll_number || undefined,
            department: acad.department,
            course: acad.course,
            year: acad.year,
            semester: acad.semester,
            email: row.email || '—',
            phone: row.phone || '—',
          });
        } else {
          const fallbackAcad = deriveAcademicDetails(issuedBookData.class, null, null);
          setStudentDetails({
            name: issuedBookData.studentName,
            studentId: issuedBookData.studentId || '—',
            rollNo: issuedBookData.rollNo && issuedBookData.rollNo !== 'N/A' ? issuedBookData.rollNo : undefined,
            department: fallbackAcad.department,
            course: fallbackAcad.course,
            year: fallbackAcad.year,
            semester: fallbackAcad.semester,
            email: '—',
            phone: '—',
          });
        }
      } catch (err: any) {
        if (cancelled) return;
        setStudentLookupError(err?.message || 'Could not fetch complete student details.');
        const fallbackAcad = deriveAcademicDetails(issuedBookData.class, null, null);
        setStudentDetails({
          name: issuedBookData.studentName,
          studentId: issuedBookData.studentId || '—',
          rollNo: issuedBookData.rollNo && issuedBookData.rollNo !== 'N/A' ? issuedBookData.rollNo : undefined,
          department: fallbackAcad.department,
          course: fallbackAcad.course,
          year: fallbackAcad.year,
          semester: fallbackAcad.semester,
          email: '—',
          phone: '—',
        });
      } finally {
        if (!cancelled) setStudentLoading(false);
      }
    };

    void fetchStudent();
    return () => {
      cancelled = true;
    };
  }, [open, issuedBookData]);

  const handleCodeScanned = (code: string, type: 'book' | 'student') => {
    if (type === 'book') {
      const match = activeIssues.find(i => 
        i.book_code?.toLowerCase() === code.toLowerCase() || 
        i.book_title?.toLowerCase().includes(code.toLowerCase()) ||
        i.id === code
      );
      if (match) {
        const due = new Date(match.due_date);
        const today = new Date();
        const diff = Math.max(0, differenceInDays(today, due));
        setIssuedBookData({
          id: match.book_code || match.id,
          title: match.book_title,
          author: 'Library Reference',
          studentId: match.student_id || 'STU',
          studentName: match.student_name,
          rollNo: match.roll_no || 'N/A',
          class: match.class_name || 'Class',
          issueDate: match.issue_date,
          dueDate: match.due_date,
          daysOverdue: diff,
          fine: diff * 5,
          issueId: match.id,
        });
        setStep('details');
      } else {
        toast({
          title: "Issued Book Not Found",
          description: `No active issued record found for book "${code}".`,
          variant: "destructive"
        });
      }
    }
  };

  const handleManualBookInput = (bookId: string) => {
    const trimmed = bookId.trim();
    if (!trimmed) return;
    const match = activeIssues.find(i => 
      i.book_code?.toLowerCase() === trimmed.toLowerCase() || 
      i.book_title?.toLowerCase().includes(trimmed.toLowerCase()) ||
      i.id === trimmed
    );
    if (match) {
      const due = new Date(match.due_date);
      const today = new Date();
      const diff = Math.max(0, differenceInDays(today, due));
      setIssuedBookData({
        id: match.book_code || match.id,
        title: match.book_title,
        author: 'Library Reference',
        studentId: match.student_id || 'STU',
        studentName: match.student_name,
        rollNo: match.roll_no || 'N/A',
        class: match.class_name || 'Class',
        issueDate: match.issue_date,
        dueDate: match.due_date,
        daysOverdue: diff,
        fine: diff * 5,
        issueId: match.id,
      });
      setStep('details');
    } else {
      toast({
        title: "Record Not Found",
        description: `No active issue record found matching "${trimmed}".`,
        variant: "destructive"
      });
    }
  };

  const calculateTotalFine = () => {
    if (!issuedBookData) return 0;
    
    let total = issuedBookData.fine;
    
    if (bookCondition === 'damaged') {
      total += 100;
    } else if (bookCondition === 'lost') {
      total += 500;
    }
    
    if (chargeFine && customFine) {
      total += parseInt(customFine) || 0;
    }
    
    return total;
  };

  const handleReturnBook = async () => {
    if (issuedBookData) {
      const returnData = {
        bookId: issuedBookData.id,
        bookTitle: issuedBookData.title,
        studentId: issuedBookData.studentId,
        studentName: issuedBookData.studentName,
        returnDate: format(new Date(), 'yyyy-MM-dd'),
        condition: bookCondition,
        notes: returnNotes,
        totalFine: calculateTotalFine(),
        daysOverdue: issuedBookData.daysOverdue,
        status: 'Returned'
      };

      if (!issuedBookData.issueId) {
        toast({ title: "Cannot return", description: "This issue record could not be identified. Search the book again.", variant: "destructive" });
        return;
      }
      if (submitting) return;
      setSubmitting(true);
      try {
        const overdueFine = issuedBookData.fine;
        const conditionCharge = bookCondition === 'damaged' ? 100 : bookCondition === 'lost' ? 500 : 0;
        const additionalFine = chargeFine && customFine ? parseInt(customFine, 10) || 0 : 0;
        const totalFine = calculateTotalFine();

        // One atomic server call; no fallback that would skip the already-returned / authorisation checks.
        await libraryService.returnBook(issuedBookData.issueId, totalFine);

        // Persist return condition/notes/fine breakdown in existing app_settings table (zero schema changes).
        try {
          const sb: any = supabase;
          const { data: existingSetting } = await sb
            .from('app_settings')
            .select('value')
            .eq('key', 'library_return_metadata')
            .maybeSingle();
          const currentMap =
            existingSetting?.value && typeof existingSetting.value === 'object'
              ? existingSetting.value
              : {};
          const nextMap = {
            ...currentMap,
            [String(issuedBookData.issueId)]: {
              condition: bookCondition,
              notes: returnNotes.trim(),
              overdueFine,
              conditionCharge,
              additionalFine,
              additionalFineReason: chargeFine ? customFineReason.trim() : '',
              totalFine,
              daysOverdue: issuedBookData.daysOverdue,
              returnDate: returnData.returnDate,
              recordedAt: new Date().toISOString(),
            },
          };
          await sb.from('app_settings').upsert(
            {
              key: 'library_return_metadata',
              value: nextMap,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'key' }
          );
        } catch (metaErr) {
          console.warn('Could not save return metadata in app_settings:', metaErr);
        }

        toast({ title: "Book Return Processed", description: `Successfully recorded return for "${issuedBookData.title}".` });
        onBookReturned?.({
          ...returnData,
          issueId: issuedBookData.issueId,
          overdueFine,
          conditionCharge,
          additionalFine,
          additionalFineReason: chargeFine ? customFineReason.trim() : '',
        });
        resetDialog();
        setOpen(false);
      } catch (err: any) {
        toast({ title: "Return Failed", description: err.message || "Failed to process book return.", variant: "destructive" });
      } finally {
        setSubmitting(false);
      }
    }
  };

  const resetDialog = () => {
    setStep('scan');
    setIssuedBookData(null);
    setBookCondition('good');
    setReturnNotes('');
    setChargeFine(false);
    setCustomFine('');
    setCustomFineReason('');
    setStudentDetails(null);
    setStudentLookupError(null);
    setStudentLoading(false);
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
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <BookOpen className="h-5 w-5" />
              Return Book
            </DialogTitle>
            <DialogDescription>
              Scan book QR code or enter book ID to process return
            </DialogDescription>
          </DialogHeader>

          {step === 'scan' && (
            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg flex items-center gap-2">
                    <BookOpen className="h-5 w-5" />
                    Select Book to Return
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  {issuedBookData ? (
                    <div className="flex items-center justify-between p-4 border rounded-lg bg-muted/50">
                      <div>
                        <h4 className="font-semibold">{issuedBookData.title}</h4>
                        <p className="text-sm text-muted-foreground">
                          ID: {issuedBookData.id} • Issued to: {issuedBookData.studentName}
                        </p>
                        {issuedBookData.daysOverdue > 0 && (
                          <Badge variant="destructive">
                            {issuedBookData.daysOverdue} days overdue
                          </Badge>
                        )}
                      </div>
                      <Button variant="outline" onClick={() => setIssuedBookData(null)}>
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
                        <Button variant="outline" onClick={() => setScannerOpen(true)}>
                          <QrCode className="h-4 w-4" />
                        </Button>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {activeIssues.length > 0 
                          ? `${activeIssues.length} book(s) currently issued out in database.` 
                          : 'No books are currently issued out.'}
                      </p>
                    </div>
                  )}
                </CardContent>
              </Card>

              {issuedBookData && (
                <Button className="w-full" onClick={() => setStep('details')}>
                  Process Return
                </Button>
              )}
            </div>
          )}

          {step === 'details' && issuedBookData && (
            <div className="space-y-6">
              {/* Return Summary */}
              <Card>
                <CardHeader>
                  <CardTitle>Return Details</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                      <Label className="text-xs font-medium text-muted-foreground">Book Details</Label>
                      <div className="mt-1 space-y-0.5">
                        <p className="font-semibold text-sm">{issuedBookData.title}</p>
                        <p className="text-xs text-muted-foreground font-mono">Book ID: {issuedBookData.id}</p>
                      </div>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                      <Label className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                        <User className="h-3.5 w-3.5" />
                        Student Details
                      </Label>
                      {studentLoading ? (
                        <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Fetching student details...
                        </div>
                      ) : (
                        <div className="mt-1 space-y-0.5">
                          <p className="font-semibold text-sm">{studentDetails?.name || issuedBookData.studentName}</p>
                          <p className="text-xs text-muted-foreground font-mono">
                            Student ID: {studentDetails?.studentId || issuedBookData.studentId || '—'}
                          </p>
                          {studentDetails?.rollNo && studentDetails.rollNo !== studentDetails.studentId && (
                            <p className="text-xs text-muted-foreground font-mono">
                              Roll No: {studentDetails.rollNo}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Complete Academic & Contact Details */}
                  {!studentLoading && studentDetails && (
                    <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2.5 text-xs">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div>
                          <Label className="text-[11px] text-muted-foreground">Department</Label>
                          <p className="font-medium mt-0.5">{studentDetails.department}</p>
                        </div>
                        <div>
                          <Label className="text-[11px] text-muted-foreground">Course</Label>
                          <p className="font-medium mt-0.5">{studentDetails.course}</p>
                        </div>
                        <div>
                          <Label className="text-[11px] text-muted-foreground">Year</Label>
                          <p className="font-medium mt-0.5">{studentDetails.year}</p>
                        </div>
                        <div>
                          <Label className="text-[11px] text-muted-foreground">Semester</Label>
                          <p className="font-medium mt-0.5">{studentDetails.semester}</p>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                        <p className="flex items-center gap-1.5 text-slate-700 min-w-0">
                          <Mail className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">{studentDetails.email}</span>
                        </p>
                        <p className="flex items-center gap-1.5 text-slate-700">
                          <Phone className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          <span>{studentDetails.phone}</span>
                        </p>
                      </div>
                    </div>
                  )}

                  {studentLookupError && (
                    <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
                      Could not refresh full student profile: {studentLookupError}
                    </p>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                    <div>
                      <Label className="text-xs font-medium text-muted-foreground">Issue Date</Label>
                      <p className="mt-1 text-sm font-medium">{safeFormatDate(issuedBookData.issueDate)}</p>
                    </div>
                    <div>
                      <Label className="text-xs font-medium text-muted-foreground">Due Date</Label>
                      <p className="mt-1 text-sm font-medium">{safeFormatDate(issuedBookData.dueDate)}</p>
                    </div>
                    <div>
                      <Label className="text-xs font-medium text-muted-foreground">Return Date</Label>
                      <p className="mt-1 text-sm font-medium">{format(new Date(), 'PPP')}</p>
                    </div>
                  </div>

                  {issuedBookData.daysOverdue > 0 && (
                    <div className="flex items-center gap-2 p-3 bg-red-50 rounded-lg">
                      <AlertTriangle className="h-4 w-4 text-red-500" />
                      <span className="text-red-700">
                        Book is {issuedBookData.daysOverdue} days overdue
                      </span>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Book Condition */}
              <Card>
                <CardHeader>
                  <CardTitle>Book Condition Assessment</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-3">
                    <Label>Book Condition</Label>
                    <div className="grid grid-cols-3 gap-3">
                      <Button
                        variant={bookCondition === 'good' ? 'default' : 'outline'}
                        onClick={() => setBookCondition('good')}
                        className="flex items-center gap-2"
                      >
                        <CheckCircle className="h-4 w-4" />
                        Good
                      </Button>
                      <Button
                        variant={bookCondition === 'damaged' ? 'default' : 'outline'}
                        onClick={() => setBookCondition('damaged')}
                        className="flex items-center gap-2"
                      >
                        <AlertTriangle className="h-4 w-4" />
                        Damaged
                      </Button>
                      <Button
                        variant={bookCondition === 'lost' ? 'default' : 'outline'}
                        onClick={() => setBookCondition('lost')}
                        className="flex items-center gap-2"
                      >
                        <Clock className="h-4 w-4" />
                        Lost
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="returnNotes">Return Notes (Optional)</Label>
                    <Textarea
                      id="returnNotes"
                      placeholder="Any observations about book condition, student behavior, etc."
                      value={returnNotes}
                      onChange={(e) => setReturnNotes(e.target.value)}
                      rows={3}
                    />
                  </div>
                </CardContent>
              </Card>

              {/* Fine Calculation */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <DollarSign className="h-5 w-5" />
                    Fine Calculation
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-3">
                    {issuedBookData.daysOverdue > 0 && (
                      <div className="flex justify-between items-center">
                        <span>Overdue fine ({issuedBookData.daysOverdue} days × ₹5)</span>
                        <span className="font-semibold">₹{issuedBookData.fine}</span>
                      </div>
                    )}
                    
                    {bookCondition === 'damaged' && (
                      <div className="flex justify-between items-center">
                        <span>Damage charge</span>
                        <span className="font-semibold">₹100</span>
                      </div>
                    )}
                    
                    {bookCondition === 'lost' && (
                      <div className="flex justify-between items-center">
                        <span>Book replacement charge</span>
                        <span className="font-semibold">₹500</span>
                      </div>
                    )}

                    <div className="flex items-center justify-between">
                      <Label htmlFor="customFine">Additional fine</Label>
                      <Switch
                        id="customFine"
                        checked={chargeFine}
                        onCheckedChange={setChargeFine}
                      />
                    </div>
                    
                    {chargeFine && (
                      <div className="flex gap-2">
                        <Input
                          placeholder="Amount"
                          value={customFine}
                          onChange={(e) => setCustomFine(e.target.value)}
                          type="number"
                        />
                        <Input
                          placeholder="Reason"
                          value={customFineReason}
                          onChange={(e) => setCustomFineReason(e.target.value)}
                        />
                      </div>
                    )}

                    <div className="pt-3 border-t">
                      <div className="flex justify-between items-center text-lg font-semibold">
                        <span>Total Fine</span>
                        <span className="text-primary">₹{calculateTotalFine()}</span>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" onClick={() => setStep('scan')}>
                  Back
                </Button>
                <Button className="flex-1" onClick={handleReturnBook} disabled={submitting}>
                  Complete Return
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
        mode="return"
      />
    </>
  );
};
