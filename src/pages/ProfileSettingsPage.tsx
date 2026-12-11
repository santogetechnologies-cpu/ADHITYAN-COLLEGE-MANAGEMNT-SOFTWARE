import { Navigation } from '@/components/Navigation';
import { AccountSettingsPanel } from '@/components/shared/AccountSettingsPanel';
import { useAuth } from '@/context/AuthContext';
import { Settings } from 'lucide-react';

export default function ProfileSettingsPage() {
  const { user } = useAuth();

  return (
    <Navigation className="min-h-screen bg-background" title="Profile & Settings">
      <main className="container mx-auto px-4 py-6 max-w-4xl space-y-6">
        <div className="flex items-center gap-3 border-b pb-4">
          <div className="p-2.5 rounded-xl bg-primary/10 text-primary">
            <Settings className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Profile & Settings</h1>
            <p className="text-sm text-muted-foreground">
              Manage your {user?.role?.replace(/_/g, ' ') || 'account'} profile, photo, password, and notification preferences
            </p>
          </div>
        </div>
        <AccountSettingsPanel />
      </main>
    </Navigation>
  );
}
