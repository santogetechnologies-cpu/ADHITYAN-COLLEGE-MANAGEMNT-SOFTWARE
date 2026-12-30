import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import {
  Briefcase, Award, Building, Calendar, Users, Plus, RefreshCw, Search,
  TrendingUp, DollarSign, Pencil, Download, BookOpen, Megaphone, CheckCircle2
} from 'lucide-react';
import { db } from '@/services/supabase/database';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/context/AuthContext';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { PlacementDrive, PlacementApplication } from '@/types/database.types';
import { InstitutionName } from '@/lib/institution';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

export default function PlacementOfficerDashboard() {
  const { toast } = useToast();
  const { user } = useAuth();
  const canManage = ['admin', 'principal', 'placement_officer'].includes(user?.role ?? '');

  const [activeTab, setActiveTab] = useState('drives');
  const [applicantsFor, setApplicantsFor] = useState<PlacementDrive | null>(null);
  const [drives, setDrives] = useState<PlacementDrive[]>([]);
  const [applications, setApplications] = useState<PlacementApplication[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  // Drive Create / Edit Modal
  const [driveModalOpen, setDriveModalOpen] = useState(false);
  const [editingDrive, setEditingDrive] = useState<PlacementDrive | null>(null);
  const [savingDrive, setSavingDrive] = useState(false);
  const [departmentsList, setDepartmentsList] = useState<string[]>([]);
  const [driveSemestersMap, setDriveSemestersMap] = useState<Record<string, number[]>>({});
  const [selectedDepartments, setSelectedDepartments] = useState<string[]>([]);
  const [selectedSemesters, setSelectedSemesters] = useState<number[]>([]);
  const [formData, setFormData] = useState({
    company_name: '',
    job_role: '',
    salary_package_lpa: '',
    min_cgpa: '',
    max_history_arrears: '',
    drive_date: new Date().toISOString().split('T')[0],
    application_deadline: new Date().toISOString().split('T')[0],
    venue: '',
    rounds_description: 'Aptitude Test, Technical Interview, HR Interview',
  });

  // Eligibility Filter
  const [eligDriveId, setEligDriveId] = useState<string>('all');
  const [eligDeptFilter, setEligDeptFilter] = useState('');

  // Companies, Interviews, Offers, Trainings, Announcements (stored in app_settings)
  const [companies, setCompanies] = useState<any[]>([]);
  const [companyForm, setCompanyForm] = useState({ name: '', industry: '', hr_name: '', hr_email: '', hr_phone: '', location: '' });
  const [companyModalOpen, setCompanyModalOpen] = useState(false);

  const [interviews, setInterviews] = useState<any[]>([]);
  const [interviewForm, setInterviewForm] = useState({ drive_id: '', round: '', date: '', time: '', venue: '', instructions: '' });
  const [interviewModalOpen, setInterviewModalOpen] = useState(false);

  const [offers, setOffers] = useState<any[]>([]);
  const [offerTarget, setOfferTarget] = useState<PlacementApplication | null>(null);
  const [offerForm, setOfferForm] = useState({ package_lpa: '', joining_date: '', role: '', notes: '' });

  const [trainings, setTrainings] = useState<any[]>([]);
  const [trainingForm, setTrainingForm] = useState({ title: '', category: 'Aptitude', trainer: '', date: '', time: '', venue: '' });
  const [trainingModalOpen, setTrainingModalOpen] = useState(false);

  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [annForm, setAnnForm] = useState({ title: '', message: '' });

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [drivesData, appsData, stuData, deptRows, semSet, compSet, intSet, offSet, trnSet, annSet] = await Promise.all([
        db.getPlacementDrives(),
        db.getPlacementApplications(),
        db.getPlacementStudentDirectory(),
        db.getDepartments().catch(() => []),
        db.getPlacementSetting<Record<string, number[]>>('placement_drive_sems', {}),
        db.getPlacementSetting<{ items: any[] }>('placement_companies', { items: [] }),
        db.getPlacementSetting<{ items: any[] }>('placement_interviews', { items: [] }),
        db.getPlacementSetting<{ items: any[] }>('placement_offers', { items: [] }),
        db.getPlacementSetting<{ items: any[] }>('placement_trainings', { items: [] }),
        db.getPlacementSetting<{ items: any[] }>('placement_announcements', { items: [] }),
      ]);
      setDrives(drivesData || []);
      setApplications(appsData || []);
      setStudents(stuData || []);
      const allDepts = Array.from(new Set([
        ...(deptRows || []).map((d: any) => d.name).filter(Boolean),
        ...(stuData || []).map((s: any) => s.department).filter(Boolean),
      ])).sort();
      setDepartmentsList(allDepts);
      setDriveSemestersMap(semSet || {});
      setCompanies(compSet?.items || []);
      setInterviews(intSet?.items || []);
      setOffers(offSet?.items || []);
      setTrainings(trnSet?.items || []);
      setAnnouncements(annSet?.items || []);
    } catch (err) {
      console.warn('Failed to load placement data:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  useRealtimeSubscription({ table: 'placement_drives', onChange: loadData, onReconnect: loadData });
  useRealtimeSubscription({ table: 'placement_applications', onChange: loadData, onReconnect: loadData });
  useRealtimeSubscription({ table: 'app_settings', onChange: loadData, onReconnect: loadData });

  const openNewDriveModal = () => {
    setEditingDrive(null);
    setSelectedDepartments([]);
    setSelectedSemesters([]);
    setFormData({
      company_name: '', job_role: '', salary_package_lpa: '',
      min_cgpa: '', max_history_arrears: '',
      drive_date: new Date().toISOString().split('T')[0],
      application_deadline: new Date().toISOString().split('T')[0],
      venue: '', rounds_description: 'Aptitude Test, Technical Interview, HR Interview',
    });
    setDriveModalOpen(true);
  };

  const openEditDriveModal = (d: PlacementDrive) => {
    setEditingDrive(d);
    setSelectedDepartments(Array.isArray(d.eligible_departments) ? d.eligible_departments : []);
    setSelectedSemesters(driveSemestersMap[d.id] || []);
    setFormData({
      company_name: d.company_name || '',
      job_role: d.job_title || '',
      salary_package_lpa: d.package_lpa !== undefined && d.package_lpa !== null ? String(d.package_lpa) : '',
      min_cgpa: d.min_cgpa !== undefined && d.min_cgpa !== null ? String(d.min_cgpa) : '',
      max_history_arrears: d.max_backlogs !== undefined && d.max_backlogs !== null ? String(d.max_backlogs) : '',
      drive_date: d.drive_date || new Date().toISOString().split('T')[0],
      application_deadline: d.application_deadline || d.drive_date || new Date().toISOString().split('T')[0],
      venue: d.job_location || '',
      rounds_description: Array.isArray(d.selection_rounds) ? d.selection_rounds.join(', ') : '',
    });
    setDriveModalOpen(true);
  };

  // Available semesters for the currently selected departments (from actual student records)
  const availableSemesters = useMemo(() => {
    const relevant = selectedDepartments.length === 0
      ? students
      : students.filter(s => selectedDepartments.some(d => d.toLowerCase() === (s.department || '').toLowerCase()));
    const sems = Array.from(new Set(relevant.map(s => Number(s.semester)).filter(n => Number.isFinite(n) && n > 0))).sort((a, b) => a - b);
    return sems.length > 0 ? sems : [1];
  }, [students, selectedDepartments]);

  // Live preview of eligible students matching current drive form criteria
  const formEligibleStudents = useMemo(() => {
    const hasCgpa = formData.min_cgpa.trim() !== '' && Number.isFinite(Number(formData.min_cgpa));
    const minCgpaVal = hasCgpa ? Number(formData.min_cgpa) : null;
    const hasBacklogs = formData.max_history_arrears.trim() !== '' && Number.isFinite(Number(formData.max_history_arrears));
    const maxBacklogsVal = hasBacklogs ? Number(formData.max_history_arrears) : null;

    return students.filter(s => {
      if (selectedDepartments.length > 0 && !selectedDepartments.some(d => d.toLowerCase() === (s.department || '').toLowerCase())) {
        return false;
      }
      if (selectedSemesters.length > 0 && !selectedSemesters.includes(Number(s.semester))) {
        return false;
      }
      if (minCgpaVal !== null && s.cgpa !== null && Number(s.cgpa) < minCgpaVal) {
        return false;
      }
      if (maxBacklogsVal !== null && Number(s.arrears || 0) > maxBacklogsVal) {
        return false;
      }
      return true;
    });
  }, [students, selectedDepartments, selectedSemesters, formData.min_cgpa, formData.max_history_arrears]);

  const handleSaveDrive = async (e: React.FormEvent) => {
    e.preventDefault();
    const pkg = Number(formData.salary_package_lpa);
    const cgpa = formData.min_cgpa.trim() === '' ? NaN : Number(formData.min_cgpa);
    const arrears = formData.max_history_arrears.trim() === '' ? 0 : Number(formData.max_history_arrears);

    if (!formData.company_name.trim() || !formData.job_role.trim()) {
      return toast({ title: 'Company and job role are required', variant: 'destructive' });
    }
    if (!Number.isFinite(pkg) || pkg <= 0 || pkg > 9999.99) {
      return toast({ title: 'Invalid Package (LPA)', description: 'Package must be between 0.01 and 9999.99 LPA.', variant: 'destructive' });
    }
    if (!Number.isFinite(cgpa) || cgpa < 0 || cgpa > 9.99) {
      return toast({ title: 'Invalid Minimum CGPA', description: 'Enter a Minimum CGPA between 0.00 and 9.99.', variant: 'destructive' });
    }
    if (!Number.isFinite(arrears) || arrears < 0 || arrears > 50 || !Number.isInteger(arrears)) {
      return toast({ title: 'Invalid Max Backlogs', description: 'Max backlogs must be a whole number between 0 and 50.', variant: 'destructive' });
    }
    if (formData.application_deadline > formData.drive_date) {
      return toast({ title: 'Application deadline must be on or before drive date', variant: 'destructive' });
    }

    const rounds = formData.rounds_description.split(',').map(s => s.trim()).filter(Boolean);
    const depts = selectedDepartments;

    setSavingDrive(true);
    try {
      let savedId = editingDrive?.id;
      if (editingDrive) {
        await db.updatePlacementDrive(editingDrive.id, {
          company_name: formData.company_name.trim(),
          job_title: formData.job_role.trim(),
          package_lpa: Number(pkg.toFixed(2)),
          eligible_departments: depts,
          min_cgpa: Number(cgpa.toFixed(2)),
          max_backlogs: arrears,
          drive_date: formData.drive_date,
          application_deadline: formData.application_deadline,
          job_location: formData.venue.trim() || null,
          selection_rounds: rounds,
        });
        toast({ title: 'Drive updated' });
      } else {
        const created = await db.createPlacementDrive({
          company_name: formData.company_name.trim(),
          job_title: formData.job_role.trim(),
          package_lpa: Number(pkg.toFixed(2)),
          eligible_departments: depts,
          min_cgpa: Number(cgpa.toFixed(2)),
          max_backlogs: arrears,
          drive_date: formData.drive_date,
          application_deadline: formData.application_deadline,
          job_location: formData.venue.trim() || null,
          selection_rounds: rounds,
          status: 'Open',
        });
        savedId = created?.id;
        toast({ title: 'Drive created & eligible students notified' });
      }
      if (savedId) {
        const nextMap = { ...driveSemestersMap, [savedId]: selectedSemesters };
        await db.savePlacementSetting('placement_drive_sems', nextMap);
        setDriveSemestersMap(nextMap);
      }
      setDriveModalOpen(false);
      await loadData();
    } catch (err: any) {
      toast({ title: 'Drive not saved', description: err?.message || 'Database error', variant: 'destructive' });
    } finally {
      setSavingDrive(false);
    }
  };

  const setDriveStatus = async (d: PlacementDrive, status: string) => {
    try {
      await db.updatePlacementDrive(d.id, { status: status as any });
      toast({ title: `Drive marked ${status}` });
      await loadData();
    } catch (err: any) {
      toast({ title: 'Not updated', description: err?.message, variant: 'destructive' });
    }
  };

  const setAppStatus = async (id: string, status: string, round?: string) => {
    const { error } = await (supabase as any)
      .from('placement_applications')
      .update({ status, current_round: round || status })
      .eq('id', id);
    if (error) toast({ title: 'Not updated', description: error.message, variant: 'destructive' });
    else {
      toast({ title: `Application updated to ${status}` });
      await loadData();
    }
  };

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyForm.name.trim()) return;
    const next = [{ id: crypto.randomUUID(), ...companyForm, created_at: new Date().toISOString() }, ...companies];
    if (await db.savePlacementSetting('placement_companies', { items: next })) {
      setCompanies(next);
      setCompanyForm({ name: '', industry: '', hr_name: '', hr_email: '', hr_phone: '', location: '' });
      setCompanyModalOpen(false);
      toast({ title: 'Company saved' });
    }
  };

  const handleSaveInterview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!interviewForm.drive_id || !interviewForm.date || !interviewForm.round.trim()) return;
    const d = drives.find(x => x.id === interviewForm.drive_id);
    const next = [
      { id: crypto.randomUUID(), ...interviewForm, company_name: d?.company_name || '', job_title: d?.job_title || '' },
      ...interviews,
    ];
    if (await db.savePlacementSetting('placement_interviews', { items: next })) {
      setInterviews(next);
      setInterviewForm({ drive_id: '', round: '', date: '', time: '', venue: '', instructions: '' });
      setInterviewModalOpen(false);
      toast({ title: 'Interview schedule saved' });
    }
  };

  const handleSaveOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!offerTarget) return;
    const pkg = Number(offerForm.package_lpa);
    if (!Number.isFinite(pkg) || pkg <= 0 || pkg > 9999.99) {
      return toast({ title: 'Enter valid package (0.01 - 9999.99 LPA)', variant: 'destructive' });
    }
    const d = drives.find(x => x.id === offerTarget.drive_id);
    const next = [
      ...offers.filter(o => o.application_id !== offerTarget.id),
      {
        id: crypto.randomUUID(),
        application_id: offerTarget.id,
        drive_id: offerTarget.drive_id,
        student_id: offerTarget.student_id,
        student_name: offerTarget.student_name,
        company_name: d?.company_name || '',
        role: offerForm.role.trim() || d?.job_title || '',
        package_lpa: Number(pkg.toFixed(2)),
        joining_date: offerForm.joining_date,
        notes: offerForm.notes.trim(),
        recorded_at: new Date().toISOString(),
      },
    ];
    if (await db.savePlacementSetting('placement_offers', { items: next })) {
      await setAppStatus(offerTarget.id, 'Selected', 'Offer Issued');
      setOffers(next);
      setOfferTarget(null);
      toast({ title: 'Offer recorded' });
    }
  };

  const handleSaveTraining = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trainingForm.title.trim()) return;
    const next = [{ id: crypto.randomUUID(), ...trainingForm, created_at: new Date().toISOString() }, ...trainings];
    if (await db.savePlacementSetting('placement_trainings', { items: next })) {
      setTrainings(next);
      setTrainingForm({ title: '', category: 'Aptitude', trainer: '', date: '', time: '', venue: '' });
      setTrainingModalOpen(false);
      toast({ title: 'Training session added' });
    }
  };

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annForm.title.trim() || !annForm.message.trim()) return;
    const next = [{ id: crypto.randomUUID(), ...annForm, created_at: new Date().toISOString() }, ...announcements];
    if (await db.savePlacementSetting('placement_announcements', { items: next })) {
      setAnnouncements(next);
      setAnnForm({ title: '', message: '' });
      toast({ title: 'Announcement published' });
    }
  };

  const selected = useMemo(() => applications.filter(a => a.status === 'Selected'), [applications]);
  const shortlisted = useMemo(() => applications.filter(a => a.status === 'Shortlisted'), [applications]);
  const driveById = useMemo(() => new Map(drives.map(d => [d.id, d])), [drives]);
  const offerPackages = selected.map(a => Number(driveById.get(a.drive_id as string)?.package_lpa)).filter(n => Number.isFinite(n));
  const highest = offerPackages.length ? Math.max(...offerPackages) : null;
  const average = offerPackages.length ? offerPackages.reduce((s, n) => s + n, 0) / offerPackages.length : null;
  const recruiters = new Set(drives.map(d => d.company_name.trim().toLowerCase())).size;

  const filteredDrives = useMemo(() => {
    if (!searchQuery) return drives;
    const q = searchQuery.toLowerCase();
    return drives.filter(d =>
      d.company_name.toLowerCase().includes(q) ||
      (d.job_title && d.job_title.toLowerCase().includes(q))
    );
  }, [drives, searchQuery]);

  const selectedEligDrive = drives.find(d => d.id === eligDriveId) || null;
  const eligibleStudents = useMemo(() => {
    return students.filter(s => {
      if (eligDeptFilter && !(s.department || '').toLowerCase().includes(eligDeptFilter.toLowerCase())) return false;
      if (!selectedEligDrive) return true;
      const depts = selectedEligDrive.eligible_departments || [];
      if (depts.length > 0 && !depts.some((d: string) => d.trim().toLowerCase() === (s.department || '').trim().toLowerCase())) {
        return false;
      }
      if (selectedEligDrive.min_cgpa != null && s.cgpa != null && Number(s.cgpa) < Number(selectedEligDrive.min_cgpa)) {
        return false;
      }
      if (selectedEligDrive.max_backlogs != null && Number(s.arrears || 0) > Number(selectedEligDrive.max_backlogs)) {
        return false;
      }
      return true;
    });
  }, [students, selectedEligDrive, eligDeptFilter]);

  const deptReportChart = useMemo(() => {
    const map = new Map<string, { department: string; applied: number; selected: number }>();
    applications.forEach(a => {
      const dept = a.department || 'General';
      const cur = map.get(dept) || { department: dept, applied: 0, selected: 0 };
      cur.applied++;
      if (a.status === 'Selected') cur.selected++;
      map.set(dept, cur);
    });
    return Array.from(map.values());
  }, [applications]);

  const exportPlacementCsv = () => {
    const headers = ['Company', 'Role', 'Student', 'Student ID', 'Department', 'CGPA', 'Round', 'Status'];
    const rows = applications.map(a => {
      const d = driveById.get(a.drive_id as string);
      return [d?.company_name || '', d?.job_title || '', a.student_name, a.roll_number, a.department, a.cgpa, a.current_round || '', a.status];
    });
    const csv = [headers.join(','), ...rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Placement_Report_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="placement-portal-root space-y-6">
      <div className="bg-white p-5 border border-slate-200/80 rounded-2xl shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center space-x-3">
          <div className="w-11 h-11 rounded-xl bg-[#071E47] text-white flex items-center justify-center font-bold shadow-xs">
            <Briefcase className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                Placement Cell &amp; Career Integration Desk
              </h1>
              <Badge className="bg-blue-100 text-blue-800 text-[10px] font-bold border-blue-200">Live Sync</Badge>
            </div>
            <p className="text-xs text-slate-500">
              <InstitutionName /> | Drives, Eligibility, Interviews, Offers, Training &amp; Analytics
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-end">
          <Button variant="outline" size="sm" onClick={loadData} className="h-9 text-xs">
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Refresh
          </Button>
          {canManage && (
            <Button size="sm" onClick={openNewDriveModal} className="h-9 text-xs font-semibold bg-[#1D61E7] hover:bg-blue-700 text-white">
              <Plus className="w-3.5 h-3.5 mr-1.5" /> Create Placement Drive
            </Button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="bg-white border-slate-200/80 shadow-2xs">
          <CardContent className="p-4 space-y-1">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium uppercase tracking-wider">Highest Package</span>
              <DollarSign className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-black text-emerald-800">{highest !== null ? `₹ ${highest} LPA` : '—'}</div>
            <span className="text-[11px] text-slate-500">Avg: {average !== null ? `₹ ${average.toFixed(1)} LPA` : '—'}</span>
          </CardContent>
        </Card>
        <Card className="bg-white border-slate-200/80 shadow-2xs">
          <CardContent className="p-4 space-y-1">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium uppercase tracking-wider">Registered Students</span>
              <Users className="w-4 h-4 text-blue-600" />
            </div>
            <div className="text-2xl font-black text-slate-900">{students.length}</div>
            <span className="text-[11px] text-slate-500">{applications.length} total applications</span>
          </CardContent>
        </Card>
        <Card className="bg-white border-slate-200/80 shadow-2xs">
          <CardContent className="p-4 space-y-1">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium uppercase tracking-wider">Shortlisted / Selected</span>
              <Award className="w-4 h-4 text-primary" />
            </div>
            <div className="text-2xl font-black text-slate-900">{shortlisted.length} / {selected.length}</div>
            <span className="text-[11px] text-emerald-700 font-medium">
              {students.length ? `${Math.round((new Set(selected.map(s => s.student_id)).size / students.length) * 100)}% placed` : '0% placed'}
            </span>
          </CardContent>
        </Card>
        <Card className="bg-white border-slate-200/80 shadow-2xs">
          <CardContent className="p-4 space-y-1">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium uppercase tracking-wider">Partner Recruiters</span>
              <Building className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-2xl font-black text-slate-900">{Math.max(recruiters, companies.length)}</div>
            <span className="text-[11px] text-slate-500">{drives.filter(d => d.status === 'Open').length} drive(s) open</span>
          </CardContent>
        </Card>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="flex flex-wrap h-auto gap-1 bg-slate-100 p-1 rounded-xl">
          <TabsTrigger value="drives" className="text-xs">Drives &amp; Applications ({drives.length})</TabsTrigger>
          <TabsTrigger value="eligibility" className="text-xs">Student Eligibility ({students.length})</TabsTrigger>
          <TabsTrigger value="companies" className="text-xs">Companies ({companies.length})</TabsTrigger>
          <TabsTrigger value="interviews" className="text-xs">Interviews &amp; Offers</TabsTrigger>
          <TabsTrigger value="training" className="text-xs">Training &amp; Notices</TabsTrigger>
          <TabsTrigger value="analytics" className="text-xs">Reports &amp; Analytics</TabsTrigger>
        </TabsList>

        {/* 1. Drives & Applications */}
        <TabsContent value="drives" className="mt-4">
          <Card className="bg-white border-slate-200/80 shadow-2xs">
            <CardHeader className="pb-3 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base font-bold">Recruitment Drives ({filteredDrives.length})</CardTitle>
                <CardDescription className="text-xs">Create, edit, publish, close drives, and manage student applications.</CardDescription>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <Input placeholder="Search company / role..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="pl-9 h-8 text-xs bg-slate-50/50" />
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b text-slate-500 uppercase text-[10px] font-bold">
                    <tr>
                      <th className="p-3">Company &amp; Role</th>
                      <th className="p-3 text-right">Package</th>
                      <th className="p-3">Eligibility</th>
                      <th className="p-3">Drive &amp; Deadline</th>
                      <th className="p-3">Status &amp; Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {filteredDrives.length === 0 ? (
                      <tr><td colSpan={5} className="p-6 text-center text-slate-500">No placement drives created yet.</td></tr>
                    ) : filteredDrives.map((d) => (
                      <tr key={d.id} className="hover:bg-slate-50/70">
                        <td className="p-3">
                          <div className="font-bold text-slate-900">{d.company_name}</div>
                          <div className="text-slate-600">{d.job_title}</div>
                        </td>
                        <td className="p-3 text-right font-mono font-bold text-emerald-800">₹ {d.package_lpa} LPA</td>
                        <td className="p-3">
                          <div className="font-semibold">Min CGPA: {d.min_cgpa} • Max Arrears: {d.max_backlogs ?? 0}</div>
                          <div className="text-[10px] text-slate-500">{d.eligible_departments?.length ? d.eligible_departments.join(', ') : 'All Departments'}</div>
                        </td>
                        <td className="p-3 font-mono text-[11px]">
                          <div>Drive: {d.drive_date}</div>
                          <div className="text-slate-500">By: {d.application_deadline} {d.job_location ? `• ${d.job_location}` : ''}</div>
                        </td>
                        <td className="p-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge className={`text-[10px] ${d.status === 'Open' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>{d.status}</Badge>
                            <Button size="sm" variant="outline" className="h-6 text-[10px] px-2" onClick={() => setApplicantsFor(d)}>
                              Applicants ({applications.filter(a => a.drive_id === d.id).length})
                            </Button>
                            {canManage && (
                              <>
                                <Button size="sm" variant="ghost" className="h-6 w-6 p-0" onClick={() => openEditDriveModal(d)}><Pencil className="w-3 h-3" /></Button>
                                {d.status === 'Open'
                                  ? <Button size="sm" variant="outline" className="h-6 text-[10px] px-2" onClick={() => setDriveStatus(d, 'Closed')}>Close</Button>
                                  : <Button size="sm" variant="outline" className="h-6 text-[10px] px-2" onClick={() => setDriveStatus(d, 'Open')}>Reopen</Button>}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* 2. Student Eligibility */}
        <TabsContent value="eligibility" className="mt-4">
          <Card className="bg-white border-slate-200/80 shadow-2xs">
            <CardHeader className="pb-3 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base font-bold">Student Eligibility Directory ({eligibleStudents.length})</CardTitle>
                <CardDescription className="text-xs">Automatically filters students by drive CGPA, arrears, and department criteria</CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                <select value={eligDriveId} onChange={e => setEligDriveId(e.target.value)} className="h-8 px-2 border rounded-md text-xs bg-white">
                  <option value="all">All Registered Students</option>
                  {drives.map(d => <option key={d.id} value={d.id}>{d.company_name} ({d.job_title})</option>)}
                </select>
                <Input placeholder="Filter department..." value={eligDeptFilter} onChange={e => setEligDeptFilter(e.target.value)} className="h-8 text-xs w-44" />
              </div>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b text-slate-500 uppercase text-[10px] font-bold">
                  <tr>
                    <th className="p-3">Student ID &amp; Name</th>
                    <th className="p-3">Department / Course / Sem</th>
                    <th className="p-3">CGPA / Arrears</th>
                    <th className="p-3">Contact</th>
                    <th className="p-3">Skills</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {eligibleStudents.map(s => (
                    <tr key={s.user_id} className="hover:bg-slate-50/70">
                      <td className="p-3">
                        <div className="font-bold">{s.name}</div>
                        <div className="text-[10px] font-mono text-slate-500">{s.student_code}</div>
                      </td>
                      <td className="p-3">{s.department || '—'} • {s.course || '—'} (Sem {s.semester})</td>
                      <td className="p-3 font-mono">{s.cgpa !== null ? s.cgpa : 'Pending'} / {s.arrears ?? 0} arrears</td>
                      <td className="p-3 text-[11px] text-slate-600"><div>{s.email}</div><div>{s.phone || '—'}</div></td>
                      <td className="p-3">
                        <div className="flex flex-wrap gap-1">
                          {(s.skills || []).length > 0 ? s.skills.map((sk: string, i: number) => <Badge key={i} variant="outline" className="text-[10px]">{sk}</Badge>) : <span className="text-slate-400">—</span>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* 3. Companies */}
        <TabsContent value="companies" className="mt-4">
          <Card className="bg-white border-slate-200/80 shadow-2xs">
            <CardHeader className="pb-3 border-b flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base font-bold">Company Management ({companies.length})</CardTitle>
                <CardDescription className="text-xs">Partner companies, HR contacts, and campus hiring history</CardDescription>
              </div>
              {canManage && <Button size="sm" onClick={() => setCompanyModalOpen(true)} className="h-8 text-xs"><Plus className="w-3.5 h-3.5 mr-1" /> Add Company</Button>}
            </CardHeader>
            <CardContent className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {companies.length === 0 ? <p className="text-muted-foreground col-span-2 text-center py-6">No companies added yet.</p> : companies.map(c => {
                const companyDrives = drives.filter(d => d.company_name.toLowerCase() === c.name.toLowerCase());
                const hires = applications.filter(a => a.status === 'Selected' && companyDrives.some(d => d.id === a.drive_id)).length;
                return (
                  <div key={c.id} className="border rounded-xl p-3 space-y-1">
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-sm">{c.name}</span>
                      <Badge variant="outline" className="text-[10px]">{companyDrives.length} drive(s) • {hires} hire(s)</Badge>
                    </div>
                    <p className="text-slate-500">{c.industry} • {c.location}</p>
                    <p>HR: <span className="font-medium">{c.hr_name}</span> ({c.hr_email} • {c.hr_phone})</p>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </TabsContent>

        {/* 4. Interviews & Offers */}
        <TabsContent value="interviews" className="mt-4 space-y-4">
          <Card className="bg-white border-slate-200/80 shadow-2xs">
            <CardHeader className="pb-3 border-b flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base font-bold">Interview Schedule ({interviews.length})</CardTitle>
                <CardDescription className="text-xs">Dates, times, venues, rounds, and instructions synced to Student Portal</CardDescription>
              </div>
              {canManage && <Button size="sm" onClick={() => setInterviewModalOpen(true)} className="h-8 text-xs"><Plus className="w-3.5 h-3.5 mr-1" /> Schedule Interview</Button>}
            </CardHeader>
            <CardContent className="p-4 space-y-2 text-xs">
              {interviews.length === 0 ? <p className="text-muted-foreground text-center py-4">No interviews scheduled yet.</p> : interviews.map(iv => (
                <div key={iv.id} className="border rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="font-bold">{iv.company_name} — {iv.round}</div>
                    <div className="text-slate-600">{iv.date} {iv.time ? `at ${iv.time}` : ''} • Venue: {iv.venue || 'Campus'}</div>
                    {iv.instructions && <div className="text-slate-500 mt-0.5">{iv.instructions}</div>}
                  </div>
                  <Badge variant="outline">{iv.job_title}</Badge>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card className="bg-white border-slate-200/80 shadow-2xs">
            <CardHeader className="pb-3 border-b">
              <CardTitle className="text-base font-bold">Recorded Offers ({offers.length})</CardTitle>
              <CardDescription className="text-xs">Selected student offers with CTC package and joining dates</CardDescription>
            </CardHeader>
            <CardContent className="p-4 space-y-2 text-xs">
              {offers.length === 0 ? <p className="text-muted-foreground text-center py-4">No offers recorded yet. Record an offer from a drive's Applicants list.</p> : offers.map(o => (
                <div key={o.id} className="border rounded-lg p-3 flex justify-between items-center">
                  <div>
                    <div className="font-bold">{o.student_name} — {o.company_name} ({o.role})</div>
                    <div className="text-slate-500">Joining: {o.joining_date || 'TBD'} {o.notes ? `• ${o.notes}` : ''}</div>
                  </div>
                  <Badge className="bg-emerald-100 text-emerald-800">₹ {o.package_lpa} LPA</Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        {/* 5. Training & Announcements */}
        <TabsContent value="training" className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card className="bg-white border-slate-200/80 shadow-2xs">
            <CardHeader className="pb-3 border-b flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base font-bold flex items-center gap-2"><BookOpen className="w-4 h-4 text-primary" /> Training &amp; Skill Development</CardTitle>
                <CardDescription className="text-xs">Aptitude, Technical &amp; Communication sessions</CardDescription>
              </div>
              {canManage && <Button size="sm" onClick={() => setTrainingModalOpen(true)} className="h-8 text-xs"><Plus className="w-3.5 h-3.5 mr-1" /> Add Session</Button>}
            </CardHeader>
            <CardContent className="p-4 space-y-2 text-xs">
              {trainings.length === 0 ? <p className="text-muted-foreground text-center py-4">No training sessions scheduled.</p> : trainings.map(t => (
                <div key={t.id} className="border rounded-lg p-3">
                  <div className="flex justify-between items-center"><span className="font-bold">{t.title}</span><Badge variant="outline">{t.category}</Badge></div>
                  <div className="text-slate-600 mt-0.5">{t.date} {t.time} • {t.venue} • Trainer: {t.trainer}</div>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card className="bg-white border-slate-200/80 shadow-2xs">
            <CardHeader className="pb-3 border-b">
              <CardTitle className="text-base font-bold flex items-center gap-2"><Megaphone className="w-4 h-4 text-primary" /> Placement Announcements</CardTitle>
              <CardDescription className="text-xs">Broadcast notices to Student Placement Portal</CardDescription>
            </CardHeader>
            <CardContent className="p-4 space-y-3 text-xs">
              {canManage && (
                <form onSubmit={handlePublishAnnouncement} className="space-y-2 border-b pb-3">
                  <Input placeholder="Announcement title" value={annForm.title} onChange={e => setAnnForm({ ...annForm, title: e.target.value })} className="h-8 text-xs" />
                  <Textarea rows={2} placeholder="Notice details..." value={annForm.message} onChange={e => setAnnForm({ ...annForm, message: e.target.value })} className="text-xs" />
                  <Button type="submit" size="sm" className="h-7 text-xs">Publish Notice</Button>
                </form>
              )}
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {announcements.map(a => (
                  <div key={a.id} className="border rounded-lg p-2.5">
                    <div className="font-semibold">{a.title}</div>
                    <div className="text-slate-600">{a.message}</div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* 6. Reports & Analytics */}
        <TabsContent value="analytics" className="mt-4 space-y-4">
          <div className="flex justify-end">
            <Button size="sm" variant="outline" onClick={exportPlacementCsv} className="h-8 text-xs">
              <Download className="w-3.5 h-3.5 mr-1.5" /> Export Placement CSV Report
            </Button>
          </div>
          <Card className="bg-white border-slate-200/80 shadow-2xs">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-bold">Department-wise Applications vs Selections</CardTitle>
            </CardHeader>
            <CardContent className="h-64">
              {deptReportChart.length === 0 ? <div className="h-full flex items-center justify-center text-xs text-muted-foreground">No application data yet.</div> : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={deptReportChart}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="department" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="applied" fill="#3b82f6" name="Applications" />
                    <Bar dataKey="selected" fill="#10b981" name="Selected" />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Create / Edit Drive Modal */}
      <Dialog open={driveModalOpen} onOpenChange={setDriveModalOpen}>
        <DialogContent className="max-w-md bg-white p-6 rounded-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-primary" />
              <span>{editingDrive ? 'Edit Placement Drive' : 'Create Placement Drive'}</span>
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveDrive} className="space-y-3 pt-2 text-xs">
            <div className="space-y-1">
              <label className="font-semibold">Company Name *</label>
              <Input required value={formData.company_name} onChange={(e) => setFormData({ ...formData, company_name: e.target.value })} className="h-8 text-xs" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-semibold">Job Role *</label>
                <Input required value={formData.job_role} onChange={(e) => setFormData({ ...formData, job_role: e.target.value })} className="h-8 text-xs" />
              </div>
              <div className="space-y-1">
                <label className="font-semibold">Package (LPA) *</label>
                <Input
                  type="text"
                  inputMode="decimal"
                  placeholder="e.g. 6.50"
                  required
                  value={formData.salary_package_lpa}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === '' || /^\d{0,4}(\.\d{0,2})?$/.test(v)) {
                      setFormData({ ...formData, salary_package_lpa: v });
                    }
                  }}
                  className="h-8 text-xs font-mono"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-semibold">Min CGPA (0–9.99) *</label>
                <Input
                  type="text"
                  inputMode="decimal"
                  placeholder="e.g. 6.50"
                  required
                  value={formData.min_cgpa}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === '' || /^\d{0,1}(\.\d{0,2})?$/.test(v)) {
                      setFormData({ ...formData, min_cgpa: v });
                    }
                  }}
                  className="h-8 text-xs font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold">Max Backlogs (0–50)</label>
                <Input
                  type="text"
                  inputMode="numeric"
                  placeholder="0"
                  value={formData.max_history_arrears}
                  onChange={(e) => {
                    const raw = e.target.value.replace(/[^\d]/g, '').replace(/^0+(?=\d)/, '');
                    setFormData({ ...formData, max_history_arrears: raw });
                  }}
                  className="h-8 text-xs font-mono"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="font-semibold">Eligible Departments</label>
                <button
                  type="button"
                  onClick={() => setSelectedDepartments([])}
                  className="text-[11px] text-primary hover:underline"
                >
                  {selectedDepartments.length === 0 ? 'All Departments Selected' : 'Select All'}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5 p-2 border rounded-lg bg-slate-50/70 max-h-28 overflow-y-auto">
                {departmentsList.length === 0 ? (
                  <span className="text-[11px] text-muted-foreground">No departments found</span>
                ) : departmentsList.map((dept) => {
                  const active = selectedDepartments.includes(dept);
                  return (
                    <button
                      key={dept}
                      type="button"
                      onClick={() => {
                        const nextDepts = active
                          ? selectedDepartments.filter(x => x !== dept)
                          : [...selectedDepartments, dept];
                        setSelectedDepartments(nextDepts);
                      }}
                      className={`px-2 py-1 rounded-md text-[11px] border transition-colors ${
                        active ? 'bg-[#1D61E7] text-white border-[#1D61E7]' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {dept}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="font-semibold">Eligible Semesters</label>
                <button
                  type="button"
                  onClick={() => setSelectedSemesters([])}
                  className="text-[11px] text-primary hover:underline"
                >
                  {selectedSemesters.length === 0 ? 'All Semesters' : 'Clear'}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {availableSemesters.map((sem) => {
                  const active = selectedSemesters.includes(sem);
                  return (
                    <button
                      key={sem}
                      type="button"
                      onClick={() => {
                        setSelectedSemesters(prev =>
                          active ? prev.filter(s => s !== sem) : [...prev, sem].sort((a, b) => a - b)
                        );
                      }}
                      className={`px-2.5 py-1 rounded-md text-[11px] border transition-colors ${
                        active ? 'bg-[#1D61E7] text-white border-[#1D61E7]' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Semester {sem}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-blue-50/70 border border-blue-200 space-y-1">
              <div className="flex items-center justify-between text-[11px] font-semibold text-blue-900">
                <span>Auto-Fetched Eligible Students</span>
                <Badge className="bg-blue-100 text-blue-800 border-blue-200 text-[10px]">{formEligibleStudents.length} matched</Badge>
              </div>
              {formEligibleStudents.length === 0 ? (
                <p className="text-[11px] text-blue-700">No students match the selected criteria.</p>
              ) : (
                <div className="max-h-24 overflow-y-auto space-y-0.5 text-[11px] text-blue-900">
                  {formEligibleStudents.map(s => (
                    <div key={s.user_id} className="flex justify-between">
                      <span>{s.name} ({s.student_code}) • Sem {s.semester}</span>
                      <span className="font-mono">{s.cgpa !== null ? `CGPA ${s.cgpa}` : 'CGPA Pending'} • {s.arrears ?? 0} arr</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="space-y-1">
              <label className="font-semibold">Selection Rounds (comma-separated)</label>
              <Input value={formData.rounds_description} onChange={(e) => setFormData({ ...formData, rounds_description: e.target.value })} className="h-8 text-xs" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-semibold">Application Deadline *</label>
                <Input type="date" required value={formData.application_deadline} onChange={(e) => setFormData({ ...formData, application_deadline: e.target.value })} className="h-8 text-xs" />
              </div>
              <div className="space-y-1">
                <label className="font-semibold">Drive Date *</label>
                <Input type="date" required value={formData.drive_date} onChange={(e) => setFormData({ ...formData, drive_date: e.target.value })} className="h-8 text-xs" />
              </div>
            </div>
            <div className="space-y-1">
              <label className="font-semibold">Venue / Location</label>
              <Input value={formData.venue} onChange={(e) => setFormData({ ...formData, venue: e.target.value })} className="h-8 text-xs" />
            </div>
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setDriveModalOpen(false)}>Cancel</Button>
              <Button type="submit" size="sm" disabled={savingDrive} className="bg-[#1D61E7] text-white">
                {savingDrive ? 'Saving...' : (editingDrive ? 'Save Changes' : 'Create Drive')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Applicants Modal */}
      <Dialog open={!!applicantsFor} onOpenChange={(o) => !o && setApplicantsFor(null)}>
        <DialogContent className="max-w-3xl bg-white p-6 rounded-2xl">
          <DialogHeader><DialogTitle className="text-base font-bold">Applicants — {applicantsFor?.company_name}</DialogTitle></DialogHeader>
          <div className="max-h-96 overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="text-slate-500 uppercase text-[10px] border-b">
                <tr><th className="p-2 text-left">Student</th><th className="p-2 text-left">Dept</th><th className="p-2 text-right">CGPA</th><th className="p-2 text-left">Status</th><th className="p-2 text-right">Offer</th></tr>
              </thead>
              <tbody>
                {applications.filter(a => a.drive_id === applicantsFor?.id).length === 0 ? (
                  <tr><td colSpan={5} className="p-6 text-center text-slate-500">No applications yet.</td></tr>
                ) : applications.filter(a => a.drive_id === applicantsFor?.id).map(a => (
                  <tr key={a.id} className="border-b last:border-0">
                    <td className="p-2"><div className="font-semibold">{a.student_name}</div><div className="text-[10px] text-slate-500 font-mono">{a.roll_number}</div></td>
                    <td className="p-2">{a.department}</td>
                    <td className="p-2 text-right font-mono">{a.cgpa} {a.cgpa_verified ? '✓' : ''}</td>
                    <td className="p-2">
                      {canManage ? (
                        <select className="border rounded px-1.5 py-1 text-xs bg-white" value={a.status} onChange={(e) => setAppStatus(a.id, e.target.value)}>
                          {['Applied', 'Shortlisted', 'Selected', 'Rejected', 'Withdrawn'].map(x => <option key={x}>{x}</option>)}
                        </select>
                      ) : a.status}
                    </td>
                    <td className="p-2 text-right">
                      {canManage && (
                        <Button size="sm" variant="outline" className="h-6 text-[10px]" onClick={() => {
                          setOfferTarget(a);
                          setOfferForm({ package_lpa: String(applicantsFor?.package_lpa || ''), joining_date: '', role: applicantsFor?.job_title || '', notes: '' });
                        }}>
                          Issue Offer
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </DialogContent>
      </Dialog>

      {/* Issue Offer Modal */}
      <Dialog open={!!offerTarget} onOpenChange={(o) => !o && setOfferTarget(null)}>
        <DialogContent className="max-w-md bg-white p-6 rounded-2xl">
          <DialogHeader><DialogTitle className="text-base font-bold">Record Placement Offer — {offerTarget?.student_name}</DialogTitle></DialogHeader>
          <form onSubmit={handleSaveOffer} className="space-y-3 text-xs">
            <div className="space-y-1"><label className="font-semibold">Role *</label><Input required value={offerForm.role} onChange={e => setOfferForm({ ...offerForm, role: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1"><label className="font-semibold">Package (LPA) *</label><Input type="number" min="0.01" max="9999.99" step="0.01" required value={offerForm.package_lpa} onChange={e => setOfferForm({ ...offerForm, package_lpa: e.target.value })} /></div>
              <div className="space-y-1"><label className="font-semibold">Joining Date</label><Input type="date" value={offerForm.joining_date} onChange={e => setOfferForm({ ...offerForm, joining_date: e.target.value })} /></div>
            </div>
            <div className="space-y-1"><label className="font-semibold">Offer Notes</label><Textarea rows={2} value={offerForm.notes} onChange={e => setOfferForm({ ...offerForm, notes: e.target.value })} /></div>
            <DialogFooter><Button type="button" variant="outline" size="sm" onClick={() => setOfferTarget(null)}>Cancel</Button><Button type="submit" size="sm">Save Offer &amp; Mark Selected</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Company Modal */}
      <Dialog open={companyModalOpen} onOpenChange={setCompanyModalOpen}>
        <DialogContent className="max-w-md bg-white p-6 rounded-2xl">
          <DialogHeader><DialogTitle className="text-base font-bold">Add Partner Company</DialogTitle></DialogHeader>
          <form onSubmit={handleSaveCompany} className="space-y-2.5 text-xs">
            <Input required placeholder="Company Name *" value={companyForm.name} onChange={e => setCompanyForm({ ...companyForm, name: e.target.value })} />
            <Input placeholder="Industry" value={companyForm.industry} onChange={e => setCompanyForm({ ...companyForm, industry: e.target.value })} />
            <Input placeholder="HR Contact Name" value={companyForm.hr_name} onChange={e => setCompanyForm({ ...companyForm, hr_name: e.target.value })} />
            <Input placeholder="HR Email" value={companyForm.hr_email} onChange={e => setCompanyForm({ ...companyForm, hr_email: e.target.value })} />
            <Input placeholder="HR Phone" value={companyForm.hr_phone} onChange={e => setCompanyForm({ ...companyForm, hr_phone: e.target.value })} />
            <Input placeholder="Location" value={companyForm.location} onChange={e => setCompanyForm({ ...companyForm, location: e.target.value })} />
            <DialogFooter><Button type="button" variant="outline" size="sm" onClick={() => setCompanyModalOpen(false)}>Cancel</Button><Button type="submit" size="sm">Save Company</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Interview Modal */}
      <Dialog open={interviewModalOpen} onOpenChange={setInterviewModalOpen}>
        <DialogContent className="max-w-md bg-white p-6 rounded-2xl">
          <DialogHeader><DialogTitle className="text-base font-bold">Schedule Interview Round</DialogTitle></DialogHeader>
          <form onSubmit={handleSaveInterview} className="space-y-2.5 text-xs">
            <select required value={interviewForm.drive_id} onChange={e => setInterviewForm({ ...interviewForm, drive_id: e.target.value })} className="w-full h-8 px-2 border rounded-md bg-white">
              <option value="">Select Drive *</option>
              {drives.map(d => <option key={d.id} value={d.id}>{d.company_name} — {d.job_title}</option>)}
            </select>
            <Input required placeholder="Round Name * (e.g. Technical Interview)" value={interviewForm.round} onChange={e => setInterviewForm({ ...interviewForm, round: e.target.value })} />
            <div className="grid grid-cols-2 gap-2">
              <Input type="date" required value={interviewForm.date} onChange={e => setInterviewForm({ ...interviewForm, date: e.target.value })} />
              <Input type="time" value={interviewForm.time} onChange={e => setInterviewForm({ ...interviewForm, time: e.target.value })} />
            </div>
            <Input placeholder="Venue / Meeting Link" value={interviewForm.venue} onChange={e => setInterviewForm({ ...interviewForm, venue: e.target.value })} />
            <Textarea rows={2} placeholder="Instructions for candidates..." value={interviewForm.instructions} onChange={e => setInterviewForm({ ...interviewForm, instructions: e.target.value })} />
            <DialogFooter><Button type="button" variant="outline" size="sm" onClick={() => setInterviewModalOpen(false)}>Cancel</Button><Button type="submit" size="sm">Save Schedule</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Training Modal */}
      <Dialog open={trainingModalOpen} onOpenChange={setTrainingModalOpen}>
        <DialogContent className="max-w-md bg-white p-6 rounded-2xl">
          <DialogHeader><DialogTitle className="text-base font-bold">Add Training Session</DialogTitle></DialogHeader>
          <form onSubmit={handleSaveTraining} className="space-y-2.5 text-xs">
            <Input required placeholder="Session Title *" value={trainingForm.title} onChange={e => setTrainingForm({ ...trainingForm, title: e.target.value })} />
            <select value={trainingForm.category} onChange={e => setTrainingForm({ ...trainingForm, category: e.target.value })} className="w-full h-8 px-2 border rounded-md bg-white">
              <option value="Aptitude">Aptitude</option>
              <option value="Technical">Technical</option>
              <option value="Communication">Communication</option>
            </select>
            <Input placeholder="Trainer Name" value={trainingForm.trainer} onChange={e => setTrainingForm({ ...trainingForm, trainer: e.target.value })} />
            <div className="grid grid-cols-2 gap-2">
              <Input type="date" value={trainingForm.date} onChange={e => setTrainingForm({ ...trainingForm, date: e.target.value })} />
              <Input type="time" value={trainingForm.time} onChange={e => setTrainingForm({ ...trainingForm, time: e.target.value })} />
            </div>
            <Input placeholder="Venue / Link" value={trainingForm.venue} onChange={e => setTrainingForm({ ...trainingForm, venue: e.target.value })} />
            <DialogFooter><Button type="button" variant="outline" size="sm" onClick={() => setTrainingModalOpen(false)}>Cancel</Button><Button type="submit" size="sm">Save Session</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
