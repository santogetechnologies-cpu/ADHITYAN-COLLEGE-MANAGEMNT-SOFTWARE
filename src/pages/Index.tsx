import { useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { ROLE_CONFIGS } from '@/config/roles';
import { permissionEnforcementService } from '@/services/permissionEnforcementService';
import { LoginForm } from '@/components/LoginForm';

const Index = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (!user) return;
    const homePath =
      user.role === 'admin'
        ? '/admin'
        : ROLE_CONFIGS[user.role]?.home || `/dashboard/${user.role}`;

    if (location.pathname === homePath) return;

    // Prevent login <-> protected-route bounce loops when role/maintenance restricts homePath.
    if (user.role !== 'admin') {
      const check = permissionEnforcementService.checkRouteAccess(user.role, homePath);
      if (!check.allowed) return;
    }

    navigate(homePath, { replace: true });
  }, [user, navigate, location.pathname]);

  return <LoginForm unified />;
};

export default Index;
