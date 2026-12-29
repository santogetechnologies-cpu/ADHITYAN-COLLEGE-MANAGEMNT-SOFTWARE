import React from 'react';
import { 
  Building2, 
  ShieldCheck, 
  Save, 
  Send, 
  History, 
  AlertCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { InstitutionName } from '@/lib/institution';
import { College } from '@/types/institution.types';

interface SuperAdminCommandHeaderProps {
  activeCollege: College;
  activeVersion: string;
  hasUnsavedChanges: boolean;
  hasPendingDraft?: boolean;
  isSaving: boolean;
  onSaveDraft: () => void;
  onPublishLive: () => void;
  onOpenRollbackDialog: () => void;
}

export function SuperAdminCommandHeader({
  activeCollege,
  activeVersion,
  hasUnsavedChanges,
  isSaving,
  onSaveDraft,
  onPublishLive,
  onOpenRollbackDialog
}: SuperAdminCommandHeaderProps) {
  return (
    <header className="sticky top-0 z-40 bg-gradient-to-r from-[#052e23] via-[#064e3b] to-[#111c24] text-[#faf6ec] border-b border-[#c89b3c]/30 shadow-md">
      <div className="w-full px-4 sm:px-6 lg:px-8 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        {/* Left: Branding */}
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-white/10 border border-white/20 text-white flex items-center justify-center shadow-inner shrink-0">
            <ShieldCheck className="w-5 h-5 text-sky-300" />
          </div>

          <div className="min-w-0">
            <h1
              className="font-extrabold text-white tracking-tight text-base sm:text-xl leading-tight truncate"
              style={{ fontFamily: "'Montserrat', 'Plus Jakarta Sans', sans-serif" }}
            >
              Super Admin Command Center
            </h1>
            <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-sky-100/80 mt-0.5 min-w-0">
              <Building2 className="w-3.5 h-3.5 text-sky-300 shrink-0" />
              <span className="font-medium truncate"><InstitutionName /></span>
            </div>
          </div>
        </div>

        {/* Right: Unsaved notice + Actions */}
        <div className="flex flex-wrap items-center gap-2 lg:justify-end shrink-0">
          {hasUnsavedChanges && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-400/20 border border-amber-300/40 text-[11px] font-semibold text-amber-100 shrink-0">
              <AlertCircle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>Unsaved Draft Edits</span>
            </div>
          )}

          <Button
            variant="ghost"
            size="sm"
            onClick={onOpenRollbackDialog}
            className="h-9 px-3 rounded-xl text-xs font-semibold text-sky-100 bg-white/10 hover:bg-white/20 hover:text-white border border-white/15 transition-colors"
            title="View Release Snapshots & Rollback"
          >
            <History className="w-3.5 h-3.5 mr-1.5 text-sky-200" />
            <span className="hidden sm:inline">History &amp; Rollback</span>
            <span className="sm:hidden">History</span>
          </Button>

          <Button
            variant="ghost"
            size="sm"
            onClick={onSaveDraft}
            disabled={isSaving || !hasUnsavedChanges}
            className="h-9 px-3.5 rounded-xl text-xs font-semibold text-white bg-white/10 hover:bg-white/20 hover:text-white border border-white/20 disabled:opacity-45 transition-colors"
          >
            <Save className="w-3.5 h-3.5 mr-1.5" />
            <span>Save Draft</span>
          </Button>

          <Button
            size="sm"
            onClick={onPublishLive}
            disabled={isSaving}
            className="h-9 px-4 rounded-xl text-xs font-bold bg-[#c89b3c] hover:bg-[#b8860b] text-[#052e23] shadow-sm transition-all"
          >
            <Send className="w-3.5 h-3.5 mr-1.5" />
            <span>{isSaving ? 'Publishing...' : 'Publish Changes'}</span>
          </Button>
        </div>
      </div>
    </header>
  );
}
