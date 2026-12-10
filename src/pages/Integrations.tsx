import { useCallback, useEffect, useState } from 'react';
import { Navigation } from '@/components/Navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import { askConfirm } from '@/lib/dialogs';
import { Plug, Loader2, CheckCircle2, XCircle, ExternalLink, Copy, Eye, EyeOff } from 'lucide-react';
import { integrationsService, Catalog, IntegrationItem, ProviderDef } from '@/services/integrationsService';

const ORDER = ['payments', 'email', 'sms', 'whatsapp'];

function Panel({ kind, catalog, item, onChanged }: { kind: string; catalog: Catalog[string]; item?: IntegrationItem; onChanged: () => void }) {
  const { toast } = useToast();
  const [provider, setProvider] = useState(item?.provider ?? catalog.providers[0].id);
  const def: ProviderDef = catalog.providers.find(p => p.id === provider) ?? catalog.providers[0];
  const same = item?.provider === provider;
  const [pub, setPub] = useState<Record<string, string>>(same ? item?.public_config ?? {} : {});
  const [sec, setSec] = useState<Record<string, string>>({});
  const [visibleSecrets, setVisibleSecrets] = useState<Record<string, boolean>>({});
  const [enabled, setEnabled] = useState(item?.enabled ?? false);
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    const initialPub = item?.provider === provider ? { ...(item?.public_config ?? {}) } : {};
    if (kind === 'payments' && provider === 'razorpay' && !initialPub.mode) {
      initialPub.mode = initialPub.key_id?.startsWith('rzp_live_') ? 'live' : 'test';
    }
    setPub(initialPub);
    setSec({});
    setVisibleSecrets({});
  }, [provider, item, kind]);
  useEffect(() => { setEnabled(item?.enabled ?? false); }, [item]);

  const run = async (name: string, fn: () => Promise<any>, ok: (r: any) => string) => {
    setBusy(name);
    try { const r = await fn(); toast({ title: ok(r), variant: r?.success === false ? 'destructive' : undefined, description: r?.message }); onChanged(); }
    catch (e: any) { toast({ title: 'Could not complete that', description: e.message, variant: 'destructive' }); }
    finally { setBusy(null); }
  };
  const needsTo = kind === 'sms';
  const saved = (k: string) => same && item?.secret_keys?.includes(k);

  const handleSave = () => {
    if (kind === 'payments' && provider === 'razorpay') {
      const mode = pub.mode || 'test';
      const keyId = (pub.key_id || '').trim();
      if (keyId) {
        if (mode === 'test' && !keyId.startsWith('rzp_test_')) {
          toast({ title: 'Invalid Test Mode Key ID', description: 'Test Mode requires a Key ID starting with rzp_test_.', variant: 'destructive' });
          return;
        }
        if (mode === 'live' && !keyId.startsWith('rzp_live_')) {
          toast({ title: 'Invalid Live Mode Key ID', description: 'Live Mode requires a Key ID starting with rzp_live_.', variant: 'destructive' });
          return;
        }
      }
    }
    if (enabled) {
      for (const f of def.publicFields) {
        if (f.required && !(pub[f.key] || '').trim()) {
          toast({ title: 'Missing Required Field', description: `${f.label} is required before enabling ${def.label}.`, variant: 'destructive' });
          return;
        }
      }
      for (const f of def.secretFields) {
        if (f.required && !(sec[f.key] || '').trim() && !saved(f.key)) {
          toast({ title: 'Missing Required Secret', description: `${f.label} is required before enabling ${def.label}.`, variant: 'destructive' });
          return;
        }
      }
    }
    void run('save', () => integrationsService.save(kind, provider, enabled, pub, sec), () => item ? 'Configuration Updated' : 'Configuration Saved');
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div><CardTitle className="text-base">{catalog.label}</CardTitle><CardDescription>{catalog.help}</CardDescription></div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
            {item?.last_test_at && (
              <Badge variant="outline" className={item.last_test_ok ? 'text-emerald-700 border-emerald-300 bg-emerald-50' : 'text-rose-700 border-rose-300 bg-rose-50'}>
                {item.last_test_ok ? 'Connected' : 'Connection Failed'}
              </Badge>
            )}
            {item ? (
              <Badge variant="outline" className={item.enabled ? 'text-emerald-700 border-emerald-300' : 'text-amber-700 border-amber-300'}>
                {item.enabled ? 'Enabled' : 'Saved (Disabled)'}
              </Badge>
            ) : (
              <Badge variant="outline" className="text-slate-500">Not Configured</Badge>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {catalog.providers.length > 1 && (
          <div><Label htmlFor={`${kind}-provider`}>Provider</Label>
            <select id={`${kind}-provider`} className="w-full border rounded-md h-10 px-3 text-sm bg-white" value={provider} onChange={e => setProvider(e.target.value)}>
              {catalog.providers.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}</select></div>)}
        {def.docs && <a className="text-xs text-blue-700 inline-flex items-center gap-1" href={def.docs} target="_blank" rel="noreferrer noopener">Where do I find these? <ExternalLink className="w-3 h-3" /></a>}
        <div className="grid gap-3 sm:grid-cols-2">
          {def.publicFields.map(f => (
            <div key={f.key}><Label htmlFor={`${kind}-${f.key}`}>{f.label}{f.required ? ' *' : ''}</Label>
              {f.type === 'select' && f.options ? (
                <select
                  id={`${kind}-${f.key}`}
                  className="w-full border rounded-md h-10 px-3 text-sm bg-white mt-1"
                  value={pub[f.key] ?? f.options[0]?.value ?? ''}
                  onChange={e => setPub({ ...pub, [f.key]: e.target.value })}
                >
                  {f.options.map(opt => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              ) : (
                <Input id={`${kind}-${f.key}`} type={f.type === 'email' ? 'email' : 'text'} value={pub[f.key] ?? ''} onChange={e => setPub({ ...pub, [f.key]: e.target.value })} autoComplete="off" className="mt-1" />
              )}
              {f.help && <p className="text-xs text-muted-foreground mt-1">{f.help}</p>}</div>))}
          {def.secretFields.map(f => {
            const isVisible = !!visibleSecrets[f.key];
            return (
              <div key={f.key}><Label htmlFor={`${kind}-${f.key}`}>{f.label}{f.required ? ' *' : ''}</Label>
                <div className="relative mt-1">
                  <Input
                    id={`${kind}-${f.key}`}
                    type={isVisible ? 'text' : 'password'}
                    value={sec[f.key] ?? ''}
                    onChange={e => setSec({ ...sec, [f.key]: e.target.value })}
                    autoComplete="new-password"
                    className="pr-10"
                    placeholder={saved(f.key) ? '•••••••• saved — leave blank to keep' : ''}
                  />
                  <button
                    type="button"
                    onClick={() => setVisibleSecrets(prev => ({ ...prev, [f.key]: !prev[f.key] }))}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    aria-label={isVisible ? `Hide ${f.label}` : `Show ${f.label}`}
                  >
                    {isVisible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {f.help && <p className="text-xs text-muted-foreground mt-1">{f.help}</p>}</div>
            );
          })}
        </div>
        {kind === 'payments' && (
          <div className="rounded-md border bg-slate-50 p-3 text-xs space-y-1">
            <div className="font-semibold">Webhook (recommended)</div>
            <div>In the Razorpay dashboard add this URL and subscribe to <b>payment.captured</b>, <b>order.paid</b> and <b>payment.failed</b>, using the same webhook secret as above:</div>
            <div className="flex items-center gap-2"><code className="break-all">{integrationsService.webhookUrl()}</code>
              <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Copy webhook URL" onClick={() => { void navigator.clipboard?.writeText(integrationsService.webhookUrl()); toast({ title: 'Copied' }); }}><Copy className="w-3.5 h-3.5" /></Button></div>
            <div>Also switch on <b>Accept online payments</b> under Finance → Payment settings.</div>
          </div>)}
        <label className="flex items-center justify-between gap-4 text-sm border-t pt-3"><span><b>Use this provider</b><br /><span className="text-xs text-muted-foreground">Switch off to pause without losing the saved keys.</span></span><Switch checked={enabled} onCheckedChange={setEnabled} /></label>
        <div className="flex flex-wrap items-end gap-2">
          <Button disabled={busy !== null} onClick={handleSave}>
            {busy === 'save' ? 'Saving…' : item ? 'Update Configuration' : 'Save Configuration'}
          </Button>
          {item && <>
            {kind === 'sms' ? <Input className="w-48" placeholder="Phone for the test, +91…" value={to} onChange={e => setTo(e.target.value)} aria-label="Test phone number" />
              : kind === 'whatsapp' ? <Input className="w-56" placeholder="Optional test phone, +91…" value={to} onChange={e => setTo(e.target.value)} aria-label="Optional test WhatsApp phone" />
              : kind === 'email' ? <Input className="w-56" placeholder="Send test to (default: you)" value={to} onChange={e => setTo(e.target.value)} aria-label="Test e-mail" /> : null}
            <Button variant="outline" disabled={busy !== null || (needsTo && !to.trim())} onClick={() => run('test', () => integrationsService.test(kind, to.trim() || undefined), r => r.success ? 'Connection Verified' : 'Connection Test Failed')}>
              {busy === 'test' ? 'Testing…' : kind === 'payments' || kind === 'whatsapp' ? 'Test Connection' : 'Send Test'}
            </Button>
            <Button variant="ghost" className="text-rose-700" disabled={busy !== null} onClick={async () => { if (await askConfirm(`Remove the saved ${catalog.label.toLowerCase()} settings and keys?`, { title: 'Remove settings', confirmLabel: 'Remove', destructive: true })) void run('clear', () => integrationsService.clear(kind), () => 'Removed'); }}>Remove</Button></>}
        </div>
        {item?.last_test_at && <div className={`text-xs flex items-center gap-1 ${item.last_test_ok ? 'text-emerald-700' : 'text-rose-700'}`}>{item.last_test_ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}Last test {new Date(item.last_test_at).toLocaleString()}: {item.last_test_message}</div>}
      </CardContent>
    </Card>
  );
}

export default function Integrations() {
  const [data, setData] = useState<{ catalog: Catalog; items: IntegrationItem[]; encryption_ready: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => { try { setData(await integrationsService.catalog()); setError(null); } catch (e: any) { setError(e.message); } }, []);
  useEffect(() => { void load(); }, [load]);

  return (
    <div className="min-h-screen bg-slate-50">
      <Navigation />
      <main className="w-full px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        <div><h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2"><Plug className="w-6 h-6" /> Gateway &amp; Integrations</h1>
          <p className="text-sm text-slate-500">Connect payments, e-mail, SMS and WhatsApp. Keys are encrypted on the server and are never shown again after saving.</p></div>
        {error ? <div className="text-sm text-red-600">{error} <Button variant="link" onClick={load}>Retry</Button></div>
          : !data ? <div className="py-10 flex justify-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin" /></div> : <>
          {!data.encryption_ready && <div className="rounded-md border border-amber-300 bg-amber-50 text-amber-900 text-sm p-3">One-time server setup needed before you can save keys: set the <code>INTEGRATION_ENC_KEY</code> secret (24 or more random characters) on the Supabase project, e.g. <code>supabase secrets set INTEGRATION_ENC_KEY=…</code>. It is only used to encrypt the keys you enter here.</div>}
          {!data.catalog ? (
            <div className="rounded-md border bg-white p-4 text-sm text-slate-600">
              Integration catalog is not available yet. Please verify server RPC configuration.
            </div>
          ) : (
            ORDER.filter(k => data.catalog?.[k]).map(k => (
              <Panel
                key={k}
                kind={k}
                catalog={data.catalog[k]}
                item={(Array.isArray(data.items) ? data.items : []).find(i => i.kind === k)}
                onChanged={load}
              />
            ))
          )}
        </>}
      </main>
    </div>
  );
}
