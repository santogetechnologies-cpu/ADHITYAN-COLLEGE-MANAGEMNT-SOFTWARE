import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Search,
  CornerDownLeft,
} from 'lucide-react';
import {
  ALL_ADMIN_SIDEBAR_ITEMS,
} from '@/config/adminSidebarNavigation';
import { useAuth } from '@/context/AuthContext';

interface AdminCommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AdminCommandPalette({ open, onOpenChange }: AdminCommandPaletteProps) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  // Focus search input on open
  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 50);
      setQuery('');
      setSelectedIndex(0);
    }
  }, [open]);

  const canAccess = (roles: string[]) => {
    if (!user) return false;
    if (user.role === 'admin') return true;
    return roles.includes(user.role);
  };

  const accessibleModules = useMemo(() => {
    return ALL_ADMIN_SIDEBAR_ITEMS.filter(m => canAccess(m.roles));
  }, [user]);

  // Filtered matching items (Pure search results only, zero quick actions)
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return accessibleModules;
    }
    return accessibleModules.filter(m =>
      m.title.toLowerCase().includes(q) ||
      m.shortTitle.toLowerCase().includes(q) ||
      m.description.toLowerCase().includes(q) ||
      m.url.toLowerCase().includes(q)
    );
  }, [query, accessibleModules]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(prev => (prev < results.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(prev => (prev > 0 ? prev - 1 : results.length - 1));
    } else if (e.key === 'Enter' && results[selectedIndex]) {
      e.preventDefault();
      handleSelect(results[selectedIndex].url);
    }
  };

  const handleSelect = (url: string) => {
    onOpenChange(false);
    navigate(url);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="p-0 max-w-2xl overflow-hidden rounded-2xl border-slate-200 dark:border-slate-800 shadow-2xl bg-white dark:bg-slate-950">
        <DialogHeader className="sr-only">
          <DialogTitle>Search Admin Modules</DialogTitle>
        </DialogHeader>

        {/* The Search Bar */}
        <div className="flex items-center px-4 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-900/40">
          <Search className="h-4 w-4 text-slate-400 shrink-0 mr-3" />
          <Input
            ref={inputRef}
            value={query}
            onChange={e => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Type to search all admin modules..."
            className="h-12 border-0 bg-transparent focus-visible:ring-0 focus-visible:ring-offset-0 text-sm placeholder:text-slate-400 text-slate-900 dark:text-slate-100"
          />
          {query ? (
            <button
              onClick={() => setQuery('')}
              className="text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 px-2 py-1"
            >
              Clear
            </button>
          ) : (
            <kbd className="hidden sm:inline-flex items-center gap-1 text-[10px] font-mono text-slate-400 bg-white dark:bg-slate-900 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-800">
              ESC
            </kbd>
          )}
        </div>

        {/* Results List Area ONLY (Quick actions, bookmarks, recents removed) */}
        <div className="max-h-[60vh] overflow-y-auto p-2 space-y-1">
          <div className="px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center justify-between">
            <span>{query.trim() ? 'Matching Modules' : 'All Admin Modules'}</span>
            <span className="font-normal font-mono text-[11px]">{results.length} modules</span>
          </div>

          {results.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-slate-500 dark:text-slate-400 font-medium">No admin modules found for "{query}".</p>
              <p className="text-xs text-slate-400 mt-1">Try searching for "Admission", "Timetable", "Fees", or "NAAC".</p>
            </div>
          ) : (
            results.map((module, idx) => {
              const Icon = module.icon;
              const isSelected = selectedIndex === idx;
              return (
                <button
                  key={module.id}
                  onClick={() => handleSelect(module.url)}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  className={`w-full flex items-center justify-between p-2.5 rounded-xl text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-900 dark:text-blue-100 ring-1 ring-blue-300 dark:ring-blue-800'
                      : 'hover:bg-slate-100/70 dark:hover:bg-slate-900/60 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`p-2 rounded-lg shrink-0 ${isSelected ? 'bg-blue-600 text-white shadow-sm' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold truncate">{module.title}</span>
                        {module.badge && (
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-blue-200 text-blue-700 dark:text-blue-300">
                            {module.badge}
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-slate-400 dark:text-slate-500 truncate">{module.description}</p>
                    </div>
                  </div>
                  <CornerDownLeft className={`h-3.5 w-3.5 shrink-0 ml-2 ${isSelected ? 'text-blue-600 opacity-100' : 'opacity-0'}`} />
                </button>
              );
            })
          )}
        </div>

        {/* Footer Navigation Guide */}
        <div className="px-4 py-2 bg-slate-50 dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-400">
          <div className="flex items-center gap-3">
            <span>Use <kbd className="font-mono bg-white dark:bg-slate-800 px-1 rounded border">↑</kbd> <kbd className="font-mono bg-white dark:bg-slate-800 px-1 rounded border">↓</kbd> to navigate</span>
            <span><kbd className="font-mono bg-white dark:bg-slate-800 px-1 rounded border">↵</kbd> to select</span>
          </div>
          <span className="font-medium text-slate-500 dark:text-slate-400">Module Search</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
