import { useState, useEffect, useCallback, useMemo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { BookOpen, Calendar, Loader2, Search, Sparkles, UserCheck, FileText, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/services/supabase/database';
import { departmentSubjectsService } from '@/services/departmentSubjectsService';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { matchesStudentTeachingUpdate } from '@/lib/teachingUpdateMatching';
import type { DailyTeachingUpdate } from '@/types/database.types';

export function StudentDailyUpdatesTab() {
  const { user } = useAuth();
  const [updates, setUpdates] = useState<DailyTeachingUpdate[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [courseSubjects, setCourseSubjects] = useState<string[]>([]);

  const loadCourseSubjects = useCallback(async () => {
    const target = user?.department || user?.class_name;
    if (!target) {
      setCourseSubjects([]);
      return;
    }
    const semNum = (user as any)?.current_semester;
    const sem = semNum ? `Semester ${semNum}` : undefined;
    try {
      const list = await departmentSubjectsService.getSubjectsForCourse(target, sem);
      setCourseSubjects(list);
    } catch {
      setCourseSubjects([]);
    }
  }, [user?.class_name, user?.department, (user as any)?.current_semester]);

  const loadUpdates = useCallback(async () => {
    try {
      const all = await db.getDailyTeachingUpdates();
      const relevant = (all || []).filter((u) =>
        matchesStudentTeachingUpdate(u, {
          department: user?.department,
          class_name: user?.class_name,
          current_semester: (user as any)?.current_semester ?? null,
          year: (user as any)?.year ?? null,
        })
      );
      setUpdates(relevant);
    } catch (err) {
      console.warn('Failed to load student daily teaching updates:', err);
      setUpdates([]);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadUpdates();
    void loadCourseSubjects();
    const handleSubjSync = () => { void loadCourseSubjects(); };
    window.addEventListener('department_subjects_updated', handleSubjSync);
    return () => window.removeEventListener('department_subjects_updated', handleSubjSync);
  }, [loadUpdates, loadCourseSubjects]);

  useRealtimeSubscription({
    table: 'app_settings',
    onChange: loadCourseSubjects,
    onReconnect: loadCourseSubjects,
  });

  useRealtimeSubscription({
    table: 'daily_teaching_updates',
    onChange: loadUpdates,
    onReconnect: loadUpdates,
  });

  const subjects = useMemo(() => {
    if (courseSubjects.length > 0) {
      return [...courseSubjects].sort();
    }
    return Array.from(new Set(updates.map((u) => u.subject).filter(Boolean))).sort();
  }, [courseSubjects, updates]);

  const filteredUpdates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return updates.filter((u) => {
      if (subjectFilter !== 'all' && u.subject !== subjectFilter) return false;
      if (!q) return true;
      return (
        u.subject.toLowerCase().includes(q) ||
        (u.teacher_name || '').toLowerCase().includes(q) ||
        (u.topics_covered || []).some((t) => t.toLowerCase().includes(q)) ||
        (u.important_topics || []).some((t) => t.toLowerCase().includes(q)) ||
        (u.notes || '').toLowerCase().includes(q)
      );
    });
  }, [updates, searchQuery, subjectFilter]);

  return (
    <div className="space-y-6">
      <Card className="border-slate-200/80 shadow-sm">
        <CardHeader className="pb-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle className="text-xl flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-[#1D61E7]" />
                Daily Teaching Updates
              </CardTitle>
              <CardDescription>
                Live curriculum updates, exam focus topics, and PYQs for{' '}
                <span className="font-medium text-slate-700">
                  {user?.class_name || user?.department || 'your class'}
                </span>
                {(user as any)?.current_semester ? ` (Semester ${(user as any).current_semester})` : ''}.
              </CardDescription>
            </div>
            <Badge variant="outline" className="w-fit">
              {filteredUpdates.length} Update{filteredUpdates.length === 1 ? '' : 's'}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Filters */}
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search topics, subjects, teacher, or notes..."
                className="pl-9 pr-8"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <Select value={subjectFilter} onValueChange={setSubjectFilter}>
              <SelectTrigger className="w-full sm:w-52">
                <SelectValue placeholder="All Subjects" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Subjects</SelectItem>
                {subjects.map((subj) => (
                  <SelectItem key={subj} value={subj}>
                    {subj}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {loading ? (
            <div className="py-12 flex items-center justify-center text-sm text-slate-500 gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading daily teaching updates…
            </div>
          ) : filteredUpdates.length === 0 ? (
            <div className="py-12 text-center border rounded-xl bg-slate-50/70">
              <BookOpen className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-700">No teaching updates available yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Updates published by your teachers or Admin for your department, class, and semester will appear here in real time.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredUpdates.map((u) => (
                <div key={u.id} className="p-4 rounded-xl border border-slate-200 bg-white space-y-3 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-base text-slate-900">{u.subject}</span>
                      <Badge variant="secondary" className="text-xs">{u.class_name}</Badge>
                      {u.teacher_name && (
                        <Badge variant="outline" className="text-xs flex items-center gap-1">
                          <UserCheck className="w-3 h-3" />
                          {u.teacher_name}
                        </Badge>
                      )}
                    </div>
                    <span className="text-xs text-slate-500 flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      {new Date(u.date).toLocaleDateString()}
                    </span>
                  </div>

                  {u.topics_covered && u.topics_covered.length > 0 && (
                    <div className="space-y-1">
                      <span className="text-xs font-semibold text-slate-600 uppercase tracking-wider">Topics Covered</span>
                      <div className="flex flex-wrap gap-1.5">
                        {u.topics_covered.map((t, idx) => (
                          <Badge key={idx} variant="secondary" className="text-xs font-normal">
                            {t}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  {u.important_topics && u.important_topics.length > 0 && (
                    <div className="space-y-1">
                      <span className="text-xs font-semibold text-[#1D61E7] uppercase tracking-wider flex items-center gap-1">
                        <Sparkles className="w-3 h-3" /> Exam Priority Topics
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {u.important_topics.map((t, idx) => (
                          <Badge key={idx} className="text-xs bg-blue-50 text-[#1D61E7] border border-blue-200 hover:bg-blue-100">
                            {t}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  {u.pyq && u.pyq.length > 0 && (
                    <div className="space-y-1">
                      <span className="text-xs font-semibold text-amber-700 uppercase tracking-wider flex items-center gap-1">
                        <FileText className="w-3 h-3" /> PYQ References
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {u.pyq.map((q, idx) => (
                          <Badge key={idx} variant="outline" className="text-xs border-amber-200 bg-amber-50/50 text-amber-800">
                            {q}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  {u.next_class_prep && (
                    <div className="text-xs bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                      <span className="font-semibold text-slate-700">Next Class Prep: </span>
                      <span className="text-slate-600">{u.next_class_prep}</span>
                    </div>
                  )}

                  {u.notes && (
                    <p className="text-xs text-slate-600 leading-relaxed">{u.notes}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

