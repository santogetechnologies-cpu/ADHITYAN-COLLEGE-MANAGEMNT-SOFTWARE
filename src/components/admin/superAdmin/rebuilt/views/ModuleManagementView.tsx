import React, { useState } from 'react';
import { ModuleDefinition, FeatureDefinition, MasterSystemConfigState } from '@/types/superAdmin.types';
import { 
  Boxes, 
  Check, 
  X, 
  AlertTriangle, 
  ShieldAlert, 
  Layers, 
  Users, 
  FileText, 
  Lock, 
  Unlock,
  Search,
  ExternalLink
} from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { askConfirm } from '@/lib/dialogs';
import { MANDATORY_CORE_MODULE_IDS } from '@/services/superAdminService';
import { toast } from 'sonner';

interface ModuleManagementViewProps {
  masterConfig: MasterSystemConfigState;
  actorEmail?: string;
  onUpdateModules: (modules: ModuleDefinition[]) => void;
  onUpdateFeatures: (features: FeatureDefinition[]) => void;
}

export function ModuleManagementView({
  masterConfig,
  actorEmail,
  onUpdateModules,
  onUpdateFeatures
}: ModuleManagementViewProps) {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  const modules = masterConfig.modules || [];

  const categories = ['all', 'Core ERP', 'Academic', 'Finance', 'Operations', 'Compliance', 'Portals'];

  const filteredModules = modules.filter(m => {
    const matchesSearch = 
      m.name.toLowerCase().includes(search.toLowerCase()) ||
      m.description.toLowerCase().includes(search.toLowerCase()) ||
      m.id.toLowerCase().includes(search.toLowerCase());
    const matchesCategory = selectedCategory === 'all' || m.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  const toggleModuleStatus = async (moduleId: string, newStatus: 'active' | 'disabled') => {
    const mod = modules.find(m => m.id === moduleId);
    if (!mod) return;

    const isCore = (MANDATORY_CORE_MODULE_IDS as readonly string[]).includes(moduleId);
    if (isCore && newStatus === 'disabled') {
      toast.error(`"${mod.name}" is a mandatory core module and cannot be disabled without breaking system integrity.`);
      return;
    }

    let cascadeDisableIds: string[] = [];
    if (newStatus === 'disabled') {
      const dependentModules = modules.filter(m =>
        m.enabled && m.dependencies && m.dependencies.includes(moduleId)
      );
      cascadeDisableIds = dependentModules.map(d => d.id);
      const depNote = dependentModules.length > 0
        ? ` Dependent modules (${dependentModules.map(d => d.name).join(', ')}) will also be disabled to preserve dependency integrity.`
        : '';
      const ok = await askConfirm(
        `Turning OFF "${mod.name}" denies all routes, UI panels, and Supabase RLS API access for ${mod.assignedRoles?.length || 0} assigned role(s) once published.${depNote}`,
        { title: `Disable ${mod.name}?`, confirmLabel: 'Disable Module', destructive: true }
      );
      if (!ok) return;
    }

    // If enabling a module, automatically ensure its required dependencies are also enabled
    const enableDeps = newStatus === 'active' ? (mod.dependencies || []) : [];

    const nowIso = new Date().toISOString();
    const updated = modules.map(m => {
      if (m.id === moduleId) {
        return { ...m, enabled: newStatus === 'active', lastModifiedAt: nowIso, lastModifiedBy: actorEmail || 'admin' } as any;
      }
      if (cascadeDisableIds.includes(m.id)) {
        return { ...m, enabled: false, lastModifiedAt: nowIso, lastModifiedBy: actorEmail || 'admin' } as any;
      }
      if (enableDeps.includes(m.id) && !m.enabled) {
        return { ...m, enabled: true, lastModifiedAt: nowIso, lastModifiedBy: actorEmail || 'admin' } as any;
      }
      return m;
    });
    onUpdateModules(updated);
    toast.success(
      cascadeDisableIds.length > 0
        ? `Disabled "${mod.name}" and ${cascadeDisableIds.length} dependent module(s). Click "Publish Changes" to apply.`
        : `Module "${mod.name}" set to ${newStatus === 'active' ? 'ON (Access Enabled)' : 'OFF (Access Denied)'}`
    );
  };

  return (
    <div className="space-y-6">
      
      {/* 1. Header & Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center">
              <Boxes className="w-5 h-5 mr-2 text-indigo-600" />
              Institutional Module Control & Dependency Engine
            </h2>
            <p className="text-xs text-slate-500">
              Enable or disable entire functional systems across the ERP. When disabled, underlying routes, UI panels, and backend operations are blocked.
            </p>
          </div>

          <div className="flex items-center space-x-3">
            <div className="relative w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input
                placeholder="Search modules..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="pl-8 h-8 text-xs bg-slate-50 border-slate-200"
              />
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const allActive = modules.map(m => ({ ...m, enabled: true }));
                onUpdateModules(allActive);
                toast.success('All institutional modules enabled (click Publish Live to enforce)');
              }}
              className="text-xs h-8"
            >
              Enable All
            </Button>
          </div>
        </div>

        {/* Category Filter Pills */}
        <div className="flex items-center space-x-2 mt-4 pt-3 border-t border-slate-100 overflow-x-auto text-xs">
          <span className="text-slate-400 text-[11px] font-semibold uppercase">Category:</span>
          {categories.map(cat => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                selectedCategory === cat 
                  ? 'bg-indigo-600 text-white' 
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {cat === 'all' ? `All Modules (${modules.length})` : cat}
            </button>
          ))}
        </div>
      </div>

      {/* 2. Modules Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredModules.map((mod) => {
          const isEnabled = mod.enabled;
          const isCore = (MANDATORY_CORE_MODULE_IDS as readonly string[]).includes(mod.id);
          const requiredBy = modules.filter(m => (m.dependencies || []).includes(mod.id));
          return (
            <div
              key={mod.id}
              className={`rounded-xl border p-5 transition-all bg-white flex flex-col justify-between ${
                isEnabled 
                  ? 'border-slate-200 shadow-2xs hover:border-slate-300' 
                  : 'border-slate-200 bg-slate-50/60 opacity-80'
              }`}
            >
              <div>
                <div className="flex items-start justify-between mb-2">
                  <div className="flex items-center space-x-2">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                      isEnabled ? 'bg-indigo-50 text-indigo-700' : 'bg-slate-200 text-slate-500'
                    }`}>
                      <Layers className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h3 className="font-bold text-xs text-slate-900">{mod.name}</h3>
                        {isCore && (
                          <Badge className="bg-indigo-50 text-indigo-700 border-indigo-200 text-[9px] px-1.5 py-0">
                            <Lock className="w-2.5 h-2.5 mr-0.5" /> Core Locked
                          </Badge>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-400 font-mono">{mod.id}</span>
                    </div>
                  </div>

                  <Switch
                    checked={isEnabled}
                    disabled={isCore}
                    title={isCore ? 'Mandatory core module cannot be disabled' : undefined}
                    onCheckedChange={(checked) => 
                      void toggleModuleStatus(mod.id, checked ? 'active' : 'disabled')
                    }
                  />
                </div>

                <p className="text-xs text-slate-500 line-clamp-2 mt-2 leading-relaxed">
                  {mod.description}
                </p>

                {/* Dependencies & Reverse Dependencies */}
                {((mod.dependencies && mod.dependencies.length > 0) || requiredBy.length > 0) && (
                  <div className="mt-3 pt-2 border-t border-slate-100 space-y-1.5 text-[11px] text-slate-500">
                    {mod.dependencies && mod.dependencies.length > 0 && (
                      <div className="flex items-center flex-wrap gap-1">
                        <span className="font-medium text-slate-600">Requires:</span>
                        {mod.dependencies.map(dep => (
                          <Badge key={dep} variant="outline" className="text-[10px] bg-slate-50 border-slate-200 text-slate-600 px-1.5 py-0">
                            {dep}
                          </Badge>
                        ))}
                      </div>
                    )}
                    {requiredBy.length > 0 && (
                      <div className="flex items-center flex-wrap gap-1">
                        <span className="font-medium text-slate-600">Required by:</span>
                        {requiredBy.map(req => (
                          <Badge key={req.id} variant="outline" className="text-[10px] bg-indigo-50/50 border-indigo-200 text-indigo-700 px-1.5 py-0">
                            {req.name}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Impact & Audit Metadata */}
              <div className="mt-3 rounded-lg bg-slate-50 border border-slate-100 p-2.5 text-[11px] space-y-1">
                <div className="font-medium text-slate-700">
                  {isEnabled
                    ? `ON: Portal UI, routes, and RLS API queries are enabled for ${mod.assignedRoles?.join(', ') || 'assigned roles'}.`
                    : `OFF: Portal routes and Supabase RLS queries are denied for ${mod.assignedRoles?.join(', ') || 'all non-admin roles'}.`}
                </div>
                {(mod as any).lastModifiedAt && (
                  <div className="text-[10px] text-slate-400">
                    Updated {new Date((mod as any).lastModifiedAt).toLocaleString()} by {(mod as any).lastModifiedBy || 'admin'}
                  </div>
                )}
              </div>

              {/* Footer status & access */}
              <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                <Badge className={isEnabled ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-rose-50 text-rose-700 border-rose-200'}>
                  {isEnabled ? 'ON • Access Enabled' : 'OFF • Access Denied'}
                </Badge>

                <span className="text-[11px] text-slate-400">
                  {mod.assignedRoles?.length || 0} Roles
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* 3. Granular Feature Controls (ON/OFF) */}
      {(masterConfig.features || []).length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Granular Feature Controls (ON / OFF)</h3>
              <p className="text-xs text-slate-500">
                Toggle individual ERP capabilities across all portals. Click Publish Live to enforce immediately.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-xs"
                onClick={() => {
                  onUpdateFeatures((masterConfig.features || []).map((f) => ({ ...f, enabled: true })));
                  toast.success('All feature controls turned ON');
                }}
              >
                All ON
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {(masterConfig.features || []).map((feat) => (
              <div
                key={feat.id}
                className={`rounded-lg border p-3.5 flex items-start justify-between gap-3 ${
                  feat.enabled ? 'bg-white border-slate-200' : 'bg-slate-50 border-slate-200 opacity-80'
                }`}
              >
                <div className="space-y-1">
                  <div className="text-xs font-bold text-slate-900">{feat.name}</div>
                  <div className="text-[11px] text-slate-500 leading-snug">{feat.description}</div>
                  <Badge variant="outline" className="text-[10px] font-mono">{feat.moduleId}</Badge>
                </div>
                <Switch
                  checked={feat.enabled}
                  onCheckedChange={(checked) => {
                    const next = (masterConfig.features || []).map((f) =>
                      f.id === feat.id ? { ...f, enabled: checked } : f
                    );
                    onUpdateFeatures(next);
                    toast.success(`Feature "${feat.name}" turned ${checked ? 'ON' : 'OFF'}`);
                  }}
                />
              </div>
            ))}
          </div>
        </div>
      )}

    </div>
  );
}
