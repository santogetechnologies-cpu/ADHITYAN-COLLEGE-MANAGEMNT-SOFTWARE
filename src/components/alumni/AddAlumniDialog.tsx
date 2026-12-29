import { useEffect, useRef, useState } from 'react';
import { alumniConfigService, type AlumniConfig, DEFAULT_ALUMNI_CONFIG } from '@/services/alumniConfigService';
import { storageService } from '@/services/storageService';
import { supabase } from '@/lib/supabase';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { CalendarIcon, Upload, Loader2, X, RefreshCw } from 'lucide-react';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { alumniService } from '@/services/alumniService';
import { AlumniProfile } from '@/types/database.types';

const ALLOWED_AVATAR_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const ALLOWED_AVATAR_EXTS = ['.jpg', '.jpeg', '.png', '.webp'];
const MAX_AVATAR_SIZE_MB = 5;
const MAX_AVATAR_SIZE_BYTES = MAX_AVATAR_SIZE_MB * 1024 * 1024;

function validateAvatarFile(file: File): string | null {
  const name = String(file.name || '').toLowerCase();
  const extIdx = name.lastIndexOf('.');
  const ext = extIdx >= 0 ? name.slice(extIdx) : '';
  const mime = String(file.type || '').toLowerCase();
  const typeOk =
    (mime && ALLOWED_AVATAR_TYPES.includes(mime)) ||
    (!mime && ALLOWED_AVATAR_EXTS.includes(ext));
  const extOk = !ext || ALLOWED_AVATAR_EXTS.includes(ext);
  if (!typeOk || !extOk) return 'Only JPG, JPEG, PNG, and WEBP image files are supported.';
  if (file.size <= 0) return 'Selected image file is empty.';
  if (file.size > MAX_AVATAR_SIZE_BYTES) return `Image size must be ${MAX_AVATAR_SIZE_MB} MB or less.`;
  return null;
}

interface AddAlumniDialogProps {
  children: React.ReactNode;
  onAlumniAdded?: (alumni: AlumniProfile) => void;
}

