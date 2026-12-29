import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Send, AlertTriangle, Upload, Loader2, GraduationCap, MessageSquare, History } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { AttachmentDialog } from '@/components/shared/AttachmentDialog';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/context/AuthContext';
import { storageService } from '@/services/supabase/storage';
import { db } from '@/services/supabase/database';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { Concern, Profile } from '@/types/database.types';
import { ROLE_CONFIGS } from '@/config/roles';
import { InstitutionName } from '@/lib/institution';

const ReportConcern = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [concernType, setConcernType] = useState('');
  const [priority, setPriority] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [attachmentDialogOpen, setAttachmentDialogOpen] = useState(false);
  const [attachedFiles, setAttachedFiles] = useState<File[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pastConcerns, setPastConcerns] = useState<Concern[]>([]);
  const [sentBroadcasts, setSentBroadcasts] = useState<any[]>([]);
  const [loadingConcerns, setLoadingConcerns] = useState(true);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [statusDrafts, setStatusDrafts] = useState<Record<string, Concern['status']>>({});
  const [savingConcernId, setSavingConcernId] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const { toast } = useToast();
  const isAdminDesk = ['admin', 'principal'].includes(user?.role ?? '');

  // Parent & Child Context
  const [linkedChildren, setLinkedChildren] = useState<Profile[]>([]);
  const [selectedChildId, setSelectedChildId] = useState<string>('general');

  // 1. If Parent, load linked children
  useEffect(() => {
    async function loadChildren() {
      if (!user?.id) return;
      if (user.role === 'parent') {
        const links = await db.getLinkedStudentsForParent(user.id);
        const children = links.map(l => l.student).filter(Boolean) as Profile[];
        setLinkedChildren(children);
        if (children.length > 0) {
          setSelectedChildId(children[0].id);
        }
      }
    }
    loadChildren();
  }, [user?.id, user?.role]);

  // 2. Load Concerns (all concerns for Admin/Principal desk; own concerns for Student/Parent)
  const loadPastConcerns = useCallback(async () => {
    if (!user?.id) {
      setLoadingConcerns(false);
      return;
    }
    try {
      if (isAdminDesk) {
        const [data, broadcastRes] = await Promise.all([
          db.getConcerns().catch(() => [] as Concern[]),
          db.listAdminStudentConcerns().catch(() => ({ concerns: [] })),
        ]);
        setPastConcerns(data || []);
        setSentBroadcasts(Array.isArray(broadcastRes?.concerns) ? broadcastRes.concerns : []);
      } else {
        const childIds = linkedChildren.map(c => c.id);
        const data = await db.getStudentConcerns(user.id, childIds);
        setPastConcerns(data || []);
        setSentBroadcasts([]);
      }
    } catch (err) {
      console.warn('Failed to load student concerns:', err);
      setPastConcerns([]);
    } finally {
      setLoadingConcerns(false);
    }
  }, [user?.id, linkedChildren, isAdminDesk]);

  useEffect(() => {
    loadPastConcerns();
  }, [loadPastConcerns]);

  // Real-time synchronization for complaint status updates
  useRealtimeSubscription({
    table: 'concerns',
    onChange: loadPastConcerns,
    onReconnect: loadPastConcerns,
  });

  const concernTypes = [
    { value: 'academic', label: 'Academic Issue' },
    { value: 'bullying', label: 'Bullying/Harassment' },
    { value: 'safety', label: 'Safety Concern' },
    { value: 'transportation', label: 'Transportation' },
    { value: 'facility', label: 'Facility/Infrastructure' },
    { value: 'teacher', label: 'Teacher/Staff Concern' },
    { value: 'other', label: 'Other' }
  ];

  const priorities = [
    { value: 'low', label: 'Low - General inquiry' },
    { value: 'medium', label: 'Medium - Needs attention' },
    { value: 'high', label: 'High - Urgent response needed' },
    { value: 'critical', label: 'Critical - Immediate action required' }
  ];

  const handleSubmitConcern = async () => {
    if (!concernType || !priority || !subject.trim() || !description.trim()) {
      toast({
        title: "Please complete all required fields",
        description: "Make sure you've filled in all required information.",
        variant: "destructive",
      });
      return;
    }

    setIsSubmitting(true);
    try {
      // 1. Upload attached files to Supabase Storage if any
      const uploadedUrls: string[] = [];
      for (const file of attachedFiles) {
        const { url } = await storageService.uploadFile('attachments', user?.id || 'anonymous', file);
        if (url) uploadedUrls.push(url);
      }

      // 2. If Admin / Principal is submitting from Student Concerns Desk, broadcast to ALL students
      if (isAdminDesk) {
        const res = await db.publishAdminStudentConcern({
          concern_type: concernType,
          priority,
          subject: subject.trim(),
          description: description.trim(),
          attachments: uploadedUrls,
          is_anonymous: isAnonymous,
          sender_name: user?.name || 'Administration',
        });

        toast({
          title: 'Concern sent to all students',
          description: `Published to the Student Portal "Admin Concerns" section${
            typeof res?.notifiedCount === 'number' && res.notifiedCount > 0
              ? ` and notified ${res.notifiedCount} student(s).`
              : '.'
          }`,
        });

        setConcernType('');
        setPriority('');
        setSubject('');
        setDescription('');
        setIsAnonymous(false);
        setAttachedFiles([]);

        await loadPastConcerns();
        return;
      }

      // 3. Resolve student_id: For student, it's user.id. For parent, it's the selected child
      const targetStudentId = isAnonymous 
        ? undefined 
        : (user?.role === 'parent' ? (selectedChildId && selectedChildId !== 'general' ? selectedChildId : undefined) : user?.id);

      const targetUserName = isAnonymous 
        ? 'Anonymous' 
        : (user?.name || (user?.role === 'parent' ? 'Parent' : 'Student'));

      // 3. Save to Supabase concerns table
      const created = await db.createConcern({
        student_id: targetStudentId,
        user_id: isAnonymous ? undefined : user?.id,
        user_name: targetUserName,
        concern_type: concernType,
        priority: priority as any,
        subject: subject.trim(),
        description: description.trim(),
        is_anonymous: isAnonymous,
        status: 'Pending',
        attachments: uploadedUrls,
      });

      // 4. Notify the student's department HOD only (non-anonymous)
      if (!isAnonymous && created?.id) {
        try {
          await db.notifyDepartmentHodConcern(created.id);
        } catch (notifErr) {
          console.warn('Department HOD concern notification skipped:', notifErr);
        }
      }

      // 5. Dispatch real-time notifications to administrators
      try {
        const admins = (await db.getAllProfiles()).filter(p => p.role === 'principal' || p.role === 'admin');
        for (const adm of admins) {
          await db.createNotification({
            user_id: adm.id,
            title: `Concern Submitted: ${subject.trim()}`,
            message: `${targetUserName} submitted a ${priority} priority concern.`,
            type: 'warning',
            priority: priority === 'critical' ? 'high' : 'medium',
            is_read: false
          });
        }
      } catch (notifErr) {
        console.warn('Realtime admin notification fallback:', notifErr);
      }

      toast({
        title: "Concern submitted successfully",
        description: "Your concern has been securely saved and will be reviewed by college administration.",
      });

      // Reset form fields
      setConcernType('');
      setPriority('');
      setSubject('');
      setDescription('');
      setIsAnonymous(false);
      setAttachedFiles([]);

      await loadPastConcerns();
    } catch (err: any) {
      toast({
        title: "Submission Error",
        description: err.message || "Failed to submit concern. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAdminConcernReply = async (concern: Concern) => {
    const nextStatus = statusDrafts[concern.id] || concern.status || 'Pending';
    const notes = (replyDrafts[concern.id] ?? concern.resolution_notes ?? '').trim();
    setSavingConcernId(concern.id);
    try {
      await db.updateConcernStatus(concern.id, nextStatus, notes || undefined);
      toast({
        title: 'Reply sent',
        description: `Concern updated to ${nextStatus}${notes ? ' and reply sent to the student.' : '.'}`,
      });
      await loadPastConcerns();
    } catch (err: any) {
      toast({
        title: 'Failed to send reply',
        description: err?.message || 'Could not update concern.',
        variant: 'destructive',
      });
    } finally {
      setSavingConcernId(null);
    }
  };

  const handleAttachmentsAdded = (files: File[]) => {
    setAttachedFiles(prev => [...prev, ...files]);
  };

  const getPriorityColor = (value: string) => {
    switch (value) {
      case 'critical': return 'text-red-600';
      case 'high': return 'text-orange-600';
      case 'medium': return 'text-yellow-600';
      case 'low': return 'text-green-600';
      default: return 'text-muted-foreground';
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status?.toLowerCase()) {
      case 'resolved':
        return <Badge variant="secondary" className="bg-emerald-50 text-emerald-700 border-emerald-300">Resolved</Badge>;
      case 'under review':
      case 'investigating':
        return <Badge variant="secondary" className="bg-blue-50 text-blue-700 border-blue-300">Under Review</Badge>;
      default:
        return <Badge variant="outline" className="text-amber-600 border-amber-300">Pending Review</Badge>;
    }
  };

  const handleBack = () => {
    if (window.history.state?.idx > 0) {
      navigate(-1);
    } else {
      const userHome = user ? (ROLE_CONFIGS[user.role]?.home || `/dashboard/${user.role}`) : '/';
      navigate(userHome, { replace: true });
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="w-full border-b bg-card/50 backdrop-blur-sm">
        <div className="w-full px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-4 min-w-0">
              <Button 
                variant="ghost" 
                size="icon" 
                onClick={handleBack}
                className="shrink-0"
              >
                <ArrowLeft className="h-4 w-4" />
              </Button>
              <div className="min-w-0">
                <h1 className="text-2xl font-bold text-foreground truncate">
                  {isAdminDesk ? 'Student Concerns Desk' : 'Report Concern'}
                </h1>
                <p className="text-xs text-muted-foreground"><InstitutionName /> Grievance Redressal</p>
              </div>
            </div>
            <Button
              variant={showHistory ? 'default' : 'outline'}
              size="sm"
              className="shrink-0"
              onClick={() => setShowHistory((prev) => !prev)}
            >
              {showHistory ? (
                <>
                  <Send className="h-4 w-4 mr-1.5" />
                  Submit Form
                </>
              ) : (
                <>
                  <History className="h-4 w-4 mr-1.5" />
                  History ({isAdminDesk ? sentBroadcasts.length + pastConcerns.length : pastConcerns.length})
                </>
              )}
            </Button>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6">
        <div className="max-w-2xl mx-auto space-y-6">
          {!showHistory && (
            <>
          <Alert>
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>
              Your concern will be reviewed by college administration. For emergencies, please contact the campus security or college office directly at (555) 123-4567.
            </AlertDescription>
          </Alert>

          <Card>
            <CardHeader>
              <CardTitle>Submit a Concern</CardTitle>
              <CardDescription>
                Submit academic, facility, safety, or personal concerns directly to administration
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* Linked Child Selection for Parent */}
              {user?.role === 'parent' && linkedChildren.length > 0 && !isAnonymous && (
                <div className="space-y-2">
                  <Label htmlFor="child-select">Pertaining to Student (Optional)</Label>
                  <Select value={selectedChildId} onValueChange={setSelectedChildId}>
                    <SelectTrigger id="child-select">
                      <SelectValue placeholder="Select child or leave general" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="general">General / Institution-wide</SelectItem>
                      {linkedChildren.map(child => (
                        <SelectItem key={child.id} value={child.id}>
                          {child.name} ({child.class_name || 'Class'})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="concern-type">Type of Concern</Label>
                  <Select value={concernType} onValueChange={setConcernType}>
                    <SelectTrigger id="concern-type">
                      <SelectValue placeholder="Select concern type" />
                    </SelectTrigger>
                    <SelectContent>
                      {concernTypes.map((type) => (
                        <SelectItem key={type.value} value={type.value}>
                          {type.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="priority">Priority Level</Label>
                  <Select value={priority} onValueChange={setPriority}>
                    <SelectTrigger id="priority">
                      <SelectValue placeholder="Select priority" />
                    </SelectTrigger>
                    <SelectContent>
                      {priorities.map((p) => (
                        <SelectItem key={p.value} value={p.value}>
                          <span className={getPriorityColor(p.value)}>
                            {p.label}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="subject">Subject</Label>
                <Input
                  id="subject"
                  placeholder="Brief summary of your concern"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="description">Detailed Description</Label>
                <Textarea
                  id="description"
                  placeholder="Please provide a detailed description of your concern, including any relevant dates, times, and people involved..."
                  className="min-h-[150px]"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              <div className="space-y-4">
                <div className="flex items-center space-x-2">
                  <Checkbox 
                    id="anonymous" 
                    checked={isAnonymous}
                    onCheckedChange={(checked) => setIsAnonymous(checked === true)}
                  />
                  <Label htmlFor="anonymous" className="text-sm">
                    Submit anonymously (your identity will not be shared)
                  </Label>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <Button 
                      type="button"
                      variant="outline" 
                      size="sm"
                      onClick={() => setAttachmentDialogOpen(true)}
                    >
                      <Upload className="h-4 w-4 mr-2" />
                      Attach Evidence ({attachedFiles.length})
                    </Button>
                    <span className="text-xs text-muted-foreground">
                      Optional: Photos, documents, or supporting files
                    </span>
                  </div>
                  
                  {attachedFiles.length > 0 && (
                    <div className="text-xs text-muted-foreground">
                      {attachedFiles.length} file(s) attached: {attachedFiles.map(f => f.name).join(', ')}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex gap-3 pt-4">
                <Button onClick={handleSubmitConcern} className="flex-1" disabled={isSubmitting}>
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Submitting...
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4 mr-2" />
                      Submit Concern
                    </>
                  )}
                </Button>
                <Button variant="outline" onClick={handleBack} disabled={isSubmitting}>
                  Cancel
                </Button>
              </div>
            </CardContent>
          </Card>
            </>
          )}

          {/* Separate History View (opened via History button) */}
          {showHistory && (
            <div className="space-y-6">
              {isAdminDesk && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-lg flex items-center justify-between">
                      <span className="flex items-center gap-2">
                        <Send className="w-5 h-5 text-primary" />
                        Sent to All Students
                      </span>
                      <Badge variant="outline">{sentBroadcasts.length}</Badge>
                    </CardTitle>
                    <CardDescription>
                      Concern messages published from this desk to every student&apos;s Admin Concerns section
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {loadingConcerns ? (
                      <div className="flex justify-center py-6">
                        <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                      </div>
                    ) : sentBroadcasts.length === 0 ? (
                      <p className="text-sm text-muted-foreground py-4 text-center">
                        No concern messages sent to all students yet.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {sentBroadcasts.map((b) => (
                          <div key={b.id} className="border rounded-lg p-3 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-sm">{b.subject}</span>
                              <Badge variant="secondary" className="text-[10px] capitalize">{b.priority || 'medium'}</Badge>
                            </div>
                            <p className="text-xs text-muted-foreground whitespace-pre-wrap">{b.description}</p>
                            <div className="flex items-center justify-between pt-1 border-t text-xs text-muted-foreground">
                              <span className="capitalize">Type: {b.concern_type || 'general'} • Sent by {b.created_by_name || 'Administration'}</span>
                              <span>{b.created_at ? new Date(b.created_at).toLocaleDateString() : '—'}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <MessageSquare className="w-5 h-5 text-primary" />
                  {isAdminDesk ? 'Student Concerns Desk — Incoming Messages' : 'Your Submitted Concerns'}
                </span>
                <Badge variant="outline">{pastConcerns.length}</Badge>
              </CardTitle>
              <CardDescription>
                {isAdminDesk
                  ? 'Review student concerns, update status, and send official replies directly to students'
                  : 'Track live status updates and administrative resolutions'}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {loadingConcerns ? (
                <div className="flex justify-center py-6">
                  <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                </div>
              ) : pastConcerns.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4 text-center">
                  {isAdminDesk ? 'No student concerns submitted yet.' : 'You have not submitted any concerns yet.'}
                </p>
              ) : (
                <div className="space-y-3">
                  {pastConcerns.map((c) => {
                    const currentStatus = statusDrafts[c.id] || c.status || 'Pending';
                    const currentReply = replyDrafts[c.id] ?? c.resolution_notes ?? '';
                    return (
                    <div key={c.id} className="border rounded-lg p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm">{c.subject}</span>
                        {getStatusBadge(c.status)}
                      </div>
                      {isAdminDesk && (
                        <p className="text-xs font-medium text-foreground/80">
                          From: {c.is_anonymous ? 'Anonymous' : (c.user_name || c.student_name || 'Student')}
                        </p>
                      )}
                      <p className="text-xs text-muted-foreground whitespace-pre-wrap">{c.description}</p>
                      {!isAdminDesk && c.resolution_notes && (
                        <div className="p-2.5 rounded-md bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs">
                          <p className="font-semibold text-emerald-700 dark:text-emerald-400">Official Reply</p>
                          <p className="text-foreground mt-0.5 whitespace-pre-line">{c.resolution_notes}</p>
                        </div>
                      )}
                      {isAdminDesk && (
                        <div className="pt-2 border-t space-y-2">
                          <Textarea
                            value={currentReply}
                            onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))}
                            placeholder="Write reply message to the student..."
                            rows={2}
                            className="text-xs"
                          />
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <Select
                              value={currentStatus}
                              onValueChange={(v) => setStatusDrafts((prev) => ({ ...prev, [c.id]: v as Concern['status'] }))}
                            >
                              <SelectTrigger className="w-full sm:w-44 h-8 text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="Pending">Pending</SelectItem>
                                <SelectItem value="In Progress">In Progress</SelectItem>
                                <SelectItem value="Resolved">Resolved</SelectItem>
                                <SelectItem value="Dismissed">Dismissed</SelectItem>
                              </SelectContent>
                            </Select>
                            <Button
                              size="sm"
                              className="h-8 text-xs"
                              disabled={savingConcernId === c.id}
                              onClick={() => void handleAdminConcernReply(c)}
                            >
                              {savingConcernId === c.id ? (
                                <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> Sending...</>
                              ) : (
                                <><Send className="w-3.5 h-3.5 mr-1.5" /> Save &amp; Send Reply</>
                              )}
                            </Button>
                          </div>
                        </div>
                      )}
                      <div className="flex items-center justify-between pt-1 border-t text-xs text-muted-foreground">
                        <span className="capitalize">Type: {c.concern_type} • Priority: {c.priority}</span>
                        <span>{new Date(c.created_at || Date.now()).toLocaleDateString()}</span>
                      </div>
                    </div>
                  );})}
                </div>
              )}
            </CardContent>
          </Card>
            </div>
          )}
        </div>
      </main>

      <AttachmentDialog
        open={attachmentDialogOpen}
        onOpenChange={setAttachmentDialogOpen}
        onAttachmentsAdded={handleAttachmentsAdded}
        title="Attach Evidence"
        description="Upload photos, documents, or other files that support your concern"
        acceptedTypes={['.pdf', '.doc', '.docx', '.jpg', '.jpeg', '.png', '.gif', '.txt', '.mp4', '.mov']}
        maxFiles={10}
        maxSizePerFile={25}
      />
    </div>
  );
};

export default ReportConcern;
