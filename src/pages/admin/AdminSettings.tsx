import { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from '@/hooks/use-toast';
import { db } from '@/services/supabase/database';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { 
  Building2, 
  GraduationCap, 
  Bell, 
  ShieldAlert, 
  Save, 
  CheckCircle2,
  Loader2
} from 'lucide-react';
import { setInstitutionName as cacheInstitutionName } from '@/lib/institution';
import { useAuth } from '@/context/AuthContext';
import { AccountSettingsPanel } from '@/components/shared/AccountSettingsPanel';
import { StorageImageOptimizer } from '@/components/admin/StorageImageOptimizer';
import { User, CalendarDays, Phone, Plus, Trash2 } from 'lucide-react';
import {
  institutionContactService,
  InstitutionContactsConfig,
  EMPTY_INSTITUTION_CONTACTS,
  normalizeDepartmentContactKey,
} from '@/services/institutionContactService';
import {
  semesterWorkingDaysService,
  normalizeCourseWorkingDaysKey,
  SemesterWorkingDaysConfig,
} from '@/services/semesterWorkingDaysService';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export default function AdminSettings() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const [institutionName, setInstitutionName] = useState('');
  const [institutionCode, setInstitutionCode] = useState('');
  const [academicYear, setAcademicYear] = useState(`${new Date().getFullYear()}-${new Date().getFullYear() + 1}`);
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [address, setAddress] = useState('');
  const [minAttendance, setMinAttendance] = useState('75');
  const [passingMark, setPassingMark] = useState('40');
  
  const [enableRealtime, setEnableRealtime] = useState(true);
  const [enableEmailAlerts, setEnableEmailAlerts] = useState(true);
  const [maintenanceMode, setMaintenanceMode] = useState(false);

  const [courses, setCourses] = useState<Array<{ key: string; name: string; semesterCount: number }>>([]);
  const [selectedCourseKey, setSelectedCourseKey] = useState<string>('');
  const [workingDaysConfig, setWorkingDaysConfig] = useState<SemesterWorkingDaysConfig>({ byCourse: {}, courseLabels: {} });
  const [savingWorkingDays, setSavingWorkingDays] = useState(false);

  const [contactsConfig, setContactsConfig] = useState<InstitutionContactsConfig>(EMPTY_INSTITUTION_CONTACTS);
  const [savingContacts, setSavingContacts] = useState(false);

  const loadSettings = useCallback(async () => {
    try {
      const [data, depts, wdConfig, instContacts] = await Promise.all([
        db.getInstitutionalSettings(),
        db.getDepartments().catch(() => []),
        semesterWorkingDaysService.getConfig(true),
        institutionContactService.getContacts(true),
      ]);
      if (data) {
        if (data.institution_name) setInstitutionName(data.institution_name);
        if (data.institution_code) setInstitutionCode(data.institution_code);
        if (data.academic_year) setAcademicYear(data.academic_year);
        if (data.contact_email) setContactEmail(data.contact_email);
        if (data.contact_phone) setContactPhone(data.contact_phone);
        if (data.address) setAddress(data.address);
        if (data.min_attendance_percentage !== undefined) setMinAttendance(String(data.min_attendance_percentage));
        if (data.passing_marks_percentage !== undefined) setPassingMark(String(data.passing_marks_percentage));
        if (data.enable_realtime !== undefined) setEnableRealtime(data.enable_realtime);
        if (data.enable_email_alerts !== undefined) setEnableEmailAlerts(data.enable_email_alerts);
        if (data.maintenance_mode !== undefined) setMaintenanceMode(data.maintenance_mode);
      }
      const mappedCourses = (depts || [])
        .filter((d: any) => d?.name && String(d.status || 'active').toLowerCase() === 'active')
        .map((d: any) => {
          const years = Number(d.duration_years) || 3;
          const sems = Number(d.total_semesters) || Math.max(2, years * 2);
          return {
            key: normalizeCourseWorkingDaysKey(d.name),
            name: String(d.name).trim(),
            semesterCount: Math.min(10, Math.max(2, sems)),
          };
        })
        .filter((c: any) => Boolean(c.key));
      setCourses(mappedCourses);
      setSelectedCourseKey((prev) => prev || mappedCourses[0]?.key || '');
      setWorkingDaysConfig(wdConfig);
      setContactsConfig(instContacts);
    } catch (err) {
      console.error('Failed to load institutional settings:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  useRealtimeSubscription({ table: 'institutional_settings', onChange: loadSettings, onReconnect: loadSettings });
  useRealtimeSubscription({ table: 'app_settings', onChange: loadSettings, onReconnect: loadSettings });

  const handleWorkingDaysChange = (courseKey: string, courseName: string, semester: number, rawValue: string) => {
    const parsed = rawValue === '' ? 0 : Math.max(0, Math.min(366, Math.round(Number(rawValue) || 0)));
    setWorkingDaysConfig((prev) => {
      const nextByCourse = { ...(prev.byCourse || {}) };
      const nextCourseSems = { ...(nextByCourse[courseKey] || {}) };
      if (parsed > 0) {
        nextCourseSems[String(semester)] = parsed;
      } else {
        delete nextCourseSems[String(semester)];
      }
      nextByCourse[courseKey] = nextCourseSems;
      return {
        ...prev,
        byCourse: nextByCourse,
        courseLabels: { ...(prev.courseLabels || {}), [courseKey]: courseName },
      };
    });
  };

  const handleSaveWorkingDays = async () => {
    setSavingWorkingDays(true);
    try {
      const res = await semesterWorkingDaysService.saveConfig(workingDaysConfig);
      if (res.success) {
        toast({
          title: 'Semester Working Days Saved',
          description: 'Overall Attendance percentages have been recalculated across all portals.',
        });
      } else {
        toast({
          title: 'Failed to Save Working Days',
          description: res.error || 'Admin permission required to update semester working days.',
          variant: 'destructive',
        });
      }
    } finally {
      setSavingWorkingDays(false);
    }
  };

  const handleSaveContacts = async () => {
    setSavingContacts(true);
    try {
      const res = await institutionContactService.saveContacts(contactsConfig);
      if (res.success) {
        toast({
          title: 'Institution Contacts Saved',
          description: 'Updated contact details are now live across all portals.',
        });
      } else {
        toast({
          title: 'Failed to Save Contacts',
          description: res.error || 'Admin permission required to update institution contacts.',
          variant: 'destructive',
        });
      }
    } finally {
      setSavingContacts(false);
    }
  };

  const handleSave = async () => {
    if (!isAdmin) {
      toast({ title: 'Read-Only Access', description: 'Only an Admin can edit and save the institution name and settings.', variant: 'destructive' });
      return;
    }
    if (!institutionName.trim() || !institutionCode.trim()) {
      toast({ title: 'Name and code are required', description: 'Enter the institution name and a short code (letters and digits) before saving.', variant: 'destructive' });
      return;
    }
    setIsSaving(true);
    try {
      const success = await db.updateInstitutionalSettings({
        institution_name: institutionName.trim(),
        institution_code: institutionCode.trim(),
        academic_year: academicYear.trim(),
        contact_email: contactEmail.trim(),
        contact_phone: contactPhone.trim(),
        address: address.trim(),
        min_attendance_percentage: parseFloat(minAttendance) || 75,
        passing_marks_percentage: parseFloat(passingMark) || 40,
        enable_realtime: enableRealtime,
        enable_email_alerts: enableEmailAlerts,
        maintenance_mode: maintenanceMode,
      });

      if (success) {
        await Promise.all([
          semesterWorkingDaysService.saveConfig(workingDaysConfig),
          institutionContactService.saveContacts(contactsConfig),
        ]);
        cacheInstitutionName(institutionName.trim());
        window.dispatchEvent(new CustomEvent('institutional_settings_updated'));
      }
      if (success) {
        toast({
          title: "Settings Saved Successfully",
          description: "Institutional configurations and security parameters have been updated in Supabase.",
        });
      } else {
        toast({
          title: "Save Failed",
          description: "Could not persist settings to Supabase. Check database permissions.",
          variant: "destructive"
        });
      }
    } catch (err: any) {
      toast({
        title: "Error Saving Settings",
        description: err.message || "An unexpected error occurred",
        variant: "destructive"
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Institutional Settings</h1>
          <p className="text-muted-foreground">
            Configure college profile, academic thresholds, realtime engine rules, and access controls
          </p>
        </div>
        <Button 
          className="bg-primary hover:bg-primary/90 flex items-center gap-2"
          onClick={handleSave}
          disabled={isSaving || !isAdmin}
        >
          {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          {isSaving ? 'Saving to Database...' : 'Save Changes'}
        </Button>
      </div>

      <Tabs defaultValue="institution" className="space-y-6">
        <TabsList className="grid grid-cols-2 md:grid-cols-6 w-full">
          <TabsTrigger value="institution" className="flex items-center gap-2">
            <Building2 className="w-4 h-4" /> Institution Profile
          </TabsTrigger>
          <TabsTrigger value="contacts" className="flex items-center gap-2">
            <Phone className="w-4 h-4" /> Contact Directory
          </TabsTrigger>
          <TabsTrigger value="academic" className="flex items-center gap-2">
            <GraduationCap className="w-4 h-4" /> Academic Rules
          </TabsTrigger>
          <TabsTrigger value="notifications" className="flex items-center gap-2">
            <Bell className="w-4 h-4" /> Notifications & Sync
          </TabsTrigger>
          <TabsTrigger value="security" className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4" /> Security & Access
          </TabsTrigger>
          <TabsTrigger value="my-profile" className="flex items-center gap-2">
            <User className="w-4 h-4" /> My Profile
          </TabsTrigger>
        </TabsList>

        <TabsContent value="institution">
          <Card>
            <CardHeader>
              <CardTitle>College Identity & Contact Details</CardTitle>
              <CardDescription>Official college credentials displayed on reports and receipts</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="inst-name">Institution Name</Label>
                  <Input 
                    id="inst-name" 
                    value={institutionName} 
                    onChange={(e) => setInstitutionName(e.target.value)}
                    disabled={!isAdmin}
                    readOnly={!isAdmin}
                  />
                  {!isAdmin && (
                    <p className="text-[11px] text-muted-foreground">Read-only: only Admin can edit and save the institution name.</p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="inst-code">Accreditation / College Code</Label>
                  <Input 
                    id="inst-code" 
                    value={institutionCode} 
                    onChange={(e) => setInstitutionCode(e.target.value)} 
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="acad-year">Current Academic Year</Label>
                  <Input 
                    id="acad-year" 
                    value={academicYear} 
                    onChange={(e) => setAcademicYear(e.target.value)} 
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="contact-email">Official Contact Email</Label>
                  <Input 
                    id="contact-email" 
                    type="email"
                    value={contactEmail} 
                    onChange={(e) => setContactEmail(e.target.value)} 
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="contact-phone">Contact Phone / Helpdesk</Label>
                  <Input 
                    id="contact-phone" 
                    value={contactPhone} 
                    onChange={(e) => setContactPhone(e.target.value)} 
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="inst-address">Campus Address</Label>
                  <Input 
                    id="inst-address" 
                    value={address} 
                    onChange={(e) => setAddress(e.target.value)} 
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="contacts" className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Phone className="h-5 w-5 text-primary" />
                    Institution Contact Management
                  </CardTitle>
                  <CardDescription>
                    Centralized contact directory synced across all 13 portals. Only configured contacts are displayed.
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleSaveContacts}
                  disabled={savingContacts}
                  className="gap-2 shrink-0"
                >
                  {savingContacts ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  Save Contacts
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* 1. Office of the Principal / Dean */}
              <div className="rounded-lg border p-4 space-y-3">
                <h3 className="text-sm font-semibold">1. Office of the Principal / Dean</h3>
                <div className="grid gap-3 md:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Office Name</Label>
                    <Input
                      placeholder="e.g. Office of the Principal"
                      value={contactsConfig.principalOffice.officeName}
                      onChange={(e) =>
                        setContactsConfig((prev) => ({
                          ...prev,
                          principalOffice: { ...prev.principalOffice, officeName: e.target.value },
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Mobile Number</Label>
                    <Input
                      placeholder="e.g. +91 98765 43210"
                      value={contactsConfig.principalOffice.mobile}
                      onChange={(e) =>
                        setContactsConfig((prev) => ({
                          ...prev,
                          principalOffice: { ...prev.principalOffice, mobile: e.target.value },
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Email Address</Label>
                    <Input
                      type="email"
                      placeholder="e.g. principal@college.edu"
                      value={contactsConfig.principalOffice.email}
                      onChange={(e) =>
                        setContactsConfig((prev) => ({
                          ...prev,
                          principalOffice: { ...prev.principalOffice, email: e.target.value },
                        }))
                      }
                    />
                  </div>
                </div>
              </div>

              {/* 2. Receptionist Desk */}
              <div className="rounded-lg border p-4 space-y-3">
                <h3 className="text-sm font-semibold">2. Receptionist Desk</h3>
                <div className="grid gap-3 md:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Desk Name</Label>
                    <Input
                      placeholder="e.g. Receptionist & Front Desk"
                      value={contactsConfig.receptionistDesk.officeName}
                      onChange={(e) =>
                        setContactsConfig((prev) => ({
                          ...prev,
                          receptionistDesk: { ...prev.receptionistDesk, officeName: e.target.value },
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Mobile Number</Label>
                    <Input
                      placeholder="e.g. +91 98765 43211"
                      value={contactsConfig.receptionistDesk.mobile}
                      onChange={(e) =>
                        setContactsConfig((prev) => ({
                          ...prev,
                          receptionistDesk: { ...prev.receptionistDesk, mobile: e.target.value },
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Email Address</Label>
                    <Input
                      type="email"
                      placeholder="e.g. reception@college.edu"
                      value={contactsConfig.receptionistDesk.email}
                      onChange={(e) =>
                        setContactsConfig((prev) => ({
                          ...prev,
                          receptionistDesk: { ...prev.receptionistDesk, email: e.target.value },
                        }))
                      }
                    />
                  </div>
                </div>
              </div>

              {/* 3. Department Offices */}
              <div className="rounded-lg border p-4 space-y-3">
                <h3 className="text-sm font-semibold">3. Department Offices</h3>
                {courses.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No active departments found. Create departments in Departments &amp; Programs first.</p>
                ) : (
                  <div className="space-y-3">
                    {courses.map((dept) => {
                      const dKey = normalizeDepartmentContactKey(dept.name);
                      const existing = contactsConfig.departmentOffices[dKey] || {
                        departmentName: dept.name,
                        officeName: '',
                        mobile: '',
                        email: '',
                      };
                      const updateDept = (field: 'officeName' | 'mobile' | 'email', val: string) => {
                        setContactsConfig((prev) => ({
                          ...prev,
                          departmentOffices: {
                            ...prev.departmentOffices,
                            [dKey]: {
                              ...existing,
                              departmentName: dept.name,
                              [field]: val,
                            },
                          },
                        }));
                      };
                      return (
                        <div key={dKey} className="rounded-md border bg-muted/20 p-3 space-y-2">
                          <div className="text-xs font-semibold text-foreground">{dept.name}</div>
                          <div className="grid gap-3 md:grid-cols-3">
                            <Input
                              placeholder="Office Name (e.g. MLT Department Office)"
                              value={existing.officeName}
                              onChange={(e) => updateDept('officeName', e.target.value)}
                            />
                            <Input
                              placeholder="Mobile Number"
                              value={existing.mobile}
                              onChange={(e) => updateDept('mobile', e.target.value)}
                            />
                            <Input
                              type="email"
                              placeholder="Department Email"
                              value={existing.email}
                              onChange={(e) => updateDept('email', e.target.value)}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 4. Other Institutional Offices */}
              <div className="rounded-lg border p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">4. Other Institutional Offices</h3>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setContactsConfig((prev) => ({
                        ...prev,
                        otherOffices: [
                          ...prev.otherOffices,
                          { id: `office-${Date.now()}`, officeName: '', mobile: '', email: '' },
                        ],
                      }))
                    }
                    className="gap-1.5 text-xs"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Office
                  </Button>
                </div>
                {contactsConfig.otherOffices.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No additional institutional offices added yet.</p>
                ) : (
                  <div className="space-y-2">
                    {contactsConfig.otherOffices.map((office, idx) => (
                      <div key={office.id} className="grid gap-2 md:grid-cols-[1fr_1fr_1fr_auto] items-center">
                        <Input
                          placeholder="Office Name (e.g. Examination Cell)"
                          value={office.officeName}
                          onChange={(e) => {
                            const next = [...contactsConfig.otherOffices];
                            next[idx] = { ...office, officeName: e.target.value };
                            setContactsConfig((prev) => ({ ...prev, otherOffices: next }));
                          }}
                        />
                        <Input
                          placeholder="Mobile Number"
                          value={office.mobile}
                          onChange={(e) => {
                            const next = [...contactsConfig.otherOffices];
                            next[idx] = { ...office, mobile: e.target.value };
                            setContactsConfig((prev) => ({ ...prev, otherOffices: next }));
                          }}
                        />
                        <Input
                          type="email"
                          placeholder="Email Address"
                          value={office.email}
                          onChange={(e) => {
                            const next = [...contactsConfig.otherOffices];
                            next[idx] = { ...office, email: e.target.value };
                            setContactsConfig((prev) => ({ ...prev, otherOffices: next }));
                          }}
                        />
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label="Remove office"
                          onClick={() =>
                            setContactsConfig((prev) => ({
                              ...prev,
                              otherOffices: prev.otherOffices.filter((_, i) => i !== idx),
                            }))
                          }
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="academic">
          <Card>
            <CardHeader>
              <CardTitle>Academic Thresholds & Attendance Mandate</CardTitle>
              <CardDescription>Evaluation baselines and eligibility thresholds for examination hall tickets</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="min-att">Minimum Attendance Required for Exams (%)</Label>
                  <Input 
                    id="min-att" 
                    type="number"
                    min="0"
                    max="100"
                    value={minAttendance} 
                    onChange={(e) => setMinAttendance(e.target.value)} 
                  />
                  <p className="text-xs text-muted-foreground">Students falling below this threshold will be flagged for hall ticket detention.</p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="pass-mark">Minimum Passing Percentage (%)</Label>
                  <Input 
                    id="pass-mark" 
                    type="number"
                    min="0"
                    max="100"
                    value={passingMark} 
                    onChange={(e) => setPassingMark(e.target.value)} 
                  />
                  <p className="text-xs text-muted-foreground">Used as the minimum qualifying baseline in internal and semester assessments.</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="mt-4">
            <CardHeader>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <CalendarDays className="h-5 w-5 text-primary" />
                    Semester-Wise Working Days
                  </CardTitle>
                  <CardDescription>
                    Configure total working days per course and semester. Overall Attendance = Total Present Days / Total Semester Working Days × 100.
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleSaveWorkingDays}
                  disabled={savingWorkingDays || courses.length === 0}
                  className="gap-2 shrink-0"
                >
                  {savingWorkingDays ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  Save Working Days
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {courses.length === 0 ? (
                <p className="text-sm text-muted-foreground">No active courses found. Create courses in Departments &amp; Programs first.</p>
              ) : (
                <>
                  <div className="max-w-md space-y-2">
                    <Label htmlFor="wd-course-select">Select Course / Program</Label>
                    <Select value={selectedCourseKey} onValueChange={setSelectedCourseKey}>
                      <SelectTrigger id="wd-course-select">
                        <SelectValue placeholder="Choose a course" />
                      </SelectTrigger>
                      <SelectContent>
                        {courses.map((c) => (
                          <SelectItem key={c.key} value={c.key}>
                            {c.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {(() => {
                    const activeCourse = courses.find((c) => c.key === selectedCourseKey) || courses[0];
                    if (!activeCourse) return null;
                    const sems = Array.from({ length: activeCourse.semesterCount }, (_, i) => i + 1);
                    const courseMap = workingDaysConfig.byCourse?.[activeCourse.key] || {};
                    return (
                      <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
                        {sems.map((sem) => (
                          <div key={sem} className="space-y-1.5 rounded-lg border p-3 bg-muted/20">
                            <Label htmlFor={`wd-sem-${sem}`} className="text-xs font-semibold">
                              Semester {sem} Working Days
                            </Label>
                            <Input
                              id={`wd-sem-${sem}`}
                              type="number"
                              min="0"
                              max="366"
                              placeholder="e.g. 90"
                              value={courseMap[String(sem)] ? String(courseMap[String(sem)]) : ''}
                              onChange={(e) =>
                                handleWorkingDaysChange(activeCourse.key, activeCourse.name, sem, e.target.value)
                              }
                            />
                            <p className="text-[11px] text-muted-foreground">
                              {courseMap[String(sem)]
                                ? `Configured: ${courseMap[String(sem)]} working days`
                                : 'Not set (falls back to recorded days)'}
                            </p>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="notifications">
          <Card>
            <CardHeader>
              <CardTitle>System Sync & Communication Rules</CardTitle>
              <CardDescription>Manage automated dispatch for fee reminders, alerts, and live data telemetry</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between p-4 border rounded-lg">
                <div className="space-y-0.5">
                  <div className="font-medium text-sm">Supabase Realtime Synchronization</div>
                  <div className="text-xs text-muted-foreground">Broadcast live changes instantly to students, faculty, and administrative desks.</div>
                </div>
                <Switch 
                  checked={enableRealtime} 
                  onCheckedChange={setEnableRealtime} 
                />
              </div>

              <div className="flex items-center justify-between p-4 border rounded-lg">
                <div className="space-y-0.5">
                  <div className="font-medium text-sm">Automated Email & SMS Notifications</div>
                  <div className="text-xs text-muted-foreground">Dispatch immediate notifications for fee dues, exam dates, and attendance warnings.</div>
                </div>
                <Switch 
                  checked={enableEmailAlerts} 
                  onCheckedChange={setEnableEmailAlerts} 
                />
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="security">
          <Card>
            <CardHeader>
              <CardTitle>Security & Access Control</CardTitle>
              <CardDescription>System access restrictions and maintenance switches</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between p-4 border rounded-lg">
                <div className="space-y-0.5">
                  <div className="font-medium text-sm">Maintenance Mode</div>
                  <div className="text-xs text-muted-foreground">Temporarily restrict student and parent logins while database migrations are deployed.</div>
                </div>
                <Switch 
                  checked={maintenanceMode} 
                  onCheckedChange={setMaintenanceMode} 
                />
              </div>
            </CardContent>
          </Card>

          <div className="mt-6">
            <StorageImageOptimizer />
          </div>
        </TabsContent>

        <TabsContent value="my-profile">
          <AccountSettingsPanel />
        </TabsContent>
      </Tabs>
    </div>
  );
}
