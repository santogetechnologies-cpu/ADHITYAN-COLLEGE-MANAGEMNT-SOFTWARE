import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { 
  UserPlus, 
  GraduationCap, 
  Users, 
  FileText, 
  Award, 
  DollarSign, 
  Upload, 
  CheckCircle2, 
  AlertTriangle,
  Loader2,
  Eye,
  Trash2,
  Receipt,
  FileCheck2,
  Clock,
  Calendar,
  Sparkles,
  ShieldCheck,
  Info
} from 'lucide-react';
import { OFFICIAL_COURSES } from '@/constants/courses';
import { useCollegeCourses } from '@/hooks/useCollegeCourses';
import { adminUserService } from '@/services/adminUserService';
import {
  admissionConfigService,
  DEFAULT_ADMISSION_CONFIG,
  type AdmissionSetupConfigPayload,
} from '@/services/admissionConfigService';
import {
  evaluateAdmissionCycleWindow,
  resolveCourseFeeRule,
  checkEligibilityPercent,
  buildPrefixedStudentId,
  calculateAdmissionPayable,
  type AdmissionFeePlan,
} from '@/lib/admissionConfigHelpers';
import {
  AdmissionPaymentConfirmationModal,
  type SubmittedAdmissionSummary,
} from '@/components/admission/AdmissionPaymentConfirmationModal';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { FeeReceiptModal } from '@/components/shared/FeeReceiptModal';
import { FeeReceipt } from '@/types/database.types';
import { useToast } from '@/hooks/use-toast';
import { isValidMobile10, sanitizeMobileInput, MOBILE_VALIDATION_ERROR } from '@/lib/phoneValidation';
import { db } from '@/services/supabase/database';
import { supabase } from '@/lib/supabase';
import { uploadAdmissionDocument, resolveDocumentUrl } from '@/lib/privateDocs';
import { storageService } from '@/services/supabase/storage';
import { ConfiguredFields, type FormFieldDef } from '@/components/admission/ConfiguredFields';
import { EditableText } from '@/components/customizer/EditableText';

interface ComprehensiveAdmissionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
  initialData?: {
    studentName?: string;
    studentEmail?: string;
    studentPhone?: string;
    parentName?: string;
    parentPhone?: string;
    parentEmail?: string;
    course?: string;
  } | null;
}

interface UploadedDocument {
  id: string;
  type: string;
  required: boolean;
  file_name: string;
  file_url: string;
  preview_url?: string;
  file_size?: number;
  status: 'Pending' | 'Uploaded';
}

