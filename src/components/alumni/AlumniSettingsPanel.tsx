import { useEffect, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Loader2, Plus, Save, Settings2, X } from 'lucide-react';
import { alumniConfigService, type AlumniConfig, DEFAULT_ALUMNI_CONFIG } from '@/services/alumniConfigService';
import { useToast } from '@/hooks/use-toast';

function TagListEditor({
  label,
  values,
  placeholder,
  onChange,
}: {
  label: string;
  values: string[];
  placeholder: string;
  onChange: (next: string[]) => void;
}) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const v = draft.trim();
    if (!v || values.includes(v)) return;
    onChange([...values, v]);
    setDraft('');
  };
  return (
    <div className="space-y-2">
      <Label className="text-xs font-semibold">{label}</Label>
      <div className="flex gap-2">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
          placeholder={placeholder}
          className="h-8 text-xs"
        />
        <Button type="button" size="sm" variant="outline" onClick={add} className="h-8 text-xs shrink-0">
          <Plus className="w-3.5 h-3.5 mr-1" /> Add
        </Button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {values.map((v) => (
          <Badge key={v} variant="secondary" className="text-xs gap-1 pr-1">
            {v}
            <button
              type="button"
              onClick={() => onChange(values.filter((x) => x !== v))}
              className="hover:text-destructive"
              aria-label={`Remove ${v}`}
            >
              <X className="w-3 h-3" />
            </button>
          </Badge>
        ))}
      </div>
    </div>
  );
}

export function AlumniSettingsPanel({ onSaved }: { onSaved?: () => void }) {
  const { toast } = useToast();
  const [config, setConfig] = useState<AlumniConfig>(DEFAULT_ALUMNI_CONFIG);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    alumniConfigService
      .getConfig()
      .then(setConfig)
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await alumniConfigService.saveConfig(config);
      toast({ title: 'Alumni Settings Saved', description: 'Configuration updated across all alumni modules.' });
      onSaved?.();
    } catch (e: any) {
      toast({ title: 'Save Failed', description: e?.message || 'Could not save settings.', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border">
        <div className="flex items-center gap-3">
          <Settings2 className="w-5 h-5 text-[#304B8E]" />
          <div>
            <h3 className="text-base font-bold text-[#304B8E]">Alumni Module Configuration</h3>
            <p className="text-xs text-muted-foreground">
              Configure institution branding, batches, event categories, donations, mentorship &amp; approval rules
            </p>
          </div>
        </div>
        <Button onClick={handleSave} disabled={saving} size="sm" className="h-9 text-xs font-semibold">
          {saving ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Save className="w-3.5 h-3.5 mr-1.5" />}
          Save Configuration
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="rounded-2xl">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-bold">Institution Profile &amp; Contact</CardTitle>
            <CardDescription className="text-xs">Used on alumni portal headers, invitations, and receipts</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div>
              <Label className="text-xs">Institution Display Name</Label>
              <Input
                value={config.institutionName}
                onChange={(e) => setConfig({ ...config, institutionName: e.target.value })}
                placeholder="Enter institution name"
                className="h-8 text-xs mt-1"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Alumni Office Email</Label>
                <Input
                  type="email"
                  value={config.contactEmail}
                  onChange={(e) => setConfig({ ...config, contactEmail: e.target.value })}
                  placeholder="alumni@college.edu"
                  className="h-8 text-xs mt-1"
                />
              </div>
              <div>
                <Label className="text-xs">Alumni Office Phone</Label>
                <Input
                  type="tel"
                  value={config.contactPhone}
                  onChange={(e) => setConfig({ ...config, contactPhone: e.target.value.replace(/\D/g, '').slice(0, 10) })}
                  placeholder="9876543210"
                  className="h-8 text-xs mt-1"
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-2xl">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-bold">Workflow &amp; Approval Rules</CardTitle>
            <CardDescription className="text-xs">Control verification and approval gates across sections</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {[
              { key: 'allowSelfRegistration', label: 'Allow Alumni Self-Registration' },
              { key: 'requireVerification', label: 'Require Admin Verification for Alumni Profiles' },
              { key: 'requireEventApproval', label: 'Require Approval for New Events' },
              { key: 'requireDonationApproval', label: 'Require Verification for Donations' },
              { key: 'requireMentorshipApproval', label: 'Require Approval for Mentorship Requests' },
            ].map((item) => (
              <div key={item.key} className="flex items-center justify-between py-1">
                <span>{item.label}</span>
                <Switch
                  checked={(config as any)[item.key]}
                  onCheckedChange={(v) => setConfig({ ...config, [item.key]: v })}
                />
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="rounded-2xl">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-bold">Batches &amp; Graduation Years</CardTitle>
            <CardDescription className="text-xs">Departments &amp; courses also sync automatically from Admin Academics</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <TagListEditor
              label="Academic Batches"
              values={config.batches}
              placeholder="e.g. 2023-2027"
              onChange={(batches) => setConfig({ ...config, batches })}
            />
            <TagListEditor
              label="Graduation Years"
              values={config.graduationYears}
              placeholder="e.g. 2027"
              onChange={(graduationYears) => setConfig({ ...config, graduationYears })}
            />
          </CardContent>
        </Card>

        <Card className="rounded-2xl">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-bold">Events &amp; Venues</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <TagListEditor
              label="Event Categories"
              values={config.eventCategories}
              placeholder="e.g. Convocation"
              onChange={(eventCategories) => setConfig({ ...config, eventCategories })}
            />
            <TagListEditor
              label="Venue Options"
              values={config.eventLocations}
              placeholder="e.g. Main Auditorium"
              onChange={(eventLocations) => setConfig({ ...config, eventLocations })}
            />
          </CardContent>
        </Card>

        <Card className="rounded-2xl">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-bold">Donations &amp; Sponsorship</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <TagListEditor
              label="Donation Categories / Causes"
              values={config.donationCategories}
              placeholder="e.g. Scholarship Fund"
              onChange={(donationCategories) => setConfig({ ...config, donationCategories })}
            />
            <TagListEditor
              label="Supported Payment Methods"
              values={config.paymentMethods}
              placeholder="e.g. UPI"
              onChange={(paymentMethods) => setConfig({ ...config, paymentMethods })}
            />
          </CardContent>
        </Card>

        <Card className="rounded-2xl">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-bold">Mentorship Program</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <TagListEditor
              label="Mentorship Domains / Expertise"
              values={config.mentorshipDomains}
              placeholder="e.g. Career Guidance"
              onChange={(mentorshipDomains) => setConfig({ ...config, mentorshipDomains })}
            />
            <TagListEditor
              label="Session Types"
              values={config.sessionTypes}
              placeholder="e.g. 1-on-1 Video"
              onChange={(sessionTypes) => setConfig({ ...config, sessionTypes })}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
