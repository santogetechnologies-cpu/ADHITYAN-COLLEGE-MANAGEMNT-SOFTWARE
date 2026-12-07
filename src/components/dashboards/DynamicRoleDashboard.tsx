import React, { useState, useEffect } from 'react';
import { superAdminService } from '@/services/superAdminService';
import { RoleCustomConfig } from '@/types/superAdmin.types';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Shield } from 'lucide-react';
import { StaffPayrollSelfService } from '@/components/hr/StaffPayrollSelfService';

interface DynamicRoleDashboardProps {
  role: string;
  defaultDashboardComponent: React.ReactNode;
}

export function DynamicRoleDashboard({ role, defaultDashboardComponent }: DynamicRoleDashboardProps) {
  const [roleConfig, setRoleConfig] = useState<RoleCustomConfig | null>(null);
  const [isRestricted, setIsRestricted] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    const loadConfig = async () => {
      try {
        const master = await superAdminService.getMasterConfiguration();
        if (isMounted) {
          const rConfig = master.roles[role];
          setRoleConfig(rConfig || null);

          // Check if restricted
          if (rConfig && rConfig.status === 'restricted') {
            setIsRestricted(true);
          }
        }
      } catch (err) {
        console.warn('DynamicRoleDashboard config load notice:', err);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    loadConfig();
    return () => { isMounted = false; };
  }, [role]);

  // 1. If Super Admin marked this role as restricted:
  if (isRestricted) {
    return (
      <div className="min-h-[50vh] flex items-center justify-center p-4">
        <Card className="max-w-md w-full border-rose-200 bg-rose-50/30 text-center">
          <CardHeader>
            <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto mb-2">
              <Shield className="w-6 h-6" />
            </div>
            <CardTitle className="text-lg font-bold text-slate-900">Portal Access Restricted</CardTitle>
            <CardDescription className="text-xs text-rose-700">
              The {roleConfig?.label || role} workspace is currently under administrative restriction.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-xs text-slate-600 space-y-2">
            <p>
              The Super Administration has temporarily disabled access to this portal. Please contact the administrative control center for assistance.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const isStaffPortal = Boolean(role && !['student', 'parent', 'admin', 'super_admin'].includes(role));

  // Primary Role Workspace View (Widgets section completely removed)
  return (
    <div>
      {isStaffPortal && <StaffPayrollSelfService />}
      {defaultDashboardComponent}
    </div>
  );
}

export default DynamicRoleDashboard;