export function ComprehensiveAdmissionDialog({
  open,
  onOpenChange,
  onSuccess,
  initialData
}: ComprehensiveAdmissionDialogProps) {
  const { toast } = useToast();
  const { collegeCourses: coursesList } = useCollegeCourses();
  const [activeTab, setActiveTab] = useState('student');
  const [sectionErrors, setSectionErrors] = useState<Record<string, string>>({});
  const TAB_ORDER = ['student', 'parent', 'academic', 'docs', 'fee'] as const;

  const validateSection = (section: string): boolean => {
    const errs: Record<string, string> = {};
    if (section === 'student') {
      if (!studentData.studentId.trim()) errs.studentId = 'Student ID is required.';
      else if (studentIdCheck.available === false) errs.studentId = 'Student ID is already assigned.';
      if (!studentData.name.trim()) errs.studentName = 'Student Full Name is required.';
      if (!studentData.email.trim()) errs.studentEmail = 'Student Email Address is required.';
      if (!studentData.phone.trim()) errs.studentPhone = 'Student Mobile Phone is required.';
      else if (!isValidMobile10(studentData.phone)) errs.studentPhone = `Student ${MOBILE_VALIDATION_ERROR}`;
    } else if (section === 'parent') {
      if (!parentData.name.trim()) errs.parentName = 'Parent / Guardian Name is required.';
      if (!parentData.phone.trim()) errs.parentPhone = 'Parent Mobile Phone is required.';
      else if (!isValidMobile10(parentData.phone)) errs.parentPhone = `Parent ${MOBILE_VALIDATION_ERROR}`;
    } else if (section === 'academic') {
      if (!academicData.eligibilityVerified) errs.eligibilityVerified = 'Please verify candidate eligibility.';
      if (!eligibilityResult.valid) errs.eligibilityCutoff = eligibilityResult.message || 'Below minimum eligibility cutoff.';
    } else if (section === 'docs') {
      const missingDocs = documents.filter((d) => d.required && d.status !== 'Uploaded');
      if (missingDocs.length > 0) {
        errs.docs = `Please upload all mandatory documents: ${missingDocs.map((d) => d.type).join(', ')}.`;
      }
    }
    setSectionErrors(errs);
    const firstErr = Object.values(errs)[0];
    if (firstErr) {
      toast({ title: 'Required Fields Missing', description: firstErr, variant: 'destructive' });
      return false;
    }
    return true;
  };

  const goToSection = (target: string) => {
    const curIdx = TAB_ORDER.indexOf(activeTab as any);
    const tgtIdx = TAB_ORDER.indexOf(target as any);
    if (tgtIdx <= curIdx) {
      setSectionErrors({});
      setActiveTab(target);
      return;
    }
    for (let i = curIdx; i < tgtIdx; i++) {
      if (!validateSection(TAB_ORDER[i])) {
        setActiveTab(TAB_ORDER[i]);
        return;
      }
    }
    setSectionErrors({});
    setActiveTab(target);
  };
  const [submitting, setSubmitting] = useState(false);
  // one key per deposit attempt: a retry returns the same receipt instead of charging twice
  const depositKeyRef = useRef<string>(crypto.randomUUID());

  // Preview Dialog State
  const [previewDoc, setPreviewDoc] = useState<{ name: string; url: string; type: string } | null>(null);

  // Optional Counter Receipt & Post-Payment Summary Modal State
  const [receiptData, setReceiptData] = useState<FeeReceipt | null>(null);
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [confirmedSummary, setConfirmedSummary] = useState<SubmittedAdmissionSummary | null>(null);
  const [confirmationOpen, setConfirmationOpen] = useState(false);
  const createdAppIdRef = useRef<string | null>(null);

  // 1. Student Personal Details State
  const [studentData, setStudentData] = useState({
    studentId: '',
    name: '',
    email: '',
    phone: '',
    dateOfBirth: '',
    gender: 'Male',
    bloodGroup: 'O+',
    address: '',
    previousSchool: '',
  });

  // Dynamic Custom Form Fields
  const [customFields, setCustomFields] = useState<Record<string, any>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  // configuration from Admission setup (shared by all staff, validated by the server)
  const [admConfig, setAdmConfig] = useState<AdmissionSetupConfigPayload>(DEFAULT_ADMISSION_CONFIG);
  const [cfgFields, setCfgFields] = useState<FormFieldDef[]>([]);
  const [cfgRoutes, setCfgRoutes] = useState<{ code: string; name: string }[]>([]);
  const [cfgQuotas, setCfgQuotas] = useState<{ code: string; name: string }[]>([]);
  const [cfgDocs, setCfgDocs] = useState<{ doc_type: string; course_name: string | null; required: boolean }[]>([]);
  const [cfgSeats, setCfgSeats] = useState<{ course_name: string; academic_year: string; quota_code: string; seats: number }[]>([]);

  // Student ID Uniqueness Validation State
  const [studentIdCheck, setStudentIdCheck] = useState<{
    checking: boolean;
    available: boolean | null;
    message: string;
  }>({ checking: false, available: null, message: '' });

  // 2. Parent / Guardian Details State
  const [parentData, setParentData] = useState({
    name: '',
    relationship: 'Father',
    phone: '',
    email: '',
    occupation: '',
    annualIncome: '',
  });

  // 3. Academic & Paramedical Course State
  const [academicData, setAcademicData] = useState({
    courseName: coursesList[0]?.name || OFFICIAL_COURSES[0]?.name || '',
    academicYear: DEFAULT_ADMISSION_CONFIG.general.academicYear,
    admissionBatch: `${DEFAULT_ADMISSION_CONFIG.general.academicYear} Regular Batch`,
    qualifyingBoard: 'State Board (HSC)',
    passingYear: new Date().getFullYear().toString(),
    qualifyingScore: '',
    scienceScore: '',
    meritCategory: 'General Merit',
    admissionType: '',
    quota: '',
    eligibilityVerified: true,
  });

  // 4. Configured Fee Payment State (exact Admin-configured amount; Application compulsory, Admission optional)
  const [feeData, setFeeData] = useState<{
    feePlan: AdmissionFeePlan;
    includeAdmissionFee: boolean;
    paymentMethod: 'UPI' | 'Card' | 'Bank_Transfer' | 'Cash' | 'Cheque';
    remarks: string;
  }>({
    feePlan: 'application_only',
    includeAdmissionFee: false,
    paymentMethod: 'UPI',
    remarks: '',
  });

  // 5. Individual Document Uploads State
  const courseNameNow = academicData.courseName;
  const fieldsFor = (section: FormFieldDef['section']) =>
    cfgFields.filter((f) => f.section === section && (!f.course_name || f.course_name === courseNameNow));
  const setCustom = (key: string, value: string) => {
    setCustomFields((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => { if (!prev[key]) return prev; const n = { ...prev }; delete n[key]; return n; });
  };
  const [documents, setDocuments] = useState<UploadedDocument[]>([
    { id: 'photo', type: 'Student Passport Photo', required: true, file_name: '', file_url: '', status: 'Pending' },
    { id: 'marksheet_10th', type: '10th Standard Marksheet / Age Proof', required: true, file_name: '', file_url: '', status: 'Pending' },
    { id: 'marksheet_12th', type: '12th / Qualifying Marksheet', required: true, file_name: '', file_url: '', status: 'Pending' },
    { id: 'tc', type: 'Transfer Certificate (TC)', required: true, file_name: '', file_url: '', status: 'Pending' },
    { id: 'conduct', type: 'Conduct / Character Certificate', required: true, file_name: '', file_url: '', status: 'Pending' },
    { id: 'id_proof', type: 'Government ID Proof (Aadhaar / Voter ID)', required: true, file_name: '', file_url: '', status: 'Pending' },
    { id: 'community', type: 'Community / Caste Certificate (If Applicable)', required: false, file_name: '', file_url: '', status: 'Pending' },
  ]);

  // Pre-fill from initialData (e.g. Receptionist enquiry conversion)
  useEffect(() => {
    const relevant = cfgDocs.filter((d) => !d.course_name || d.course_name === academicData.courseName);
    if (relevant.length === 0) return;               // nothing configured: keep the standard checklist
    setDocuments((prev) => relevant.map((d, i) => prev.find((x) => x.type.toLowerCase() === d.doc_type.toLowerCase())
      ?? { id: `cfg_${i}`, type: d.doc_type, required: d.required, file_name: '', file_url: '', status: 'Pending' }));
  }, [cfgDocs, academicData.courseName]);

  // Dynamic configuration loading & real-time synchronization from Supabase
  const loadAdmissionSetup = useCallback(async () => {
    try {
      const q = (t: string, extra?: (b: any) => any) => {
        const b: any = supabase.from(t as any).select('*');
        return (extra ? extra(b) : b).order('sort_order');
      };
      const [f, r, qu, d, seatsRes, cfg] = await Promise.all([
        q('admission_form_fields', (b) => b.eq('active', true)),
        q('admission_routes', (b) => b.eq('active', true)),
        q('admission_quotas', (b) => b.eq('active', true)),
        q('admission_required_documents', (b) => b.eq('active', true)),
        supabase.from('admission_seats' as any).select('course_name, academic_year, quota_code, seats'),
        admissionConfigService.getConfig(),
      ]);
      setCfgFields(((f as any).data || []) as FormFieldDef[]);
      setCfgRoutes(((r as any).data || []) as any[]);
      setCfgQuotas(((qu as any).data || []) as any[]);
      setCfgDocs(((d as any).data || []) as any[]);
      setCfgSeats(((seatsRes as any).data || []) as any[]);
      setAdmConfig(cfg);
      setAcademicData((prev) => ({
        ...prev,
        academicYear: cfg.general.academicYear,
        admissionBatch: `${cfg.general.academicYear} Regular Batch`,
      }));
      if (cfg.general.autoGenerateStudentId) {
        setStudentData((prev) =>
          prev.studentId.trim()
            ? prev
            : { ...prev, studentId: buildPrefixedStudentId(cfg.general.studentIdPrefix, cfg.general.academicYear) }
        );
      }
    } catch (err) {
      console.error('Failed to load admission setup:', err);
    }
  }, []);

  const resetAdmissionForm = useCallback(() => {
    setActiveTab('student');
    setStudentData({
      studentId: '',
      name: '',
      email: '',
      phone: '',
      dateOfBirth: '',
      gender: 'Male',
      bloodGroup: 'O+',
      address: '',
      previousSchool: '',
    });
    setCustomFields({});
    setFieldErrors({});
    setStudentIdCheck({ checking: false, available: null, message: '' });
    setParentData({
      name: '',
      relationship: 'Father',
      phone: '',
      email: '',
      occupation: '',
      annualIncome: '',
    });
    setAcademicData({
      courseName: coursesList[0]?.name || OFFICIAL_COURSES[0]?.name || '',
      academicYear: DEFAULT_ADMISSION_CONFIG.general.academicYear,
      admissionBatch: `${DEFAULT_ADMISSION_CONFIG.general.academicYear} Regular Batch`,
      qualifyingBoard: 'State Board (HSC)',
      passingYear: new Date().getFullYear().toString(),
      qualifyingScore: '',
      scienceScore: '',
      meritCategory: 'General Merit',
      admissionType: '',
      quota: '',
      eligibilityVerified: true,
    });
    setFeeData({
      feePlan: 'application_only',
      includeAdmissionFee: false,
      paymentMethod: 'UPI',
      remarks: '',
    });
    setDocuments([]);
    setPreviewDoc(null);
    createdAppIdRef.current = null;
    depositKeyRef.current = crypto.randomUUID();
  }, [coursesList]);

  useEffect(() => {
    if (!open) {
      resetAdmissionForm();
      return;
    }
    createdAppIdRef.current = null;
    depositKeyRef.current = crypto.randomUUID();
    void loadAdmissionSetup();
    const onUpdated = () => { void loadAdmissionSetup(); };
    window.addEventListener('admission_setup_updated', onUpdated);
    return () => window.removeEventListener('admission_setup_updated', onUpdated);
  }, [open, loadAdmissionSetup, resetAdmissionForm]);

  useRealtimeSubscription({ table: 'app_settings', onChange: loadAdmissionSetup, enabled: open });
  useRealtimeSubscription({ table: 'admission_form_fields', onChange: loadAdmissionSetup, enabled: open });
  useRealtimeSubscription({ table: 'admission_routes', onChange: loadAdmissionSetup, enabled: open });
  useRealtimeSubscription({ table: 'admission_quotas', onChange: loadAdmissionSetup, enabled: open });
  useRealtimeSubscription({ table: 'admission_required_documents', onChange: loadAdmissionSetup, enabled: open });
  useRealtimeSubscription({ table: 'admission_seats', onChange: loadAdmissionSetup, enabled: open });

  useEffect(() => {
    if (coursesList.length > 0 && !coursesList.some((c) => c.name === academicData.courseName)) {
      setAcademicData((prev) => ({ ...prev, courseName: coursesList[0].name }));
    }
  }, [coursesList, academicData.courseName]);

  const cycleWindow = useMemo(() => evaluateAdmissionCycleWindow(admConfig.general), [admConfig.general]);
  const matchedFeeRule = useMemo(
    () => resolveCourseFeeRule(admConfig.feeRules, academicData.courseName, academicData.academicYear),
    [admConfig.feeRules, academicData.courseName, academicData.academicYear]
  );
  const eligibilityResult = useMemo(
    () => checkEligibilityPercent(academicData.qualifyingScore, admConfig.general.minEligibilityPercent),
    [academicData.qualifyingScore, admConfig.general.minEligibilityPercent]
  );
  const courseSeats = useMemo(
    () =>
      cfgSeats.filter(
        (s) =>
          s.course_name === academicData.courseName &&
          (!s.academic_year || s.academic_year === academicData.academicYear)
      ),
    [cfgSeats, academicData.courseName, academicData.academicYear]
  );
  const selectedCourseObj = useMemo(
    () => coursesList.find((c) => c.name === academicData.courseName) || coursesList[0] || OFFICIAL_COURSES[0] || null,
    [coursesList, academicData.courseName]
  );
  useEffect(() => {
    if (!academicData.courseName && coursesList[0]?.name) {
      setAcademicData((prev) => ({ ...prev, courseName: coursesList[0].name }));
    }
  }, [coursesList, academicData.courseName]);
  const payableBreakdown = useMemo(
    () =>
      calculateAdmissionPayable(
        matchedFeeRule,
        0,
        feeData.feePlan,
        feeData.includeAdmissionFee
      ),
    [matchedFeeRule, feeData.feePlan, feeData.includeAdmissionFee]
  );

  useEffect(() => {
    if (open && initialData) {
      if (initialData.studentName || initialData.studentEmail || initialData.studentPhone) {
        setStudentData(prev => ({
          ...prev,
          name: initialData.studentName || prev.name,
          email: initialData.studentEmail || prev.email,
          phone: initialData.studentPhone || prev.phone,
        }));
      }
      if (initialData.parentName || initialData.parentPhone || initialData.parentEmail) {
        setParentData(prev => ({
          ...prev,
          name: initialData.parentName || prev.name,
          phone: initialData.parentPhone || prev.phone,
          email: initialData.parentEmail || prev.email,
        }));
      }
      if (initialData.course) {
        setAcademicData(prev => ({
          ...prev,
          courseName: initialData.course || prev.courseName
        }));
      }
    }
  }, [open, initialData]);

  // Real-time Student ID Uniqueness Check with Debounce
  useEffect(() => {
    const rawId = studentData.studentId.trim();
    if (!rawId) {
      setStudentIdCheck({ checking: false, available: null, message: '' });
      return;
    }

    setStudentIdCheck({ checking: true, available: null, message: 'Validating uniqueness...' });
    const timer = setTimeout(async () => {
      try {
        const res = await adminUserService.checkStudentIdAvailability(rawId);
        setStudentIdCheck({
          checking: false,
          available: res.available,
          message: res.message
        });
      } catch (err: any) {
        setStudentIdCheck({ checking: false, available: null, message: 'Could not verify ID' });
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [studentData.studentId]);

  // Document Upload Handler (Supports Supabase Storage & safe DataURL fallback)
  const handleFileUpload = async (index: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate size (max 5MB)
    if (file.size > 5 * 1024 * 1024) {
      toast({
        title: "File Too Large",
        description: "Maximum allowed file size is 5MB.",
        variant: "destructive"
      });
      return;
    }

    // Validate mime type
    const validTypes = ['image/jpeg', 'image/png', 'image/jpg', 'application/pdf'];
    if (!validTypes.includes(file.type)) {
      toast({
        title: "Invalid File Format",
        description: "Please upload an image (JPG, PNG) or PDF document.",
        variant: "destructive"
      });
      return;
    }

    try {
      // Stored in the PRIVATE admission-documents bucket; the application keeps only a reference. No local fallback: if the upload
      // fails the document is NOT recorded, so nothing sensitive is silently embedded in the application record.
      const finalUrl = await uploadAdmissionDocument(file, studentData.studentId || 'application');
      const previewUrl = URL.createObjectURL(file);

      setDocuments(prev => {
        const next = [...prev];
        next[index] = {
          ...next[index],
          file_name: file.name,
          file_url: finalUrl,
          preview_url: previewUrl,
          file_size: file.size,
          status: 'Uploaded'
        };
        return next;
      });

      toast({
        title: "Document Uploaded",
        description: `${documents[index].type} uploaded successfully.`,
      });
    } catch (err: any) {
      console.error('Document upload error:', err);
      toast({
        title: "Upload Failed",
        description: err.message || "Failed to upload document.",
        variant: "destructive"
      });
    }
  };

  const handleRemoveDocument = (index: number) => {
    setDocuments(prev => {
      const next = [...prev];
      next[index] = {
        ...next[index],
        file_name: '',
        file_url: '',
        file_size: undefined,
        status: 'Pending'
      };
      return next;
    });
  };

  // Submit Admission Application (Saves as Pending - NEVER creates login accounts)
  const handleSubmitAdmission = async () => {
    if (!cycleWindow.isOpen) {
      toast({
        title: `Admission Cycle ${admConfig.general.cycleStatus}`,
        description: cycleWindow.reason || 'Submissions are not currently open.',
        variant: 'destructive',
      });
      return;
    }

    const cleanStudentId = studentData.studentId.trim();

    // 1. Student ID Validation
    if (!cleanStudentId) {
      toast({
        title: "Validation Error",
        description: admConfig.general.autoGenerateStudentId
          ? `Click Auto-Generate or enter a Student ID using prefix ${admConfig.general.studentIdPrefix}.`
          : "Student ID must be entered manually by authorized staff.",
        variant: "destructive"
      });
      setActiveTab('student');
      return;
    }

    if (studentIdCheck.available === false) {
      toast({
        title: "Duplicate Student ID",
        description: `Student ID "${cleanStudentId}" is already assigned. Please enter a unique Student ID.`,
        variant: "destructive"
      });
      setActiveTab('student');
      return;
    }

    if (!studentData.name.trim()) {
      toast({ title: "Validation Error", description: "Student Full Name is required.", variant: "destructive" });
      setActiveTab('student');
      return;
    }

    if (!studentData.email.trim()) {
      toast({ title: "Validation Error", description: "Student Email Address is required.", variant: "destructive" });
      setActiveTab('student');
      return;
    }

    if (!isValidMobile10(studentData.phone)) {
      toast({ title: "Validation Error", description: `Student ${MOBILE_VALIDATION_ERROR}`, variant: "destructive" });
      setActiveTab('student');
      return;
    }

    if (!parentData.name.trim()) {
      toast({ title: "Validation Error", description: "Parent / Guardian Name is required.", variant: "destructive" });
      setActiveTab('parent');
      return;
    }

    if (!isValidMobile10(parentData.phone)) {
      toast({ title: "Validation Error", description: `Parent ${MOBILE_VALIDATION_ERROR}`, variant: "destructive" });
      setActiveTab('parent');
      return;
    }

    if (!academicData.eligibilityVerified) {
      toast({
        title: "Eligibility Check Required",
        description: "Please verify and check the candidate eligibility criteria before submitting.",
        variant: "destructive"
      });
      setActiveTab('academic');
      return;
    }

    if (!eligibilityResult.valid) {
      toast({
        title: "Below Minimum Eligibility Cutoff",
        description: eligibilityResult.message || `Minimum ${admConfig.general.minEligibilityPercent}% required.`,
        variant: "destructive",
      });
      setActiveTab('academic');
      return;
    }

    // route / quota are required once they are configured; configured required fields must be answered
    if ((cfgRoutes.length > 0 && !academicData.admissionType) || (cfgQuotas.length > 0 && !academicData.quota)) {
      toast({ title: 'Choose the admission route and quota', description: 'Both are required. They decide how this candidate is processed.', variant: 'destructive' });
      setActiveTab('academic');
      return;
    }
    const missing: Record<string, string> = {};
    let firstSection: FormFieldDef['section'] | null = null;
    for (const f of cfgFields.filter((x) => !x.course_name || x.course_name === academicData.courseName)) {
      const v = customFields[f.field_key];
      const empty = v === undefined || v === null || String(v).trim() === '' || (f.field_type === 'checkbox' && String(v) !== 'true');
      if (f.required && empty) { missing[f.field_key] = `${f.label} is required.`; firstSection = firstSection ?? f.section; }
    }
    if (firstSection) {
      setFieldErrors(missing);
      toast({ title: 'Complete the required questions', description: Object.values(missing)[0], variant: 'destructive' });
      setActiveTab(firstSection === 'parent' ? 'parent' : firstSection === 'academic' ? 'academic' : 'student');
      return;
    }

    const payableAmount = payableBreakdown.selectedPayable;

    setSubmitting(true);

    try {
      const selectedCourse = selectedCourseObj;

      // Payload strictly submitted as "Pending" until verified payment completes
      const applicationPayload = {
        student_id: cleanStudentId,
        studentId: cleanStudentId,
        application_number: cleanStudentId,
        application_no: cleanStudentId,
        name: studentData.name.trim(),
        applicant_name: studentData.name.trim(),
        email: studentData.email.trim(),
        phone: studentData.phone.trim(),
        date_of_birth: studentData.dateOfBirth,
        gender: studentData.gender,
        blood_group: studentData.bloodGroup,
        address: studentData.address.trim(),
        previous_school: studentData.previousSchool.trim(),

        // Parent Information
        parent_name: parentData.name.trim(),
        parent_phone: parentData.phone.trim(),
        parent_email: parentData.email.trim() || undefined,
        relationship: parentData.relationship,
        occupation: parentData.occupation.trim(),
        annual_income: parentData.annualIncome.trim(),

        // Academic & Course Information
        class_applied: selectedCourse.name,
        class_name: selectedCourse.name,
        academic_year: academicData.academicYear,
        admission_batch: academicData.admissionBatch,
        qualifying_board: academicData.qualifyingBoard,
        passing_year: academicData.passingYear,
        // blank stays blank: no invented marks
        qualifying_marks: academicData.qualifyingScore.trim() === '' ? undefined : Number(academicData.qualifyingScore),
        science_score: academicData.scienceScore.trim() === '' ? undefined : Number(academicData.scienceScore),
        merit_category: academicData.meritCategory,
        admission_type: academicData.admissionType || undefined,
        quota: academicData.quota || undefined,
        eligibility_verified: academicData.eligibilityVerified,

        // Uploaded Documents
        documents: documents
          .filter(d => d.file_name && d.file_url)
          .map(d => ({
            type: d.type,
            file_name: d.file_name,
            file_url: d.file_url,
            status: 'Uploaded',
            uploaded_at: new Date().toISOString()
          })),

        // Exact Admin-configured Fee Details (no manual amount or reference)
        fee_payment: {
          total_tuition: payableBreakdown.fullTotal,
          application_fee: payableBreakdown.applicationFee,
          deposit_amount: payableAmount,
          payment_method: feeData.paymentMethod,
          remarks: feeData.remarks
        },

        status: 'Submitted',
        remarks: `Student ID: ${cleanStudentId}. Registered via Admission Form.`,
        custom_fields: customFields
      };

      const appId = createdAppIdRef.current
        ? createdAppIdRef.current
        : ((await db.createAdmissionApplication(applicationPayload)) as any).id;
      createdAppIdRef.current = appId;

      // Verify & record exact configured fee payment on the server before confirming admission
      let depositReceipt: any = null;
      if (payableAmount > 0) {
        const dep = await db.recordAdmissionDeposit({
          applicationId: appId,
          amount: payableAmount,
          paymentMode: feeData.paymentMethod,
          idempotencyKey: depositKeyRef.current,
        });
        if (!dep?.receipt && !dep?.duplicate) {
          throw new Error('Payment could not be verified by the server. Admission is not confirmed.');
        }
        depositReceipt = dep.receipt ?? null;
      }

      const customFieldEntries = cfgFields
        .filter((f) => !f.course_name || f.course_name === academicData.courseName)
        .filter((f) => customFields[f.field_key] !== undefined && String(customFields[f.field_key]).trim() !== '')
        .map((f) => ({ label: f.label, value: String(customFields[f.field_key]) }));

      const summary: SubmittedAdmissionSummary = {
        student: { ...studentData, studentId: cleanStudentId },
        parent: { ...parentData },
        academic: { ...academicData, courseName: selectedCourse.name },
        customFieldEntries,
        uploadedDocNames: documents.filter((d) => d.status === 'Uploaded').map((d) => d.type),
        receipt: depositReceipt as FeeReceipt | null,
        amountPaid: payableAmount,
        paymentMode: feeData.paymentMethod,
      };

      setReceiptData(depositReceipt as any);
      setConfirmedSummary(summary);
      setConfirmationOpen(true);

      toast({
        title: 'Payment Verified & Admission Confirmed',
        description: `Student ID "${cleanStudentId}" confirmed.${depositReceipt ? ' Receipt ' + depositReceipt.receipt_number + ' generated.' : ''}`,
      });

      createdAppIdRef.current = null;
      depositKeyRef.current = crypto.randomUUID();
      onOpenChange(false);
      if (onSuccess) onSuccess();
    } catch (err: any) {
      if (Array.isArray(err?.fields) && err.fields.length > 0) {
        const map: Record<string, string> = {};
        err.fields.forEach((e: any) => { map[e.field] = e.message; });
        setFieldErrors(map);
      }
      console.error('Admission submission error:', err);
      toast({
        title: "Submission Error",
        description: err.message || "Failed to submit admission application.",
        variant: "destructive"
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto p-6">
          <DialogHeader className="pb-3 border-b">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 flex items-center justify-center font-bold shadow-sm">
                <UserPlus className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-xl font-bold tracking-tight">
                  Admission Form
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  Complete official candidate enrollment, academic qualifications, document uploads &amp; counter fee registry
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {/* LIVE ADMISSION CYCLE & SETUP BANNER */}
          <div className={`rounded-xl border px-4 py-2.5 text-xs space-y-1 ${
            cycleWindow.isOpen
              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900 dark:bg-emerald-950/30 dark:border-emerald-900 dark:text-emerald-200'
              : 'bg-rose-50/80 border-rose-200 text-rose-900 dark:bg-rose-950/30 dark:border-rose-900 dark:text-rose-200'
          }`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 font-semibold">
                <Calendar className="h-3.5 w-3.5 shrink-0" />
                <span>Academic Year: {admConfig.general.academicYear}</span>
                <Badge variant={cycleWindow.isOpen ? 'default' : 'destructive'} className="text-[10px] h-5">
                  Cycle: {admConfig.general.cycleStatus}
                </Badge>
                {admConfig.general.applicationStartDate && admConfig.general.applicationEndDate && (
                  <span className="font-normal opacity-80">
                    Window: {admConfig.general.applicationStartDate} to {admConfig.general.applicationEndDate}
                  </span>
                )}
              </div>
              <span className="text-[11px] font-medium">
                Min Eligibility: {admConfig.general.minEligibilityPercent}%
              </span>
            </div>
            {!cycleWindow.isOpen && cycleWindow.reason && (
              <p className="text-[11px] font-semibold flex items-center gap-1.5 pt-0.5">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                {cycleWindow.reason}
              </p>
            )}
            {admConfig.general.instructions && (
              <p className="text-[11px] opacity-85 flex items-start gap-1.5">
                <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <span>{admConfig.general.instructions}</span>
              </p>
            )}
          </div>

          <form onSubmit={(e) => { e.preventDefault(); handleSubmitAdmission(); }} className="space-y-4 pt-2">
            <Tabs value={activeTab} onValueChange={goToSection} className="w-full">
              <TabsList className="grid grid-cols-5 w-full text-xs h-auto p-1 bg-muted/60 rounded-xl">
                <TabsTrigger value="student" className="py-2 flex items-center gap-1.5 text-xs">
                  <GraduationCap className="h-3.5 w-3.5" /> 1. Student Details
                </TabsTrigger>
                <TabsTrigger value="parent" className="py-2 flex items-center gap-1.5 text-xs">
                  <Users className="h-3.5 w-3.5" /> 2. Parent / Guardian
                </TabsTrigger>
                <TabsTrigger value="academic" className="py-2 flex items-center gap-1.5 text-xs">
                  <FileText className="h-3.5 w-3.5" /> 3. Academics & Course
                </TabsTrigger>
                <TabsTrigger value="docs" className="py-2 flex items-center gap-1.5 text-xs">
                  <Upload className="h-3.5 w-3.5" /> 4. Document Uploads
                </TabsTrigger>
                <TabsTrigger value="fee" className="py-2 flex items-center gap-1.5 text-xs">
                  <DollarSign className="h-3.5 w-3.5" /> 5. Counter Deposit
                </TabsTrigger>
              </TabsList>

              {/* TAB 1: STUDENT PERSONAL DETAILS */}
              <TabsContent value="student" className="space-y-4 pt-3">
                {/* STUDENT ID ENTRY (CONTROLLED BY ADMIN SETUP) */}
                <div className="p-4 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <Label htmlFor="manual-student-id" className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                      <GraduationCap className="h-4 w-4 text-blue-600" />
                      Permanent Student ID ({admConfig.general.autoGenerateStudentId ? 'Auto-Generated / Editable' : 'Manual Staff Entry'}) *
                    </Label>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="text-[10px] font-mono">
                        Prefix: {admConfig.general.studentIdPrefix}
                      </Badge>
                      {admConfig.general.autoGenerateStudentId && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-6 text-[11px] px-2"
                          onClick={() =>
                            setStudentData((prev) => ({
                              ...prev,
                              studentId: buildPrefixedStudentId(
                                admConfig.general.studentIdPrefix,
                                admConfig.general.academicYear
                              ),
                            }))
                          }
                        >
                          <Sparkles className="h-3 w-3 mr-1" /> Auto-Generate
                        </Button>
                      )}
                    </div>
                  </div>

                  <div className="relative">
                    <Input
                      id="manual-student-id"
                      placeholder={`e.g. ${admConfig.general.studentIdPrefix}-${(admConfig.general.academicYear.match(/\d{4}/)?.[0] || new Date().getFullYear())}-0001`}
                      value={studentData.studentId}
                      onChange={(e) => setStudentData({ ...studentData, studentId: e.target.value })}
                      className="font-mono text-sm font-semibold tracking-wide pr-10"
                      required
                    />
                    <div className="absolute right-3 top-2.5">
                      {studentIdCheck.checking && (
                        <Loader2 className="h-4 w-4 animate-spin text-blue-500" />
                      )}
                      {!studentIdCheck.checking && studentIdCheck.available === true && (
                        <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                      )}
                      {!studentIdCheck.checking && studentIdCheck.available === false && (
                        <AlertTriangle className="h-4 w-4 text-destructive" />
                      )}
                    </div>
                  </div>

                  {studentIdCheck.message && (
                    <p className={`text-xs flex items-center gap-1 ${
                      studentIdCheck.available === true ? 'text-emerald-600 dark:text-emerald-400 font-medium' :
                      studentIdCheck.available === false ? 'text-destructive font-semibold' : 'text-muted-foreground'
                    }`}>
                      {studentIdCheck.message}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="std-name" className="text-xs font-semibold">Student Full Name *</Label>
                    <Input
                      id="std-name"
                      placeholder="e.g. Ramesh Kumar S"
                      value={studentData.name}
                      onChange={(e) => setStudentData({ ...studentData, name: e.target.value })}
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="std-email" className="text-xs font-semibold">Student Email Address *</Label>
                    <Input
                      id="std-email"
                      type="email"
                      placeholder="student@gmail.com"
                      value={studentData.email}
                      onChange={(e) => setStudentData({ ...studentData, email: e.target.value })}
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="std-phone" className="text-xs font-semibold">Mobile Phone Number *</Label>
                    <Input
                      id="std-phone"
                      type="tel"
                      placeholder="9876543210"
                      value={studentData.phone}
                      onChange={(e) => setStudentData({ ...studentData, phone: sanitizeMobileInput(e.target.value) })}
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="std-dob" className="text-xs font-semibold">Date of Birth</Label>
                    <Input
                      id="std-dob"
                      type="date"
                      value={studentData.dateOfBirth}
                      onChange={(e) => setStudentData({ ...studentData, dateOfBirth: e.target.value })}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="std-gender" className="text-xs font-semibold">Gender</Label>
                    <Select
                      value={studentData.gender}
                      onValueChange={(val) => setStudentData({ ...studentData, gender: val })}
                    >
                      <SelectTrigger id="std-gender">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Male">Male</SelectItem>
                        <SelectItem value="Female">Female</SelectItem>
                        <SelectItem value="Other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="std-blood" className="text-xs font-semibold">Blood Group</Label>
                    <Select
                      value={studentData.bloodGroup}
                      onValueChange={(val) => setStudentData({ ...studentData, bloodGroup: val })}
                    >
                      <SelectTrigger id="std-blood">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map(bg => (
                          <SelectItem key={bg} value={bg}>{bg}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5 md:col-span-2">
                    <Label htmlFor="std-address" className="text-xs font-semibold">Permanent Residential Address</Label>
                    <Textarea
                      id="std-address"
                      placeholder="Door No, Street Name, City, District, State, Pincode"
                      value={studentData.address}
                      onChange={(e) => setStudentData({ ...studentData, address: e.target.value })}
                      rows={2}
                    />
                  </div>

                  <div className="space-y-1.5 md:col-span-2">
                    <Label htmlFor="std-school" className="text-xs font-semibold">Previous School / Institution Attended</Label>
                    <Input
                      id="std-school"
                      placeholder="Higher Secondary School / College name"
                      value={studentData.previousSchool}
                      onChange={(e) => setStudentData({ ...studentData, previousSchool: e.target.value })}
                    />
                  </div>
                </div>

                {/* Fields configured in Admission setup (shared by all staff, validated by the server) */}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <ConfiguredFields fields={[...fieldsFor('student'), ...fieldsFor('other')]} values={customFields} errors={fieldErrors} onChange={setCustom} />
                </div>

                <div className="flex justify-end pt-2">
                  <Button type="button" onClick={() => goToSection('parent')} className="text-xs">
                    Next: Parent / Guardian Details →
                  </Button>
                </div>
              </TabsContent>

              {/* TAB 2: PARENT / GUARDIAN DETAILS */}
              <TabsContent value="parent" className="space-y-4 pt-3">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="par-name" className="text-xs font-semibold">Parent / Guardian Name *</Label>
                    <Input
                      id="par-name"
                      placeholder="e.g. S. Kumaravel"
                      value={parentData.name}
                      onChange={(e) => setParentData({ ...parentData, name: e.target.value })}
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="par-rel" className="text-xs font-semibold">Relationship</Label>
                    <Select
                      value={parentData.relationship}
                      onValueChange={(val) => setParentData({ ...parentData, relationship: val })}
                    >
                      <SelectTrigger id="par-rel">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Father">Father</SelectItem>
                        <SelectItem value="Mother">Mother</SelectItem>
                        <SelectItem value="Legal Guardian">Legal Guardian</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="par-phone" className="text-xs font-semibold">Parent Mobile Number *</Label>
                    <Input
                      id="par-phone"
                      type="tel"
                      placeholder="9876543211"
                      value={parentData.phone}
                      onChange={(e) => setParentData({ ...parentData, phone: sanitizeMobileInput(e.target.value) })}
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="par-email" className="text-xs font-semibold">Parent Email Address</Label>
                    <Input
                      id="par-email"
                      type="email"
                      placeholder="parent@gmail.com"
                      value={parentData.email}
                      onChange={(e) => setParentData({ ...parentData, email: e.target.value })}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="par-occ" className="text-xs font-semibold">Occupation</Label>
                    <Input
                      id="par-occ"
                      placeholder="e.g. Government Service / Business"
                      value={parentData.occupation}
                      onChange={(e) => setParentData({ ...parentData, occupation: e.target.value })}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="par-income" className="text-xs font-semibold">Annual Family Income (₹)</Label>
                    <Input
                      id="par-income"
                      placeholder="e.g. 2,50,000"
                      value={parentData.annualIncome}
                      onChange={(e) => setParentData({ ...parentData, annualIncome: e.target.value })}
                    />
                  </div>
                </div>

                <ConfiguredFields fields={fieldsFor('parent')} values={customFields} errors={fieldErrors} onChange={setCustom} />

                <div className="flex justify-between pt-2">
                  <Button type="button" variant="outline" onClick={() => setActiveTab('student')} className="text-xs">
                    ← Back to Student
                  </Button>
                  <Button type="button" onClick={() => goToSection('academic')} className="text-xs">
                    Next: Academics & Course →
                  </Button>
                </div>
              </TabsContent>

              {/* TAB 3: ACADEMICS & COURSE SELECTION */}
              <TabsContent value="academic" className="space-y-4 pt-3">
                {/* COURSES FROM SUPABASE */}
                <div className="space-y-1.5">
                  <Label htmlFor="course-select" className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Program / Course Selection *
                  </Label>
                  <Select
                    value={academicData.courseName}
                    onValueChange={(val) => setAcademicData({ ...academicData, courseName: val })}
                  >
                    <SelectTrigger id="course-select" className="font-semibold text-xs h-10">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {coursesList.map(course => {
                        const rule = resolveCourseFeeRule(admConfig.feeRules, course.name, academicData.academicYear);
                        const displayFee = rule
                          ? rule.tuitionFee
                          : 0;
                        return (
                          <SelectItem key={course.id} value={course.name} className="py-2">
                            <div className="flex flex-col">
                              <span className="font-semibold">{course.name}</span>
                              <span className="text-[11px] text-muted-foreground">
                                {course.type} • {course.durationYears} {course.durationYears === 1 ? 'Year' : 'Years'} • Configured Fee: ₹{displayFee.toLocaleString('en-IN')}/Semester
                              </span>
                            </div>
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                  {courseSeats.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
                      <span className="text-muted-foreground font-medium">Seat Matrix ({academicData.academicYear}):</span>
                      {courseSeats.map((s) => (
                        <Badge key={`${s.course_name}-${s.quota_code}`} variant="secondary" className="text-[10px]">
                          {s.quota_code}: {s.seats} seats
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Academic Year</Label>
                    <Input
                      value={academicData.academicYear}
                      onChange={(e) => setAcademicData({ ...academicData, academicYear: e.target.value })}
                      className="font-medium text-xs bg-muted/40"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Admission Batch</Label>
                    <Input
                      value={academicData.admissionBatch}
                      onChange={(e) => setAcademicData({ ...academicData, admissionBatch: e.target.value })}
                      className="font-medium text-xs bg-muted/40"
                    />
                  </div>
                </div>

                {(cfgRoutes.length > 0 || cfgQuotas.length > 0) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {cfgRoutes.length > 0 && (
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Admission route *</Label>
                        <Select value={academicData.admissionType || ''} onValueChange={(val) => setAcademicData({ ...academicData, admissionType: val })}>
                          <SelectTrigger className="text-xs"><SelectValue placeholder="How is this candidate admitted?" /></SelectTrigger>
                          <SelectContent>{cfgRoutes.map((r) => <SelectItem key={r.code} value={r.code}>{r.name}</SelectItem>)}</SelectContent>
                        </Select>
                      </div>
                    )}
                    {cfgQuotas.length > 0 && (
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Seat quota *</Label>
                        <Select value={academicData.quota || ''} onValueChange={(val) => setAcademicData({ ...academicData, quota: val })}>
                          <SelectTrigger className="text-xs"><SelectValue placeholder="Which quota?" /></SelectTrigger>
                          <SelectContent>{cfgQuotas.map((q) => <SelectItem key={q.code} value={q.code}>{q.name}</SelectItem>)}</SelectContent>
                        </Select>
                      </div>
                    )}
                  </div>
                )}

                <ConfiguredFields fields={fieldsFor('academic')} values={customFields} errors={fieldErrors} onChange={setCustom} />

                <div className="border-t pt-3 space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Previous Qualifying Examination & Marks
                  </h4>

                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Qualifying Examination</Label>
                      <Select
                        value={academicData.qualifyingBoard}
                        onValueChange={(val) => setAcademicData({ ...academicData, qualifyingBoard: val })}
                      >
                        <SelectTrigger className="text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="State Board (HSC)">State Board (HSC)</SelectItem>
                          <SelectItem value="CBSE Senior Secondary">CBSE Senior Secondary</SelectItem>
                          <SelectItem value="ISC Board">ISC Board</SelectItem>
                          <SelectItem value="Diploma in Allied Health">Diploma in Allied Health</SelectItem>
                          <SelectItem value="Other Recognized Board">Other Recognized Board</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Year of Passing</Label>
                      <Input
                        value={academicData.passingYear}
                        onChange={(e) => setAcademicData({ ...academicData, passingYear: e.target.value })}
                        className="text-xs"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Overall Aggregate Marks (%)</Label>
                      <Input
                        type="number"
                        placeholder="85"
                        value={academicData.qualifyingScore}
                        onChange={(e) => setAcademicData({ ...academicData, qualifyingScore: e.target.value })}
                        className="text-xs"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Science Group Score (%)</Label>
                      <Input
                        type="number"
                        placeholder="88"
                        value={academicData.scienceScore}
                        onChange={(e) => setAcademicData({ ...academicData, scienceScore: e.target.value })}
                        className="text-xs"
                      />
                    </div>
                  </div>

                  {/* ELIGIBILITY CHECK */}
                  <div className={`p-3 border rounded-lg flex items-start gap-2.5 mt-2 ${
                    !eligibilityResult.valid
                      ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900'
                      : 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-900'
                  }`}>
                    <Checkbox
                      id="eligibility-check"
                      checked={academicData.eligibilityVerified}
                      onCheckedChange={(c) => setAcademicData({ ...academicData, eligibilityVerified: !!c })}
                      className="mt-0.5"
                    />
                    <div className="text-xs space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <label htmlFor="eligibility-check" className="font-semibold text-blue-900 dark:text-blue-200 cursor-pointer">
                          Eligibility Criteria Verified (Minimum {admConfig.general.minEligibilityPercent}% Aggregate Required)
                        </label>
                        {academicData.qualifyingScore.trim() !== '' && (
                          <Badge variant={eligibilityResult.valid ? 'default' : 'destructive'} className="text-[10px] h-4">
                            {eligibilityResult.valid ? 'Eligible' : 'Below Cutoff'}
                          </Badge>
                        )}
                      </div>
                      <p className="text-blue-700 dark:text-blue-300 text-[11px]">
                        {eligibilityResult.valid
                          ? `Candidate meets the configured minimum ${admConfig.general.minEligibilityPercent}% eligibility threshold.`
                          : eligibilityResult.message}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex justify-between pt-2">
                  <Button type="button" variant="outline" onClick={() => setActiveTab('parent')} className="text-xs">
                    ← Back to Parent
                  </Button>
                  <Button type="button" onClick={() => goToSection('docs')} className="text-xs">
                    Next: Document Uploads →
                  </Button>
                </div>
              </TabsContent>

              {/* TAB 4: INDIVIDUAL DOCUMENT UPLOADS */}
              <TabsContent value="docs" className="space-y-4 pt-3">
                <div className="flex items-center justify-between pb-1">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                      Mandatory Document Uploads & Verifications
                    </h4>
                    <p className="text-[11px] text-muted-foreground">
                      Upload clear scans in JPG, PNG, or PDF format (Max 5MB per document). Preview is available.
                    </p>
                  </div>
                  <Badge variant="outline" className="text-xs font-semibold">
                    {documents.filter(d => d.status === 'Uploaded').length} of {documents.length} Uploaded
                  </Badge>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {documents.map((doc, idx) => (
                    <Card key={doc.id} className="p-3 border rounded-xl shadow-xs">
                      <div className="flex flex-col h-full justify-between gap-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-bold text-foreground">{doc.type}</span>
                              {doc.required && (
                                <span className="text-[10px] text-destructive font-bold">*</span>
                              )}
                            </div>
                            <span className="text-[11px] text-muted-foreground block truncate max-w-[200px]">
                              {doc.file_name || 'No file selected yet'}
                            </span>
                          </div>

                          <Badge 
                            variant={doc.status === 'Uploaded' ? 'default' : 'secondary'}
                            className={`text-[10px] shrink-0 ${doc.status === 'Uploaded' ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : ''}`}
                          >
                            {doc.status === 'Uploaded' ? (
                              <span className="flex items-center gap-1">
                                <CheckCircle2 className="h-3 w-3" /> Uploaded
                              </span>
                            ) : (
                              <span className="flex items-center gap-1">
                                <Clock className="h-3 w-3" /> Pending
                              </span>
                            )}
                          </Badge>
                        </div>

                        <div className="flex items-center gap-2 pt-1 border-t">
                          <label className="cursor-pointer flex-1">
                            <input
                              type="file"
                              accept=".pdf,.png,.jpg,.jpeg"
                              onChange={(e) => handleFileUpload(idx, e)}
                              className="hidden"
                            />
                            <div className="h-8 px-2.5 rounded-lg border border-input hover:bg-muted text-xs font-medium flex items-center justify-center gap-1.5 transition-colors">
                              <Upload className="h-3.5 w-3.5" />
                              <span>{doc.status === 'Uploaded' ? 'Replace' : 'Upload File'}</span>
                            </div>
                          </label>

                          {doc.status === 'Uploaded' && (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={async () => { try { setPreviewDoc({ name: doc.type, url: (doc as any).preview_url || await resolveDocumentUrl(doc.file_url), type: doc.file_name }); } catch (e: any) { toast({ title: 'Cannot open the document', description: e.message, variant: 'destructive' }); } }}
                                className="h-8 px-2 text-xs"
                                title="Preview Document"
                              >
                                <Eye className="h-3.5 w-3.5 text-blue-600" />
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => handleRemoveDocument(idx)}
                                className="h-8 px-2 text-xs text-destructive hover:text-destructive"
                                title="Remove File"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    </Card>
                  ))}
                </div>

                <div className="flex justify-between pt-2">
                  <Button type="button" variant="outline" onClick={() => setActiveTab('academic')} className="text-xs">
                    ← Back to Academics
                  </Button>
                  <Button
                    type="button"
                    onClick={() => goToSection('fee')}
                    disabled={documents.some((d) => d.required && d.status !== 'Uploaded')}
                    className="text-xs"
                  >
                    Next: Counter Fee Deposit →
                  </Button>
                </div>
              </TabsContent>

              {/* TAB 5: CONFIGURED FEE PAYMENT & VERIFIED CONFIRMATION */}
              <TabsContent value="fee" className="space-y-4 pt-3">
                <div className="p-4 rounded-xl border border-[#7EB5E4]/50 bg-[#E6F0FA]/40 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[#0B2340] flex items-center gap-1.5">
                      <ShieldCheck className="h-4 w-4 text-[#1E56A0]" />
                      {matchedFeeRule
                        ? `Admin Fee Configuration: ${matchedFeeRule.courseName} (${matchedFeeRule.academicYear})`
                        : `Fee Configuration: Not Configured for ${selectedCourseObj?.name || academicData.courseName || 'Selected Course'}`}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {!matchedFeeRule && (
                        <Badge variant="outline" className="text-[10px] border-amber-300 bg-amber-50 text-amber-800">
                          Not Configured
                        </Badge>
                      )}
                      {matchedFeeRule?.allowInstallments && <Badge variant="secondary" className="text-[10px]">Installments Allowed</Badge>}
                      {matchedFeeRule?.scholarshipEligible && <Badge variant="secondary" className="text-[10px]">Scholarship Eligible</Badge>}
                    </div>
                  </div>

                  {/* All 4 Fee Components Clearly Separated */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {/* 1. Application Fee — COMPULSORY */}
                    <div className="p-3 rounded-xl border-2 border-[#1E56A0]/40 bg-white flex items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={true}
                          readOnly
                          disabled
                          aria-label="Application Fee (Compulsory)"
                          className="mt-0.5 h-4 w-4 accent-[#0B2340]"
                        />
                        <div>
                          <div className="font-bold text-[#0B2340]">Application Fee</div>
                          <div className="text-[11px] text-muted-foreground">Compulsory during admission</div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono font-bold text-sm text-[#0B2340]">
                          {matchedFeeRule ? `₹${payableBreakdown.applicationFee.toLocaleString('en-IN')}` : '₹0'}
                        </div>
                        <Badge className="text-[10px] bg-[#0B2340] text-white mt-0.5">Compulsory</Badge>
                      </div>
                    </div>

                    {/* 2. Admission Fee — OPTIONAL */}
                    <label
                      className={`p-3 rounded-xl border-2 transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                        feeData.includeAdmissionFee && matchedFeeRule
                          ? 'border-emerald-500 bg-emerald-50/40'
                          : 'border-slate-200 bg-white hover:border-[#7EB5E4]'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={feeData.includeAdmissionFee}
                          disabled={!matchedFeeRule || payableBreakdown.admissionFee <= 0}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setFeeData((prev) => ({
                              ...prev,
                              includeAdmissionFee: checked,
                              feePlan: checked ? 'application_and_admission' : 'application_only',
                            }));
                          }}
                          className="mt-0.5 h-4 w-4 accent-emerald-600"
                        />
                        <div>
                          <div className="font-bold text-[#0B2340]">Admission Fee</div>
                          <div className="text-[11px] text-muted-foreground">
                            {feeData.includeAdmissionFee ? 'Collecting now with admission' : 'Optional — can be paid later'}
                          </div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono font-bold text-sm text-[#0B2340]">
                          {matchedFeeRule ? `₹${payableBreakdown.admissionFee.toLocaleString('en-IN')}` : '₹0'}
                        </div>
                        <Badge variant="outline" className={`text-[10px] mt-0.5 ${feeData.includeAdmissionFee ? 'border-emerald-300 text-emerald-700 bg-emerald-50' : 'text-slate-600'}`}>
                          {feeData.includeAdmissionFee ? 'Selected' : 'Optional'}
                        </Badge>
                      </div>
                    </label>

                    {/* 3. Semester Fee — NOT collected at admission */}
                    <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/80 flex items-center justify-between gap-3 opacity-90">
                      <div>
                        <div className="font-bold text-slate-700">Semester Fee</div>
                        <div className="text-[11px] text-muted-foreground">Not collected during admission</div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono font-bold text-sm text-slate-700">
                          {matchedFeeRule ? `₹${payableBreakdown.tuitionFee.toLocaleString('en-IN')}` : 'Not Configured'}
                        </div>
                        <Badge variant="outline" className="text-[10px] text-slate-600 mt-0.5">Pay After Admission</Badge>
                      </div>
                    </div>

                    {/* 4. Lab Fee — NOT collected at admission */}
                    <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/80 flex items-center justify-between gap-3 opacity-90">
                      <div>
                        <div className="font-bold text-slate-700">Lab Fee</div>
                        <div className="text-[11px] text-muted-foreground">Not collected during admission</div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono font-bold text-sm text-slate-700">
                          {matchedFeeRule ? `₹${payableBreakdown.labFee.toLocaleString('en-IN')}` : 'Not Configured'}
                        </div>
                        <Badge variant="outline" className="text-[10px] text-slate-600 mt-0.5">Pay After Admission</Badge>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="p-4 bg-muted/40 border rounded-xl space-y-3">
                  <div>
                    <h4 className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <Receipt className="h-4 w-4 text-emerald-600" />
                      Counter Deposit Summary
                    </h4>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      Only Application Fee (compulsory) and Admission Fee (optional) are collected at the counter. Semester &amp; Lab fees remain pending for the student/parent portal.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Auto-Calculated Counter Payable</Label>
                      <div className="h-9 px-3 rounded-md border bg-white flex items-center justify-between font-mono text-sm font-bold text-emerald-700">
                        <span>₹{payableBreakdown.selectedPayable.toLocaleString('en-IN')}</span>
                        <Badge variant="outline" className="text-[10px] font-sans">
                          {feeData.includeAdmissionFee ? 'Application + Admission' : 'Application Only'}
                        </Badge>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Payment Option *</Label>
                      <Select
                        value={feeData.paymentMethod}
                        onValueChange={(val) => setFeeData({ ...feeData, paymentMethod: val as any })}
                      >
                        <SelectTrigger className="text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="UPI">UPI / QR Payment</SelectItem>
                          <SelectItem value="Card">Debit / Credit Card (POS)</SelectItem>
                          <SelectItem value="Bank_Transfer">NetBanking / NEFT / RTGS</SelectItem>
                          <SelectItem value="Cash">Cash at Admission Counter</SelectItem>
                          <SelectItem value="Cheque">Cheque / Demand Draft</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>

                {/* SUBMISSION NOTICE BANNER */}
                <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-xl space-y-1">
                  <p className="text-xs font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4 text-amber-600" />
                    Important Notice: Admission Approval & User Accounts
                  </p>
                  <p className="text-[11px] text-amber-800 dark:text-amber-300">
                    Submitting this form registers the application for review. It does <strong>NOT</strong> create Student or Parent login accounts. After approval and enrolment in the Application Portal, portal login accounts are created in Admin User Management.
                  </p>
                </div>

                <div className="flex justify-between items-center pt-2">
                  <Button type="button" variant="outline" onClick={() => setActiveTab('docs')} className="text-xs">
                    ← Back to Documents
                  </Button>

                  <Button
                    type="submit"
                    disabled={submitting || !cycleWindow.isOpen || !eligibilityResult.valid || studentIdCheck.available === false || studentIdCheck.checking}
                    className="bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs px-5 shadow-sm"
                  >
                    {submitting ? (
                      <span className="flex items-center gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" /> Submitting Application...
                      </span>
                    ) : (
                      <span className="flex items-center gap-2">
                        <FileCheck2 className="h-4 w-4" /> Submit Application for Review (Pending)
                      </span>
                    )}
                  </Button>
                </div>
              </TabsContent>
            </Tabs>
          </form>
        </DialogContent>
      </Dialog>

      {/* DOCUMENT PREVIEW DIALOG */}
      {previewDoc && (
        <Dialog open={!!previewDoc} onOpenChange={() => setPreviewDoc(null)}>
          <DialogContent className="max-w-3xl max-h-[85vh] p-4 flex flex-col">
            <DialogHeader className="pb-2 border-b">
              <DialogTitle className="text-base font-bold flex items-center gap-2">
                <Eye className="h-4 w-4 text-blue-600" />
                {previewDoc.name}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Uploaded applicant document preview.
              </DialogDescription>
            </DialogHeader>
            <div className="flex-1 overflow-auto p-2 flex items-center justify-center min-h-[350px]">
              {previewDoc.url.startsWith('data:application/pdf') || previewDoc.type.endsWith('.pdf') ? (
                <iframe
                  src={previewDoc.url}
                  className="w-full h-[500px] rounded-lg border"
                  title="PDF Document Preview"
                />
              ) : (
                <img
                  src={previewDoc.url}
                  alt={previewDoc.name}
                  className="max-h-[500px] w-auto object-contain rounded-lg shadow-sm border"
                />
              )}
            </div>
            <div className="flex justify-end pt-2 border-t">
              <Button size="sm" variant="outline" onClick={() => setPreviewDoc(null)}>
                Close Preview
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* POST-PAYMENT ADMISSION CONFIRMATION & STUDENT DETAILS SUMMARY */}
      <AdmissionPaymentConfirmationModal
        open={confirmationOpen}
        onOpenChange={setConfirmationOpen}
        summary={confirmedSummary}
        onOpenPrintableReceipt={() => setReceiptModalOpen(true)}
      />

      {/* FEE RECEIPT MODAL */}
      <FeeReceiptModal
        receipt={receiptData}
        open={receiptModalOpen}
        onOpenChange={setReceiptModalOpen}
      />
    </>
  );
}
