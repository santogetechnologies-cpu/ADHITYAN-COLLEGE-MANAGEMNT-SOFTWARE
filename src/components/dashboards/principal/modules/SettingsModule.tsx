import React, { useState, useEffect, useRef } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/context/AuthContext';
import { storageService } from '@/services/supabase/storage';
import {
  User,
  Lock,
  ShieldCheck,
  KeyRound,
  Building2,
  Loader2,
  Mail,
  Camera,
  Save,
} from 'lucide-react';
import { Profile } from '@/types/database.types';
import { InstitutionName } from '@/lib/institution';

interface SettingsModuleProps {
  principalProfile?: Profile | null;
}

export function SettingsModule({ principalProfile }: SettingsModuleProps) {
  const { user, updateUserProfile, updatePassword } = useAuth();
  const { toast } = useToast();
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [updatingPassword, setUpdatingPassword] = useState(false);

  const [execName, setExecName] = useState(user?.name || principalProfile?.name || 'Principal');
  const [execPhone, setExecPhone] = useState(user?.phone || principalProfile?.phone || '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatar || principalProfile?.avatar_url || '');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);

  const [notifications, setNotifications] = useState({
    emailOnLeaveRequest: true,
    emailOnAdmissionSubmit: true,
    emailOnScholarshipSubmit: false,
    dailySummaryDigest: true,
  });

  useEffect(() => {
    const prefs = user?.preferences || (principalProfile as any)?.preferences || {};
    setExecName(user?.name || principalProfile?.name || 'Principal');
    setExecPhone(user?.phone || principalProfile?.phone || '');
    setAvatarUrl(user?.avatar || principalProfile?.avatar_url || '');
    setNotifications({
      emailOnLeaveRequest: prefs.emailOnLeaveRequest ?? true,
      emailOnAdmissionSubmit: prefs.emailOnAdmissionSubmit ?? true,
      emailOnScholarshipSubmit: prefs.emailOnScholarshipSubmit ?? false,
      dailySummaryDigest: prefs.dailySummaryDigest ?? true,
    });
  }, [user, principalProfile]);

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    if (file.size > 5 * 1024 * 1024) {
      toast({ title: 'Image Too Large', description: 'Please select an image under 5MB.', variant: 'destructive' });
      return;
    }
    setUploadingAvatar(true);
    try {
      const { url, error } = await storageService.uploadFile('avatars', user.id, file);
      if (!url || error) throw error || new Error('Upload failed.');
      const ok = await updateUserProfile({ avatar: url });
      if (!ok) throw new Error('Could not save profile photo.');
      setAvatarUrl(url);
      toast({ title: 'Profile Photo Updated', description: 'Your executive photo has been saved.' });
    } catch (err: any) {
      toast({ title: 'Upload Failed', description: err?.message || 'Could not upload photo.', variant: 'destructive' });
    } finally {
      setUploadingAvatar(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  };

  const handleSaveExecutiveSettings = async () => {
    setSavingPrefs(true);
    try {
      const ok = await updateUserProfile({
        name: execName.trim() || 'Principal',
        phone: execPhone.trim(),
        preferences: {
          ...(user?.preferences || {}),
          ...notifications,
        },
      });
      if (!ok) throw new Error('Could not persist executive settings.');
      toast({ title: 'Settings Saved', description: 'Executive profile and notification preferences saved to Supabase.' });
    } catch (err: any) {
      toast({ title: 'Save Failed', description: err?.message || 'Could not save settings.', variant: 'destructive' });
    } finally {
      setSavingPrefs(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      toast({
        title: "Weak Password",
        description: "Password must be at least 6 characters.",
        variant: "destructive"
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      toast({
        title: "Passwords Do Not Match",
        description: "Please verify both password fields match.",
        variant: "destructive"
      });
      return;
    }

    setUpdatingPassword(true);
    try {
      const res = await updatePassword(newPassword);
      if (!res.success) throw new Error(res.error || 'Could not update account credentials.');

      toast({
        title: "Password Updated",
        description: "Your Principal account credentials have been securely updated.",
      });
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      toast({
        title: "Update Failed",
        description: err.message || "Could not update account credentials.",
        variant: "destructive"
      });
    } finally {
      setUpdatingPassword(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* 1. Header */}
      <div className="pb-1 border-b border-slate-200">
        <div className="flex items-center space-x-2">
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            Principal Account & Governance Settings
          </h2>
          <Badge variant="outline" className="text-xs border-blue-200 text-blue-700 bg-blue-50">
            Executive Profile
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground mt-0.5">
          Manage your personal credentials, digital authorization seal, and notification preferences.
        </p>
      </div>

      {/* 2. Personal Profile Card */}
      <Card className="border-slate-200 shadow-2xs">
        <CardHeader className="py-3 px-4 border-b border-slate-100">
          <CardTitle className="text-sm font-bold text-slate-900 flex items-center space-x-2">
            <User className="w-4 h-4 text-primary" />
            <span>Executive Identity & Institutional Affiliation</span>
          </CardTitle>
          <CardDescription className="text-xs">
            Official executive credentials recognized on sanctioned institutional certificates and orders.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-4 space-y-4">
          <div className="flex items-center gap-4">
            <Avatar className="w-16 h-16 border">
              <AvatarImage src={avatarUrl} />
              <AvatarFallback className="text-base font-bold">
                {(execName || 'P').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={handleAvatarSelected}
              />
              <Button type="button" size="sm" variant="outline" disabled={uploadingAvatar} onClick={() => avatarInputRef.current?.click()}>
                {uploadingAvatar ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Camera className="w-3.5 h-3.5 mr-1.5" />}
                {uploadingAvatar ? 'Uploading...' : 'Change Photo'}
              </Button>
              <p className="text-[11px] text-muted-foreground mt-1">JPG, PNG, WebP or GIF (max 5MB)</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="space-y-1">
              <Label className="text-[11px] text-muted-foreground font-medium">Designation / Executive Title</Label>
              <div className="p-2 rounded-md bg-slate-50 border border-slate-200 font-semibold text-slate-800">
                Principal & Dean of Paramedical Sciences
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-[11px] text-muted-foreground font-medium">Institution</Label>
              <div className="p-2 rounded-md bg-slate-50 border border-slate-200 font-semibold text-slate-800 flex items-center space-x-1.5">
                <Building2 className="w-3.5 h-3.5 text-blue-600" />
                <span><InstitutionName /></span>
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-[11px] text-muted-foreground font-medium">Authorized Executive Name</Label>
              <Input value={execName} onChange={(e) => setExecName(e.target.value)} className="h-8 text-xs" />
            </div>

            <div className="space-y-1">
              <Label className="text-[11px] text-muted-foreground font-medium">Official Executive Email</Label>
              <div className="p-2 rounded-md bg-slate-50 border border-slate-200 font-mono text-slate-800 flex items-center space-x-1.5">
                <Mail className="w-3.5 h-3.5 text-slate-400" />
                <span>{user?.email || principalProfile?.email || 'principal@gmail.com'}</span>
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-[11px] text-muted-foreground font-medium">Phone Number</Label>
              <Input value={execPhone} onChange={(e) => setExecPhone(e.target.value)} placeholder="+91 98765 43210" className="h-8 text-xs" />
            </div>
          </div>

          <div className="flex justify-end">
            <Button size="sm" onClick={handleSaveExecutiveSettings} disabled={savingPrefs} className="h-8 text-xs">
              {savingPrefs ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Save className="w-3.5 h-3.5 mr-1.5" />}
              {savingPrefs ? 'Saving...' : 'Save Executive Profile'}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* 3. Password / Credentials Update */}
      <Card className="border-slate-200 shadow-2xs">
        <CardHeader className="py-3 px-4 border-b border-slate-100">
          <CardTitle className="text-sm font-bold text-slate-900 flex items-center space-x-2">
            <Lock className="w-4 h-4 text-primary" />
            <span>Security & Portal Password</span>
          </CardTitle>
          <CardDescription className="text-xs">
            Update your personal password for portal access. Requires minimum 6 characters.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-4">
          <form onSubmit={handlePasswordChange} className="space-y-3 max-w-md text-xs">
            <div className="space-y-1">
              <Label className="text-slate-700 font-semibold">New Account Password</Label>
              <Input
                type="password"
                required
                placeholder="Enter new secure password..."
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-slate-700 font-semibold">Confirm New Password</Label>
              <Input
                type="password"
                required
                placeholder="Re-enter new password..."
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="h-8 text-xs"
              />
            </div>

            <Button
              type="submit"
              size="sm"
              disabled={updatingPassword}
              className="h-8 text-xs font-semibold bg-primary text-primary-foreground mt-1"
            >
              {updatingPassword ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                  Updating Password...
                </>
              ) : (
                <>
                  <KeyRound className="w-3.5 h-3.5 mr-1.5" />
                  Save New Password
                </>
              )}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* 4. Notification Preferences */}
      <Card className="border-slate-200 shadow-2xs">
        <CardHeader className="py-3 px-4 border-b border-slate-100">
          <CardTitle className="text-sm font-bold text-slate-900 flex items-center space-x-2">
            <ShieldCheck className="w-4 h-4 text-primary" />
            <span>Executive Notification Preferences</span>
          </CardTitle>
          <CardDescription className="text-xs">
            Configure automated alerts for items requiring Principal sanction.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between p-2 rounded-md hover:bg-slate-50 border border-slate-100">
            <div>
              <p className="font-semibold text-slate-800">Faculty Leave Sanction Alerts</p>
              <p className="text-[11px] text-muted-foreground">Notify immediately when faculty submit urgent leave requests</p>
            </div>
            <input
              type="checkbox"
              checked={notifications.emailOnLeaveRequest}
              onChange={(e) => setNotifications({ ...notifications, emailOnLeaveRequest: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-primary focus:ring-primary cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-between p-2 rounded-md hover:bg-slate-50 border border-slate-100">
            <div>
              <p className="font-semibold text-slate-800">Candidate Admission Intake Alerts</p>
              <p className="text-[11px] text-muted-foreground">Notify when candidate applications are ready for final Principal sanction</p>
            </div>
            <input
              type="checkbox"
              checked={notifications.emailOnAdmissionSubmit}
              onChange={(e) => setNotifications({ ...notifications, emailOnAdmissionSubmit: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-primary focus:ring-primary cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-between p-2 rounded-md hover:bg-slate-50 border border-slate-100">
            <div>
              <p className="font-semibold text-slate-800">Daily Institutional Digest</p>
              <p className="text-[11px] text-muted-foreground">Receive evening summary of institutional attendance and pending requests</p>
            </div>
            <input
              type="checkbox"
              checked={notifications.dailySummaryDigest}
              onChange={(e) => setNotifications({ ...notifications, dailySummaryDigest: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-primary focus:ring-primary cursor-pointer"
            />
          </div>

          <div className="flex justify-end pt-1">
            <Button size="sm" onClick={handleSaveExecutiveSettings} disabled={savingPrefs} className="h-8 text-xs">
              {savingPrefs ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Save className="w-3.5 h-3.5 mr-1.5" />}
              {savingPrefs ? 'Saving...' : 'Save Notification Preferences'}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* 5. Institutional Security & RBAC Guardrail Notice */}
      <Card className="border-blue-200 bg-blue-50/30 shadow-2xs">
        <CardContent className="p-4 flex items-start space-x-3">
          <ShieldCheck className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
          <div className="text-xs space-y-1">
            <p className="font-bold text-blue-900">
              Institutional RBAC & System Security Policy
            </p>
            <p className="text-slate-600 leading-relaxed">
              As Principal & Dean, your portal grants executive sanction authority across academic approvals, candidate admissions, 
              examinations, departments, and circulars. System-wide user deletion, administrative credential resets, and global database 
              configurations remain strictly isolated to the Central Administrator to ensure separation of institutional duties and regulatory compliance.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
