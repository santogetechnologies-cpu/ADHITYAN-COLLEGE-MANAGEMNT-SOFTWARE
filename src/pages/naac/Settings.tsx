import { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useNAAC } from '@/context/NAACContext';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/services/supabase/database';
import { toast } from '@/hooks/use-toast';
import { Badge } from '@/components/ui/badge';
import { AccountSettingsPanel } from '@/components/shared/AccountSettingsPanel';
import {
  Settings as SettingsIcon,
  Save,
  University,
  Shield,
  FileText,
  Layers,
  Loader2,
} from 'lucide-react';

export default function Settings() {
  const { naacData, extendedConfig, saveFrameworkSettings, reload } = useNAAC();
  const { user } = useAuth();
  const canEditInstitution = ['admin', 'principal', 'naac_coordinator'].includes(user?.role ?? '');
  const [saving, setSaving] = useState(false);

  const [institutionSettings, setInstitutionSettings] = useState({
    name: naacData.institutionName || 'Adithyan College of Allied Health Sciences',
    academicYear: naacData.academicYear || '2026-2027',
    address: 'Adithyan College Campus, Coimbatore, Tamil Nadu, India',
    website: 'https://adithyancollege.edu.in',
    email: 'naac@adithyancollege.edu.in',
    phone: '+91 98765 43210',
  });

  const [framework, setFramework] = useState(extendedConfig.settings);
  const [academicYearsText, setAcademicYearsText] = useState(
    extendedConfig.settings.academicYears.join(', ')
  );
  const [evidenceCategoriesText, setEvidenceCategoriesText] = useState(
    extendedConfig.settings.evidenceCategories.join(', ')
  );

  useEffect(() => {
    setFramework(extendedConfig.settings);
    setAcademicYearsText(extendedConfig.settings.academicYears.join(', '));
    setEvidenceCategoriesText(extendedConfig.settings.evidenceCategories.join(', '));
  }, [extendedConfig.settings]);

  useEffect(() => {
    async function loadSettings() {
      try {
        const inst = await db.getInstitutionalSettings();
        if (inst) {
          setInstitutionSettings((prev) => ({
            ...prev,
            name: inst.institution_name || prev.name,
            academicYear: inst.academic_year || prev.academicYear,
            address: inst.address || prev.address,
            email: inst.contact_email || prev.email,
            phone: inst.contact_phone || prev.phone,
          }));
        }
      } catch (err) {
        console.warn('Failed to load institutional settings:', err);
      }
    }
    loadSettings();
  }, []);

  const toggleCriterion = (cNum: number) => {
    setFramework((prev) => {
      const exists = prev.applicableCriteria.includes(cNum);
      const next = exists
        ? prev.applicableCriteria.filter((n) => n !== cNum)
        : [...prev.applicableCriteria, cNum].sort((a, b) => a - b);
      return { ...prev, applicableCriteria: next };
    });
  };

  const handleSaveAll = async () => {
    setSaving(true);
    try {
      const parsedYears = academicYearsText
        .split(',')
        .map((y) => y.trim())
        .filter(Boolean);
      const parsedCategories = evidenceCategoriesText
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);

      await db.updateInstitutionalSettings({
        institution_name: institutionSettings.name,
        academic_year: institutionSettings.academicYear,
        address: institutionSettings.address,
        contact_email: institutionSettings.email,
        contact_phone: institutionSettings.phone,
      });

      await saveFrameworkSettings({
        ...framework,
        academicYears: parsedYears.length > 0 ? parsedYears : framework.academicYears,
        evidenceCategories:
          parsedCategories.length > 0 ? parsedCategories : framework.evidenceCategories,
      });

      await reload();
      toast({
        title: 'NAAC Settings Saved',
        description: 'Institution profile, framework criteria, staff assignments, and workflow saved permanently.',
      });
    } catch (err: any) {
      toast({
        title: 'Save Failed',
        description: err?.message || 'Failed to update NAAC settings.',
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3 sm:gap-4">
          <div className="w-11 h-11 sm:w-12 sm:h-12 shrink-0 bg-gradient-primary rounded-lg flex items-center justify-center">
            <SettingsIcon className="w-5 h-5 sm:w-6 sm:h-6 text-primary-foreground" />
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground truncate">NAAC System Settings</h1>
            <p className="text-sm sm:text-base text-muted-foreground">
              Manage institution profile, AISHE details, applicable criteria, staff &amp; evidence rules
            </p>
          </div>
        </div>
        {canEditInstitution && (
          <Button onClick={handleSaveAll} disabled={saving} className="self-start sm:self-auto shrink-0">
            {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
            Save All Settings
          </Button>
        )}
      </div>

      {/* Personal Profile, Photo, Password & Preferences */}
      <AccountSettingsPanel />

      {/* Institution Profile & Recognition Details */}
      <Card>
        <CardHeader>
          <div className="flex items-center space-x-2">
            <University className="w-5 h-5" />
            <CardTitle>Institution Profile &amp; Recognition</CardTitle>
          </div>
          <CardDescription>
            Official accreditation metadata, AISHE registration, establishment year &amp; assessment period
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="inst-name">Institution Name</Label>
              <Input
                id="inst-name"
                disabled={!canEditInstitution}
                value={institutionSettings.name}
                onChange={(e) => setInstitutionSettings((prev) => ({ ...prev, name: e.target.value }))}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="aishe-code">AISHE Code</Label>
              <Input
                id="aishe-code"
                disabled={!canEditInstitution}
                value={framework.aisheCode}
                onChange={(e) => setFramework((prev) => ({ ...prev, aisheCode: e.target.value }))}
                placeholder="e.g. C-12345"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="established">Establishment Year</Label>
              <Input
                id="established"
                type="number"
                disabled={!canEditInstitution}
                value={framework.establishmentYear}
                onChange={(e) => setFramework((prev) => ({ ...prev, establishmentYear: e.target.value }))}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="academic-year">Active Academic Year</Label>
              <Input
                id="academic-year"
                disabled={!canEditInstitution}
                value={institutionSettings.academicYear}
                onChange={(e) => setInstitutionSettings((prev) => ({ ...prev, academicYear: e.target.value }))}
                placeholder="2026-2027"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cycle">Accreditation Cycle</Label>
              <Select
                disabled={!canEditInstitution}
                value={framework.accreditationCycle}
                onValueChange={(val) => setFramework((prev) => ({ ...prev, accreditationCycle: val }))}
              >
                <SelectTrigger id="cycle"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="1st">1st Cycle</SelectItem>
                  <SelectItem value="2nd">2nd Cycle</SelectItem>
                  <SelectItem value="3rd">3rd Cycle</SelectItem>
                  <SelectItem value="4th">4th Cycle</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="assessment-period">Assessment Period</Label>
              <Input
                id="assessment-period"
                disabled={!canEditInstitution}
                value={framework.assessmentPeriod}
                onChange={(e) => setFramework((prev) => ({ ...prev, assessmentPeriod: e.target.value }))}
                placeholder="2022-2027"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="inst-email">Official NAAC Email</Label>
              <Input
                id="inst-email"
                disabled={!canEditInstitution}
                value={institutionSettings.email}
                onChange={(e) => setInstitutionSettings((prev) => ({ ...prev, email: e.target.value }))}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="inst-phone">Contact Phone</Label>
              <Input
                id="inst-phone"
                disabled={!canEditInstitution}
                value={institutionSettings.phone}
                onChange={(e) => setInstitutionSettings((prev) => ({ ...prev, phone: e.target.value }))}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="lead-coordinator">Lead IQAC / NAAC Coordinator</Label>
              <Select
                disabled={!canEditInstitution}
                value={framework.coordinatorId || ''}
                onValueChange={(val) => {
                  const st = naacData.staff.find((s) => s.id === val);
                  setFramework((prev) => ({
                    ...prev,
                    coordinatorId: val,
                    coordinatorName: st
                      ? `${st.employeeId ? `${st.employeeId} — ` : ''}${st.name}`
                      : prev.coordinatorName,
                  }));
                }}
              >
                <SelectTrigger id="lead-coordinator">
                  <SelectValue placeholder={framework.coordinatorName || 'Select coordinator'} />
                </SelectTrigger>
                <SelectContent>
                  {naacData.staff.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.employeeId ? `${s.employeeId} — ${s.name}` : s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="recognition">Recognition &amp; Affiliation Details</Label>
              <Textarea
                id="recognition"
                rows={2}
                disabled={!canEditInstitution}
                value={framework.recognitionDetails}
                onChange={(e) => setFramework((prev) => ({ ...prev, recognitionDetails: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="address">Campus Address</Label>
              <Textarea
                id="address"
                rows={2}
                disabled={!canEditInstitution}
                value={institutionSettings.address}
                onChange={(e) => setInstitutionSettings((prev) => ({ ...prev, address: e.target.value }))}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="academic-years-list">Configured Academic Years (comma-separated)</Label>
            <Input
              id="academic-years-list"
              disabled={!canEditInstitution}
              value={academicYearsText}
              onChange={(e) => setAcademicYearsText(e.target.value)}
              placeholder="2022-23, 2023-24, 2024-25, 2025-26, 2026-27"
            />
          </div>
        </CardContent>
      </Card>

      {/* Applicable NAAC Framework & Criteria Configuration */}
      <Card>
        <CardHeader>
          <div className="flex items-center space-x-2">
            <Layers className="w-5 h-5" />
            <CardTitle>Applicable NAAC Criteria Configuration</CardTitle>
          </div>
          <CardDescription>
            Enable or configure the NAAC criteria applicable to this institution
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            {[1, 2, 3, 4, 5, 6, 7].map((cNum) => {
              const active = framework.applicableCriteria.includes(cNum);
              return (
                <div
                  key={cNum}
                  className="flex items-center justify-between p-3 rounded-xl border bg-card"
                >
                  <span className="text-xs font-semibold">Criterion {cNum}</span>
                  <Switch
                    disabled={!canEditInstitution}
                    checked={active}
                    onCheckedChange={() => toggleCriterion(cNum)}
                  />
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Evidence Categories & Approval Workflow */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <div className="flex items-center space-x-2">
              <FileText className="w-5 h-5" />
              <CardTitle>Evidence Categories &amp; Retention</CardTitle>
            </div>
            <CardDescription>Configure document categories and retention policy</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="evidence-cats">Evidence Categories (comma-separated)</Label>
              <Textarea
                id="evidence-cats"
                rows={3}
                disabled={!canEditInstitution}
                value={evidenceCategoriesText}
                onChange={(e) => setEvidenceCategoriesText(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="retention">Document Retention (Years)</Label>
              <Input
                id="retention"
                type="number"
                disabled={!canEditInstitution}
                value={framework.documentRetention}
                onChange={(e) => setFramework((prev) => ({ ...prev, documentRetention: e.target.value }))}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center space-x-2">
              <Shield className="w-5 h-5" />
              <CardTitle>Permissions &amp; Approval Workflow</CardTitle>
            </div>
            <CardDescription>Control verification gates and role access</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-medium">Require Verification Before Final Report</div>
                <div className="text-xs text-muted-foreground">Flag unverified metrics in SSR/AQAR exports</div>
              </div>
              <Switch
                disabled={!canEditInstitution}
                checked={framework.requireVerificationBeforeReport}
                onCheckedChange={(val) =>
                  setFramework((prev) => ({ ...prev, requireVerificationBeforeReport: val }))
                }
              />
            </div>
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-medium">Faculty Evidence Upload Access</div>
                <div className="text-xs text-muted-foreground">Allow assigned teachers &amp; HODs to upload files</div>
              </div>
              <Switch
                disabled={!canEditInstitution}
                checked={framework.facultyAccess}
                onCheckedChange={(val) => setFramework((prev) => ({ ...prev, facultyAccess: val }))}
              />
            </div>
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-medium">Email Notifications</div>
                <div className="text-xs text-muted-foreground">Notify staff on metric assignments &amp; corrections</div>
              </div>
              <Switch
                disabled={!canEditInstitution}
                checked={framework.emailNotifications}
                onCheckedChange={(val) => setFramework((prev) => ({ ...prev, emailNotifications: val }))}
              />
            </div>
            <div className="pt-1 flex items-center gap-2">
              <Badge variant="outline" className="text-xs">
                Coordinator: {framework.coordinatorName || 'IQAC'}
              </Badge>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
