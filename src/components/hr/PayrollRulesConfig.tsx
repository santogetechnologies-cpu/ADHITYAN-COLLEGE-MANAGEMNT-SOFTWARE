import { useCallback, useEffect, useState } from 'react';
import { Calendar, ChevronDown, ChevronUp, Copy, Plus, RefreshCw, Save, Settings2, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { validatePayrollRulesInput } from '@/lib/payrollValidation';
import {
  countMonthWorkingDays,
  DEFAULT_PAYROLL_RULE_VERSION,
  hrPayrollRulesService,
  resolveEffectivePayrollRule,
  type HolidayEntry,
  type PayrollRuleVersion,
  type WorkingDaysBasis,
} from '@/services/hrPayrollRulesService';
import { payrollService } from '@/services/payrollService';
import { toast } from 'sonner';

export function PayrollRulesConfig() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [versions, setVersions] = useState<PayrollRuleVersion[]>([]);
  const [draft, setDraft] = useState<PayrollRuleVersion>({ ...DEFAULT_PAYROLL_RULE_VERSION });
  const [paidTypesText, setPaidTypesText] = useState(DEFAULT_PAYROLL_RULE_VERSION.paidLeaveTypes.join(', '));
  const [unpaidTypesText, setUnpaidTypesText] = useState(DEFAULT_PAYROLL_RULE_VERSION.unpaidLeaveTypes.join(', '));
  const [newHolidayDate, setNewHolidayDate] = useState('');
  const [newHolidayName, setNewHolidayName] = useState('');
  const [expanded, setExpanded] = useState(false);

  const todayIso = new Date().toISOString().slice(0, 10);

  const loadRules = useCallback(async () => {
    try {
      setLoading(true);
      const pSettings = await payrollService.settings().catch(() => null);
      const list = await hrPayrollRulesService.getRuleVersions(pSettings);
      setVersions(list);
      const active = resolveEffectivePayrollRule(list, todayIso);
      setDraft(active);
      setPaidTypesText(active.paidLeaveTypes.join(', '));
      setUnpaidTypesText(active.unpaidLeaveTypes.join(', '));
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load payroll rules');
    } finally {
      setLoading(false);
    }
  }, [todayIso]);

  useEffect(() => {
    void loadRules();
  }, [loadRules]);

  const activeToday = resolveEffectivePayrollRule(versions, todayIso);

  const selectForEdit = (v: PayrollRuleVersion) => {
    setDraft({ ...v, holidays: [...(v.holidays || [])] });
    setPaidTypesText((v.paidLeaveTypes || []).join(', '));
    setUnpaidTypesText((v.unpaidLeaveTypes || []).join(', '));
  };

  const handleNewVersionFrom = (base: PayrollRuleVersion) => {
    const nextMonth = new Date();
    nextMonth.setMonth(nextMonth.getMonth() + 1, 1);
    const nextIso = nextMonth.toISOString().slice(0, 10);
    setDraft({
      ...base,
      id: `rule-${Date.now()}`,
      name: `${base.name} (Updated)`,
      effectiveFrom: nextIso,
      holidays: [...(base.holidays || [])],
    });
    setPaidTypesText((base.paidLeaveTypes || []).join(', '));
    setUnpaidTypesText((base.unpaidLeaveTypes || []).join(', '));
    toast.info(`Drafting new rule version effective ${nextIso}. Adjust values and click Save Rule Version.`);
  };

  const handleAddHoliday = () => {
    if (!newHolidayDate || !newHolidayName.trim()) {
      toast.error('Enter both holiday date and holiday name.');
      return;
    }
    const existing = draft.holidays || [];
    if (existing.some((h) => h.date === newHolidayDate)) {
      toast.error(`Holiday already configured for ${newHolidayDate}.`);
      return;
    }
    const next: HolidayEntry[] = [...existing, { date: newHolidayDate, name: newHolidayName.trim() }].sort((a, b) =>
      a.date.localeCompare(b.date)
    );
    setDraft((prev) => ({ ...prev, holidays: next }));
    setNewHolidayDate('');
    setNewHolidayName('');
  };

  const handleSave = async () => {
    const err = validatePayrollRulesInput({
      epf: draft.epfRatePct,
      epfCeiling: draft.epfWageCeiling,
      esi: draft.esiRatePct,
      esiLimit: draft.esiGrossLimit,
      pt: draft.professionalTaxMonthly,
    });
    if (err) {
      toast.error(err);
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.effectiveFrom)) {
      toast.error('Effective date must be in YYYY-MM-DD format.');
      return;
    }

    try {
      setSaving(true);
      const paidLeaveTypes = paidTypesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const unpaidLeaveTypes = unpaidTypesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const savedList = await hrPayrollRulesService.saveRuleVersion({
        ...draft,
        paidLeaveTypes: paidLeaveTypes.length ? paidLeaveTypes : [...DEFAULT_PAYROLL_RULE_VERSION.paidLeaveTypes],
        unpaidLeaveTypes: unpaidLeaveTypes.length ? unpaidLeaveTypes : [...DEFAULT_PAYROLL_RULE_VERSION.unpaidLeaveTypes],
      });
      setVersions(savedList);
      toast.success(`Saved "${draft.name}" effective from ${draft.effectiveFrom}.`);
    } catch (e: any) {
      toast.error(e?.message || 'Failed to save payroll rule version.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const next = await hrPayrollRulesService.deleteRuleVersion(id);
      setVersions(next);
      if (draft.id === id && next[0]) selectForEdit(next[0]);
      toast.success('Rule version deleted.');
    } catch (e: any) {
      toast.error(e?.message || 'Cannot delete rule version.');
    }
  };

  if (loading) {
    return (
      <div className="p-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
        <RefreshCw className="w-4 h-4 animate-spin" /> Loading Payroll Rules &amp; Configuration...
      </div>
    );
  }

  return (
    <Card className="bg-white border-slate-200/80 shadow-2xs">
      <CardHeader className="pb-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Settings2 className="w-4 h-4 text-[#1D61E7]" />
            Salary &amp; Payroll Rules Configuration
            <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 text-[10px]">
              Active: {activeToday.name} (From {activeToday.effectiveFrom})
            </Badge>
          </CardTitle>
          <CardDescription className="text-xs text-slate-500">
            Configure statutory rates, allowances, deductions, full/half-day leave, permission, late arrival, overtime, holidays &amp; effective dates.
          </CardDescription>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => { handleNewVersionFrom(activeToday); setExpanded(true); }}>
            <Plus className="w-3.5 h-3.5 mr-1" /> New Effective Rule
          </Button>
          <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => setExpanded((prev) => !prev)}>
            {expanded ? <ChevronUp className="w-3.5 h-3.5 mr-1" /> : <ChevronDown className="w-3.5 h-3.5 mr-1" />}
            {expanded ? 'Hide Rules' : 'Configure Rules'}
          </Button>
        </div>
      </CardHeader>

      {!expanded ? (
        <CardContent className="py-3 text-xs text-slate-600 flex flex-wrap gap-x-6 gap-y-1">
          <span><strong>Basis:</strong> {activeToday.workingDaysBasis} ({countMonthWorkingDays(todayIso.slice(0, 7), activeToday.weeklyOffDays, activeToday.holidays)} working days this mo)</span>
          <span><strong>EPF / ESI / PT:</strong> {activeToday.epfRatePct}% / {activeToday.esiRatePct}% / ₹{activeToday.professionalTaxMonthly}</span>
          <span><strong>Leave Ded:</strong> Full {activeToday.fullDayDeductionPct}% · Half {activeToday.halfDayDeductionPct}%</span>
          <span><strong>Permission:</strong> {activeToday.permissionFreeHours}h free · {activeToday.permissionHourlyDeductionPct}%/hr</span>
          <span><strong>Late / OT:</strong> {activeToday.lateGraceCount} free ({activeToday.lateDeductionPctPerOccurrence}%/late) · OT {activeToday.overtimeHourlyMultiplier}x</span>
          <span><strong>Holidays:</strong> {(activeToday.holidays || []).length} configured</span>
        </CardContent>
      ) : (
        <CardContent className="pt-4 space-y-5">
          {/* Versions strip */}
          <div className="overflow-x-auto border rounded-lg">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b text-slate-500 uppercase text-[10px] font-bold">
                <tr>
                  <th className="p-2.5">Rule Name</th>
                  <th className="p-2.5">Effective From</th>
                  <th className="p-2.5">Status</th>
                  <th className="p-2.5">Summary</th>
                  <th className="p-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {versions.map((v) => {
                  const isActive = v.id === activeToday.id;
                  const isFuture = v.effectiveFrom > todayIso;
                  return (
                    <tr key={v.id} className={draft.id === v.id ? 'bg-blue-50/50' : 'hover:bg-slate-50/60'}>
                      <td className="p-2.5 font-semibold text-slate-900">{v.name}</td>
                      <td className="p-2.5 font-mono text-slate-700">{v.effectiveFrom}</td>
                      <td className="p-2.5">
                        <Badge
                          className={`text-[10px] ${
                            isActive
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                              : isFuture
                              ? 'bg-indigo-100 text-indigo-800 border-indigo-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {isActive ? 'Active Today' : isFuture ? 'Scheduled Future' : 'Historical'}
                        </Badge>
                      </td>
                      <td className="p-2.5 text-[11px] text-slate-600 font-mono">
                        EPF {v.epfRatePct}% · Full {v.fullDayDeductionPct}% · Half {v.halfDayDeductionPct}% · OT {v.overtimeHourlyMultiplier}x
                      </td>
                      <td className="p-2.5 text-right space-x-1 whitespace-nowrap">
                        <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => selectForEdit(v)}>Edit</Button>
                        <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => handleNewVersionFrom(v)}>
                          <Copy className="w-3 h-3 mr-1" /> Clone
                        </Button>
                        {versions.length > 1 && (
                          <Button size="sm" variant="ghost" className="h-7 text-[11px] text-rose-600" onClick={() => void handleDelete(v.id)}>
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Rule Editor */}
          <div className="space-y-4 text-xs border rounded-xl p-4 bg-slate-50/40">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900">Editing: {draft.name}</h4>
                <p className="text-[11px] text-slate-500">Applies to attendance, approved leaves &amp; monthly payroll from {draft.effectiveFrom} onwards.</p>
              </div>
              <Button size="sm" disabled={saving} onClick={() => void handleSave()} className="h-8 text-xs bg-[#1D61E7] text-white">
                <Save className="w-3.5 h-3.5 mr-1.5" /> {saving ? 'Saving...' : 'Save Rule Version'}
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Rule Set Name</Label>
                <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className="h-8 text-xs bg-white" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Effective From Date</Label>
                <Input type="date" value={draft.effectiveFrom} onChange={(e) => setDraft({ ...draft, effectiveFrom: e.target.value })} className="h-8 text-xs font-mono bg-white" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Monthly Working Days Basis</Label>
                <select
                  value={draft.workingDaysBasis}
                  onChange={(e) => setDraft({ ...draft, workingDaysBasis: e.target.value as WorkingDaysBasis })}
                  className="w-full h-8 px-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="calendar">Actual Calendar Days (28–31)</option>
                  <option value="fixed_30">Fixed 30 Days / Month</option>
                  <option value="fixed_26">Fixed 26 Working Days / Month</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 pt-2 border-t">
              <div className="space-y-1">
                <Label className="text-[11px]">EPF (%)</Label>
                <Input type="number" step="0.1" value={draft.epfRatePct} onChange={(e) => setDraft({ ...draft, epfRatePct: Number(e.target.value || 0) })} className="h-8 text-xs font-mono bg-white" />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">EPF Ceiling (₹)</Label>
                <Input type="number" value={draft.epfWageCeiling ?? ''} placeholder="No ceiling" onChange={(e) => setDraft({ ...draft, epfWageCeiling: e.target.value === '' ? null : Number(e.target.value) })} className="h-8 text-xs font-mono bg-white" />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">ESI (%)</Label>
                <Input type="number" step="0.05" value={draft.esiRatePct} onChange={(e) => setDraft({ ...draft, esiRatePct: Number(e.target.value || 0) })} className="h-8 text-xs font-mono bg-white" />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">ESI Limit (₹)</Label>
                <Input type="number" value={draft.esiGrossLimit ?? ''} placeholder="No limit" onChange={(e) => setDraft({ ...draft, esiGrossLimit: e.target.value === '' ? null : Number(e.target.value) })} className="h-8 text-xs font-mono bg-white" />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Prof. Tax (₹/mo)</Label>
                <Input type="number" value={draft.professionalTaxMonthly} onChange={(e) => setDraft({ ...draft, professionalTaxMonthly: Number(e.target.value || 0) })} className="h-8 text-xs font-mono bg-white" />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Global Allowance (₹)</Label>
                <Input type="number" min={0} value={draft.globalAllowanceMonthly} onChange={(e) => setDraft({ ...draft, globalAllowanceMonthly: Number(e.target.value || 0) })} className="h-8 text-xs font-mono bg-white" />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Global Deduction (₹)</Label>
                <Input type="number" min={0} value={draft.globalDeductionMonthly} onChange={(e) => setDraft({ ...draft, globalDeductionMonthly: Number(e.target.value || 0) })} className="h-8 text-xs font-mono bg-white" />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 pt-2 border-t">
              <div className="space-y-1">
                <Label className="text-[11px]">Full-Day Ded. (%)</Label>
                <Input type="number" min={0} max={200} value={draft.fullDayDeductionPct} onChange={(e) => setDraft({ ...draft, fullDayDeductionPct: Number(e.target.value || 0) })} className="h-8 text-xs font-mono bg-white" />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Half-Day Ded. (%)</Label>
                <Input type="number" min={0} max={100} value={draft.halfDayDeductionPct} onChange={(e) => setDraft({ ...draft, halfDayDeductionPct: Number(e.target.value || 0) })} className="h-8 text-xs font-mono bg-white" />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Free Perm. Hrs/mo</Label>
                <Input type="number" min={0} step={0.5} value={draft.permissionFreeHours} onChange={(e) => setDraft({ ...draft, permissionFreeHours: Number(e.target.value || 0) })} className="h-8 text-xs font-mono bg-white" />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Excess Perm. (%/hr)</Label>
                <Input type="number" min={0} step={0.5} value={draft.permissionHourlyDeductionPct} onChange={(e) => setDraft({ ...draft, permissionHourlyDeductionPct: Number(e.target.value || 0) })} className="h-8 text-xs font-mono bg-white" />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Free Late Grace/mo</Label>
                <Input type="number" min={0} value={draft.lateGraceCount} onChange={(e) => setDraft({ ...draft, lateGraceCount: Number(e.target.value || 0) })} className="h-8 text-xs font-mono bg-white" />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Late Ded. (%/late)</Label>
                <Input type="number" min={0} max={100} step={1} value={draft.lateDeductionPctPerOccurrence} onChange={(e) => setDraft({ ...draft, lateDeductionPctPerOccurrence: Number(e.target.value || 0) })} className="h-8 text-xs font-mono bg-white" />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Overtime Mult. (x hr)</Label>
                <Input type="number" min={0} step={0.25} value={draft.overtimeHourlyMultiplier} onChange={(e) => setDraft({ ...draft, overtimeHourlyMultiplier: Number(e.target.value || 0) })} className="h-8 text-xs font-mono bg-white" />
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t">
              <div className="space-y-2">
                <div className="space-y-1">
                  <Label className="text-[11px]">Paid Leave Types (no deduction)</Label>
                  <Input value={paidTypesText} onChange={(e) => setPaidTypesText(e.target.value)} className="h-8 text-xs bg-white" />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px]">Unpaid / LOP Leave Types (full-day deduction)</Label>
                  <Input value={unpaidTypesText} onChange={(e) => setUnpaidTypesText(e.target.value)} className="h-8 text-xs bg-white" />
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-[11px] flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[#1D61E7]" /> Paid Institutional Holidays (excluded from LOP)
                </Label>
                <div className="flex gap-2">
                  <Input type="date" value={newHolidayDate} onChange={(e) => setNewHolidayDate(e.target.value)} className="h-8 w-36 text-xs bg-white" />
                  <Input placeholder="Holiday name" value={newHolidayName} onChange={(e) => setNewHolidayName(e.target.value)} className="h-8 text-xs bg-white" />
                  <Button type="button" size="sm" variant="outline" className="h-8 text-xs shrink-0" onClick={handleAddHoliday}>Add</Button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(draft.holidays || []).map((h) => (
                    <Badge key={h.date} variant="outline" className="text-[11px] bg-white gap-1.5 py-1">
                      <span className="font-mono">{h.date}</span> · {h.name}
                      <button type="button" className="text-rose-600 font-bold ml-1" onClick={() => setDraft((prev) => ({ ...prev, holidays: (prev.holidays || []).filter((x) => x.date !== h.date) }))}>×</button>
                    </Badge>
                  ))}
                </div>
                <div className="pt-2">
                  <Label className="text-[11px] block mb-1">Weekly Off Days (excluded from LOP)</Label>
                  <div className="flex flex-wrap gap-1">
                    {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((dayLabel, idx) => {
                      const active = (draft.weeklyOffDays || [0]).includes(idx);
                      return (
                        <button
                          key={dayLabel}
                          type="button"
                          onClick={() =>
                            setDraft((prev) => {
                              const cur = new Set(prev.weeklyOffDays || [0]);
                              if (cur.has(idx)) cur.delete(idx);
                              else cur.add(idx);
                              return { ...prev, weeklyOffDays: Array.from(cur).sort() };
                            })
                          }
                          className={`px-2 py-1 rounded border text-[11px] font-semibold ${
                            active ? 'bg-indigo-100 text-indigo-800 border-indigo-300' : 'bg-white text-slate-600 border-slate-200'
                          }`}
                        >
                          {dayLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </CardContent>
      )}
    </Card>
  );
}
