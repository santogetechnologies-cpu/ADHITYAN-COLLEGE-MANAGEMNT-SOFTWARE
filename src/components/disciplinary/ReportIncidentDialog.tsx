import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { db } from '@/services/supabase/database';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Plus } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

interface ReportIncidentDialogProps {
  onIncidentReported: (incident: any) => void;
}

export const ReportIncidentDialog = ({ onIncidentReported }: ReportIncidentDialogProps) => {
  const [open, setOpen] = useState(false);
  const [classes, setClasses] = useState<string[]>([]);
  const [allStudents, setAllStudents] = useState<any[]>([]);
  const [loadingOptions, setLoadingOptions] = useState(false);
  const [incidentData, setIncidentData] = useState({
    studentUuid: '',
    studentName: '',
    studentId: '',
    class: '',
    incident: '',
    severity: '',
    reportedBy: '',
    description: '',
    location: '',
    witnesses: '',
  });
  const { toast } = useToast();

  useEffect(() => {
    if (!open) return;
    setLoadingOptions(true);
    Promise.all([
      (supabase as any)
        .from('students')
        .select('id, user_id, student_id, roll_number, name, department, class_name, current_semester, status')
        .eq('status', 'active')
        .order('name'),
      db.getDepartments().catch(() => []),
    ])
      .then(([stuRes, depts]) => {
        const stuList = (stuRes?.data || []) as any[];
        setAllStudents(stuList);
        const classSet = new Set<string>();
        stuList.forEach((s) => {
          if (s.class_name) classSet.add(s.class_name);
          else if (s.department) classSet.add(s.department);
        });
        (depts || []).forEach((d: any) => {
          if (d?.name) classSet.add(d.name);
        });
        setClasses(Array.from(classSet).sort());
      })
      .finally(() => setLoadingOptions(false));
  }, [open]);

  const classStudents = incidentData.class
    ? allStudents.filter(
        (s) => s.class_name === incidentData.class || (!s.class_name && s.department === incidentData.class)
      )
    : [];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!incidentData.class || !incidentData.studentName || !incidentData.studentId || !incidentData.incident || !incidentData.severity) {
      toast({
        title: "Error",
        description: "Please select a class, student, incident type, and severity.",
        variant: "destructive",
      });
      return;
    }

    const matchedStu = classStudents.find(
      (s) => (s.student_id || s.roll_number || s.id) === incidentData.studentId
    );
    if (!matchedStu) {
      toast({
        title: "Validation Error",
        description: "Selected student does not belong to the chosen class.",
        variant: "destructive",
      });
      return;
    }

    const newIncident = {
      id: Date.now(),
      studentUuid: incidentData.studentUuid || matchedStu.user_id || null,
      studentName: incidentData.studentName,
      studentId: incidentData.studentId,
      class: incidentData.class,
      incident: incidentData.incident,
      severity: incidentData.severity,
      reportedBy: incidentData.reportedBy || 'Staff',
      date: new Date().toISOString().split('T')[0],
      status: 'Pending Review',
      actionTaken: null,
      description: incidentData.description,
      location: incidentData.location,
      witnesses: incidentData.witnesses,
    };

    onIncidentReported(newIncident);
    
    setIncidentData({
      studentUuid: '',
      studentName: '',
      studentId: '',
      class: '',
      incident: '',
      severity: '',
      reportedBy: '',
      description: '',
      location: '',
      witnesses: '',
    });
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="flex items-center gap-2">
          <Plus className="h-4 w-4" />
          Report Incident
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[600px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Report Disciplinary Incident</DialogTitle>
          <DialogDescription>
            Submit a detailed report of the disciplinary incident for review.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="class">Class *</Label>
              <Select
                value={incidentData.class}
                onValueChange={(value) =>
                  setIncidentData({
                    ...incidentData,
                    class: value,
                    studentUuid: '',
                    studentId: '',
                    studentName: '',
                  })
                }
              >
                <SelectTrigger id="class">
                  <SelectValue placeholder={loadingOptions ? 'Loading classes...' : 'Select class'} />
                </SelectTrigger>
                <SelectContent>
                  {classes.length === 0 ? (
                    <SelectItem value="none" disabled>No active classes found</SelectItem>
                  ) : (
                    classes.map((cls) => (
                      <SelectItem key={cls} value={cls}>{cls}</SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="studentId">Student *</Label>
              <Select
                disabled={!incidentData.class || classStudents.length === 0}
                value={incidentData.studentId}
                onValueChange={(sid) => {
                  const stu = classStudents.find((s) => (s.student_id || s.roll_number || s.id) === sid);
                  setIncidentData({
                    ...incidentData,
                    studentId: sid,
                    studentName: stu?.name || '',
                    studentUuid: stu?.user_id || '',
                  });
                }}
              >
                <SelectTrigger id="studentId">
                  <SelectValue
                    placeholder={
                      !incidentData.class
                        ? 'Select class first'
                        : classStudents.length === 0
                          ? 'No students in class'
                          : 'Select student'
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {classStudents.map((s) => {
                    const sid = s.student_id || s.roll_number || s.id;
                    return (
                      <SelectItem key={s.id} value={sid}>
                        {sid} — {s.name}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="studentName">Selected Student</Label>
              <Input
                id="studentName"
                value={incidentData.studentName ? `${incidentData.studentId} — ${incidentData.studentName}` : ''}
                readOnly
                placeholder="Auto-filled from selected student"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="severity">Severity *</Label>
              <Select value={incidentData.severity} onValueChange={(value) => setIncidentData({ ...incidentData, severity: value })}>
                <SelectTrigger id="severity">
                  <SelectValue placeholder="Select severity" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Minor">Minor</SelectItem>
                  <SelectItem value="Major">Major</SelectItem>
                  <SelectItem value="Critical">Critical</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="incident">Incident Type *</Label>
            <Select value={incidentData.incident} onValueChange={(value) => setIncidentData({ ...incidentData, incident: value })}>
              <SelectTrigger id="incident">
                <SelectValue placeholder="Select incident type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Disruptive behavior in class">Disruptive behavior in class</SelectItem>
                <SelectItem value="Unauthorized absence">Unauthorized absence</SelectItem>
                <SelectItem value="Bullying">Bullying</SelectItem>
                <SelectItem value="Fighting">Fighting</SelectItem>
                <SelectItem value="Cheating">Cheating</SelectItem>
                <SelectItem value="Vandalism">Vandalism</SelectItem>
                <SelectItem value="Disrespect to staff">Disrespect to staff</SelectItem>
                <SelectItem value="Smoking/Substance use">Smoking/Substance use</SelectItem>
                <SelectItem value="Theft">Theft</SelectItem>
                <SelectItem value="Other">Other</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="reportedBy">Reported By</Label>
              <Input
                id="reportedBy"
                value={incidentData.reportedBy}
                onChange={(e) => setIncidentData({ ...incidentData, reportedBy: e.target.value })}
                placeholder="e.g., Ms. Johnson"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="location">Location</Label>
              <Input
                id="location"
                value={incidentData.location}
                onChange={(e) => setIncidentData({ ...incidentData, location: e.target.value })}
                placeholder="e.g., Classroom 101, Playground"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="description">Detailed Description *</Label>
            <Textarea
              id="description"
              value={incidentData.description}
              onChange={(e) => setIncidentData({ ...incidentData, description: e.target.value })}
              placeholder="Provide a detailed description of what happened..."
              rows={4}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="witnesses">Witnesses</Label>
            <Input
              id="witnesses"
              value={incidentData.witnesses}
              onChange={(e) => setIncidentData({ ...incidentData, witnesses: e.target.value })}
              placeholder="List any witnesses (optional)"
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Submit Report</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};