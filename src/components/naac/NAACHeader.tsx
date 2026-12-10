import { Button } from '@/components/ui/button';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { useAuth } from '@/context/AuthContext';
import { useNAAC } from '@/context/NAACContext';
import { Link } from 'react-router-dom';
import { 
  Settings, 
  User, 
  LogOut,
  Award,
  ArrowLeft
} from 'lucide-react';
import { InstitutionName } from '@/lib/institution';

export function NAACHeader() {
  const { user, logout } = useAuth();
  const { naacData } = useNAAC();

  return (
    <header className="w-full border-b bg-card shadow-sm sticky top-0 z-40">
      <div className="w-full flex items-center justify-between gap-3 px-4 sm:px-6 lg:px-8 py-3">
        {/* Left section */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          <SidebarTrigger className="shrink-0" />
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <img
              src="/lovable-uploads/8ea95178-bb37-43e2-ae4d-595e31707954.png"
              alt="Adithyan College"
              className="w-9 h-9 sm:w-10 sm:h-10 shrink-0 object-contain rounded-lg bg-white p-0.5 border shadow-sm"
            />
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl font-bold text-foreground truncate">
                <InstitutionName /> - NAAC System
              </h1>
              <p className="text-xs text-muted-foreground truncate hidden sm:block">
                AI&amp;MCP Automated Assessment &amp; Reporting
              </p>
            </div>
          </div>
        </div>

        {/* Right section */}
        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          {(user?.role === 'admin' || user?.role === 'principal') && (
            <Button variant="outline" size="sm" asChild className="hidden md:inline-flex gap-1.5">
              <Link to={user?.role === 'principal' ? '/principal' : '/admin'}>
                <ArrowLeft className="w-4 h-4" />
                <span>Portal</span>
              </Link>
            </Button>
          )}

          <Button variant="ghost" size="icon" asChild title="NAAC settings">
            <Link to="/admin/naac/settings"><Settings className="w-5 h-5" /></Link>
          </Button>

          {/* User Profile */}
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 shrink-0 bg-gradient-primary rounded-full flex items-center justify-center">
                <User className="w-4 h-4 text-primary-foreground" />
              </div>
              <div className="text-sm hidden md:block leading-tight">
                <div className="font-medium truncate max-w-[140px]">{naacData.currentUser.name}</div>
                <div className="text-xs text-muted-foreground capitalize">
                  {naacData.currentUser.role.replace('_', ' ')}
                </div>
              </div>
            </div>

            {/* Logout */}
            <Button 
              variant="ghost" 
              size="icon"
              onClick={logout}
              title="Sign out"
              className="text-muted-foreground hover:text-destructive shrink-0"
            >
              <LogOut className="w-5 h-5" />
            </Button>
          </div>
        </div>
      </div>
    </header>
  );
}