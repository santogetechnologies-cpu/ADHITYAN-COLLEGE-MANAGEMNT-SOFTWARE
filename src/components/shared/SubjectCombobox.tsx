import React, { useState, useRef, useEffect } from 'react';
import { Input } from '@/components/ui/input';
import { Search, Check, ChevronDown, Plus, Loader2 } from 'lucide-react';
import { departmentSubjectsService } from '@/services/departmentSubjectsService';
import { useToast } from '@/hooks/use-toast';

interface SubjectComboboxProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  subjects: string[];
  onSubjectsChange?: (subjects: string[]) => void;
  courseOrDeptName?: string;
  semester?: string;
  allowCreate?: boolean;
  placeholder?: string;
  emptyMessage?: string;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
}

export const SubjectCombobox: React.FC<SubjectComboboxProps> = ({
  id,
  value,
  onChange,
  subjects,
  onSubjectsChange,
  courseOrDeptName,
  semester,
  allowCreate = false,
  placeholder = 'Search or select subject...',
  emptyMessage,
  ariaLabel = 'Search or add subject',
  disabled = false,
  className = '',
}) => {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const q = search.trim().toLowerCase();
  const filtered = q ? subjects.filter((s) => s.toLowerCase().includes(q)) : subjects;
  const exactMatch = subjects.find((s) => s.trim().toLowerCase() === q);

  const handleAddNew = async () => {
    const trimmed = search.trim();
    if (!trimmed || !courseOrDeptName) return;
    setAdding(true);
    try {
      const res = await departmentSubjectsService.addSubjectForCourse(
        courseOrDeptName,
        semester,
        trimmed
      );
      onSubjectsChange?.(res.subjects);
      onChange(res.resolvedName);
      setOpen(false);
      setSearch('');
      toast({
        title: res.duplicate ? 'Existing Subject Selected' : 'Subject Saved',
        description: res.duplicate
          ? `"${res.resolvedName}" already exists in Subject Management.`
          : `Added "${res.resolvedName}" to Subject Management.`,
      });
    } catch (err: any) {
      toast({
        title: 'Failed to Add Subject',
        description: err?.message || 'Unable to save new subject.',
        variant: 'destructive',
      });
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className={`relative ${className}`} ref={containerRef}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="listbox"
        className="w-full h-9 px-3 rounded-md border border-input bg-background text-xs flex items-center justify-between gap-2 text-left hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <span className={value ? 'text-foreground font-medium truncate' : 'text-muted-foreground truncate'}>
          {value || placeholder}
        </span>
        <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
      </button>

      {open && (
        <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg z-50 overflow-hidden">
          <div className="p-2 border-b border-slate-100 flex items-center gap-2">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <Input
              id={id ? `${id}-search` : undefined}
              name="subject-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={allowCreate ? 'Search existing or type new subject...' : 'Search subjects...'}
              aria-label={ariaLabel}
              className="h-7 text-xs border-0 shadow-none focus-visible:ring-0 px-1"
              autoFocus
            />
          </div>

          <div role="listbox" className="max-h-48 overflow-y-auto p-1 space-y-0.5">
            {filtered.map((subj) => {
              const isSelected = value === subj;
              return (
                <button
                  key={subj}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onChange(subj);
                    setOpen(false);
                    setSearch('');
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs text-left transition-colors ${
                    isSelected
                      ? 'bg-blue-50 text-blue-700 font-semibold'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span className="truncate">{subj}</span>
                  {isSelected && <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                </button>
              );
            })}

            {filtered.length === 0 && !q && (
              <div className="px-3 py-3 text-center text-[11px] text-slate-500">
                {emptyMessage ||
                  (allowCreate
                    ? 'No subjects saved yet. Type above to add one.'
                    : 'No subjects configured for this selection.')}
              </div>
            )}

            {q && exactMatch && allowCreate && (
              <div className="px-2.5 py-1.5 text-[11px] text-amber-700 bg-amber-50 rounded-lg">
                &ldquo;{exactMatch}&rdquo; already exists (duplicates prevented).
              </div>
            )}

            {q && !exactMatch && allowCreate && courseOrDeptName && (
              <button
                type="button"
                disabled={adding}
                onClick={handleAddNew}
                className="w-full flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 transition-colors"
              >
                {adding ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="truncate">Add &ldquo;{search.trim()}&rdquo; as new subject</span>
              </button>
            )}

            {q && filtered.length === 0 && (!allowCreate || !courseOrDeptName) && (
              <div className="px-3 py-3 text-center text-[11px] text-slate-500">
                No matching subjects found.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
