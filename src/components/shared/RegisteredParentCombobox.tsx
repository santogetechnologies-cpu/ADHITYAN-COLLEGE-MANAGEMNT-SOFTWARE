import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Check, ChevronDown, Loader2, Mail, Phone, Search, Users, X } from 'lucide-react';
import { parentLinkingService, type ParentAccountSummary } from '@/services/parentLinkingService';

export interface RegisteredParentOption {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  login_id?: string | null;
  status?: string;
  linkedChildrenCount?: number;
  linkedChildrenSummary?: string;
}

interface RegisteredParentComboboxProps {
  id?: string;
  value: string;
  onValueChange: (parentId: string, parent: RegisteredParentOption | null) => void;
  parents?: RegisteredParentOption[];
  fetchLiveOnOpen?: boolean;
  loading?: boolean;
  disabled?: boolean;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  className?: string;
}

/**
 * Filters registered parent accounts by Parent Name, Email, Mobile Number, or Login ID.
 */
export function filterRegisteredParents<T extends RegisteredParentOption>(
  parents: T[],
  query: string
): T[] {
  const raw = query.trim().toLowerCase();
  if (!raw) return parents;

  const queryDigits = raw.replace(/\D/g, '');

  return parents.filter((p) => {
    const nameMatch = (p.name || '').toLowerCase().includes(raw);
    const emailMatch = (p.email || '').toLowerCase().includes(raw);
    const loginMatch = (p.login_id || '').toLowerCase().includes(raw);
    const rawPhone = (p.phone || '').toLowerCase();
    const phoneDigits = rawPhone.replace(/\D/g, '');
    const phoneMatch =
      rawPhone.includes(raw) || (queryDigits.length >= 2 && phoneDigits.includes(queryDigits));

    return nameMatch || emailMatch || phoneMatch || loginMatch;
  });
}

function mapSummaryToOption(summary: ParentAccountSummary): RegisteredParentOption {
  const childrenNames = (summary.linked_children || [])
    .map((c) => c.student?.name)
    .filter(Boolean)
    .join(', ');
  return {
    id: summary.id,
    name: summary.name || 'Parent Account',
    email: summary.email || '',
    phone: summary.phone || null,
    login_id: summary.login_id || null,
    status: summary.status || 'active',
    linkedChildrenCount: (summary.linked_children || []).length,
    linkedChildrenSummary: childrenNames || undefined,
  };
}

