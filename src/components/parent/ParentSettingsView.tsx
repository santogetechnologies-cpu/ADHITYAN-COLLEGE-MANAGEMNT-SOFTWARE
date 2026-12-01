import React, { useState, useEffect, useRef } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { KeyRound, User, Loader2, Camera, Save, Bell } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { storageService } from '@/services/supabase/storage';

export function ParentSettingsView() {
  const { user, updatePassword, updateUserProfile } = useAuth();
  const { toast } = useToast();
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatar || '');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [emailAlerts, setEmailAlerts] = useState(true);
  const [smsAlerts, setSmsAlerts] = useState(true);
  const [waAlerts, setWaAlerts] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    if (!user) return;
    setName(user.name || '');
    setPhone(user.phone || '');
    setAvatarUrl(user.avatar || '');
    const prefs = user.preferences || {};
    setEmailAlerts(prefs.email_notifications ?? true);
    setSmsAlerts(prefs.sms_notifications ?? true);
    setWaAlerts(prefs.whatsapp_notifications ?? false);
  }, [user]);

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    if (file.size > 5 * 1024 * 1024) {
      toast({ title: 'Image Too Large', description: 'Please select an image smaller than 5MB.', variant: 'destructive' });
      return;
    }
    setUploadingAvatar(true);
    try {
      const { url, error } = await storageService.uploadFile('avatars', user.id, file);
      if (!url || error) throw error || new Error('Upload failed.');
      const ok = await updateUserProfile({ avatar: url });
      if (!ok) throw new Error('Could not save profile photo.');
      setAvatarUrl(url);
      toast({ title: 'Profile Photo Updated', description: 'Your avatar has been saved.' });
    } catch (err: any) {
      toast({ title: 'Upload Failed', description: err?.message || 'Could not upload photo.', variant: 'destructive' });
    } finally {
      setUploadingAvatar(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast({ title: 'Name Required', description: 'Please enter your name.', variant: 'destructive' });
      return;
    }
    setSavingProfile(true);
    try {
      const ok = await updateUserProfile({
        name: name.trim(),
        phone: phone.trim(),
        preferences: {
          ...(user?.preferences || {}),
          email_notifications: emailAlerts,
          sms_notifications: smsAlerts,
          whatsapp_notifications: waAlerts,
        },
      });
      if (!ok) throw new Error('Could not save profile changes.');
      toast({ title: 'Profile & Preferences Saved', description: 'Your parent account settings are updated in Supabase.' });
    } catch (err: any) {
      toast({ title: 'Save Failed', description: err?.message || 'Could not save profile.', variant: 'destructive' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!newPassword || newPassword.length < 6) {
      toast({
        title: 'Weak Password',
        description: 'New password must be at least 6 characters long.',
        variant: 'destructive',
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      toast({
        title: 'Passwords Do Not Match',
        description: 'Please ensure both passwords match.',
        variant: 'destructive',
      });
      return;
    }

    setUpdating(true);
    try {
      const res = await updatePassword(newPassword);
      if (res.success) {
        toast({
          title: 'Password Updated Successfully',
          description: 'Your new personal password has been saved in Supabase Auth.',
        });
        setNewPassword('');
        setConfirmPassword('');
      } else {
        throw new Error(res.error || 'Failed to update credentials.');
      }
    } catch (err: any) {
      toast({
        title: 'Update Failed',
        description: err.message || 'Could not update password.',
        variant: 'destructive',
      });
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-foreground">Parent Portal Settings</h2>
        <p className="text-muted-foreground text-sm">
          Manage your account credentials, security preferences, and session controls
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Parent Profile Card */}
        <Card className="rounded-2xl border-border shadow-xs">
          <CardHeader className="pb-3 border-b border-border/50">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <User className="w-4 h-4 text-[#1D61E7]" />
              Account Identification
            </CardTitle>
            <CardDescription className="text-xs">
              Official parent credentials registered with the institution
            </CardDescription>
          </CardHeader>
          <CardContent className="p-5 space-y-4 text-xs">
            <div className="flex items-center gap-4">
              <Avatar className="w-16 h-16 border">
                <AvatarImage src={avatarUrl} />
                <AvatarFallback className="text-base font-bold">
                  {(name || 'P').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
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
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={uploadingAvatar}
                  onClick={() => avatarInputRef.current?.click()}
                >
                  {uploadingAvatar ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Camera className="w-3.5 h-3.5 mr-1.5" />}
                  {uploadingAvatar ? 'Uploading...' : 'Change Photo'}
                </Button>
                <p className="text-[11px] text-muted-foreground mt-1">JPG, PNG, WebP or GIF (max 5MB)</p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-purple-50/70 border border-purple-100 space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">Permanent Parent ID:</span>
                <span className="font-mono font-bold text-purple-800 text-sm">{user?.login_id || 'PAR-2026-0001'}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">Access Role:</span>
                <Badge className="bg-purple-100 text-purple-800 border-purple-200 capitalize text-[10px]">
                  Parent / Guardian Access
                </Badge>
              </div>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="p-name">Full Name</Label>
                <Input id="p-name" value={name} onChange={(e) => setName(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label htmlFor="p-phone">Phone Number</Label>
                <Input id="p-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" />
              </div>
              <div className="pt-2 border-t space-y-2">
                <div className="flex items-center gap-1.5 font-semibold text-foreground"><Bell className="w-3.5 h-3.5" /> Alert Channels</div>
                <div className="flex items-center justify-between">
                  <span>Email Alerts</span>
                  <Switch checked={emailAlerts} onCheckedChange={setEmailAlerts} />
                </div>
                <div className="flex items-center justify-between">
                  <span>SMS Alerts</span>
                  <Switch checked={smsAlerts} onCheckedChange={setSmsAlerts} />
                </div>
                <div className="flex items-center justify-between">
                  <span>WhatsApp Alerts</span>
                  <Switch checked={waAlerts} onCheckedChange={setWaAlerts} />
                </div>
              </div>
              <Button type="submit" disabled={savingProfile} className="w-full">
                {savingProfile ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
                {savingProfile ? 'Saving...' : 'Save Profile & Preferences'}
              </Button>
            </form>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-slate-600 text-[11px]">
              Child linkages and additions are managed directly by authorized College Administration and Receptionists.
            </div>
          </CardContent>
        </Card>

        {/* Change Password Card */}
        <Card className="rounded-2xl border-border shadow-xs">
          <CardHeader className="pb-3 border-b border-border/50">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-emerald-600" />
              Update Account Password
            </CardTitle>
            <CardDescription className="text-xs">
              Set a strong password for your next login sessions
            </CardDescription>
          </CardHeader>
          <CardContent className="p-5">
            <form onSubmit={handleUpdatePassword} className="space-y-4 text-xs">
              <div className="space-y-1.5">
                <Label htmlFor="p-new-pwd">New Password (minimum 6 characters)</Label>
                <Input
                  id="p-new-pwd"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="p-confirm-pwd">Confirm New Password</Label>
                <Input
                  id="p-confirm-pwd"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                />
              </div>

              <Button type="submit" disabled={updating} className="w-full bg-[#1D61E7] hover:bg-blue-700 text-white font-semibold">
                {updating ? (
                  <span className="flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" /> Saving Password...
                  </span>
                ) : (
                  'Update Password'
                )}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

