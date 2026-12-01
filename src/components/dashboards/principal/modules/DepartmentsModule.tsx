import React, { useState, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import {
  Building2,
  Search,
  Users,
  GraduationCap,
  ChevronRight,
  Plus,
  Pencil,
  Trash2,
  Loader2
} from 'lucide-react';
import { Department, Profile } from '@/types/database.types';
import { db } from '@/services/supabase/database';
import { useToast } from '@/hooks/use-toast';
import { askConfirm } from '@/lib/dialogs';

interface DepartmentsModuleProps {
  departments: Department[];
  students: Profile[];
  faculty: Profile[];
  onRefresh?: () => Promise<void>;
}

export function DepartmentsModule({
  departments,
  students,
  faculty,
  onRefresh
}: DepartmentsModuleProps) {
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [selectedDept, setSelectedDept] = useState<Department | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingDept, setEditingDept] = useState<Department | null>(null);
  const [deptName, setDeptName] = useState('');
  const [deptDuration, setDeptDuration] = useState(3);
  const [deptSections, setDeptSections] = useState(1);
  const [saving, setSaving] = useState(false);

  const filteredDepartments = useMemo(() => {
    return departments.filter(d => 
      d.name.toLowerCase().includes(search.toLowerCase()) ||
      (d.code && d.code.toLowerCase().includes(search.toLowerCase()))
    );
  }, [departments, search]);

  const handleOpenDetails = (dept: Department) => {
    setSelectedDept(dept);
    setDetailsOpen(true);
  };

  const handleOpenCreate = () => {
    setEditingDept(null);
    setDeptName('');
    setDeptDuration(3);
    setDeptSections(1);
    setFormOpen(true);
  };

  const handleOpenEdit = (dept: Department) => {
    setEditingDept(dept);
    setDeptName(dept.name);
    setDeptDuration(dept.duration || 3);
    setDeptSections(dept.sections?.length || 1);
    setFormOpen(true);
  };

  const handleSaveDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deptName.trim()) return;
    setSaving(true);
    try {
      if (editingDept) {
        const ok = await db.updateDepartment(editingDept.id, { name: deptName.trim(), duration: Number(deptDuration) || 3 });
        if (!ok) throw new Error('Could not update department.');
        toast({ title: 'Department Updated', description: `${deptName.trim()} saved.` });
      } else {
        const created = await db.createDepartment(deptName.trim(), Number(deptDuration) || 3, Number(deptSections) || 1);
        if (!created) throw new Error('Could not create department.');
        toast({ title: 'Department Created', description: `${created.name} added to Supabase.` });
      }
      setFormOpen(false);
      await onRefresh?.();
    } catch (err: any) {
      toast({ title: 'Save Failed', description: err.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDepartment = async (dept: Department) => {
    const confirmed = await askConfirm(`Delete department "${dept.name}"? This cannot be undone.`, {
      title: 'Delete Department',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!confirmed) return;
    const ok = await db.deleteDepartment(dept.id);
    if (ok) {
      toast({ title: 'Department Deleted', description: `${dept.name} removed.` });
      await onRefresh?.();
    } else {
      toast({ title: 'Delete Failed', description: 'Could not delete department.', variant: 'destructive' });
    }
  };

  // Associated students and faculty for selected department
  const selectedDeptStudents = useMemo(() => {
    if (!selectedDept) return [];
    const norm = selectedDept.name.toLowerCase();
    return students.filter(s => {
      const d = (s.department || '').toLowerCase();
      const c = (s.class_name || '').toLowerCase();
      return d.includes(norm) || norm.includes(d) || c.includes(norm);
    });
  }, [selectedDept, students]);

  const selectedDeptFaculty = useMemo(() => {
    if (!selectedDept) return [];
    const norm = selectedDept.name.toLowerCase();
    return faculty.filter(f => {
      const d = (f.department || '').toLowerCase();
      const c = (f.assigned_classes || []).map((x: string) => x.toLowerCase());
      return d.includes(norm) || norm.includes(d) || c.some((x: string) => x.includes(norm));
    });
  }, [selectedDept, faculty]);

  return (
    <div className="space-y-5">
      {/* Module Title Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-slate-200">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Building2 className="w-5 h-5 text-primary" />
            <span>Academic Departments & Curriculum Programs</span>
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Central repository of all registered Paramedical & Allied Health Sciences departments
          </p>
        </div>

        {/* Search & Add */}
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
            <Input
              placeholder="Search departments or codes..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 h-8 text-xs bg-white"
            />
          </div>
          <Button size="sm" onClick={handleOpenCreate} className="h-8 text-xs shrink-0">
            <Plus className="w-3.5 h-3.5 mr-1" /> Add Department
          </Button>
        </div>
      </div>

      {/* Department Cards Grid */}
      {filteredDepartments.length === 0 ? (
        <Card className="bg-white border-slate-200 p-12 text-center">
          <Building2 className="w-10 h-10 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-800">No Matching Departments Found</p>
          <p className="text-xs text-muted-foreground mt-1">
            {departments.length === 0 ? 'No departments currently registered in the database.' : 'Try adjusting your search criteria.'}
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredDepartments.map((dept) => {
            const norm = dept.name.toLowerCase();
            const enrolled = students.filter(s => {
              const d = (s.department || '').toLowerCase();
              const c = (s.class_name || '').toLowerCase();
              return d.includes(norm) || norm.includes(d) || c.includes(norm);
            }).length;

            const assignedTeachers = faculty.filter(f => {
              const d = (f.department || '').toLowerCase();
              const c = (f.assigned_classes || []).map((x: string) => x.toLowerCase());
              return d.includes(norm) || norm.includes(d) || c.some((x: string) => x.includes(norm));
            }).length;

            return (
              <Card 
                key={dept.id} 
                className="bg-white border-slate-200 shadow-2xs hover:border-primary/50 transition-all flex flex-col justify-between"
              >
                <CardHeader className="p-4 pb-2">
                  <div className="flex items-center justify-between">
                    <Badge variant="outline" className="text-[10px] font-bold text-primary bg-primary/5">
                      {dept.code || 'PARAMED'}
                    </Badge>
                    <span className="text-[11px] text-muted-foreground font-medium">
                      {dept.duration} {dept.duration > 1 ? 'Years' : 'Year'}
                    </span>
                  </div>
                  <CardTitle className="text-sm font-bold text-slate-900 mt-1 line-clamp-2">
                    {dept.name}
                  </CardTitle>
                </CardHeader>

                <CardContent className="p-4 pt-2 space-y-3">
                  <div className="grid grid-cols-3 gap-2 p-2.5 bg-slate-50 rounded-lg text-center text-xs">
                    <div>
                      <span className="block text-[10px] text-muted-foreground uppercase tracking-wider">Students</span>
                      <strong className="text-slate-900 font-bold">{enrolled}</strong>
                    </div>
                    <div>
                      <span className="block text-[10px] text-muted-foreground uppercase tracking-wider">Faculty</span>
                      <strong className="text-slate-900 font-bold">{assignedTeachers}</strong>
                    </div>
                    <div>
                      <span className="block text-[10px] text-muted-foreground uppercase tracking-wider">Sections</span>
                      <strong className="text-slate-900 font-bold">{dept.sections?.length || 1}</strong>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleOpenDetails(dept)}
                      className="flex-1 h-8 text-xs font-medium justify-between hover:bg-slate-100"
                    >
                      <span>View Details</span>
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Edit ${dept.name}`} onClick={() => handleOpenEdit(dept)}>
                      <Pencil className="w-3.5 h-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-rose-600 hover:bg-rose-50" aria-label={`Delete ${dept.name}`} onClick={() => handleDeleteDepartment(dept)}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Add / Edit Department Modal */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-w-md bg-white p-6 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              {editingDept ? 'Edit Department' : 'Add Academic Department'}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Changes save directly to Supabase and sync across all portals.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveDepartment} className="space-y-3 text-xs pt-2">
            <div className="space-y-1">
              <Label>Department / Program Name *</Label>
              <Input value={deptName} onChange={(e) => setDeptName(e.target.value)} placeholder="e.g. B.Voc Medical Lab Technology" required />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Duration (Years)</Label>
                <Input type="number" min={1} max={6} value={deptDuration} onChange={(e) => setDeptDuration(Number(e.target.value))} required />
              </div>
              {!editingDept && (
                <div className="space-y-1">
                  <Label>Sections</Label>
                  <Input type="number" min={1} max={10} value={deptSections} onChange={(e) => setDeptSections(Number(e.target.value))} required />
                </div>
              )}
            </div>
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saving}>
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : null}
                {editingDept ? 'Save Changes' : 'Create Department'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Department Detail Modal */}
      <Dialog open={detailsOpen} onOpenChange={setDetailsOpen}>
        <DialogContent className="max-w-xl bg-white p-6 rounded-2xl max-h-[85vh] overflow-y-auto">
          {selectedDept && (
            <>
              <DialogHeader>
                <div className="flex items-center space-x-2">
                  <Badge variant="outline" className="text-xs font-bold text-primary bg-primary/5">
                    {selectedDept.code || 'PARAMED'}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    Duration: {selectedDept.duration} {selectedDept.duration > 1 ? 'Years' : 'Year'}
                  </span>
                </div>
                <DialogTitle className="text-base font-bold text-slate-900 mt-1">
                  {selectedDept.name}
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Associated students, faculty instructors, and section allocations
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 pt-3 text-xs">
                {/* Stats Bar */}
                <div className="grid grid-cols-3 gap-2 p-3 bg-slate-50 rounded-xl text-center">
                  <div>
                    <span className="block text-[10px] text-muted-foreground uppercase">Enrolled Students</span>
                    <strong className="text-base text-slate-900">{selectedDeptStudents.length}</strong>
                  </div>
                  <div>
                    <span className="block text-[10px] text-muted-foreground uppercase">Assigned Teachers</span>
                    <strong className="text-base text-slate-900">{selectedDeptFaculty.length}</strong>
                  </div>
                  <div>
                    <span className="block text-[10px] text-muted-foreground uppercase">Active Sections</span>
                    <strong className="text-base text-slate-900">{selectedDept.sections?.length || 1}</strong>
                  </div>
                </div>

                {/* Faculty List */}
                <div>
                  <h4 className="font-bold text-slate-800 text-xs mb-1.5 flex items-center gap-1.5">
                    <GraduationCap className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Department Faculty ({selectedDeptFaculty.length})</span>
                  </h4>
                  {selectedDeptFaculty.length === 0 ? (
                    <p className="text-xs text-muted-foreground italic p-2 bg-slate-50 rounded">No faculty currently assigned to this department.</p>
                  ) : (
                    <div className="divide-y divide-slate-100 border rounded-lg overflow-hidden">
                      {selectedDeptFaculty.map(f => (
                        <div key={f.id} className="p-2.5 flex items-center justify-between text-xs">
                          <div>
                            <span className="font-semibold text-slate-900">{f.name}</span>
                            <span className="text-[10px] text-muted-foreground block">{f.email}</span>
                          </div>
                          <Badge variant="secondary" className="text-[10px]">
                            {f.designation || 'Faculty Member'}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Students List */}
                <div>
                  <h4 className="font-bold text-slate-800 text-xs mb-1.5 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-blue-600" />
                    <span>Enrolled Students ({selectedDeptStudents.length})</span>
                  </h4>
                  {selectedDeptStudents.length === 0 ? (
                    <p className="text-xs text-muted-foreground italic p-2 bg-slate-50 rounded">No students currently enrolled in this department.</p>
                  ) : (
                    <div className="divide-y divide-slate-100 border rounded-lg max-h-48 overflow-y-auto">
                      {selectedDeptStudents.map(s => (
                        <div key={s.id} className="p-2.5 flex items-center justify-between text-xs">
                          <div>
                            <span className="font-semibold text-slate-900">{s.name}</span>
                            <span className="text-[10px] text-muted-foreground block">
                              ID: {s.student_id || s.email} • {s.class_name || 'Year 1'}
                            </span>
                          </div>
                          <Badge variant="outline" className="text-[10px] text-emerald-700 bg-emerald-50">
                            Active
                          </Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
