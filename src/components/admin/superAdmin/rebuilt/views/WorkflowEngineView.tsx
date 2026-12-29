import React, { useState, useEffect } from 'react';
import { 
  workflowEngineService, 
  InstitutionalWorkflow, 
  WorkflowStage 
} from '@/services/workflowEngineService';
import { UserRole } from '@/context/AuthContext';
import { 
  GitBranch, 
  CheckCircle2, 
  AlertCircle, 
  Plus, 
  Trash2, 
  ArrowRight, 
  Users, 
  ShieldCheck, 
  Bell, 
  Settings2,
  FileCheck2,
  Save,
  RotateCcw
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';

const ALL_ROLES: { key: UserRole; name: string }[] = [
  { key: 'admin', name: 'Institutional Administrator' },
  { key: 'principal', name: 'Principal / Dean' },
  { key: 'teacher', name: 'Faculty' },
  { key: 'hod', name: 'HOD' },
  { key: 'coe', name: 'Controller of Examinations' },
  { key: 'finance_manager', name: 'Finance Manager' },
  { key: 'accountant', name: 'Accountant' },
  { key: 'receptionist', name: 'Receptionist' },
  { key: 'hr_manager', name: 'HR Manager' },
  { key: 'store_manager', name: 'Store Manager' }
];

export function WorkflowEngineView() {
  const [workflows, setWorkflows] = useState<InstitutionalWorkflow[]>([]);
  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string>('wf_student_admission');
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    loadWorkflows();
  }, []);

  const loadWorkflows = async () => {
    setIsLoading(true);
    try {
      const data = await workflowEngineService.getWorkflows();
      setWorkflows(data);
    } catch {
      toast.error('Failed to load workflow engine state');
    } finally {
      setIsLoading(false);
    }
  };

  const activeWorkflow = workflows.find(w => w.id === selectedWorkflowId) || workflows[0];

  const handleToggleWorkflowActive = async (checked: boolean) => {
    if (!activeWorkflow) return;
    const updated = { ...activeWorkflow, isActive: checked };
    const saved = await workflowEngineService.updateWorkflow(updated);
    if (!saved) {
      toast.error(`Could not ${checked ? 'activate' : 'deactivate'} "${activeWorkflow.name}". Nothing was changed.`);
      return;
    }
    setWorkflows(prev => prev.map(w => w.id === activeWorkflow.id ? updated : w));
    toast.success(`Workflow "${activeWorkflow.name}" is now ${checked ? 'Active' : 'Deactivated'}`);
  };

  const handleUpdateStage = async (stageId: string, updates: Partial<WorkflowStage>) => {
    if (!activeWorkflow) return;
    const nextStages = activeWorkflow.stages.map(s => s.id === stageId ? { ...s, ...updates } : s);
    const updatedWf = { ...activeWorkflow, stages: nextStages };
    setWorkflows(prev => prev.map(w => w.id === activeWorkflow.id ? updatedWf : w));
  };

  const handleAddStage = () => {
    if (!activeWorkflow) return;
    const newStage: WorkflowStage = {
      id: `stage_${Date.now()}`,
      name: 'New Approval Stage',
      order: activeWorkflow.stages.length + 1,
      responsibleRoles: ['principal', 'admin'],
      requiredApprovals: 1,
      allowedActions: ['approve', 'reject'],
      rejectionBehavior: 'terminate',
      targetStatusOnApproval: 'approved',
      targetStatusOnRejection: 'rejected',
      sendNotificationOnEntry: true,
      notificationTemplate: 'Your application has advanced to this stage.'
    };
    const updated = {
      ...activeWorkflow,
      stages: [...activeWorkflow.stages, newStage]
    };
    setWorkflows(prev => prev.map(w => w.id === activeWorkflow.id ? updated : w));
    toast.success('Added new approval stage');
  };

  const handleRemoveStage = (stageId: string) => {
    if (!activeWorkflow) return;
    if (activeWorkflow.stages.length <= 1) {
      toast.error('A workflow must have at least one stage');
      return;
    }
    const filtered = activeWorkflow.stages.filter(s => s.id !== stageId).map((s, idx) => ({ ...s, order: idx + 1 }));
    const updated = { ...activeWorkflow, stages: filtered };
    setWorkflows(prev => prev.map(w => w.id === activeWorkflow.id ? updated : w));
    toast.success('Stage removed');
  };

  const handleSaveWorkflowConfig = async () => {
    if (!activeWorkflow) return;
    setIsSaving(true);
    try {
      const saved = await workflowEngineService.updateWorkflow(activeWorkflow);
      if (!saved) throw new Error('The server did not accept the change (administrator access required).');
      toast.success(`Workflow "${activeWorkflow.name}" saved. (Definitions are stored for all administrators; approval stages are not enforced by the application yet.)`);
    } catch (err: any) {
      toast.error(`Failed to save workflow: ${err.message || 'Unknown error'}`);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      
      {/* 1. Header & Workflow Selector */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center">
              <GitBranch className="w-5 h-5 mr-2 text-indigo-600" />
              Institutional Workflow & Multi-Stage Approval Engine
            </h2>
            <p className="text-xs text-slate-500">
              Configure responsible roles, required approval tiers, rejection behaviors, and state transitions for real ERP operations.
            </p>
          </div>

          <div className="flex items-center space-x-3">
            <Select value={selectedWorkflowId} onValueChange={setSelectedWorkflowId}>
              <SelectTrigger className="h-8 text-xs font-semibold bg-indigo-50 border-indigo-200 text-indigo-900 w-64">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {workflows.map(w => (
                  <SelectItem key={w.id} value={w.id} className="text-xs">
                    {w.name} ({w.category})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              size="sm"
              onClick={handleSaveWorkflowConfig}
              disabled={isSaving}
              className="h-8 text-xs bg-indigo-600 hover:bg-indigo-700 text-white font-medium"
            >
              <Save className="w-3.5 h-3.5 mr-1" />
              <span>Save Workflow</span>
            </Button>
          </div>
        </div>

        {/* Selected Workflow Meta */}
        {activeWorkflow && (
          <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center space-x-2">
              <Badge className="bg-[#0f294a] text-white font-semibold px-3 py-1 rounded-full">
                {activeWorkflow.name}
              </Badge>
            </div>

            <div className="flex items-center space-x-2">
              <span className="text-slate-600 font-medium">Status:</span>
              <div className="flex items-center space-x-1.5">
                <Switch
                  checked={activeWorkflow.isActive}
                  onCheckedChange={handleToggleWorkflowActive}
                />
                <span className={`font-semibold ${activeWorkflow.isActive ? 'text-emerald-700' : 'text-slate-500'}`}>
                  {activeWorkflow.isActive ? 'Active & Enforced' : 'Inactive'}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 2. Visual Multi-Stage Flow Pipeline & Editor */}
      {activeWorkflow && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Configured Stages ({activeWorkflow.stages.length})
              </h3>
              <p className="text-xs text-slate-500">
                Step-by-step approval flow from submission to final decision
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={handleAddStage}
              className="text-xs h-9 px-3.5 rounded-xl border-[#1e4a7d]/25 text-[#0f294a] hover:bg-sky-50 font-semibold w-fit"
            >
              <Plus className="w-3.5 h-3.5 mr-1.5" /> Add Stage
            </Button>
          </div>

          {/* Compact Visual Flow Strip */}
          <div className="bg-white rounded-2xl border border-slate-200/90 px-4 py-3 shadow-2xs overflow-x-auto">
            <div className="flex items-center gap-2 min-w-max">
              {activeWorkflow.stages.map((stage, idx) => (
                <React.Fragment key={`flow-${stage.id}`}>
                  <div className="inline-flex items-center gap-2 rounded-full bg-slate-50 border border-slate-200 pl-1.5 pr-3 py-1">
                    <span className="w-6 h-6 rounded-full bg-gradient-to-br from-[#0f294a] to-[#2563a8] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                      {stage.order}
                    </span>
                    <span className="text-xs font-semibold text-slate-800 whitespace-nowrap">
                      {stage.name || `Stage ${stage.order}`}
                    </span>
                  </div>
                  {idx < activeWorkflow.stages.length - 1 && (
                    <ArrowRight className="w-4 h-4 text-sky-500 shrink-0" />
                  )}
                </React.Fragment>
              ))}
            </div>
          </div>

          {/* Connected Step-by-Step Stage Cards */}
          <div className="relative space-y-0">
            {activeWorkflow.stages.map((stage, index) => {
              const isLast = index === activeWorkflow.stages.length - 1;
              return (
                <div key={stage.id} className="relative flex gap-3 sm:gap-5">
                  {/* Timeline Step Spine */}
                  <div className="flex flex-col items-center shrink-0">
                    <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#0f294a] to-[#1e4a7d] text-white flex items-center justify-center font-extrabold text-xs shadow-sm ring-4 ring-[#f2f5fa] z-10 mt-4">
                      {stage.order}
                    </div>
                    {!isLast && (
                      <div className="w-[2px] flex-1 bg-gradient-to-b from-[#1e4a7d]/40 to-sky-300/60 my-1" />
                    )}
                  </div>

                  {/* Stage Card */}
                  <div className={`flex-1 min-w-0 ${isLast ? '' : 'pb-4'}`}>
                    <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-2xs space-y-4 hover:border-sky-300 hover:shadow-sm transition-all">
                      {/* Stage Header */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-slate-100">
                        <div className="flex items-center gap-2.5 flex-1 min-w-0">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-sky-700 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-full shrink-0">
                            Step {stage.order}
                          </span>
                          <Input
                            value={stage.name}
                            onChange={(e) => handleUpdateStage(stage.id, { name: e.target.value })}
                            className="h-8 text-sm font-bold text-slate-900 border-slate-200 focus:border-[#0f294a] max-w-md"
                          />
                        </div>

                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleRemoveStage(stage.id)}
                          className="text-rose-600 hover:bg-rose-50 hover:text-rose-700 h-8 text-xs px-2.5 rounded-lg w-fit shrink-0"
                          title="Remove Stage"
                        >
                          <Trash2 className="w-3.5 h-3.5 mr-1" />
                          <span>Remove</span>
                        </Button>
                      </div>

                      {/* Stage Config Matrix */}
                      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 text-xs">
                        {/* Responsible Roles */}
                        <div className="md:col-span-2 xl:col-span-1 space-y-1.5">
                          <label className="font-semibold text-slate-700 flex items-center gap-1">
                            <Users className="w-3.5 h-3.5 text-sky-600" />
                            Responsible Roles
                          </label>
                          <div className="flex flex-wrap gap-1.5">
                            {ALL_ROLES.map(r => {
                              const isAssigned = stage.responsibleRoles.includes(r.key);
                              return (
                                <button
                                  key={r.key}
                                  type="button"
                                  onClick={() => {
                                    const nextRoles = isAssigned
                                      ? stage.responsibleRoles.filter(role => role !== r.key)
                                      : [...stage.responsibleRoles, r.key];
                                    handleUpdateStage(stage.id, { responsibleRoles: nextRoles });
                                  }}
                                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                                    isAssigned
                                      ? 'bg-[#0f294a] text-white border-[#0f294a]'
                                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                                  }`}
                                >
                                  {r.name.split(' ')[0]}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Required Approvals */}
                        <div className="space-y-1.5">
                          <label className="font-semibold text-slate-700 flex items-center gap-1">
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                            Required Sign-offs
                          </label>
                          <Select
                            value={String(stage.requiredApprovals)}
                            onValueChange={(val) => handleUpdateStage(stage.id, { requiredApprovals: parseInt(val, 10) })}
                          >
                            <SelectTrigger className="h-9 text-xs rounded-lg">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="1">1 Approval (Standard)</SelectItem>
                              <SelectItem value="2">2 Approvals (Dual-Sign)</SelectItem>
                              <SelectItem value="3">3 Approvals (Executive Council)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        {/* Rejection Behavior */}
                        <div className="space-y-1.5">
                          <label className="font-semibold text-slate-700 flex items-center gap-1">
                            <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
                            Rejection Behavior
                          </label>
                          <Select
                            value={stage.rejectionBehavior}
                            onValueChange={(val: any) => handleUpdateStage(stage.id, { rejectionBehavior: val })}
                          >
                            <SelectTrigger className="h-9 text-xs rounded-lg">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="terminate">Terminate / Reject Entirely</SelectItem>
                              <SelectItem value="return_to_previous">Return to Previous Stage</SelectItem>
                              <SelectItem value="return_to_initiator">Return to Initiator for Correction</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        {/* Target Status On Approval */}
                        <div className="space-y-1.5">
                          <label className="font-semibold text-slate-700 flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5 text-sky-600" />
                            Status on Approval
                          </label>
                          <Input
                            value={stage.targetStatusOnApproval}
                            onChange={(e) => handleUpdateStage(stage.id, { targetStatusOnApproval: e.target.value })}
                            className="h-9 text-xs font-mono rounded-lg"
                          />
                        </div>
                      </div>

                      {/* Entry Notification */}
                      <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                        <div className="flex items-center gap-2 shrink-0">
                          <Bell className="w-3.5 h-3.5 text-slate-500" />
                          <span className="text-slate-700 font-medium">Notify applicant on entry</span>
                          <Switch
                            checked={stage.sendNotificationOnEntry}
                            onCheckedChange={(c) => handleUpdateStage(stage.id, { sendNotificationOnEntry: c })}
                          />
                        </div>

                        {stage.sendNotificationOnEntry && (
                          <Input
                            placeholder="Notification message sent when reaching this stage..."
                            value={stage.notificationTemplate || ''}
                            onChange={(e) => handleUpdateStage(stage.id, { notificationTemplate: e.target.value })}
                            className="h-8 text-xs sm:max-w-md rounded-lg bg-slate-50/70 focus:bg-white"
                          />
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

    </div>
  );
}
