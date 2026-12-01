import { useState, useRef, useEffect } from 'react';
import { User, Lock, Palette, Bell, Loader2, KeyRound, Phone, Camera, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/context/AuthContext';
import { toast } from '@/hooks/use-toast';
import { storageService } from '@/services/supabase/storage';

function applyThemePreference(theme: string) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
  } else if (theme === 'light') {
    root.classList.remove('dark');
  } else {
    const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    root.classList.toggle('dark', !!prefersDark);
  }
}

export function AccountSettingsPanel() {
  const { user, updateUserProfile, updatePassword } = useAuth();
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [updatingPassword, setUpdatingPassword] = useState(false);

  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [avatar, setAvatar] = useState(user?.avatar || '');
  const [bio, setBio] = useState(user?.bio || '');

  const [notifications, setNotifications] = useState({
    emailNotifications: true,
    smsNotifications: true,
    whatsappNotifications: false,
    pushNotifications: true,
  });

  const [preferences, setPreferences] = useState({
    theme: 'light',
    language: 'en',
    timezone: 'Asia/Kolkata',
  });

  const [privacy, setPrivacy] = useState({
    profileVisibility: 'public',
    activityStatus: true,
    dataSharing: false,
  });

  useEffect(() => {
    if (!user) return;
    const prefs = user.preferences || {};
    const theme = prefs.theme || 'light';
    setName(user.name || '');
    setPhone(user.phone || '');
    setAvatar(user.avatar || '');
    setBio(user.bio || '');
    setNotifications({
      emailNotifications: prefs.email_notifications ?? prefs.emailNotifications ?? true,
      smsNotifications: prefs.sms_notifications ?? prefs.smsNotifications ?? true,
      whatsappNotifications: prefs.whatsapp_notifications ?? prefs.whatsappNotifications ?? false,
      pushNotifications: prefs.push_notifications ?? prefs.pushNotifications ?? true,
    });
    setPreferences({
      theme,
      language: prefs.language || 'en',
      timezone: prefs.timezone || 'Asia/Kolkata',
    });
    setPrivacy({
      profileVisibility: prefs.profileVisibility || 'public',
      activityStatus: prefs.activityStatus ?? true,
      dataSharing: prefs.dataSharing ?? false,
    });
    applyThemePreference(theme);
  }, [user]);

  if (!user) return null;

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast({ title: 'Image Too Large', description: 'Please select an image smaller than 5MB.', variant: 'destructive' });
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
      toast({ title: 'Unsupported Format', description: 'Please upload a JPG, PNG, WebP, or GIF image.', variant: 'destructive' });
      return;
    }
    setIsUploading(true);
    try {
      const { url, error } = await storageService.uploadFile('avatars', user.id, file);
      if (!url || error) throw error || new Error('Could not upload profile photo.');
      const ok = await updateUserProfile({ avatar: url });
      if (!ok) throw new Error('Photo uploaded, but could not update profile record.');
      setAvatar(url);
      toast({ title: 'Profile Photo Updated', description: 'Your avatar is saved and synced across the ERP.' });
    } catch (err: any) {
      toast({ title: 'Upload Failed', description: err?.message || 'Could not upload profile photo.', variant: 'destructive' });
    } finally {
      setIsUploading(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast({ title: 'Name Required', description: 'Full name cannot be empty.', variant: 'destructive' });
      return;
    }
    setIsSaving(true);
    try {
      const ok = await updateUserProfile({
        name: name.trim(),
        phone: phone.trim(),
        bio: bio.trim(),
      });
      if (!ok) throw new Error('Could not save profile changes.');
      toast({ title: 'Profile Saved', description: 'Your profile details have been updated in Supabase.' });
    } catch (err: any) {
      toast({ title: 'Save Failed', description: err?.message || 'Failed to save profile.', variant: 'destructive' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSavePrefs = async (section: 'notifications' | 'preferences' | 'privacy') => {
    setIsSaving(true);
    try {
      const mergedPrefs = {
        ...(user.preferences || {}),
        email_notifications: notifications.emailNotifications,
        sms_notifications: notifications.smsNotifications,
        whatsapp_notifications: notifications.whatsappNotifications,
        push_notifications: notifications.pushNotifications,
        emailNotifications: notifications.emailNotifications,
        smsNotifications: notifications.smsNotifications,
        whatsappNotifications: notifications.whatsappNotifications,
        pushNotifications: notifications.pushNotifications,
        ...preferences,
        ...privacy,
      };
      const ok = await updateUserProfile({ preferences: mergedPrefs });
      if (!ok) throw new Error('Could not save preferences.');
      if (section === 'preferences') applyThemePreference(preferences.theme);
      toast({ title: 'Settings Saved', description: `Your ${section} settings have been saved.` });
    } catch (err: any) {
      toast({ title: 'Save Failed', description: err?.message || 'Failed to save settings.', variant: 'destructive' });
    } finally {
      setIsSaving(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      toast({ title: 'Weak Password', description: 'Password must be at least 6 characters.', variant: 'destructive' });
      return;
    }
    if (newPassword !== confirmPassword) {
      toast({ title: 'Passwords Do Not Match', description: 'Please ensure both passwords match.', variant: 'destructive' });
      return;
    }
    setUpdatingPassword(true);
    try {
      const res = await updatePassword(newPassword);
      if (!res.success) throw new Error(res.error || 'Could not update password.');
      toast({ title: 'Password Updated', description: 'Your new password has been saved.' });
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      toast({ title: 'Update Failed', description: err?.message || 'Could not update password.', variant: 'destructive' });
    } finally {
      setUpdatingPassword(false);
    }
  };

  const initials = (name || user.email || 'U').split(/\s+/).map(n => n[0]).join('').slice(0, 2).toUpperCase();

  return (
    <Tabs defaultValue="profile" className="w-full space-y-4">
      <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4">
        <TabsTrigger value="profile">Profile</TabsTrigger>
        <TabsTrigger value="notifications">Notifications</TabsTrigger>
        <TabsTrigger value="preferences">Preferences</TabsTrigger>
        <TabsTrigger value="security">Password & Privacy</TabsTrigger>
      </TabsList>

      <TabsContent value="profile">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <User className="w-4 h-4" /> My Profile
            </CardTitle>
            <CardDescription>
              View your institutional identity and update your permitted personal details.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex items-center gap-4">
              <Avatar className="w-20 h-20 border">
                <AvatarImage src={avatar} />
                <AvatarFallback className="text-lg font-bold">{initials}</AvatarFallback>
              </Avatar>
              <div className="space-y-1">
                <input
                  ref={avatarInputRef}
                  type="file"
                  className="hidden"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={handleAvatarSelected}
                />
                <Button type="button" variant="outline" size="sm" disabled={isUploading} onClick={() => avatarInputRef.current?.click()}>
                  {isUploading ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Camera className="w-3.5 h-3.5 mr-1.5" />}
                  {isUploading ? 'Uploading...' : 'Upload Profile Photo'}
                </Button>
                <p className="text-xs text-muted-foreground">JPG, PNG, WebP or GIF (max 5MB)</p>
              </div>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="asp-name">Full Name *</Label>
                  <Input id="asp-name" value={name} onChange={(e) => setName(e.target.value)} required />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="asp-email">Official Email (Admin-managed)</Label>
                  <Input id="asp-email" value={user.email} disabled className="bg-muted cursor-not-allowed" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="asp-phone" className="flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5" /> Phone Number
                  </Label>
                  <Input id="asp-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" />
                </div>
                <div className="space-y-1.5">
                  <Label>Assigned Role (Protected)</Label>
                  <div className="h-10 px-3 rounded-md border bg-muted flex items-center justify-between">
                    <span className="text-sm capitalize">{user.role.replace(/_/g, ' ')}</span>
                    <Badge variant="outline" className="text-[10px]">Verified</Badge>
                  </div>
                </div>
                {user.department && (
                  <div className="space-y-1.5">
                    <Label>Department</Label>
                    <Input value={user.department} disabled className="bg-muted cursor-not-allowed" />
                  </div>
                )}
                {(user.login_id || user.student_id) && (
                  <div className="space-y-1.5">
                    <Label>Institutional ID</Label>
                    <Input value={user.student_id || user.login_id || ''} disabled className="bg-muted font-mono cursor-not-allowed" />
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="asp-bio">Bio / Notes</Label>
                <Input id="asp-bio" value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Short profile bio..." />
              </div>

              <Button type="submit" disabled={isSaving}>
                {isSaving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
                {isSaving ? 'Saving...' : 'Save Profile Changes'}
              </Button>
            </form>
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="notifications">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Bell className="w-4 h-4" /> Notification Preferences
            </CardTitle>
            <CardDescription>Choose how you receive institutional alerts and updates.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <Label>Email Notifications</Label>
                <p className="text-xs text-muted-foreground">Receive alerts and summaries via email</p>
              </div>
              <Switch checked={notifications.emailNotifications} onCheckedChange={(v) => setNotifications(p => ({ ...p, emailNotifications: v }))} />
            </div>
            <div className="flex items-center justify-between">
              <div>
                <Label>SMS Alerts</Label>
                <p className="text-xs text-muted-foreground">Urgent alerts sent to your registered phone</p>
              </div>
              <Switch checked={notifications.smsNotifications} onCheckedChange={(v) => setNotifications(p => ({ ...p, smsNotifications: v }))} />
            </div>
            <div className="flex items-center justify-between">
              <div>
                <Label>WhatsApp Alerts</Label>
                <p className="text-xs text-muted-foreground">Receive urgent notices on WhatsApp</p>
              </div>
              <Switch checked={notifications.whatsappNotifications} onCheckedChange={(v) => setNotifications(p => ({ ...p, whatsappNotifications: v }))} />
            </div>
            <div className="flex items-center justify-between">
              <div>
                <Label>In-App / Push Notifications</Label>
                <p className="text-xs text-muted-foreground">Show live portal alerts in your browser</p>
              </div>
              <Switch checked={notifications.pushNotifications} onCheckedChange={(v) => setNotifications(p => ({ ...p, pushNotifications: v }))} />
            </div>
            <Button onClick={() => handleSavePrefs('notifications')} disabled={isSaving}>
              {isSaving ? 'Saving...' : 'Save Notification Settings'}
            </Button>
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="preferences">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Palette className="w-4 h-4" /> App Preferences
            </CardTitle>
            <CardDescription>Customize display theme, language, and timezone.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label>Theme</Label>
                <Select value={preferences.theme} onValueChange={(v) => setPreferences(p => ({ ...p, theme: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="light">Light</SelectItem>
                    <SelectItem value="dark">Dark</SelectItem>
                    <SelectItem value="system">System</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Language</Label>
                <Select value={preferences.language} onValueChange={(v) => setPreferences(p => ({ ...p, language: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="en">English</SelectItem>
                    <SelectItem value="ta">Tamil</SelectItem>
                    <SelectItem value="hi">Hindi</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Timezone</Label>
                <Select value={preferences.timezone} onValueChange={(v) => setPreferences(p => ({ ...p, timezone: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Asia/Kolkata">IST (UTC+5:30)</SelectItem>
                    <SelectItem value="UTC+0">UTC</SelectItem>
                    <SelectItem value="UTC-5">Eastern (UTC-5)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <Button onClick={() => handleSavePrefs('preferences')} disabled={isSaving}>
              {isSaving ? 'Saving...' : 'Save Preferences'}
            </Button>
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="security" className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <KeyRound className="w-4 h-4" /> Change Password
            </CardTitle>
            <CardDescription>Update your Supabase login password (minimum 6 characters).</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handlePasswordChange} className="space-y-3 max-w-md">
              <div className="space-y-1.5">
                <Label htmlFor="asp-new-pwd">New Password</Label>
                <Input id="asp-new-pwd" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="asp-confirm-pwd">Confirm Password</Label>
                <Input id="asp-confirm-pwd" type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required />
              </div>
              <Button type="submit" disabled={updatingPassword}>
                {updatingPassword ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                {updatingPassword ? 'Updating...' : 'Update Password'}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Lock className="w-4 h-4" /> Privacy Controls
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5 max-w-xs">
              <Label>Profile Visibility</Label>
              <Select value={privacy.profileVisibility} onValueChange={(v) => setPrivacy(p => ({ ...p, profileVisibility: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="public">Institution Directory</SelectItem>
                  <SelectItem value="friends">Department Only</SelectItem>
                  <SelectItem value="private">Private</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center justify-between">
              <div>
                <Label>Show Activity Status</Label>
                <p className="text-xs text-muted-foreground">Display online status in campus portals</p>
              </div>
              <Switch checked={privacy.activityStatus} onCheckedChange={(v) => setPrivacy(p => ({ ...p, activityStatus: v }))} />
            </div>
            <Button onClick={() => handleSavePrefs('privacy')} disabled={isSaving}>
              {isSaving ? 'Saving...' : 'Save Privacy Settings'}
            </Button>
          </CardContent>
        </Card>
      </TabsContent>
    </Tabs>
  );
}
