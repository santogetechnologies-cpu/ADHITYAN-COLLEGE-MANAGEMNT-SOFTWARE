import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Bus,
  MapPin,
  Users,
  AlertTriangle,
  CheckCircle,
  Clock,
  QrCode,
  Navigation,
  Phone,
  Wrench,
  FileText,
  Loader2,
  Plus,
  Radio,
  Scan,
  RotateCcw,
  UserX,
  CheckCircle2,
} from 'lucide-react';
import { db } from '@/services/supabase/database';
import { exportToCSV, printDocument } from '@/lib/exportUtils';
import { TransportVehicle, TransportStop, StudentTransportLog, VehicleMaintenance } from '@/types/database.types';
import { useToast } from '@/hooks/use-toast';
import { campusOpsService } from '@/services/campusOpsService';
import { StudentSearchSelect } from '@/components/shared/StudentSearchSelect';

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

export default function TransportDriverDashboard() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Data states
  const [vehicles, setVehicles] = useState<TransportVehicle[]>([]);
  const [selectedVehicle, setSelectedVehicle] = useState<TransportVehicle | null>(null);
  const selectedVehicleIdRef = useRef<string | null>(null);
  const [stops, setStops] = useState<TransportStop[]>([]);
  const [studentLogs, setStudentLogs] = useState<StudentTransportLog[]>([]);
  const [maintenanceItems, setMaintenanceItems] = useState<VehicleMaintenance[]>([]);

  // Geolocation tracking state
  const [isTrackingGPS, setIsTrackingGPS] = useState(false);
  const [currentSpeed, setCurrentSpeed] = useState<number | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const hasNotifiedGPSRef = useRef(false);

  // Dialog States
  const [emergencyDialogOpen, setEmergencyDialogOpen] = useState(false);
  const [maintenanceDialogOpen, setMaintenanceDialogOpen] = useState(false);
  const [addStudentDialogOpen, setAddStudentDialogOpen] = useState(false);
  const [qrScannerDialogOpen, setQrScannerDialogOpen] = useState(false);
  const [locationDialogOpen, setLocationDialogOpen] = useState(false);
  const [qrInput, setQrInput] = useState('');

  // Form states
  const [emergencyMessage, setEmergencyMessage] = useState('Traffic delay / Engine check required');
  const [manualLocationForm, setManualLocationForm] = useState({
    current_location: '',
    eta_to_next_stop: '',
    status: 'active' as TransportVehicle['status'],
  });
  const [newMaintenance, setNewMaintenance] = useState({
    item: '',
    last_change: 'Today',
    next_due: 'In 30 days',
    status: 'good' as 'good' | 'warning' | 'overdue',
  });

  const [newStudentLog, setNewStudentLog] = useState({
    student_id: '' as string,
    student_name: '',
    class_name: 'B.VOC MLT - Semester 1',
    stop_name: '',
    status: 'waiting' as 'checked_in' | 'waiting' | 'absent' | 'dropped',
  });

  const loadVehicleDetails = useCallback(async (vehicleId: string) => {
    const [stopsData, logsData, maintData] = await Promise.all([
      db.getVehicleStops(vehicleId),
      db.getStudentTransportLogs(vehicleId),
      db.getVehicleMaintenance(vehicleId),
    ]);
    setStops(stopsData || []);
    setStudentLogs(logsData || []);
    setMaintenanceItems(maintData || []);
  }, []);

  const loadTransportData = useCallback(async () => {
    try {
      const allVehicles = await db.getTransportVehicles();
      setVehicles(allVehicles || []);

      const isDriver = ['driver', 'transport_driver'].includes(user?.role ?? '');
      const preserved = selectedVehicleIdRef.current
        ? allVehicles?.find(v => v.id === selectedVehicleIdRef.current)
        : null;
      const currentVehicle =
        preserved ||
        allVehicles?.find(v => v.driver_id === user?.id) ||
        (isDriver ? null : allVehicles?.[0]) ||
        null;

      setSelectedVehicle(currentVehicle);
      selectedVehicleIdRef.current = currentVehicle?.id ?? null;

      if (currentVehicle) {
        await loadVehicleDetails(currentVehicle.id);
      } else {
        setStops([]);
        setStudentLogs([]);
        setMaintenanceItems([]);
      }
    } catch (err) {
      console.error('Failed to load transport data:', err);
    } finally {
      setLoading(false);
    }
  }, [user, loadVehicleDetails]);

  useEffect(() => {
    loadTransportData();
  }, [loadTransportData]);

  // Clean up GPS watch on unmount
  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  // Real-time synchronization
  useRealtimeSubscription({ table: 'transport_vehicles', onChange: loadTransportData, onReconnect: loadTransportData });
  useRealtimeSubscription({ table: 'transport_stops', onChange: loadTransportData, onReconnect: loadTransportData });
  useRealtimeSubscription({ table: 'student_transport_logs', onChange: loadTransportData, onReconnect: loadTransportData });
  useRealtimeSubscription({ table: 'vehicle_maintenance', onChange: loadTransportData, onReconnect: loadTransportData });

  const handleSelectVehicle = async (vehicleId: string) => {
    const found = vehicles.find(v => v.id === vehicleId);
    if (!found) return;
    setSelectedVehicle(found);
    selectedVehicleIdRef.current = found.id;
    await loadVehicleDetails(found.id);
  };

  // Keep vehicle occupied_seats aligned with currently boarded students
  const syncOccupiedSeats = async (vehicleId: string, updatedLogs: StudentTransportLog[]) => {
    const boardedCount = updatedLogs.filter(l => l.status === 'checked_in').length;
    await db.updateTransportVehicleLocation(vehicleId, selectedVehicle?.current_location || 'In Transit', undefined, boardedCount);
  };

  // Real device GPS toggle
  const toggleGPSTracking = () => {
    if (!selectedVehicle) return;
    if (isTrackingGPS) {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      hasNotifiedGPSRef.current = false;
      setIsTrackingGPS(false);
      toast({ title: 'GPS Tracking Stopped', description: 'Location broadcast paused.' });
      return;
    }

    if (!('geolocation' in navigator)) {
      toast({ title: 'Geolocation Unsupported', description: 'Browser does not support GPS geolocation.', variant: 'destructive' });
      return;
    }

    hasNotifiedGPSRef.current = false;
    toast({ title: 'Requesting GPS Permission', description: 'Acquiring device GPS coordinates...' });

    const watchId = navigator.geolocation.watchPosition(
      async (pos) => {
        setIsTrackingGPS(true);
        const lat = pos.coords.latitude.toFixed(5);
        const lng = pos.coords.longitude.toFixed(5);
        const speedKmh = pos.coords.speed ? Math.round(pos.coords.speed * 3.6) : 0;
        setCurrentSpeed(speedKmh);

        const locString = `GPS: ${lat}° N, ${lng}° E (${speedKmh} km/h)`;
        if (selectedVehicle) {
          await db.updateTransportVehicleLocation(selectedVehicle.id, locString, 'On Schedule');
        }
        if (!hasNotifiedGPSRef.current) {
          hasNotifiedGPSRef.current = true;
          toast({ title: 'GPS Tracking Active', description: 'Bus live position broadcasted to Parents and Campus Admin.' });
        }
      },
      (err) => {
        console.warn('Geolocation error:', err.message);
        if (watchIdRef.current !== null) {
          navigator.geolocation.clearWatch(watchIdRef.current);
          watchIdRef.current = null;
        }
        hasNotifiedGPSRef.current = false;
        setIsTrackingGPS(false);
        toast({
          title: 'Location not available',
          description: 'Allow location access in the browser to share the bus position. Nothing was broadcast.',
          variant: 'destructive',
        });
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 }
    );

    watchIdRef.current = watchId;
  };

  // Manual status / location / ETA update
  const handleSaveManualLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVehicle) return;
    setSubmitting(true);
    try {
      const ok = await db.updateTransportVehicle(selectedVehicle.id, {
        current_location: manualLocationForm.current_location.trim() || selectedVehicle.current_location,
        eta_to_next_stop: manualLocationForm.eta_to_next_stop.trim() || selectedVehicle.eta_to_next_stop,
        status: manualLocationForm.status,
      });
      if (ok) {
        toast({ title: 'Vehicle Telemetry Updated', description: `Bus ${selectedVehicle.vehicle_number} status & location saved.` });
        setLocationDialogOpen(false);
        await loadTransportData();
      } else {
        toast({ title: 'Update Failed', description: 'Could not save vehicle status.', variant: 'destructive' });
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Advance Stop Status
  const handleUpdateStopStatus = async (stop: TransportStop) => {
    const nextStatus =
      stop.status === 'Upcoming' ? 'Current' :
      stop.status === 'Current' ? 'Completed' : 'Upcoming';
    try {
      const ok = await db.updateTransportStopStatus(stop.id, nextStatus as any);
      if (ok) {
        if (selectedVehicle && (nextStatus === 'Current' || nextStatus === 'Completed')) {
          const nextStopObj = stops.find(s => s.stop_order > stop.stop_order && s.status === 'Upcoming');
          const locText = nextStatus === 'Current' ? `At ${stop.stop_name}` : `Departed ${stop.stop_name}`;
          await db.updateTransportVehicleLocation(
            selectedVehicle.id,
            locText,
            nextStopObj?.scheduled_time || 'On Schedule'
          );
        }
        toast({ title: 'Route Updated', description: `${stop.stop_name} marked as ${nextStatus}.` });
        await loadTransportData();
      } else {
        toast({ title: 'Update Failed', description: 'Could not update stop status.', variant: 'destructive' });
      }
    } catch (err: any) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' });
    }
  };

  // Reset all route stops to Upcoming
  const handleResetAllStops = async () => {
    if (!selectedVehicle || stops.length === 0) return;
    setSubmitting(true);
    try {
      await Promise.all(stops.map(s => db.updateTransportStopStatus(s.id, 'Upcoming')));
      await db.updateTransportVehicleLocation(selectedVehicle.id, 'Campus Transit Depot', stops[0]?.scheduled_time || 'On Schedule');
      toast({ title: 'Route Reset', description: 'All stops reset to Upcoming for the next trip.' });
      await loadTransportData();
    } catch (err: any) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  // Student Check-In / Status Update
  const handleUpdateStudentStatus = async (logId: string, status: StudentTransportLog['status']): Promise<boolean> => {
    try {
      const ok = await db.updateStudentTransportLogStatus(logId, status);
      if (ok) {
        const nextLogs = studentLogs.map(l => (l.id === logId ? { ...l, status } : l));
        if (selectedVehicle) {
          await syncOccupiedSeats(selectedVehicle.id, nextLogs);
        }
        toast({ title: 'Student Status Updated', description: `Status changed to ${status.replace('_', ' ')}.` });
        await loadTransportData();
        return true;
      }
      toast({ title: 'Update Failed', description: 'Could not update rider status.', variant: 'destructive' });
      return false;
    } catch (err: any) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' });
      return false;
    }
  };

  // Add Student Rider
  const handleAddStudentRider = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVehicle) {
      toast({ title: 'No Vehicle Selected', description: 'Assign or select a bus first.', variant: 'destructive' });
      return;
    }
    if (!newStudentLog.student_name.trim() || !newStudentLog.stop_name.trim()) {
      toast({ title: 'Validation Error', description: 'Please select a student and assigned stop.', variant: 'destructive' });
      return;
    }
    const alreadyExists = studentLogs.some(
      l =>
        (newStudentLog.student_id && l.student_id === newStudentLog.student_id) ||
        l.student_name.toLowerCase() === newStudentLog.student_name.trim().toLowerCase()
    );
    if (alreadyExists) {
      toast({ title: 'Already Listed', description: `${newStudentLog.student_name} is already on today's rider list.`, variant: 'destructive' });
      return;
    }

    setSubmitting(true);
    try {
      const created = await db.createStudentTransportLog({
        vehicle_id: selectedVehicle.id,
        student_id: newStudentLog.student_id || undefined,
        student_name: newStudentLog.student_name.trim(),
        class_name: newStudentLog.class_name,
        stop_name: newStudentLog.stop_name.trim(),
        status: newStudentLog.status,
        date: new Date().toISOString().split('T')[0],
      });
      if (created) {
        toast({ title: 'Rider Added', description: `${created.student_name} registered for this route.` });
        setAddStudentDialogOpen(false);
        setNewStudentLog({
          student_id: '',
          student_name: '',
          class_name: 'B.VOC MLT - Semester 1',
          stop_name: stops[0]?.stop_name || '',
          status: 'waiting',
        });
        await loadTransportData();
      } else {
        toast({ title: 'Could Not Add Rider', description: 'Permission or validation error while saving rider.', variant: 'destructive' });
      }
    } catch (err: any) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  // Emergency Alert Broadcast
  const handleSendEmergencyAlert = async () => {
    if (!selectedVehicle) return;
    setSubmitting(true);
    try {
      const ok = await db.dispatchTransportEmergencyAlert({
        vehicleId: selectedVehicle.id,
        vehicleNumber: selectedVehicle.vehicle_number,
        routeName: selectedVehicle.route_name,
        message: emergencyMessage,
      });
      if (ok) {
        toast({
          title: 'EMERGENCY BROADCAST SENT',
          description: `Dispatched high-priority alert for Bus ${selectedVehicle.vehicle_number} to all parents and administration.`,
          variant: 'destructive',
        });
        setEmergencyDialogOpen(false);
        await loadTransportData();
      } else {
        toast({ title: 'Broadcast Failed', description: 'Could not send emergency alert.', variant: 'destructive' });
      }
    } catch (err: any) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  // Clear Emergency / Restore Active Status
  const handleClearEmergency = async () => {
    if (!selectedVehicle) return;
    setSubmitting(true);
    try {
      const ok = await db.updateTransportVehicle(selectedVehicle.id, { status: 'active' });
      if (ok) {
        toast({ title: 'Alert Cleared', description: `Bus ${selectedVehicle.vehicle_number} status restored to Active.` });
        await loadTransportData();
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Log Maintenance Activity
  const handleLogMaintenance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVehicle) {
      toast({ title: 'No Vehicle Selected', description: 'Select a vehicle first.', variant: 'destructive' });
      return;
    }
    if (!newMaintenance.item.trim()) {
      toast({ title: 'Validation Error', description: 'Item name required.', variant: 'destructive' });
      return;
    }
    setSubmitting(true);
    try {
      const created = await db.createVehicleMaintenance({
        vehicle_id: selectedVehicle.id,
        item: newMaintenance.item.trim(),
        last_change: newMaintenance.last_change,
        next_due: newMaintenance.next_due,
        status: newMaintenance.status,
      });
      if (created) {
        toast({ title: 'Maintenance Logged', description: `${created.item} logged successfully.` });
        setMaintenanceDialogOpen(false);
        setNewMaintenance({
          item: '',
          last_change: 'Today',
          next_due: 'In 30 days',
          status: 'good',
        });
        await loadTransportData();
      } else {
        toast({ title: 'Save Failed', description: 'Could not save maintenance entry.', variant: 'destructive' });
      }
    } catch (err: any) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateMaintenanceStatus = async (id: string, status: VehicleMaintenance['status']) => {
    const ok = await db.updateVehicleMaintenanceStatus(id, status);
    if (ok) {
      toast({ title: 'Maintenance Updated', description: `Status set to ${status}.` });
      await loadTransportData();
    } else {
      toast({ title: 'Update Failed', description: 'Could not update maintenance status.', variant: 'destructive' });
    }
  };

  // QR Code lookup & Check-in
  const handleQrLookup = async () => {
    const q = qrInput.trim().toLowerCase();
    if (!q) return;
    const match = studentLogs.find(
      l =>
        l.student_name.toLowerCase().includes(q) ||
        (l.student_id && l.student_id.toLowerCase() === q) ||
        (l.class_name && l.class_name.toLowerCase().includes(q))
    );
    if (match) {
      const ok = await handleUpdateStudentStatus(match.id, 'checked_in');
      if (ok) {
        toast({ title: 'QR Verified & Checked In', description: `${match.student_name} boarded the bus.` });
        setQrScannerDialogOpen(false);
        setQrInput('');
      }
    } else {
      toast({ title: 'Student Not Found', description: `No assigned rider matching "${qrInput}".`, variant: 'destructive' });
    }
  };

  // Attendance metrics
  const checkedInCount = studentLogs.filter(s => s.status === 'checked_in').length;
  const waitingCount = studentLogs.filter(s => s.status === 'waiting').length;
  const droppedCount = studentLogs.filter(s => s.status === 'dropped').length;
  const absentCount = studentLogs.filter(s => s.status === 'absent').length;
  const totalAssignedCount = studentLogs.length;
  const attendanceRate = totalAssignedCount ? Math.round(((checkedInCount + droppedCount) / totalAssignedCount) * 100) : 0;

  const transportStats = [
    {
      title: 'Assigned Students',
      value: totalAssignedCount.toString(),
      icon: Users,
      trend: selectedVehicle?.route_name || 'No route',
    },
    {
      title: 'Vehicle',
      value: selectedVehicle?.vehicle_number || '—',
      icon: Bus,
      trend: selectedVehicle ? `${selectedVehicle.occupied_seats ?? checkedInCount}/${selectedVehicle.capacity ?? '—'} seats` : 'No vehicle assigned',
    },
    {
      title: 'Route Stops',
      value: stops.length.toString(),
      icon: MapPin,
      trend: `${stops.filter(s => s.status === 'Completed').length} stops cleared`,
    },
    {
      title: 'Emergency Alerts',
      value: selectedVehicle?.status === 'delayed' ? '1 Active' : '0',
      icon: AlertTriangle,
      trend: selectedVehicle?.status === 'delayed' ? 'Alert Broadcasted' : 'Route Normal',
    },
  ];

  return (
    <div className="space-y-6">
      {!loading && !selectedVehicle && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          No vehicle is assigned to your account. Ask the transport office to assign your bus; until then nothing on this screen can be changed.
        </div>
      )}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Transport Management Hub</h1>
          <p className="text-muted-foreground">
            Student transport, live GPS tracking & fleet maintenance
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {vehicles.length > 1 && (
            <Select value={selectedVehicle?.id} onValueChange={handleSelectVehicle}>
              <SelectTrigger className="w-[200px] h-9">
                <SelectValue placeholder="Select Bus" />
              </SelectTrigger>
              <SelectContent>
                {vehicles.map(v => (
                  <SelectItem key={v.id} value={v.id}>
                    {v.vehicle_number} ({v.route_name})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {selectedVehicle && (
            <Button
              variant="outline"
              size="sm"
              disabled={submitting}
              onClick={async () => {
                setSubmitting(true);
                try {
                  const r = await campusOpsService.transportStartDay(selectedVehicle.id);
                  toast({ title: r.created ? `Today's list ready: ${r.created} rider(s) added` : "Today's list is already up to date" });
                  await loadTransportData();
                } catch (e: any) {
                  toast({ title: "Could not start today's list", description: e.message, variant: 'destructive' });
                } finally {
                  setSubmitting(false);
                }
              }}
            >
              <Users className="h-4 w-4 mr-2" />
              Load today's riders
            </Button>
          )}
          <Button variant="outline" size="sm" disabled={!selectedVehicle} onClick={() => setQrScannerDialogOpen(true)}>
            <Scan className="h-4 w-4 mr-2" />
            Scan Rider QR
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!selectedVehicle}
            onClick={() => {
              setNewStudentLog(prev => ({ ...prev, stop_name: prev.stop_name || stops[0]?.stop_name || '' }));
              setAddStudentDialogOpen(true);
            }}
          >
            <Plus className="h-4 w-4 mr-2" />
            Add Rider
          </Button>
          {selectedVehicle?.status === 'delayed' && (
            <Button variant="outline" size="sm" disabled={submitting} onClick={handleClearEmergency} className="border-emerald-300 text-emerald-700 hover:bg-emerald-50">
              <CheckCircle2 className="h-4 w-4 mr-2" />
              Resume Normal
            </Button>
          )}
          <Button variant="destructive" size="sm" disabled={!selectedVehicle} onClick={() => setEmergencyDialogOpen(true)}>
            <AlertTriangle className="h-4 w-4 mr-2" />
            Emergency Alert
          </Button>
        </div>
      </div>

      {/* Statistics */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {transportStats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Card key={stat.title}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">{stat.title}</CardTitle>
                <Icon className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : stat.value}
                </div>
                <p className="text-xs text-muted-foreground mt-1">{stat.trend}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Route & Trip Management */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2">
              <Navigation className="h-5 w-5" />
              Today's Route & Stops
            </CardTitle>
            <div className="flex items-center gap-2">
              {stops.length > 0 && (
                <Button size="sm" variant="ghost" disabled={submitting} onClick={handleResetAllStops} title="Reset all stops to Upcoming">
                  <RotateCcw className="h-3.5 w-3.5 mr-1" /> Reset
                </Button>
              )}
              <Badge variant="outline">{selectedVehicle?.route_name || 'No Route'}</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {stops.length === 0 ? (
              <div className="text-center py-8 text-sm text-muted-foreground">
                <MapPin className="h-8 w-8 mx-auto mb-2 opacity-50" />
                No stops configured for this vehicle.
              </div>
            ) : (
              stops.map((stop) => (
                <div key={stop.id} className="flex items-center justify-between p-3 border rounded-lg hover:bg-muted/50 transition-colors">
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <Clock className="h-4 w-4 text-muted-foreground" />
                      <span className="font-medium text-sm">{stop.scheduled_time}</span>
                      {stop.status === 'Completed' && <CheckCircle className="h-4 w-4 text-green-500" />}
                      {stop.status === 'Current' && <Clock className="h-4 w-4 text-blue-500 animate-spin" />}
                    </div>
                    <div className="text-sm font-medium mt-0.5">{stop.stop_name}</div>
                    <div className="text-xs text-muted-foreground">
                      Stop Order: #{stop.stop_order} • Assigned Riders: {stop.students_count || 0}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        stop.status === 'Completed' ? 'default' :
                        stop.status === 'Current' ? 'secondary' : 'outline'
                      }
                      className="capitalize text-xs"
                    >
                      {stop.status}
                    </Badge>
                    <Button size="sm" variant="outline" onClick={() => handleUpdateStopStatus(stop)}>
                      {stop.status === 'Completed' ? 'Reset' : stop.status === 'Current' ? 'Complete' : 'Arrive'}
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Live GPS Tracking */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <MapPin className="h-5 w-5" />
              Live GPS Tracking (Parents & Admin)
            </CardTitle>
            {selectedVehicle && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setManualLocationForm({
                    current_location: selectedVehicle.current_location || '',
                    eta_to_next_stop: selectedVehicle.eta_to_next_stop || '',
                    status: selectedVehicle.status || 'active',
                  });
                  setLocationDialogOpen(true);
                }}
              >
                Update Status
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            <div
              className={`text-center p-6 border-2 border-dashed rounded-lg transition-colors ${
                isTrackingGPS ? 'bg-green-500/10 border-green-500/30' : 'bg-blue-500/10 border-blue-500/30'
              }`}
            >
              <MapPin className={`h-12 w-12 mx-auto mb-3 ${isTrackingGPS ? 'text-green-600 animate-bounce' : 'text-blue-500'}`} />
              <p className="text-sm font-semibold">
                {isTrackingGPS ? 'GPS Tracking Active (Broadcasting Live)' : 'Live GPS Ready to Broadcast'}
              </p>
              <p className="text-xs text-muted-foreground mb-4">
                Real-time coordinates and speed streamed to Parent Portal
              </p>
              <Badge variant={isTrackingGPS ? 'default' : 'outline'} className="mb-4">
                Current Location: {selectedVehicle?.current_location || 'Campus Transit Depot'}
              </Badge>
              <div className="grid grid-cols-2 gap-3 max-w-sm mx-auto">
                <Button
                  size="sm"
                  variant={isTrackingGPS ? 'secondary' : 'default'}
                  disabled={!selectedVehicle}
                  onClick={toggleGPSTracking}
                >
                  <Radio className="w-4 h-4 mr-2" />
                  {isTrackingGPS ? 'Stop GPS' : 'Share Location'}
                </Button>
                <Button size="sm" variant="outline" disabled={!selectedVehicle} onClick={() => setEmergencyDialogOpen(true)}>
                  <AlertTriangle className="w-4 h-4 mr-2 text-destructive" />
                  Emergency
                </Button>
              </div>
            </div>

            <div className="space-y-2 text-sm pt-2">
              <div className="flex justify-between py-1 border-b">
                <span className="text-muted-foreground">Current Speed</span>
                <span className="font-semibold">{currentSpeed !== null ? `${currentSpeed} km/h` : '—'}</span>
              </div>
              <div className="flex justify-between py-1 border-b">
                <span className="text-muted-foreground">Next Scheduled Stop</span>
                <span className="font-semibold">
                  {stops.find(s => s.status === 'Upcoming')?.stop_name || 'Main College Campus'}
                </span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-muted-foreground">ETA to School Gate</span>
                <span className="font-semibold text-green-600">
                  {selectedVehicle?.eta_to_next_stop || '—'}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Student Pickup/Drop Check-In */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <QrCode className="h-5 w-5" />
              Student Check-In (QR / Boarding Scan)
            </CardTitle>
            <Button
              size="sm"
              variant="ghost"
              disabled={!selectedVehicle}
              onClick={() => {
                setNewStudentLog(prev => ({ ...prev, stop_name: prev.stop_name || stops[0]?.stop_name || '' }));
                setAddStudentDialogOpen(true);
              }}
            >
              <Plus className="h-4 w-4 mr-1" /> Add Rider
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {studentLogs.length === 0 ? (
              <div className="text-center py-8 text-sm text-muted-foreground">
                <Users className="h-8 w-8 mx-auto mb-2 opacity-50" />
                No student riders logged for today's trip.
                <div className="mt-2">
                  <Button size="sm" variant="outline" disabled={!selectedVehicle} onClick={() => setAddStudentDialogOpen(true)}>
                    Register First Rider
                  </Button>
                </div>
              </div>
            ) : (
              studentLogs.map((student) => (
                <div key={student.id} className="flex items-center justify-between gap-2 p-3 border rounded-lg hover:bg-muted/50 transition-colors">
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm truncate">{student.student_name}</div>
                    <div className="text-xs text-muted-foreground truncate">
                      {student.class_name || 'B.VOC MLT - Semester 1'} • Stop: {student.stop_name}
                    </div>
                    {student.checkin_time && (
                      <div className="text-[11px] text-green-600 mt-0.5">
                        Boarded at: {new Date(student.checkin_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Badge
                      variant={
                        student.status === 'checked_in' ? 'default' :
                        student.status === 'waiting' ? 'secondary' :
                        student.status === 'dropped' ? 'outline' : 'destructive'
                      }
                      className="capitalize text-xs"
                    >
                      {student.status.replace('_', ' ')}
                    </Badge>
                    {student.status === 'waiting' && (
                      <>
                        <Button size="sm" variant="outline" onClick={() => handleUpdateStudentStatus(student.id, 'checked_in')}>
                          Board
                        </Button>
                        <Button size="sm" variant="ghost" title="Mark Absent" onClick={() => handleUpdateStudentStatus(student.id, 'absent')}>
                          <UserX className="h-3.5 w-3.5 text-destructive" />
                        </Button>
                      </>
                    )}
                    {student.status === 'checked_in' && (
                      <Button size="sm" variant="outline" onClick={() => handleUpdateStudentStatus(student.id, 'dropped')}>
                        Drop
                      </Button>
                    )}
                    {(student.status === 'dropped' || student.status === 'absent') && (
                      <Button size="sm" variant="ghost" onClick={() => handleUpdateStudentStatus(student.id, 'waiting')}>
                        Reset
                      </Button>
                    )}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Vehicle Maintenance Log */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <Wrench className="h-5 w-5" />
              Vehicle Maintenance Log
            </CardTitle>
            <Button size="sm" variant="ghost" disabled={!selectedVehicle} onClick={() => setMaintenanceDialogOpen(true)}>
              <Plus className="h-4 w-4 mr-1" /> Log Service
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {maintenanceItems.length === 0 ? (
              <div className="text-center py-8 text-sm text-muted-foreground">
                <Wrench className="h-8 w-8 mx-auto mb-2 opacity-50" />
                No maintenance tasks recorded for this vehicle.
                <div className="mt-2">
                  <Button size="sm" variant="outline" disabled={!selectedVehicle} onClick={() => setMaintenanceDialogOpen(true)}>
                    Log Maintenance Check
                  </Button>
                </div>
              </div>
            ) : (
              maintenanceItems.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-2 p-3 border rounded-lg hover:bg-muted/50 transition-colors">
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm truncate">{item.item}</div>
                    <div className="text-xs text-muted-foreground">Last Service: {item.last_change || 'Recent'}</div>
                    <div className="text-xs text-muted-foreground">Next Due: {item.next_due || 'In 30 days'}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge
                      variant={
                        item.status === 'good' ? 'default' :
                        item.status === 'warning' ? 'secondary' : 'destructive'
                      }
                      className="capitalize text-xs"
                    >
                      {item.status}
                    </Badge>
                    <Select
                      value={item.status}
                      onValueChange={(val) => handleUpdateMaintenanceStatus(item.id, val as VehicleMaintenance['status'])}
                    >
                      <SelectTrigger className="w-[105px] h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="good">Good</SelectItem>
                        <SelectItem value="warning">Warning</SelectItem>
                        <SelectItem value="overdue">Overdue</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              ))
            )}

            <Button className="w-full mt-2" variant="outline" disabled={!selectedVehicle} onClick={() => setMaintenanceDialogOpen(true)}>
              Log Maintenance Activity
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Attendance Report */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" />
            Bus Rider Attendance Report
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <div className="text-center p-3 bg-green-500/10 rounded-lg border border-green-500/20">
              <div className="text-2xl font-bold text-green-600">{checkedInCount}</div>
              <div className="text-xs text-muted-foreground mt-1">Boarded</div>
            </div>
            <div className="text-center p-3 bg-amber-500/10 rounded-lg border border-amber-500/20">
              <div className="text-2xl font-bold text-amber-600">{waitingCount}</div>
              <div className="text-xs text-muted-foreground mt-1">Waiting</div>
            </div>
            <div className="text-center p-3 bg-sky-500/10 rounded-lg border border-sky-500/20">
              <div className="text-2xl font-bold text-sky-600">{droppedCount}</div>
              <div className="text-xs text-muted-foreground mt-1">Dropped</div>
            </div>
            <div className="text-center p-3 bg-rose-500/10 rounded-lg border border-rose-500/20">
              <div className="text-2xl font-bold text-rose-600">{absentCount}</div>
              <div className="text-xs text-muted-foreground mt-1">Absent</div>
            </div>
            <div className="text-center p-3 bg-purple-500/10 rounded-lg border border-purple-500/20 col-span-2 md:col-span-1">
              <div className="text-2xl font-bold text-purple-600">{attendanceRate}%</div>
              <div className="text-xs text-muted-foreground mt-1">Completion ({totalAssignedCount} total)</div>
            </div>
          </div>

          <Progress value={attendanceRate} className="h-3" />

          <div className="grid grid-cols-2 gap-3">
            <Button
              variant="outline"
              disabled={studentLogs.length === 0}
              onClick={() => {
                const rows = studentLogs
                  .map(l => `<tr><td>${esc(l.student_name)}</td><td>${esc(l.class_name)}</td><td>${esc(l.stop_name)}</td><td>${esc(l.status)}</td></tr>`)
                  .join('');
                printDocument(
                  `Rider manifest ${selectedVehicle?.vehicle_number ?? ''}`,
                  `<h2>Rider manifest — ${esc(selectedVehicle?.vehicle_number)} (${esc(selectedVehicle?.route_name)})</h2><p>${new Date().toLocaleDateString()} • ${checkedInCount} of ${totalAssignedCount} on board</p><table border="1" cellpadding="6" style="border-collapse:collapse"><tr><th>Student</th><th>Class</th><th>Stop</th><th>Status</th></tr>${rows}</table>`
                );
              }}
            >
              <FileText className="h-4 w-4 mr-2" />
              Daily Manifest
            </Button>
            <Button
              variant="outline"
              disabled={!studentLogs.some(l => l.status === 'waiting' && l.student_id)}
              onClick={async () => {
                const waiting = studentLogs.filter(l => l.status === 'waiting' && l.student_id);
                await Promise.all(
                  waiting.map(l =>
                    db
                      .createNotification({
                        user_id: l.student_id as string,
                        title: 'Bus arriving',
                        message: `Bus ${selectedVehicle?.vehicle_number ?? ''} is on its way to ${l.stop_name}.`,
                        type: 'info',
                        priority: 'medium',
                        is_read: false,
                      })
                      .catch(() => null)
                  )
                );
                toast({
                  title: 'Riders notified',
                  description: `Notification sent to ${waiting.length} waiting rider(s).`,
                });
              }}
            >
              <Phone className="h-4 w-4 mr-2" />
              Notify waiting riders
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Emergency & Quick Actions */}
      <Card>
        <CardHeader>
          <CardTitle>Transport Operations</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-6">
            <Button
              variant="destructive"
              disabled={!selectedVehicle}
              className="h-auto p-4 flex flex-col gap-2 items-center justify-center"
              onClick={() => setEmergencyDialogOpen(true)}
            >
              <AlertTriangle className="h-6 w-6" />
              <span className="text-xs font-medium">Emergency Alert</span>
            </Button>
            <Button
              variant="outline"
              disabled={!selectedVehicle}
              className="h-auto p-4 flex flex-col gap-2 items-center justify-center"
              onClick={toggleGPSTracking}
            >
              <Navigation className="h-6 w-6 text-primary" />
              <span className="text-xs font-medium">{isTrackingGPS ? 'Stop GPS' : 'Start GPS'}</span>
            </Button>
            <Button
              variant="outline"
              disabled={!selectedVehicle}
              className="h-auto p-4 flex flex-col gap-2 items-center justify-center"
              onClick={() => setQrScannerDialogOpen(true)}
            >
              <QrCode className="h-6 w-6 text-blue-500" />
              <span className="text-xs font-medium">Scan QR</span>
            </Button>
            <Button
              variant="outline"
              disabled={!selectedVehicle}
              className="h-auto p-4 flex flex-col gap-2 items-center justify-center"
              onClick={() => {
                setNewStudentLog(prev => ({ ...prev, stop_name: prev.stop_name || stops[0]?.stop_name || '' }));
                setAddStudentDialogOpen(true);
              }}
            >
              <Users className="h-6 w-6 text-green-500" />
              <span className="text-xs font-medium">Add Rider</span>
            </Button>
            <Button
              variant="outline"
              disabled={!selectedVehicle}
              className="h-auto p-4 flex flex-col gap-2 items-center justify-center"
              onClick={() => setMaintenanceDialogOpen(true)}
            >
              <Wrench className="h-6 w-6 text-amber-500" />
              <span className="text-xs font-medium">Maintenance</span>
            </Button>
            <Button
              variant="outline"
              className="h-auto p-4 flex flex-col gap-2 items-center justify-center"
              disabled={studentLogs.length === 0}
              onClick={() =>
                exportToCSV(
                  `manifest-${selectedVehicle?.vehicle_number ?? 'bus'}`,
                  ['Student', 'Class', 'Stop', 'Status'],
                  studentLogs.map(l => [l.student_name, l.class_name, l.stop_name, l.status])
                )
              }
            >
              <FileText className="h-6 w-6 text-purple-500" />
              <span className="text-xs font-medium">Reports</span>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Emergency Alert Dialog */}
      <Dialog open={emergencyDialogOpen} onOpenChange={setEmergencyDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-destructive flex items-center gap-2">
              <AlertTriangle className="h-5 w-5" />
              Broadcast Transport Emergency Alert
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              This will immediately notify all College Administrators, the Principal, and Parents linked to Bus {selectedVehicle?.vehicle_number}.
            </p>
            <div>
              <Label>Emergency Situation Description</Label>
              <Input
                value={emergencyMessage}
                onChange={(e) => setEmergencyMessage(e.target.value)}
                placeholder="e.g. Mechanical breakdown, road blockage, medical emergency..."
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setEmergencyDialogOpen(false)}>Cancel</Button>
              <Button variant="destructive" onClick={handleSendEmergencyAlert} disabled={submitting}>
                {submitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                Send Emergency Broadcast
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* Manual Location & Status Dialog */}
      <Dialog open={locationDialogOpen} onOpenChange={setLocationDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Update Vehicle Location & Status</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveManualLocation} className="space-y-4">
            <div>
              <Label>Current Location</Label>
              <Input
                placeholder="e.g. Hope College Junction"
                value={manualLocationForm.current_location}
                onChange={(e) => setManualLocationForm(prev => ({ ...prev, current_location: e.target.value }))}
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>ETA to Next Stop</Label>
                <Input
                  placeholder="e.g. 10 mins"
                  value={manualLocationForm.eta_to_next_stop}
                  onChange={(e) => setManualLocationForm(prev => ({ ...prev, eta_to_next_stop: e.target.value }))}
                />
              </div>
              <div>
                <Label>Vehicle Status</Label>
                <Select
                  value={manualLocationForm.status}
                  onValueChange={(val: any) => setManualLocationForm(prev => ({ ...prev, status: val }))}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="idle">Idle</SelectItem>
                    <SelectItem value="delayed">Delayed</SelectItem>
                    <SelectItem value="maintenance">Maintenance</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setLocationDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                Save Status
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Student Rider Dialog */}
      <Dialog open={addStudentDialogOpen} onOpenChange={setAddStudentDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Register Student Bus Rider</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAddStudentRider} className="space-y-4">
            <div>
              <Label>Select Enrolled Student *</Label>
              <StudentSearchSelect
                placeholder="Search by AIP Student ID or Name..."
                onSelect={(st) => {
                  if (st) {
                    setNewStudentLog(prev => ({
                      ...prev,
                      student_id: st.id,
                      student_name: `${st.name} (${st.student_id || st.roll_number || 'AIP-VERIFIED'})`,
                      class_name: st.class_name || st.department || prev.class_name,
                    }));
                  }
                }}
              />
              {newStudentLog.student_name && (
                <p className="text-xs text-muted-foreground mt-1">
                  Selected: <span className="font-semibold text-primary">{newStudentLog.student_name}</span>
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Program / Semester</Label>
                <Input
                  placeholder="e.g. B.VOC MLT - Semester 1"
                  value={newStudentLog.class_name}
                  onChange={(e) => setNewStudentLog({ ...newStudentLog, class_name: e.target.value })}
                  required
                />
              </div>
              <div>
                <Label>Assigned Stop *</Label>
                {stops.length > 0 ? (
                  <Select
                    value={stops.some(s => s.stop_name === newStudentLog.stop_name) ? newStudentLog.stop_name : '__custom'}
                    onValueChange={(val) => {
                      if (val !== '__custom') setNewStudentLog({ ...newStudentLog, stop_name: val });
                    }}
                  >
                    <SelectTrigger><SelectValue placeholder="Choose stop" /></SelectTrigger>
                    <SelectContent>
                      {stops.map(s => (
                        <SelectItem key={s.id} value={s.stop_name}>
                          {s.stop_name} ({s.scheduled_time})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    placeholder="e.g. Metro Station, Green Park"
                    value={newStudentLog.stop_name}
                    onChange={(e) => setNewStudentLog({ ...newStudentLog, stop_name: e.target.value })}
                    required
                  />
                )}
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAddStudentDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                Save Rider
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Log Maintenance Dialog */}
      <Dialog open={maintenanceDialogOpen} onOpenChange={setMaintenanceDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Log Vehicle Maintenance Check</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleLogMaintenance} className="space-y-4">
            <div>
              <Label>Maintenance Item / Service</Label>
              <Input
                placeholder="e.g. Tire Pressure Check, Brake Fluid, AC Filter"
                value={newMaintenance.item}
                onChange={(e) => setNewMaintenance({ ...newMaintenance, item: e.target.value })}
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Last Service Date / Notes</Label>
                <Input
                  value={newMaintenance.last_change}
                  onChange={(e) => setNewMaintenance({ ...newMaintenance, last_change: e.target.value })}
                  required
                />
              </div>
              <div>
                <Label>Next Service Due</Label>
                <Input
                  value={newMaintenance.next_due}
                  onChange={(e) => setNewMaintenance({ ...newMaintenance, next_due: e.target.value })}
                  required
                />
              </div>
            </div>
            <div>
              <Label>Condition Status</Label>
              <Select
                value={newMaintenance.status}
                onValueChange={(val: any) => setNewMaintenance({ ...newMaintenance, status: val })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="good">Good (Operational)</SelectItem>
                  <SelectItem value="warning">Warning (Due Soon)</SelectItem>
                  <SelectItem value="overdue">Overdue (Immediate Attention)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setMaintenanceDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                Save Maintenance Entry
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* QR Scanner Dialog */}
      <Dialog open={qrScannerDialogOpen} onOpenChange={setQrScannerDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Scan className="h-5 w-5" />
              Student Bus Pass QR Scanner
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="p-4 bg-muted/40 rounded-lg text-center border-2 border-dashed">
              <QrCode className="h-12 w-12 mx-auto text-primary animate-pulse mb-2" />
              <p className="text-sm font-medium">Ready to scan student RFID/QR bus card</p>
              <p className="text-xs text-muted-foreground mt-1">
                Scan or enter the student's name or roll number below
              </p>
            </div>
            <div>
              <Label>Student Card / Name</Label>
              <div className="flex gap-2 mt-1">
                <Input
                  placeholder="Enter student name or scan ID..."
                  value={qrInput}
                  onChange={(e) => setQrInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleQrLookup()}
                />
                <Button onClick={handleQrLookup}>Verify & Board</Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
