import React, { useState, useEffect } from 'react';
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogDescription, 
  DialogFooter 
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { History, RotateCcw, Check, Clock, User, AlertTriangle } from 'lucide-react';
import { superAdminService } from '@/services/superAdminService';
import { ConfigurationRelease } from '@/types/superAdmin.types';
import { toast } from 'sonner';

interface RollbackVersionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRollbackSelected: (versionNumber: number, versionTag: string) => Promise<void>;
}

export function RollbackVersionDialog({
  open,
  onOpenChange,
  onRollbackSelected
}: RollbackVersionDialogProps) {
  const [releases, setReleases] = useState<ConfigurationRelease[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedRelease, setSelectedRelease] = useState<ConfigurationRelease | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);

  useEffect(() => {
    if (open) {
      void loadHistory();
    }
  }, [open]);

  const loadHistory = async () => {
    setIsLoading(true);
    try {
      const list = await superAdminService.getReleases();
      setReleases(list);
      const firstRollbackTarget = list.find((r) => !r.is_active) || list[0] || null;
      setSelectedRelease(firstRollbackTarget);
    } catch {
      setReleases([]);
      setSelectedRelease(null);
      toast.error('Failed to load release version history from app_setting_versions');
    } finally {
      setIsLoading(false);
    }
  };

  const handleExecuteRollback = async () => {
    if (!selectedRelease) return;
    setIsRestoring(true);
    try {
      await onRollbackSelected(selectedRelease.version_number, selectedRelease.release_version);
      onOpenChange(false);
    } catch (err: any) {
      toast.error(`Rollback failed: ${err.message || 'Unknown error'}`);
    } finally {
      setIsRestoring(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col p-6">
        <DialogHeader className="pb-3 border-b border-slate-100">
          <div className="flex items-center space-x-2">
            <div className="w-8 h-8 rounded-lg bg-[#FFF4D2] text-[#5B1A03] flex items-center justify-center">
              <History className="w-4 h-4" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold text-slate-900">
                Configuration Releases &amp; Snapshot Rollback
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Restore the live ERP roles, modules, permissions, and settings from any published release in Supabase.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto py-3 space-y-2">
          {isLoading ? (
            <div className="py-8 text-center text-xs text-slate-500">Loading published releases...</div>
          ) : releases.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              No published releases found yet. Publish changes once to create a rollback snapshot.
            </div>
          ) : (
            releases.map((rel) => {
              const isSelected = selectedRelease?.id === rel.id;
              return (
                <div
                  key={rel.id}
                  onClick={() => setSelectedRelease(rel)}
                  className={`p-3 rounded-lg border text-xs cursor-pointer transition-all ${
                    isSelected 
                      ? 'border-[#EE7022] bg-[#FFF4D2]/35 shadow-2xs' 
                      : 'border-slate-200 hover:border-[#FFC15C] hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5 gap-2">
                    <div className="flex items-center flex-wrap gap-2">
                      <Badge className="bg-[#5B1A03] text-[#FFF4D2] font-mono text-[10px]">
                        {rel.release_version}
                      </Badge>
                      {rel.is_active && (
                        <Badge className="bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px]">
                          LIVE
                        </Badge>
                      )}
                      <span className="font-semibold text-slate-900">{rel.change_summary || rel.title}</span>
                    </div>
                    <span className="text-[10px] text-slate-400 flex items-center shrink-0">
                      <Clock className="w-3 h-3 mr-1" />
                      {new Date(rel.created_at).toLocaleString()}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span className="flex items-center">
                      <User className="w-3 h-3 mr-1 text-slate-400" />
                      Published by: {rel.author_email || 'Administrator'}
                    </span>
                    {isSelected && (
                      <span className="text-[#EE7022] font-semibold flex items-center">
                        <Check className="w-3 h-3 mr-1" /> Selected for Rollback
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <DialogFooter className="pt-3 border-t border-slate-100 flex items-center justify-between sm:justify-between">
          <div className="text-[11px] text-amber-800 bg-amber-50 px-2 py-1 rounded border border-amber-200 flex items-center">
            <AlertTriangle className="w-3.5 h-3.5 mr-1 text-amber-600 shrink-0" />
            <span>Rollback publishes the selected release as a new live version and clears pending drafts.</span>
          </div>

          <div className="flex items-center space-x-2">
            <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)} className="text-xs">
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={!selectedRelease || selectedRelease.is_active || isRestoring}
              onClick={handleExecuteRollback}
              className="bg-[#5B1A03] hover:bg-[#431202] text-[#FFF4D2] text-xs font-semibold"
            >
              <RotateCcw className="w-3.5 h-3.5 mr-1" />
              {isRestoring ? 'Restoring...' : 'Restore Selected Release'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
