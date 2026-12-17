import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { ROLE_CONFIGS } from '@/config/roles';
import { LoginForm } from '@/components/LoginForm';

export default function HodLogin() {
  const { user } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (user) {
      if (user.role === 'hod') {
        navigate('/hod', { replace: true });
      } else if (user.role === 'admin') {
        navigate('/admin', { replace: true });
      } else {
        const home = ROLE_CONFIGS[user.role]?.home || `/dashboard/${user.role}`;
        navigate(home, { replace: true });
      }
    }
  }, [user, navigate]);

  return (
    <LoginForm
      role="hod"
      onBack={() => navigate('/')}
    />
  );
}
