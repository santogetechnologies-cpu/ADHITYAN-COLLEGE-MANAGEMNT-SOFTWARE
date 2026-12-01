import { useState, useRef, useEffect } from 'react';
import { Settings, User, Lock, Palette, Bell, Loader2, KeyRound, Phone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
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

export function UserSettings() {
  const { user, updateUserProfile, updatePassword } = useAuth();
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [updatingPassword, setUpdatingPassword] = useState(false);

  const [settings, setSettings] = useState({
    profile: {
      name: user?.name || '',
      email: user?.email || '',
      phone: user?.phone || '',
      avatar: user?.avatar || '',
      bio: user?.bio || '',
    },
    notifications: {
      emailNotifications: true,
      smsNotifications: true,
      whatsappNotifications: false,
      pushNotifications: true,
      assignmentReminders: true,
      examAlerts: true,
      messageNotifications: true,
    },
    preferences: {
      theme: 'light',
      language: 'en',
      timezone: 'Asia/Kolkata',
      dashboardLayout: 'default',
    },
    privacy: {
      profileVisibility: 'public',
      activityStatus: true,
      dataSharing: false,
    },
  });

  // Sync local state whenever user profile/preferences load or change
  useEffect(() => {
    if (!user) return;
    const prefs = user.preferences || {};
    const theme = prefs.theme || 'light';
    setSettings({
      profile: {
        name: user.name || '',
        email: user.email || '',
        phone: user.phone || '',
        avatar: user.avatar || '',
        bio: user.bio || '',
      },
      notifications: {
        emailNotifications: prefs.email_notifications ?? prefs.emailNotifications ?? true,
        smsNotifications: prefs.sms_notifications ?? prefs.smsNotifications ?? true,
        whatsappNotifications: prefs.whatsapp_notifications ?? prefs.whatsappNotifications ?? false,
        pushNotifications: prefs.push_notifications ?? prefs.pushNotifications ?? true,
        assignmentReminders: prefs.assignmentReminders ?? true,
        examAlerts: prefs.examAlerts ?? true,
        messageNotifications: prefs.messageNotifications ?? true,
      },
      preferences: {
        theme,
        language: prefs.language || 'en',
        timezone: prefs.timezone || 'Asia/Kolkata',
        dashboardLayout: prefs.dashboardLayout || 'default',
      },
      privacy: {
        profileVisibility: prefs.profileVisibility || 'public',
        activityStatus: prefs.activityStatus ?? true,
        dataSharing: prefs.dataSharing ?? false,
      },
    });
    applyThemePreference(theme);
  }, [user]);

  const handleAvatarFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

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
      if (!url || error) {
        throw error || new Error('Could not upload profile picture.');
      }
      const saved = await updateUserProfile({ avatar: url });
      if (!saved) {
        throw new Error('Uploaded photo, but could not save URL to profile.');
      }
      setSettings(prev => ({ ...prev, profile: { ...prev.profile, avatar: url } }));
      toast({ title: 'Avatar Updated', description: 'Your profile picture has been saved to Supabase.' });
    } catch (err: any) {
      toast({
        title: 'Upload Failed',
        description: err?.message || 'Could not upload profile picture.',
        variant: 'destructive',
      });
    } finally {
      setIsUploading(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  };

  const handleSave = async (section: 'profile' | 'notification' | 'preferences' | 'privacy') => {
    if (!user) return;
    if (section === 'profile' && !settings.profile.name.trim()) {
      toast({ title: 'Name Required', description: 'Please enter your full name.', variant: 'destructive' });
      return;
    }
    setIsSaving(true);
    try {
      let ok = false;
      if (section === 'profile') {
        ok = await updateUserProfile({
          name: settings.profile.name.trim(),
          phone: settings.profile.phone.trim(),
          avatar: settings.profile.avatar,
          bio: settings.profile.bio.trim(),
        });
      } else {
        const mergedPrefs = {
          ...(user.preferences || {}),
          ...settings.notifications,
          email_notifications: settings.notifications.emailNotifications,
          sms_notifications: settings.notifications.smsNotifications,
          whatsapp_notifications: settings.notifications.whatsappNotifications,
          push_notifications: settings.notifications.pushNotifications,
          ...settings.preferences,
          ...settings.privacy,
        };
        ok = await updateUserProfile({ preferences: mergedPrefs });
        if (ok && section === 'preferences') {
          applyThemePreference(settings.preferences.theme);
        }
      }

      if (!ok) throw new Error('Failed to persist settings to Supabase.');
      toast({
        title: 'Settings Updated',
        description: `Your ${section} settings have been saved to Supabase.`,
      });
    } catch (err: any) {
      toast({
        title: 'Update Error',
        description: err?.message || 'Failed to save settings.',
        variant: 'destructive',
      });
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
      toast({ title: 'Password Updated', description: 'Your account password has been updated.' });
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      toast({ title: 'Update Failed', description: err?.message || 'Could not update password.', variant: 'destructive' });
    } finally {
      setUpdatingPassword(false);
    }
  };

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="User Settings">
          <Settings className="w-5 h-5" />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-4xl max-h-[85vh] overflow-hidden">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Settings className="w-5 h-5" />
            User Settings
          </DialogTitle>
          <DialogDescription>
            Manage your account profile, preferences, and security settings
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="profile" className="w-full">
          <TabsList className="grid w-full grid-cols-4">
            <TabsTrigger value="profile">Profile</TabsTrigger>
            <TabsTrigger value="notifications">Notifications</TabsTrigger>
            <TabsTrigger value="preferences">Preferences</TabsTrigger>
            <TabsTrigger value="privacy">Privacy & Security</TabsTrigger>
          </TabsList>

          <div className="mt-6 overflow-y-auto max-h-[60vh] pr-1">
            <TabsContent value="profile" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <User className="w-4 h-4" />
                    Profile Information
                  </CardTitle>
                  <CardDescription>Update your personal information and profile photo</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-center gap-4">
                    <Avatar className="w-20 h-20">
                      <AvatarImage src={settings.profile.avatar} />
                      <AvatarFallback className="text-lg">
                        {(settings.profile.name || 'U').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div>
                      <input
                        type="file"
                        ref={avatarInputRef}
                        className="hidden"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        onChange={handleAvatarFileSelected}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isUploading}
                        onClick={() => avatarInputRef.current?.click()}
                      >
                        {isUploading ? (
                          <>
                            <Loader2 className="w-3 h-3 mr-2 animate-spin" />
                            Uploading...
                          </>
                        ) : (
                          'Change Avatar'
                        )}
                      </Button>
                      <p className="text-xs text-muted-foreground mt-1">JPG, PNG, WebP or GIF. Max size 5MB.</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="us-name">Full Name</Label>
                      <Input
                        id="us-name"
                        value={settings.profile.name}
                        onChange={(e) =>
                          setSettings(prev => ({ ...prev, profile: { ...prev.profile, name: e.target.value } }))
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="us-email">Email</Label>
                      <Input id="us-email" type="email" disabled value={settings.profile.email} className="bg-muted cursor-not-allowed" />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="us-phone" className="flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5" /> Phone Number
                      </Label>
                      <Input
                        id="us-phone"
                        value={settings.profile.phone}
                        onChange={(e) =>
                          setSettings(prev => ({ ...prev, profile: { ...prev.profile, phone: e.target.value } }))
                        }
                        placeholder="+91 98765 43210"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="us-role">Role</Label>
                      <Input
                        id="us-role"
                        disabled
                        value={(user?.role || '').replace(/_/g, ' ')}
                        className="bg-muted cursor-not-allowed capitalize"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="us-bio">Bio</Label>
                    <Input
                      id="us-bio"
                      value={settings.profile.bio}
                      onChange={(e) =>
                        setSettings(prev => ({ ...prev, profile: { ...prev.profile, bio: e.target.value } }))
                      }
                      placeholder="Tell us about yourself..."
                    />
                  </div>

                  <Button onClick={() => handleSave('profile')} disabled={isSaving}>
                    {isSaving ? 'Saving...' : 'Save Profile Changes'}
                  </Button>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="notifications" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Bell className="w-4 h-4" />
                    Notification Preferences
                  </CardTitle>
                  <CardDescription>Choose what notifications you want to receive</CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5">
                      <Label>WhatsApp alerts</Label>
                      <p className="text-xs text-muted-foreground">Urgent alerts on WhatsApp. Off unless you switch it on.</p>
                    </div>
                    <Switch
                      checked={settings.notifications.whatsappNotifications}
                      onCheckedChange={(checked) =>
                        setSettings(prev => ({ ...prev, notifications: { ...prev.notifications, whatsappNotifications: checked } }))
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5">
                      <Label>Text messages (SMS)</Label>
                      <p className="text-xs text-muted-foreground">Urgent alerts only, to the phone number on your profile</p>
                    </div>
                    <Switch
                      checked={settings.notifications.smsNotifications}
                      onCheckedChange={(checked) =>
                        setSettings(prev => ({ ...prev, notifications: { ...prev.notifications, smsNotifications: checked } }))
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5">
                      <Label>Email Notifications</Label>
                      <p className="text-xs text-muted-foreground">Receive notifications via email</p>
                    </div>
                    <Switch
                      checked={settings.notifications.emailNotifications}
                      onCheckedChange={(checked) =>
                        setSettings(prev => ({ ...prev, notifications: { ...prev.notifications, emailNotifications: checked } }))
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5">
                      <Label>Push Notifications</Label>
                      <p className="text-xs text-muted-foreground">Receive push notifications in your browser</p>
                    </div>
                    <Switch
                      checked={settings.notifications.pushNotifications}
                      onCheckedChange={(checked) =>
                        setSettings(prev => ({ ...prev, notifications: { ...prev.notifications, pushNotifications: checked } }))
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5">
                      <Label>Assignment Reminders</Label>
                      <p className="text-xs text-muted-foreground">Get reminded about upcoming assignments</p>
                    </div>
                    <Switch
                      checked={settings.notifications.assignmentReminders}
                      onCheckedChange={(checked) =>
                        setSettings(prev => ({ ...prev, notifications: { ...prev.notifications, assignmentReminders: checked } }))
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5">
                      <Label>Exam Alerts</Label>
                      <p className="text-xs text-muted-foreground">Get notified about upcoming exams</p>
                    </div>
                    <Switch
                      checked={settings.notifications.examAlerts}
                      onCheckedChange={(checked) =>
                        setSettings(prev => ({ ...prev, notifications: { ...prev.notifications, examAlerts: checked } }))
                      }
                    />
                  </div>

                  <Button onClick={() => handleSave('notification')} disabled={isSaving}>
                    {isSaving ? 'Saving...' : 'Save Notification Settings'}
                  </Button>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="preferences" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Palette className="w-4 h-4" />
                    App Preferences
                  </CardTitle>
                  <CardDescription>Customize your app experience</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>Theme</Label>
                      <Select
                        value={settings.preferences.theme}
                        onValueChange={(value) =>
                          setSettings(prev => ({ ...prev, preferences: { ...prev.preferences, theme: value } }))
                        }
                      >
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="light">Light</SelectItem>
                          <SelectItem value="dark">Dark</SelectItem>
                          <SelectItem value="system">System</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label>Language</Label>
                      <Select
                        value={settings.preferences.language}
                        onValueChange={(value) =>
                          setSettings(prev => ({ ...prev, preferences: { ...prev.preferences, language: value } }))
                        }
                      >
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="en">English</SelectItem>
                          <SelectItem value="ta">Tamil</SelectItem>
                          <SelectItem value="hi">Hindi</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label>Timezone</Label>
                    <Select
                      value={settings.preferences.timezone}
                      onValueChange={(value) =>
                        setSettings(prev => ({ ...prev, preferences: { ...prev.preferences, timezone: value } }))
                      }
                    >
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Asia/Kolkata">India Standard Time (IST / UTC+5:30)</SelectItem>
                        <SelectItem value="UTC+0">UTC</SelectItem>
                        <SelectItem value="UTC-5">Eastern Time (UTC-5)</SelectItem>
                        <SelectItem value="UTC-8">Pacific Time (UTC-8)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <Button onClick={() => handleSave('preferences')} disabled={isSaving}>
                    {isSaving ? 'Saving...' : 'Save Preferences'}
                  </Button>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="privacy" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Lock className="w-4 h-4" />
                    Privacy Settings
                  </CardTitle>
                  <CardDescription>Manage your privacy preferences</CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  <div className="space-y-2">
                    <Label>Profile Visibility</Label>
                    <Select
                      value={settings.privacy.profileVisibility}
                      onValueChange={(value) =>
                        setSettings(prev => ({ ...prev, privacy: { ...prev.privacy, profileVisibility: value } }))
                      }
                    >
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="public">Public (Institution Directory)</SelectItem>
                        <SelectItem value="friends">Department Only</SelectItem>
                        <SelectItem value="private">Private</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5">
                      <Label>Show Activity Status</Label>
                      <p className="text-xs text-muted-foreground">Let others see when you're online</p>
                    </div>
                    <Switch
                      checked={settings.privacy.activityStatus}
                      onCheckedChange={(checked) =>
                        setSettings(prev => ({ ...prev, privacy: { ...prev.privacy, activityStatus: checked } }))
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5">
                      <Label>Allow Data Sharing</Label>
                      <p className="text-xs text-muted-foreground">Share anonymized usage analytics to improve the ERP</p>
                    </div>
                    <Switch
                      checked={settings.privacy.dataSharing}
                      onCheckedChange={(checked) =>
                        setSettings(prev => ({ ...prev, privacy: { ...prev.privacy, dataSharing: checked } }))
                      }
                    />
                  </div>

                  <Button onClick={() => handleSave('privacy')} disabled={isSaving}>
                    {isSaving ? 'Saving...' : 'Save Privacy Settings'}
                  </Button>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <KeyRound className="w-4 h-4" />
                    Change Password
                  </CardTitle>
                  <CardDescription>Update your login password (minimum 6 characters)</CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handlePasswordChange} className="space-y-3 max-w-md">
                    <div className="space-y-1.5">
                      <Label htmlFor="us-new-pwd">New Password</Label>
                      <Input
                        id="us-new-pwd"
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Enter new password"
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="us-confirm-pwd">Confirm Password</Label>
                      <Input
                        id="us-confirm-pwd"
                        type="password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Confirm new password"
                        required
                      />
                    </div>
                    <Button type="submit" disabled={updatingPassword}>
                      {updatingPassword ? 'Updating...' : 'Update Password'}
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </TabsContent>
          </div>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
