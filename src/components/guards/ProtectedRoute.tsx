import React, { useEffect, useRef } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth, UserRole } from '@/context/AuthContext';
import { ROLE_CONFIGS } from '@/config/roles';
import { Loader2, ShieldAlert, LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { permissionEnforcementService } from '@/services/permissionEnforcementService';
import { toast } from 'sonner';
import { ForcePasswordChange } from '@/components/auth/ForcePasswordChange';
import { useCollege } from '@/context/CollegeContext';

interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles?: UserRole[];
}

function AccessRestrictedCard({
  reason,
  onLogout,
}: {
  reason: string;
  onLogout: () => Promise<void> | void;
}) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-md rounded-2xl border border-rose-200 bg-white p-6 shadow-sm text-center space-y-4">
        <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h1 className="text-lg font-bold text-slate-900">Access Restricted</h1>
          <p className="text-xs text-slate-600">{reason}</p>
        </div>
        <Button variant="destructive" size="sm" onClick={() => void onLogout()} className="w-full">
          <LogOut className="w-4 h-4 mr-2" /> Sign Out
        </Button>
      </div>
    </div>
  );
}

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const { user, isLoading, logout } = useAuth();
  useCollege(); // Re-evaluate route enforcement immediately when live CollegeConfig updates
  const location = useLocation();
  const lastToastKeyRef = useRef<string | null>(null);

  const dynamicCheck =
    user && user.role !== 'admin'
      ? permissionEnforcementService.checkRouteAccess(user.role, location.pathname)
      : { allowed: true as const };

  useEffect(() => {
    if (!dynamicCheck.allowed && dynamicCheck.reason) {
      const key = `${location.pathname}::${dynamicCheck.reason}`;
      if (lastToastKeyRef.current !== key) {
        lastToastKeyRef.current = key;
        toast.error(dynamicCheck.reason);
      }
    } else {
      lastToastKeyRef.current = null;
    }
  }, [dynamicCheck.allowed, dynamicCheck.reason, location.pathname]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">Verifying institutional credentials...</p>
        </div>
      </div>
    );
  }

  // Not logged in: redirect to login, preserving intended location only for deep non-dashboard links
  if (!user) {
    const isGenericDashboard = location.pathname === '/dashboard' || location.pathname.startsWith('/dashboard/');
    const state = isGenericDashboard ? undefined : { from: location };
    return <Navigate to="/" state={state} replace />;
  }

  // A password set or reset by an administrator must be replaced by the user before anything else.
  if (user.requires_password_change) {
    return <ForcePasswordChange />;
  }

  // The administrator can open every institutional screen
  if (user.role === 'admin') {
    return <>{children}</>;
  }

  const userRoleConfig = ROLE_CONFIGS[user.role];
  const userHome = userRoleConfig?.home || `/dashboard/${user.role}`;

  // Check role authorization: safely redirect unauthorized users to their own home dashboard
  // Guard against self-redirect loops if the user's home itself is disallowed.
  if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    if (location.pathname === userHome) {
      return (
        <AccessRestrictedCard
          reason={`Your role ("${user.role}") does not have permission to access this page.`}
          onLogout={logout}
        />
      );
    }
    return <Navigate to={userHome} replace />;
  }

  // Dynamic Super Admin Module & Page Authorization Enforcement
  if (!dynamicCheck.allowed) {
    const fallbackHome = dynamicCheck.redirectTo || userHome;
    // Never redirect an authenticated user to '/' (Index.tsx redirects authenticated users back -> infinite loop)
    // and never self-redirect to the current pathname.
    if (fallbackHome === '/' || fallbackHome === location.pathname) {
      return (
        <AccessRestrictedCard
          reason={dynamicCheck.reason || `Access to "${location.pathname}" is restricted for role "${user.role}".`}
          onLogout={logout}
        />
      );
    }
    return <Navigate to={fallbackHome} replace />;
  }

  return <>{children}</>;
}

export default ProtectedRoute;