export function AddAlumniDialog({ children, onAlumniAdded }: AddAlumniDialogProps) {
  const [open, setOpen] = useState(false);
  const [graduationDate, setGraduationDate] = useState<Date>();
  const [submitting, setSubmitting] = useState(false);
  const [config, setConfig] = useState<AlumniConfig>(DEFAULT_ALUMNI_CONFIG);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { toast } = useToast();

  useEffect(() => {
    if (!avatarFile) {
      setAvatarPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(avatarFile);
    setAvatarPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [avatarFile]);

  const handleSelectAvatar = (file: File | null | undefined) => {
    if (!file) return;
    const err = validateAvatarFile(file);
    if (err) {
      toast({ title: 'Invalid Image', description: err, variant: 'destructive' });
      return;
    }
    setAvatarFile(file);
  };

  const handleClearAvatar = () => {
    setAvatarFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  useEffect(() => {
    if (open) {
      alumniConfigService.getConfig().then(setConfig);
    }
  }, [open]);

  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    rollNumber: '',
    course: '',
    department: '',
    currentPosition: '',
    company: '',
    location: '',
    linkedinUrl: '',
    bio: ''
  });

  const handleInputChange = (field: string, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async () => {
    // Basic validation
    if (!formData.firstName || !formData.lastName || !formData.email) {
      toast({
        title: "Error",
        description: "Please fill in all required fields",
        variant: "destructive",
      });
      return;
    }

    setSubmitting(true);

    try {
      const payload: Omit<AlumniProfile, 'id' | 'created_at'> = {
        first_name: formData.firstName,
        last_name: formData.lastName,
        email: formData.email,
        phone: formData.phone,
        roll_number: formData.rollNumber,
        course: formData.course,
        department: formData.department || 'Medical Laboratory Technology',
        graduation_year: graduationDate ? graduationDate.getFullYear().toString() : '2023',
        current_position: formData.currentPosition,
        company: formData.company,
        location: formData.location,
        linkedin_url: formData.linkedinUrl,
        bio: formData.bio,
        status: 'Active'
      };

      const created = await alumniService.createAlumniProfile(payload);

      if (created?.id && avatarFile) {
        try {
          const uploaded = await storageService.uploadFile('avatars', avatarFile, 'alumni-profiles', {
            maxSizeMB: MAX_AVATAR_SIZE_MB,
          });
          const sb: any = supabase;
          const { data: existing } = await sb
            .from('app_settings')
            .select('value')
            .eq('key', 'alumni_profile_avatars')
            .maybeSingle();
          const currentMap =
            existing?.value && typeof existing.value === 'object' ? existing.value : {};
          await sb.from('app_settings').upsert(
            {
              key: 'alumni_profile_avatars',
              value: { ...currentMap, [created.id]: uploaded.publicUrl },
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'key' }
          );
        } catch (uploadErr: any) {
          toast({
            title: 'Profile Created (Photo Upload Skipped)',
            description: uploadErr?.message || 'Could not upload profile picture right now.',
            variant: 'destructive',
          });
        }
      }

      if (created && onAlumniAdded) {
        onAlumniAdded(created);
      }

      toast({
        title: "Success",
        description: "Alumni profile has been created successfully",
      });

      // Reset form and close dialog
      setFormData({
        firstName: '',
        lastName: '',
        email: '',
        phone: '',
        rollNumber: '',
        course: '',
        department: '',
        currentPosition: '',
        company: '',
        location: '',
        linkedinUrl: '',
        bio: ''
      });
      setGraduationDate(undefined);
      handleClearAvatar();
      setOpen(false);
    } catch (err: any) {
      toast({
        title: "Failed to create profile",
        description: err.message || "An error occurred",
        variant: "destructive"
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {children}
      </DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add New Alumni</DialogTitle>
        </DialogHeader>

        <div className="space-y-6">
          {/* Personal Information */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold">Personal Information</h3>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="firstName">First Name *</Label>
                <Input
                  id="firstName"
                  value={formData.firstName}
                  onChange={(e) => handleInputChange('firstName', e.target.value)}
                  placeholder="Enter first name"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="lastName">Last Name *</Label>
                <Input
                  id="lastName"
                  value={formData.lastName}
                  onChange={(e) => handleInputChange('lastName', e.target.value)}
                  placeholder="Enter last name"
                />
              </div>
            </div>
            
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="email">Email *</Label>
                <Input
                  id="email"
                  type="email"
                  value={formData.email}
                  onChange={(e) => handleInputChange('email', e.target.value)}
                  placeholder="Enter email address"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="phone">Phone Number</Label>
                <Input
                  id="phone"
                  value={formData.phone}
                  onChange={(e) => handleInputChange('phone', e.target.value)}
                  placeholder="Enter phone number"
                />
              </div>
            </div>
          </div>

          {/* Academic Information */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold">Academic Information</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="rollNumber">Register Number</Label>
                <Input
                  id="rollNumber"
                  value={formData.rollNumber}
                  onChange={(e) => handleInputChange('rollNumber', e.target.value)}
                  placeholder="Enter register number"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="department">Department</Label>
                <Select onValueChange={(value) => handleInputChange('department', value)}>
                  <SelectTrigger id="department">
                    <SelectValue placeholder="Select department" />
                  </SelectTrigger>
                  <SelectContent>
                    {config.departments.length === 0 ? (
                      <SelectItem value="General" disabled>Configure departments in Admin → Departments</SelectItem>
                    ) : (
                      config.departments.map((dept) => (
                        <SelectItem key={dept} value={dept}>{dept}</SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Graduation Date</Label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      className={cn(
                        "w-full justify-start text-left font-normal",
                        !graduationDate && "text-muted-foreground"
                      )}
                    >
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      {graduationDate ? format(graduationDate, "PPP") : "Select date"}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0">
                    <Calendar
                      mode="single"
                      selected={graduationDate}
                      onSelect={setGraduationDate}
                      initialFocus
                    />
                  </PopoverContent>
                </Popover>
              </div>
            </div>
          </div>

          {/* Professional Information */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold">Professional Information</h3>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="currentPosition">Current Position</Label>
                <Input
                  id="currentPosition"
                  value={formData.currentPosition}
                  onChange={(e) => handleInputChange('currentPosition', e.target.value)}
                  placeholder="e.g., Software Engineer"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="company">Company</Label>
                <Input
                  id="company"
                  value={formData.company}
                  onChange={(e) => handleInputChange('company', e.target.value)}
                  placeholder="Enter company name"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="location">Location</Label>
                <Input
                  id="location"
                  value={formData.location}
                  onChange={(e) => handleInputChange('location', e.target.value)}
                  placeholder="City, Country"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="linkedinUrl">LinkedIn Profile</Label>
                <Input
                  id="linkedinUrl"
                  value={formData.linkedinUrl}
                  onChange={(e) => handleInputChange('linkedinUrl', e.target.value)}
                  placeholder="https://linkedin.com/in/..."
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="bio">Bio</Label>
              <Textarea
                id="bio"
                value={formData.bio}
                onChange={(e) => handleInputChange('bio', e.target.value)}
                placeholder="Tell us about their achievements and current work..."
                rows={3}
              />
            </div>
          </div>

          {/* Profile Picture Upload */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold">Profile Picture</h3>
            <input
              ref={fileInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                handleSelectAvatar(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                handleSelectAvatar(e.dataTransfer.files?.[0]);
              }}
              className={cn(
                'border-2 border-dashed rounded-lg p-6 text-center transition-colors',
                isDragging ? 'border-primary bg-primary/5' : 'border-muted-foreground/40'
              )}
            >
              {avatarPreviewUrl && avatarFile ? (
                <div className="flex flex-col items-center gap-3">
                  <img
                    src={avatarPreviewUrl}
                    alt="Selected profile preview"
                    className="w-24 h-24 rounded-full object-cover border border-border shadow-sm"
                  />
                  <div className="text-xs text-muted-foreground">
                    <p className="font-medium text-foreground">{avatarFile.name}</p>
                    <p>{(avatarFile.size / 1024).toFixed(1)} KB</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                      Change File
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-destructive hover:text-destructive"
                      onClick={handleClearAvatar}
                    >
                      <X className="w-3.5 h-3.5 mr-1.5" />
                      Remove
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <Upload className="mx-auto h-8 w-8 text-muted-foreground mb-2" />
                  <p className="text-sm text-muted-foreground">
                    Drag and drop a profile picture, or click to browse
                  </p>
                  <p className="text-xs text-muted-foreground/80 mt-0.5">
                    JPG, JPEG, PNG or WEBP (max {MAX_AVATAR_SIZE_MB} MB)
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-3"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Choose File
                  </Button>
                </>
              )}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex justify-end space-x-2 pt-4">
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSubmit} disabled={submitting}>
              {submitting ? (
                <span className="flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" /> Adding...
                </span>
              ) : (
                'Add Alumni'
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
