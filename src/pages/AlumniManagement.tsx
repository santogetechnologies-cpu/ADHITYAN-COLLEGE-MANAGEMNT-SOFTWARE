import { useState, useEffect, useCallback } from 'react';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { Navigation } from '@/components/Navigation';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Search, Users, Calendar, DollarSign, Heart, Plus, Filter, Download, Loader2, Pencil, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { AlumniMentorship } from '@/components/alumni/AlumniMentorship';
import { AlumniDonations } from '@/components/alumni/AlumniDonations';
import { AlumniSettingsPanel } from '@/components/alumni/AlumniSettingsPanel';
import { alumniConfigService, type AlumniConfig, DEFAULT_ALUMNI_CONFIG } from '@/services/alumniConfigService';
import { useAuth } from '@/context/AuthContext';
import { alumniService } from '@/services/alumniService';
import { exportToCSV } from '@/lib/exportUtils';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { EventCreationDialog } from '@/components/alumni/EventCreationDialog';
import { AddAlumniDialog } from '@/components/alumni/AddAlumniDialog';
import { db } from '@/services/supabase/database';
import { AlumniProfile, AlumniEvent } from '@/types/database.types';

export default function AlumniManagement() {
  const { user } = useAuth();
  const canConfigure = user?.role === 'admin' || user?.role === 'principal';
  const [alumniConfig, setAlumniConfig] = useState<AlumniConfig>(DEFAULT_ALUMNI_CONFIG);
  const [alumniList, setAlumniList] = useState<AlumniProfile[]>([]);
  const [eventsList, setEventsList] = useState<AlumniEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [deptFilter, setDeptFilter] = useState('all');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 10;
  const [editingAlumni, setEditingAlumni] = useState<AlumniProfile | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const { toast } = useToast();

  const loadDonationsTotal = useCallback(() => {
    alumniService
      .listDonations()
      .then((d) =>
        setDonationsYear(
          d
            .filter((x) => x.status === 'Received' && new Date(x.donated_at).getFullYear() === new Date().getFullYear())
            .reduce((t, x) => t + x.amount, 0)
        )
      )
      .catch(() => setDonationsYear(0));
  }, []);
  useEffect(() => { loadDonationsTotal(); }, [loadDonationsTotal]);

  const loadConfig = useCallback(() => {
    alumniConfigService.getConfig().then(setAlumniConfig).catch(() => {});
  }, []);
  useEffect(() => { loadConfig(); }, [loadConfig]);

  const [donationsYear, setDonationsYear] = useState(0);

  const loadAlumniData = useCallback(async () => {
      try {
        const [profiles, events] = await Promise.all([
          db.getAlumniProfiles(),
          db.getAlumniEvents()
        ]);

        if (profiles && profiles.length > 0) {
          setAlumniList(profiles);
        } else {
          setAlumniList([]);
        }

        if (events && events.length > 0) {
          setEventsList(events);
        } else {
          setEventsList([]);
        }
      } catch (err) {
        console.error('Failed to load alumni data:', err);
      } finally {
        setLoading(false);
      }
  }, []);

  useEffect(() => {
    loadAlumniData();
  }, [loadAlumniData]);

  // Real-time synchronization for alumni directory and networking events
  useRealtimeSubscription({ table: 'alumni_profiles', onChange: loadAlumniData, onReconnect: loadAlumniData });
  useRealtimeSubscription({ table: 'alumni_events', onChange: loadAlumniData, onReconnect: loadAlumniData });

  const handleAlumniAdded = (newAlumni: AlumniProfile) => {
    setAlumniList(prev => [newAlumni, ...prev]);
  };

  const filteredAlumni = alumniList.filter((a) => {
    const fullName = `${a.first_name} ${a.last_name}`.toLowerCase();
    const query = searchQuery.toLowerCase();
    if (statusFilter !== 'all' && a.status !== statusFilter) return false;
    if (deptFilter !== 'all' && a.department !== deptFilter) return false;
    return (
      fullName.includes(query) ||
      (a.department && a.department.toLowerCase().includes(query)) ||
      (a.company && a.company.toLowerCase().includes(query)) ||
      (a.current_position && a.current_position.toLowerCase().includes(query))
    );
  });

  const totalPages = Math.max(1, Math.ceil(filteredAlumni.length / PAGE_SIZE));
  const paginatedAlumni = filteredAlumni.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  useEffect(() => { setPage(1); }, [searchQuery, statusFilter, deptFilter]);

  const handleSaveEditAlumni = async () => {
    if (!editingAlumni) return;
    if (!editingAlumni.first_name?.trim() || !editingAlumni.email?.trim()) {
      toast({ title: 'First name and email are required', variant: 'destructive' });
      return;
    }
    setSavingEdit(true);
    try {
      await alumniService.updateAlumniProfile(editingAlumni.id, {
        first_name: editingAlumni.first_name.trim(),
        last_name: editingAlumni.last_name?.trim() || '',
        email: editingAlumni.email.trim(),
        phone: editingAlumni.phone || null,
        roll_number: editingAlumni.roll_number || null,
        department: editingAlumni.department,
        graduation_year: editingAlumni.graduation_year,
        current_position: editingAlumni.current_position || null,
        company: editingAlumni.company || null,
        location: editingAlumni.location || null,
        status: editingAlumni.status,
      });
      toast({ title: 'Alumni profile updated' });
      setEditingAlumni(null);
      await loadAlumniData();
    } catch (e: any) {
      toast({ title: 'Update failed', description: e?.message || 'Could not update profile', variant: 'destructive' });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteAlumni = async (id: string) => {
    try {
      await alumniService.deleteAlumniProfile(id);
      toast({ title: 'Alumni profile deleted' });
      await loadAlumniData();
    } catch (e: any) {
      toast({ title: 'Delete failed', description: e?.message || 'Could not delete profile', variant: 'destructive' });
    }
  };

  const totalCount = alumniList.length;
  const activeCount = alumniList.filter(a => a.status === 'Active' || a.status === 'Mentor').length;
  const upcomingEventsCount = eventsList.filter(e => e.status === 'Upcoming' || e.status === 'Ongoing').length;

  return (
    <Navigation className="min-h-screen bg-background">
      <main className="container mx-auto px-4 py-6">
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold">
                {alumniConfig.institutionName ? `${alumniConfig.institutionName} — Alumni Management` : 'Alumni Management'}
              </h1>
              <p className="text-muted-foreground">
                Manage alumni directory, events, donations, and mentorship programs
              </p>
            </div>
            <AddAlumniDialog onAlumniAdded={handleAlumniAdded}>
              <Button>
                <Plus className="w-4 h-4 mr-2" />
                Add Alumni
              </Button>
            </AddAlumniDialog>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Total Alumni</CardTitle>
                <Users className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{totalCount}</div>
                <p className="text-xs text-muted-foreground">In the directory</p>
              </CardContent>
            </Card>
            
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Active Members</CardTitle>
                <Heart className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{activeCount}</div>
                <p className="text-xs text-muted-foreground">Active or mentoring</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Donations This Year</CardTitle>
                <DollarSign className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">₹{donationsYear.toLocaleString('en-IN')}</div>
                <p className="text-xs text-muted-foreground">Received this calendar year</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Upcoming Events</CardTitle>
                <Calendar className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{upcomingEventsCount}</div>
                <p className="text-xs text-muted-foreground">Scheduled in system</p>
              </CardContent>
            </Card>
          </div>

          <Tabs defaultValue="directory" className="space-y-4">
            <TabsList>
              <TabsTrigger value="directory">Alumni Directory</TabsTrigger>
              <TabsTrigger value="events">Events & Programs</TabsTrigger>
              <TabsTrigger value="donations">Donations & Sponsorship</TabsTrigger>
              <TabsTrigger value="mentorship">Mentorship Program</TabsTrigger>
              {canConfigure && <TabsTrigger value="settings">Alumni Settings</TabsTrigger>}
            </TabsList>

            <TabsContent value="directory" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle>Alumni Directory</CardTitle>
                  <CardDescription>Browse and manage alumni profiles</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center space-x-2 mb-4">
                    <div className="relative flex-1">
                      <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                      <Input 
                        placeholder="Search alumni by name, company, position, department..." 
                        className="pl-8" 
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                      />
                    </div>
                    <Select value={deptFilter} onValueChange={setDeptFilter}>
                      <SelectTrigger className="w-48">
                        <SelectValue placeholder="All Departments" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Departments</SelectItem>
                        {Array.from(
                          new Set([
                            ...alumniConfig.departments,
                            ...alumniList.map((a) => a.department).filter(Boolean),
                          ])
                        )
                          .sort()
                          .map((d) => (
                            <SelectItem key={d} value={d}>{d}</SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                    <Select value={statusFilter} onValueChange={setStatusFilter}>
                      <SelectTrigger className="w-36"><Filter className="w-4 h-4 mr-2" /><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All statuses</SelectItem>
                        <SelectItem value="Active">Active</SelectItem>
                        <SelectItem value="Mentor">Mentor</SelectItem>
                        <SelectItem value="Inactive">Inactive</SelectItem>
                      </SelectContent>
                    </Select>
                    <Button variant="outline" disabled={filteredAlumni.length === 0} onClick={() => exportToCSV('alumni-directory', ['Name', 'Batch', 'Department', 'Position', 'Company', 'Location', 'Email', 'Phone', 'Status'], filteredAlumni.map((a) => [`${a.first_name} ${a.last_name}`, a.graduation_year, a.department, a.current_position, a.company, a.location, a.email, a.phone, a.status]))}>
                      <Download className="w-4 h-4 mr-2" />
                      Export
                    </Button>
                  </div>
                  
                  {loading ? (
                    <div className="flex justify-center items-center py-8">
                      <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
                    </div>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Name</TableHead>
                          <TableHead>Batch</TableHead>
                          <TableHead>Department</TableHead>
                          <TableHead>Current Position</TableHead>
                          <TableHead>Location</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredAlumni.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={7} className="text-center py-4 text-muted-foreground">
                              No alumni found.
                            </TableCell>
                          </TableRow>
                        ) : (
                          paginatedAlumni.map((alumnus) => (
                            <TableRow key={alumnus.id}>
                              <TableCell className="font-medium">
                                {alumnus.first_name} {alumnus.last_name}
                              </TableCell>
                              <TableCell>{alumnus.graduation_year || 'N/A'}</TableCell>
                              <TableCell>{alumnus.department}</TableCell>
                              <TableCell>
                                {alumnus.current_position ? `${alumnus.current_position}${alumnus.company ? ` at ${alumnus.company}` : ''}` : '-'}
                              </TableCell>
                              <TableCell>{alumnus.location || 'N/A'}</TableCell>
                              <TableCell>
                                <Badge variant={alumnus.status === 'Active' ? 'secondary' : alumnus.status === 'Mentor' ? 'default' : 'outline'}>
                                  {alumnus.status}
                                </Badge>
                              </TableCell>
                              <TableCell className="flex items-center gap-1">
                                <Button variant="ghost" size="sm" onClick={() => setEditingAlumni(alumnus)} title="Edit">
                                  <Pencil className="w-4 h-4" />
                                </Button>
                                <Button variant="ghost" size="sm" className="text-destructive" onClick={() => handleDeleteAlumni(alumnus.id)} title="Delete">
                                  <Trash2 className="w-4 h-4" />
                                </Button>
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  )}
                  {!loading && totalPages > 1 && (
                    <div className="flex items-center justify-between pt-4 text-xs text-muted-foreground">
                      <span>Page {page} of {totalPages} ({filteredAlumni.length} alumni)</span>
                      <div className="flex gap-2">
                        <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                        <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="events" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle>Alumni Events & Programs</CardTitle>
                  <CardDescription>Organize reunions, guest lectures, and networking events</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="flex justify-between items-center mb-4">
                    <div className="flex items-center space-x-2">
                      <EventCreationDialog onSaved={loadAlumniData}>
                        <Button>
                          <Plus className="w-4 h-4 mr-2" />
                          Create Event
                        </Button>
                      </EventCreationDialog>
                    </div>
                  </div>
                  
                  <div className="grid gap-4 md:grid-cols-2">
                    {eventsList.map((ev) => (
                      <Card key={ev.id}>
                        <CardHeader>
                          <div className="flex items-center justify-between">
                            <CardTitle className="text-lg">{ev.title}</CardTitle>
                            <Badge variant={ev.status === 'Upcoming' ? 'default' : ev.status === 'Ongoing' ? 'secondary' : 'outline'}>
                              {ev.status}
                            </Badge>
                          </div>
                          <CardDescription>
                            {ev.event_date} • {ev.location}
                          </CardDescription>
                        </CardHeader>
                        <CardContent>
                          <p className="text-sm text-muted-foreground mb-3">
                            {ev.description}
                          </p>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm">{ev.attendees_count} Registered</span>
                            <div className="flex items-center gap-1">
                              <Select value={ev.status} onValueChange={async (v) => { try { await alumniService.setEventStatus(ev.id, v); await loadAlumniData(); } catch (e: any) { toast({ title: 'Not updated', description: e.message, variant: 'destructive' }); } }}>
                                <SelectTrigger className="h-8 w-32"><SelectValue /></SelectTrigger>
                                <SelectContent>{['Planning', 'Upcoming', 'Ongoing', 'Completed'].map((x) => <SelectItem key={x} value={x}>{x}</SelectItem>)}</SelectContent>
                              </Select>
                              <EventCreationDialog isEdit eventId={ev.id} initialEvent={ev} onSaved={loadAlumniData}>
                                <Button size="icon" variant="ghost" className="h-8 w-8" title="Edit event">
                                  <Pencil className="w-4 h-4" />
                                </Button>
                              </EventCreationDialog>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8 text-destructive"
                                title="Delete event"
                                onClick={async () => {
                                  try {
                                    await alumniService.deleteEvent(ev.id);
                                    toast({ title: 'Event deleted' });
                                    await loadAlumniData();
                                  } catch (e: any) {
                                    toast({ title: 'Delete failed', description: e.message, variant: 'destructive' });
                                  }
                                }}
                              >
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="donations" className="space-y-4"><AlumniDonations alumni={alumniList} onChanged={loadDonationsTotal} /></TabsContent>
            <TabsContent value="mentorship" className="space-y-4"><AlumniMentorship alumni={alumniList} /></TabsContent>
            {canConfigure && (
              <TabsContent value="settings" className="space-y-4">
                <AlumniSettingsPanel onSaved={loadConfig} />
              </TabsContent>
            )}
          </Tabs>
        </div>
      </main>

      <Dialog open={!!editingAlumni} onOpenChange={(o) => { if (!o) setEditingAlumni(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Alumni Profile</DialogTitle>
          </DialogHeader>
          {editingAlumni && (
            <div className="grid grid-cols-2 gap-3 text-xs py-2">
              <div>
                <Label>First Name *</Label>
                <Input value={editingAlumni.first_name} onChange={(e) => setEditingAlumni({ ...editingAlumni, first_name: e.target.value })} className="mt-1" />
              </div>
              <div>
                <Label>Last Name</Label>
                <Input value={editingAlumni.last_name} onChange={(e) => setEditingAlumni({ ...editingAlumni, last_name: e.target.value })} className="mt-1" />
              </div>
              <div>
                <Label>Email *</Label>
                <Input type="email" value={editingAlumni.email} onChange={(e) => setEditingAlumni({ ...editingAlumni, email: e.target.value })} className="mt-1" />
              </div>
              <div>
                <Label>Phone</Label>
                <Input type="tel" value={editingAlumni.phone || ''} onChange={(e) => setEditingAlumni({ ...editingAlumni, phone: e.target.value })} className="mt-1" />
              </div>
              <div>
                <Label>Register Number</Label>
                <Input value={editingAlumni.roll_number || ''} onChange={(e) => setEditingAlumni({ ...editingAlumni, roll_number: e.target.value })} className="mt-1" />
              </div>
              <div>
                <Label>Graduation Year</Label>
                <Input value={editingAlumni.graduation_year || ''} onChange={(e) => setEditingAlumni({ ...editingAlumni, graduation_year: e.target.value })} className="mt-1" />
              </div>
              <div className="col-span-2">
                <Label>Department</Label>
                <Input value={editingAlumni.department || ''} onChange={(e) => setEditingAlumni({ ...editingAlumni, department: e.target.value })} className="mt-1" />
              </div>
              <div>
                <Label>Position</Label>
                <Input value={editingAlumni.current_position || ''} onChange={(e) => setEditingAlumni({ ...editingAlumni, current_position: e.target.value })} className="mt-1" />
              </div>
              <div>
                <Label>Company</Label>
                <Input value={editingAlumni.company || ''} onChange={(e) => setEditingAlumni({ ...editingAlumni, company: e.target.value })} className="mt-1" />
              </div>
              <div>
                <Label>Location</Label>
                <Input value={editingAlumni.location || ''} onChange={(e) => setEditingAlumni({ ...editingAlumni, location: e.target.value })} className="mt-1" />
              </div>
              <div>
                <Label>Status</Label>
                <Select value={editingAlumni.status} onValueChange={(v: any) => setEditingAlumni({ ...editingAlumni, status: v })}>
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Active">Active</SelectItem>
                    <SelectItem value="Mentor">Mentor</SelectItem>
                    <SelectItem value="Inactive">Inactive</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingAlumni(null)}>Cancel</Button>
            <Button onClick={handleSaveEditAlumni} disabled={savingEdit}>
              {savingEdit ? 'Saving...' : 'Save Changes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Navigation>
  );
}
