import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Settings, Building2, Mail, ShieldCheck, LogOut } from 'lucide-react';
import { User } from '@/context/AuthContext';

interface HodSettingsTabProps {
  user: User;
  department: string;
  onLogout: () => Promise<void>;
}

export function HodSettingsTab({ user, department, onLogout }: HodSettingsTabProps) {
  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle className="text-lg font-bold flex items-center gap-2">
          <Settings className="w-5 h-5 text-teal-700" />
          HOD Account & Department Settings
        </CardTitle>
        <CardDescription className="text-xs">
          Your department assignment is managed by the Institution Administrator.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-3 rounded-lg border bg-slate-50">
            <p className="text-slate-500">Full Name</p>
            <p className="font-bold text-sm text-slate-900 mt-0.5">{user.name}</p>
          </div>
          <div className="p-3 rounded-lg border bg-slate-50">
            <p className="text-slate-500 flex items-center gap-1"><Mail className="w-3 h-3" /> Email</p>
            <p className="font-bold text-sm text-slate-900 mt-0.5">{user.email}</p>
          </div>
          <div className="p-3 rounded-lg border bg-teal-50/60 border-teal-200">
            <p className="text-teal-800 flex items-center gap-1"><Building2 className="w-3 h-3" /> Assigned Department</p>
            <p className="font-bold text-sm text-teal-900 mt-0.5">{department}</p>
          </div>
          <div className="p-3 rounded-lg border bg-slate-50">
            <p className="text-slate-500 flex items-center gap-1"><ShieldCheck className="w-3 h-3" /> Access Scope</p>
            <Badge className="mt-1 bg-teal-700 text-white">Department Isolated (HOD)</Badge>
          </div>
        </div>

        <div className="pt-2 border-t flex items-center justify-between">
          <p className="text-slate-500">Sign out of the HOD Portal session</p>
          <Button variant="destructive" size="sm" onClick={onLogout}>
            <LogOut className="w-3.5 h-3.5 mr-1.5" /> Sign Out
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