export const RegisteredParentCombobox: React.FC<RegisteredParentComboboxProps> = ({
  id,
  value,
  onValueChange,
  parents = [],
  fetchLiveOnOpen = true,
  loading: externalLoading = false,
  disabled = false,
  placeholder = 'Search and select registered parent account...',
  searchPlaceholder = 'Search by Parent Name, Email or Mobile Number...',
  emptyText = 'No registered parent accounts found in the database.',
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [liveParents, setLiveParents] = useState<RegisteredParentOption[]>([]);
  const [fetchingLive, setFetchingLive] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    if (!open || !fetchLiveOnOpen) return;
    let cancelled = false;
    setFetchingLive(true);
    setFetchError(null);

    parentLinkingService
      .listParentAccounts()
      .then((res) => {
        if (!cancelled && Array.isArray(res)) {
          setLiveParents(res.map(mapSummaryToOption));
        }
      })
      .catch((err: any) => {
        if (!cancelled) {
          setFetchError(err?.message || 'Unable to refresh registered parent accounts.');
        }
      })
      .finally(() => {
        if (!cancelled) setFetchingLive(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, fetchLiveOnOpen]);

  useEffect(() => {
    if (open) {
      const timer = setTimeout(() => searchInputRef.current?.focus(), 20);
      return () => clearTimeout(timer);
    }
  }, [open]);

  // Merge provided real parent accounts with live fetched parent accounts cleanly (deduped by id)
  const mergedParents = useMemo(() => {
    const byId = new Map<string, RegisteredParentOption>();
    for (const p of parents) {
      if (p?.id) byId.set(p.id, p);
    }
    for (const lp of liveParents) {
      if (!lp?.id) continue;
      const existing = byId.get(lp.id);
      byId.set(lp.id, {
        ...lp,
        ...existing,
        name: lp.name || existing?.name || 'Parent Account',
        email: lp.email || existing?.email || '',
        phone: lp.phone || existing?.phone || null,
        login_id: lp.login_id || existing?.login_id || null,
        linkedChildrenCount: lp.linkedChildrenCount ?? existing?.linkedChildrenCount,
        linkedChildrenSummary: lp.linkedChildrenSummary || existing?.linkedChildrenSummary,
      });
    }
    return Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [parents, liveParents]);

  const filteredParents = useMemo(
    () => filterRegisteredParents(mergedParents, search),
    [mergedParents, search]
  );

  const selectedParent = useMemo(
    () => mergedParents.find((p) => p.id === value) || null,
    [mergedParents, value]
  );

  const isLoading = externalLoading || fetchingLive;

  return (
    <div ref={containerRef} className={`relative space-y-2 ${className}`}>
      <div className="relative">
        <button
          id={id}
          type="button"
          role="combobox"
          disabled={disabled}
          aria-expanded={open}
          aria-haspopup="listbox"
          onClick={() => setOpen((prev) => !prev)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOpen(false);
          }}
          className="w-full min-h-9 px-3 py-1.5 rounded-md border border-input bg-background text-xs flex items-center justify-between gap-2 text-left hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {selectedParent ? (
            <div className="min-w-0 flex-1 pr-4">
              <div className="flex items-center gap-1.5 font-semibold text-foreground truncate">
                <span className="truncate">{selectedParent.name}</span>
                {selectedParent.login_id && (
                  <span className="text-[10px] font-mono text-[#304B8E] bg-[#83D7EA]/20 px-1.5 py-0.2 rounded shrink-0">
                    {selectedParent.login_id}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-muted-foreground truncate">
                {selectedParent.email}
                {selectedParent.phone ? ` • ${selectedParent.phone}` : ''}
              </div>
            </div>
          ) : (
            <span className="text-muted-foreground truncate">{placeholder}</span>
          )}

          <div className="flex items-center gap-1 shrink-0">
            {selectedParent && !disabled && (
              <span
                role="button"
                tabIndex={-1}
                aria-label="Clear selected parent"
                onClick={(e) => {
                  e.stopPropagation();
                  onValueChange('', null);
                  setSearch('');
                }}
                className="p-0.5 rounded hover:bg-slate-200/70 text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </span>
            )}
            <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
          </div>
        </button>

        {open && (
          <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg z-50 overflow-hidden">
            <div className="p-2 border-b border-slate-100 flex items-center gap-2 bg-slate-50/70">
              <Search className="w-3.5 h-3.5 text-[#4688BD] shrink-0" />
              <Input
                ref={searchInputRef}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    setOpen(false);
                  }
                }}
                placeholder={searchPlaceholder}
                aria-label="Search registered parent accounts by name, email, or mobile number"
                className="h-7 text-xs border-0 bg-transparent shadow-none focus-visible:ring-0 px-1"
              />
              {search && (
                <button
                  type="button"
                  aria-label="Clear search query"
                  onClick={() => setSearch('')}
                  className="text-slate-400 hover:text-slate-700 p-0.5 rounded"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              {isLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#4688BD] shrink-0" />}
            </div>

            <div className="px-2.5 py-1 bg-slate-50 border-b border-slate-100 flex items-center justify-between text-[10px] text-slate-500">
              <span>
                {filteredParents.length} of {mergedParents.length} registered parent account
                {mergedParents.length === 1 ? '' : 's'}
              </span>
              {fetchError && mergedParents.length === 0 && (
                <span className="text-rose-600">{fetchError}</span>
              )}
            </div>

            <div role="listbox" className="max-h-56 overflow-y-auto p-1 space-y-0.5">
              {isLoading && mergedParents.length === 0 ? (
                <div className="px-3 py-5 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Loading registered parent accounts...
                </div>
              ) : filteredParents.length === 0 ? (
                <div className="px-3 py-5 text-center text-xs text-slate-500">
                  {search.trim()
                    ? `No registered parent found matching "${search.trim()}".`
                    : emptyText}
                </div>
              ) : (
                filteredParents.map((p) => {
                  const isSelected = p.id === value;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => {
                        onValueChange(p.id, p);
                        setOpen(false);
                        setSearch('');
                      }}
                      className={`w-full px-2.5 py-2 rounded-lg text-left transition-colors flex items-start justify-between gap-2 ${
                        isSelected
                          ? 'bg-[#83D7EA]/20 border border-[#4688BD]/40 text-slate-900'
                          : 'hover:bg-slate-100 text-slate-800 border border-transparent'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-[#304B8E] truncate">
                            {p.name}
                          </span>
                          {p.login_id && (
                            <Badge
                              variant="outline"
                              className="text-[10px] font-mono px-1.5 py-0 border-slate-200 bg-white text-slate-700"
                            >
                              {p.login_id}
                            </Badge>
                          )}
                          {p.status && (
                            <Badge
                              variant="secondary"
                              className={`text-[9px] px-1.5 py-0 ${
                                p.status === 'inactive'
                                  ? 'bg-slate-100 text-slate-600'
                                  : 'bg-emerald-50 text-emerald-700'
                              }`}
                            >
                              {p.status === 'inactive' ? 'Inactive' : 'Registered'}
                            </Badge>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-600">
                          <span className="inline-flex items-center gap-1 truncate max-w-full">
                            <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                            <span className="truncate">{p.email || 'No email'}</span>
                          </span>
                          <span className="inline-flex items-center gap-1 shrink-0">
                            <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>{p.phone || 'No mobile'}</span>
                          </span>
                        </div>

                        {typeof p.linkedChildrenCount === 'number' && p.linkedChildrenCount > 0 && (
                          <div className="text-[10px] text-slate-500 flex items-center gap-1 truncate">
                            <Users className="w-3 h-3 text-[#4688BD] shrink-0" />
                            <span className="truncate">
                              {p.linkedChildrenCount} linked child
                              {p.linkedChildrenCount === 1 ? '' : 'ren'}
                              {p.linkedChildrenSummary ? `: ${p.linkedChildrenSummary}` : ''}
                            </span>
                          </div>
                        )}
                      </div>

                      {isSelected && <Check className="w-4 h-4 text-[#4688BD] shrink-0 mt-0.5" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
