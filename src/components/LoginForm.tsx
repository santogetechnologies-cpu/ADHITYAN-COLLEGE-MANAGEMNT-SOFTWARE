import { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useAuth, UserRole } from '@/context/AuthContext';
import { toast } from '@/hooks/use-toast';
import { Loader2, Mail, Lock, LogIn, KeyRound, ShieldCheck, CheckCircle2, RefreshCw, Eye, EyeOff } from 'lucide-react';
import { ROLE_CONFIGS } from '@/config/roles';
import { parentLinkingService } from '@/services/parentLinkingService';
import { studentParentAuthService } from '@/services/studentParentAuthService';
import { FirstLoginDialog } from '@/components/auth/FirstLoginDialog';
import { InstitutionName, useInstitutionName } from '@/lib/institution';
import { supabase } from '@/lib/supabase';
import { consumeSessionExpiredNotice } from '@/lib/sessionToken';
import {
  formatAuthResetError,
  MAX_OTP_RESENDS,
  MAX_OTP_VERIFY_ATTEMPTS,
  OTP_EXPIRY_SECONDS,
  OTP_RESEND_COOLDOWN_SECONDS,
  validateNewResetPassword,
  validateResetEmail,
  validateResetOtpCode,
} from '@/lib/passwordResetValidation';

interface LoginFormProps {
  role?: UserRole;
  onBack?: () => void;
  unified?: boolean;
}

export const ROLE_LABELS: Record<string, string> = {
  admin: 'Administrator Console',
  principal: 'Principal / Dean Dashboard',
  teacher: 'Teaching Faculty Hub',
  student: 'Student Portal',
  parent: 'Parent Portal',
  finance_manager: 'Finance Manager Dashboard',
  financier: 'Finance Dashboard',
  accountant: 'Accounts Dashboard',
  hr_manager: 'HR Manager Dashboard',
  librarian: 'Chief Librarian Dashboard',
  hostel_warden: 'Hostel Warden Dashboard',
  placement_officer: 'Placement Officer Dashboard',
  receptionist: 'Receptionist Desk',
  store_manager: 'Store Manager Dashboard',
  storekeeper: 'Store Dashboard',
  transport_driver: 'Transport Driver Dashboard',
  driver: 'Transport Driver Dashboard',
  hod: 'Head of Department (HOD) Portal',
  naac_coordinator: 'NAAC Coordinator Dashboard',
};

export function LoginForm({ role, onBack, unified = false }: LoginFormProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetStep, setResetStep] = useState<'email' | 'otp' | 'password'>('email');
  const [resetOtp, setResetOtp] = useState('');
  const [confirmResetPassword, setConfirmResetPassword] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetSuccess, setResetSuccess] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [otpExpirySeconds, setOtpExpirySeconds] = useState(0);
  const [resendCount, setResendCount] = useState(0);
  const [verifyAttempts, setVerifyAttempts] = useState(0);
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [isResetOpen, setIsResetOpen] = useState(false);
  const [isRecoveryOpen, setIsRecoveryOpen] = useState(false);
  const [isFirstLoginOpen, setIsFirstLoginOpen] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const { login, logout, resetPassword, verifyResetOtp, updatePassword, isLoading } = useAuth();
  const institutionName = useInstitutionName();
  const nameWords = institutionName.trim().split(/\s+/).filter(Boolean);
  const heroPrimaryWord = nameWords[0] || '';
  const heroSubWords = nameWords.slice(1).join(' ');
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const expiredMsg = consumeSessionExpiredNotice();
    if (expiredMsg) {
      toast({
        title: 'Session Expired',
        description: expiredMsg,
        variant: 'destructive',
      });
    }
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setInterval(() => setResendCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [resendCooldown]);

  useEffect(() => {
    if (otpExpirySeconds <= 0 || resetStep !== 'otp') return;
    const t = setInterval(() => setOtpExpirySeconds((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [otpExpirySeconds, resetStep]);

  const resetForgotFlowState = (initialEmail = '') => {
    setResetEmail(initialEmail);
    setResetStep('email');
    setResetOtp('');
    setNewPassword('');
    setConfirmResetPassword('');
    setResetError(null);
    setResetSuccess(null);
    setResendCooldown(0);
    setOtpExpirySeconds(0);
    setResendCount(0);
    setVerifyAttempts(0);
  };

  // Check if arriving via password recovery link
  useEffect(() => {
    if (window.location.hash.includes('type=recovery')) {
      setIsRecoveryOpen(true);
    }
  }, []);

  const currentRoleTitle = role
    ? (ROLE_LABELS[role] || `${role} Portal`)
    : 'Sign in to your campus';

  const getIdentifierConfig = () => {
    if (role === 'student') {
      return {
        label: 'Email, Student ID, or Mobile',
        placeholder: 'e.g. STU-2026-1001, mobile, or email',
      };
    }
    if (role === 'parent') {
      return {
        label: 'Email, Parent ID, or Mobile',
        placeholder: 'e.g. PAR-2026-1001, mobile, or email',
      };
    }
    if (!role) {
      return {
        label: 'Email, Student / Parent ID, or Mobile',
        placeholder: 'Enter your Gmail',
      };
    }
    return {
      label: 'Email Address or Mobile',
      placeholder: 'Enter your Gmail',
    };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || isLoading) return;

    const identifier = email.trim();
    if (!identifier || !password) return;

    submitLockRef.current = true;
    setSubmitting(true);
    try {

    // 1. Role-specific input validation rules (Cross-role identifiers are strictly blocked)
    const upperId = identifier.toUpperCase();
    if (role === 'student') {
      if (upperId.startsWith('PAR-') || upperId.startsWith('ADP')) {
        toast({
          title: "Invalid login credentials",
          description: "Invalid login credentials. Please check your username and password and try again.",
          variant: "destructive",
        });
        return;
      }
    } else if (role === 'parent') {
      if (upperId.startsWith('STU-') || upperId.startsWith('ADS')) {
        toast({
          title: "Invalid login credentials",
          description: "Invalid login credentials. Please check your username and password and try again.",
          variant: "destructive",
        });
        return;
      }
    } else if (role) {
      if (upperId.startsWith('STU-') || upperId.startsWith('PAR-') || upperId.startsWith('ADS') || upperId.startsWith('ADP')) {
        toast({
          title: "Invalid login credentials",
          description: "Invalid login credentials. Please check your username and password and try again.",
          variant: "destructive",
        });
        return;
      }
    }

    let targetEmail = identifier;
    if (!identifier.includes('@')) {
      // Securely resolve human-readable Login ID or Mobile Number to auth email with role constraint
      const resolved = await studentParentAuthService.resolveLoginIdentifier(identifier, role);
      if (!resolved) {
        toast({
          title: "Invalid login credentials",
          description: "Invalid login credentials. Please check your username and password and try again.",
          variant: "destructive",
        });
        return;
      }
      targetEmail = resolved;
    }

    const loggedInUser = await login(targetEmail, password);
    
    if (loggedInUser) {
      // 2. Strict Role Boundary Enforcement: Cross-role login is strictly blocked.
      // Shows only generic "Invalid login credentials" message without revealing account role or origin portal.
      if (role && loggedInUser.role !== role) {
        await logout();
        toast({
          title: "Invalid login credentials",
          description: "Invalid login credentials. Please check your username and password and try again.",
          variant: "destructive",
        });
        return;
      }

      // Check if user account requires initial password setup
      if (loggedInUser.is_first_login || loggedInUser.requires_password_change) {
        setIsFirstLoginOpen(true);
        toast({
          title: "First-Time Password Setup Required",
          description: "Please set your personal password before accessing your dashboard.",
        });
        return;
      }

      const activeRole = loggedInUser.role || role || 'student';
      const label = ROLE_LABELS[activeRole] || `${activeRole} Portal`;
      toast({
        title: "Login Successful",
        description: `Welcome, ${loggedInUser.name}! Accessing ${label}.`,
      });

      // Redirect to authorized location or default role home
      const userRole = loggedInUser.role;
      const roleConfig = ROLE_CONFIGS[userRole];
      const defaultHome = roleConfig?.home || (userRole === 'admin' ? '/admin' : `/dashboard/${userRole}`);

      let targetDestination = defaultHome;
      const destination = (location.state as any)?.from?.pathname;

      if (destination && destination !== '/' && destination !== '/dashboard') {
        const allowed = roleConfig?.allowedRoutes || [];
        const isAllowed = allowed.some((route) =>
          destination === route || destination.startsWith(`${route}/`)
        );
        // Never allow redirecting to another role's dashboard prefix (e.g. /dashboard/student for an admin or teacher)
        const isOtherRoleDashboard = destination.startsWith('/dashboard/') && destination !== `/dashboard/${userRole}`;

        if (isAllowed && !isOtherRoleDashboard) {
          targetDestination = destination;
        }
      }

      navigate(targetDestination, { replace: true });
    } else {
      toast({
        title: "Invalid login credentials",
        description: "Invalid login credentials. Please check your username and password and try again.",
        variant: "destructive",
      });
    }
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isResetting) return;
    setResetError(null);
    setResetSuccess(null);

    const emailErr = validateResetEmail(resetEmail);
    if (emailErr) {
      setResetStep('email');
      setResetError(emailErr);
      return;
    }
    if (resendCooldown > 0) {
      setResetError(`Please wait ${resendCooldown}s before requesting another OTP.`);
      return;
    }
    if (resendCount >= MAX_OTP_RESENDS) {
      setResetError('Maximum OTP resend limit reached for this session. Please try again later.');
      return;
    }

    setIsResetting(true);
    const result = await resetPassword(resetEmail.trim());
    setIsResetting(false);

    if (result.success) {
      setResetStep('otp');
      setResendCooldown(OTP_RESEND_COOLDOWN_SECONDS);
      setOtpExpirySeconds(OTP_EXPIRY_SECONDS);
      setResendCount((c) => c + 1);
      setVerifyAttempts(0);
      setResetOtp('');
      setResetSuccess(`Verification OTP sent to ${resetEmail.trim().toLowerCase()}. Check your inbox and spam folder.`);
      toast({
        title: 'OTP Email Sent',
        description: `Enter the verification code sent to ${resetEmail.trim().toLowerCase()}.`,
      });
    } else {
      const msg = formatAuthResetError(result.error);
      setResetError(msg);
      toast({
        title: 'Failed to Send OTP',
        description: msg,
        variant: 'destructive',
      });
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0 || isResetting) return;
    setResetError(null);
    setResetSuccess(null);
    const emailErr = validateResetEmail(resetEmail);
    if (emailErr) {
      setResetStep('email');
      setResetError(emailErr);
      return;
    }
    if (resendCount >= MAX_OTP_RESENDS) {
      setResetError('Maximum OTP resend limit reached for this session. Please try again later.');
      return;
    }

    setIsResetting(true);
    const result = await resetPassword(resetEmail.trim());
    setIsResetting(false);

    if (result.success) {
      setResendCooldown(OTP_RESEND_COOLDOWN_SECONDS);
      setOtpExpirySeconds(OTP_EXPIRY_SECONDS);
      setResendCount((c) => c + 1);
      setVerifyAttempts(0);
      setResetSuccess('A new verification OTP has been sent to your email.');
      toast({ title: 'OTP Resent', description: 'Check your inbox for the new code.' });
    } else {
      const msg = formatAuthResetError(result.error);
      setResetError(msg);
      toast({ title: 'Resend Failed', description: msg, variant: 'destructive' });
    }
  };

  const handleVerifyResetOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError(null);
    setResetSuccess(null);

    if (otpExpirySeconds <= 0) {
      setResetError('Your OTP has expired. Please click Resend OTP to get a new code.');
      return;
    }
    if (verifyAttempts >= MAX_OTP_VERIFY_ATTEMPTS) {
      setResetError('Too many invalid OTP attempts. Please request a new OTP.');
      return;
    }
    const otpErr = validateResetOtpCode(resetOtp);
    if (otpErr) {
      setResetError(otpErr);
      return;
    }

    setIsVerifyingOtp(true);
    const result = await verifyResetOtp(resetEmail.trim(), resetOtp.trim());
    setIsVerifyingOtp(false);

    if (result.success) {
      setResetStep('password');
      setResetSuccess('OTP verified. You may now set your new password.');
      toast({ title: 'OTP Verified', description: 'Enter your new password below.' });
    } else {
      setVerifyAttempts((a) => a + 1);
      const msg = formatAuthResetError(result.error);
      setResetError(msg);
      toast({ title: 'OTP Verification Failed', description: msg, variant: 'destructive' });
    }
  };

  const handleCompleteOtpPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError(null);
    setResetSuccess(null);

    const pwdErr = validateNewResetPassword(newPassword, confirmResetPassword);
    if (pwdErr) {
      setResetError(pwdErr);
      return;
    }

    setIsUpdatingPassword(true);
    const result = await updatePassword(newPassword);
    setIsUpdatingPassword(false);

    if (result.success) {
      await supabase.auth.signOut({ scope: 'local' }).catch(() => null);
      const cleanEmail = resetEmail.trim().toLowerCase();
      setEmail(cleanEmail);
      setPassword('');
      setIsResetOpen(false);
      resetForgotFlowState('');
      toast({
        title: 'Password Reset Successful',
        description: 'Your password has been updated in Supabase Auth. Sign in with your new password.',
      });
    } else {
      const msg = formatAuthResetError(result.error);
      setResetError(msg);
      toast({ title: 'Password Reset Failed', description: msg, variant: 'destructive' });
    }
  };

  const handleSetNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPassword || newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      toast({
        title: 'Invalid Password',
        description: 'Password must be at least 8 characters and include letters and numbers.',
        variant: 'destructive',
      });
      return;
    }

    setIsUpdatingPassword(true);
    const result = await updatePassword(newPassword);
    setIsUpdatingPassword(false);

    if (result.success) {
      await supabase.auth.signOut({ scope: 'local' }).catch(() => null);
      toast({
        title: 'Password Updated',
        description: 'Your password has been successfully updated. You may now sign in.',
      });
      setIsRecoveryOpen(false);
      setNewPassword('');
    } else {
      toast({
        title: 'Update Failed',
        description: formatAuthResetError(result.error),
        variant: 'destructive',
      });
    }
  };

  return (
    <div
      className="relative min-h-screen lg:h-screen lg:overflow-hidden w-full overflow-x-clip text-[#002855] flex flex-col justify-between bg-[#f6f4ef]"
      style={{ fontFamily: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif" }}
    >
      {/* Exact user-provided login page background image (preserved untouched) */}
      <img
        src="/images/login-bg.jpg"
        alt=""
        aria-hidden="true"
        className="pointer-events-none select-none fixed inset-0 w-full h-full object-cover object-center lg:object-bottom z-0"
        loading="eager"
        decoding="async"
      />

      {/* Top Institutional Header Bar */}
      <header className="relative z-20 w-full max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-14 pt-5 sm:pt-7 flex items-center justify-between gap-4 login-fade-up">
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-white/90 p-1 shadow-xs border border-[#002855]/10 flex items-center justify-center shrink-0">
            <img
              src="/lovable-uploads/8ea95178-bb37-43e2-ae4d-595e31707954.png"
              alt={institutionName ? `${institutionName} Logo` : 'Institution Logo'}
              className="w-full h-full object-contain"
              loading="eager"
              decoding="async"
            />
          </div>
          <div className="h-10 w-px bg-[#002855]/30 shrink-0" />
          <div className="min-w-0">
            <p
              className="text-xs sm:text-[15px] font-extrabold tracking-[0.04em] uppercase text-[#002855] truncate"
              style={{ fontFamily: "'Montserrat', sans-serif" }}
            >
              <InstitutionName />
            </p>
            <p className="text-[11px] sm:text-xs text-[#2b4260] truncate">
              Academic &amp; Campus Management ERP
            </p>
          </div>
        </div>

        <div className="hidden md:flex items-center gap-5 shrink-0">
          <span className="h-px w-24 lg:w-32 bg-[#002855]/30" />
          <span
            className="text-[12px] font-semibold tracking-[0.26em] text-[#002855] uppercase whitespace-nowrap"
            style={{ fontFamily: "'Montserrat', sans-serif" }}
          >
            Learn &nbsp;•&nbsp; Grow &nbsp;•&nbsp; Achieve
          </span>
          <span className="w-3.5 h-3.5 bg-[#002855] inline-block shrink-0" />
        </div>
      </header>

      {/* Main Asymmetric Split Composition */}
      <main className="relative z-10 flex-1 w-full max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-14 pt-6 lg:pt-2 pb-6 lg:pb-0 grid grid-cols-1 lg:grid-cols-12 items-start lg:items-center gap-8 lg:gap-6">
        {/* Left Oversized Branding + Tagline */}
        <section className="relative z-20 lg:col-span-7 flex flex-col justify-start lg:self-start lg:pt-3 xl:pt-4 min-w-0 login-fade-up">
          <div className="w-full max-w-[740px]">
            {heroPrimaryWord && (
              <h1
                className="font-black uppercase text-[#002855] leading-[0.86] tracking-[-0.025em] select-none"
                style={{
                  fontFamily: "'Montserrat', sans-serif",
                  fontSize: 'clamp(2.85rem, 7.6vw, 6.9rem)',
                }}
              >
                {heroPrimaryWord}
              </h1>
            )}
            <div className="mt-3 sm:mt-4 flex items-center gap-4 sm:gap-6">
              {heroSubWords && (
                <span
                  className="text-sm sm:text-lg lg:text-[21px] font-medium tracking-[0.42em] uppercase text-[#002855] whitespace-nowrap"
                  style={{ fontFamily: "'Montserrat', sans-serif" }}
                >
                  {heroSubWords}
                </span>
              )}
              <span className="h-px flex-1 bg-[#002855]/35" />
            </div>
          </div>

          <div className="flex items-stretch gap-4 pt-1.5 sm:pt-2.5 lg:pt-2.5">
            <span className="w-[3.5px] rounded-full bg-[#002855] shrink-0" />
            <p
              className="text-xl sm:text-4xl lg:text-[28px] leading-[1.28] text-[#102642]"
              style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
            >
              Empowering Education.
              <br />
              <span className="font-normal">Building </span>
              <span className="font-extrabold text-[#002855]">Futures.</span>
            </p>
          </div>
        </section>

        {/* Right Compact Sign-In Column */}
        <section className="relative z-20 lg:col-span-5 flex flex-col justify-center items-center lg:items-end w-full lg:pr-4 xl:pr-8 lg:pb-12 login-fade-up-delay">
          <div className="w-full max-w-[390px] space-y-5 sm:space-y-6 bg-white/85 lg:bg-transparent border border-slate-200/80 lg:border-0 rounded-2xl lg:rounded-none p-5 sm:p-6 lg:p-0 shadow-sm lg:shadow-none">
            <div className="space-y-2">
              {/* Premium Education Emblem SVG (borderless) */}
              <div className="inline-flex items-center justify-center w-16 h-16 login-float-slow">
                <svg
                  viewBox="0 0 48 48"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className="w-14 h-14"
                  aria-hidden="true"
                >
                  {/* Graduation cap */}
                  <path
                    d="M24 8L42 16.5L24 25L6 16.5L24 8Z"
                    fill="#002855"
                  />
                  <path
                    d="M14 20.5V27.5C14 27.5 18 31 24 31C30 31 34 27.5 34 27.5V20.5L24 25.5L14 20.5Z"
                    fill="#2164ad"
                  />
                  {/* Tassel */}
                  <path
                    d="M39 18V27.5"
                    stroke="#d97706"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                  <circle cx="39" cy="29.5" r="2" fill="#d97706" />
                  {/* Open book base */}
                  <path
                    d="M10 34.5C10 34.5 16.5 33 24 36C31.5 33 38 34.5 38 34.5V40.5C38 40.5 31.5 39 24 42C16.5 39 10 40.5 10 40.5V34.5Z"
                    stroke="#002855"
                    strokeWidth="2"
                    strokeLinejoin="round"
                    fill="#ffffff"
                    fillOpacity="0.9"
                  />
                  <path d="M24 36V42" stroke="#2164ad" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              </div>
              <h2
                className="text-[34px] sm:text-[44px] font-extrabold tracking-[-0.02em] leading-[1.08]"
                style={{ fontFamily: "'Montserrat', sans-serif" }}
              >
                <span className="text-[#002855]">Welcome </span>
                <span className="text-[#2164ad]">back</span>
              </h2>
              <p className="text-[15px] sm:text-[17px] font-medium text-[#243b5a]">
                {currentRoleTitle}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="space-y-1.5">
                <Label htmlFor="email" className="sr-only">
                  {getIdentifierConfig().label}
                </Label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#002855]/80 w-[18px] h-[18px] pointer-events-none" />
                  <Input
                    id="email"
                    type="text"
                    placeholder={getIdentifierConfig().placeholder}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="pl-11 h-[48px] text-[14px] text-[#002855] placeholder:text-[#5c6f85] bg-white/55 border-[#b7c4d3] focus:border-[#002855] focus:bg-white rounded-[10px] shadow-none transition-colors"
                    required
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    disabled={submitting || isLoading}
                  />
                </div>
              </div>

            <div className="space-y-1.5">
              <Label htmlFor="password" className="sr-only">Password</Label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#002855]/75 w-[18px] h-[18px] pointer-events-none" />
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pl-11 pr-11 h-[48px] text-[14px] text-[#002855] placeholder:text-[#5c6f85] bg-white/55 border-[#b7c4d3] focus:border-[#002855] focus:bg-white rounded-[10px] shadow-none transition-colors"
                  required
                  disabled={submitting || isLoading}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  title={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#3b5270] hover:text-[#002855] transition-colors"
                >
                  {showPassword ? <EyeOff className="w-[18px] h-[18px]" /> : <Eye className="w-[18px] h-[18px]" />}
                </button>
              </div>
              <div className="flex justify-end pt-0.5">
                <Dialog
                  open={isResetOpen}
                  onOpenChange={(open) => {
                    setIsResetOpen(open);
                    if (!open) resetForgotFlowState('');
                  }}
                >
                  <DialogTrigger asChild>
                    <button
                      type="button"
                      className="text-xs font-semibold text-[#1e60a8] hover:text-[#002855] hover:underline transition-colors"
                      onClick={() => resetForgotFlowState(email.includes('@') ? email : '')}
                    >
                      Forgot password?
                    </button>
                  </DialogTrigger>
                  <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                      <DialogTitle className="flex items-center gap-2">
                        <KeyRound className="w-5 h-5 text-primary" />
                        {resetStep === 'email'
                          ? 'Forgot Password'
                          : resetStep === 'otp'
                          ? 'Verify Email OTP'
                          : 'Set New Password'}
                      </DialogTitle>
                      <DialogDescription>
                        {resetStep === 'email'
                          ? 'Enter your registered email address to receive a verification OTP.'
                          : resetStep === 'otp'
                          ? `Enter the 6–8 digit OTP sent to ${resetEmail}.`
                          : 'OTP verified. Create a strong new password (min 8 chars with letters & numbers).'}
                      </DialogDescription>
                    </DialogHeader>

                    {resetError && (
                      <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                        {resetError}
                      </div>
                    )}
                    {resetSuccess && (
                      <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>{resetSuccess}</span>
                      </div>
                    )}

                    {resetStep === 'email' && (
                      <form onSubmit={handleForgotPassword} className="space-y-4">
                        <div className="space-y-2">
                          <Label htmlFor="reset-email">Registered Email</Label>
                          <Input
                            id="reset-email"
                            type="email"
                            autoComplete="email"
                            placeholder="Enter your Gmail"
                            value={resetEmail}
                            onChange={(e) => {
                              setResetEmail(e.target.value);
                              setResetError(null);
                              setResetSuccess(null);
                              setResetOtp('');
                            }}
                            required
                          />
                        </div>
                        <DialogFooter>
                          <Button type="button" variant="outline" onClick={() => setIsResetOpen(false)}>
                            Cancel
                          </Button>
                          <Button type="submit" disabled={isResetting}>
                            {isResetting ? (
                              <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> Sending OTP...</>
                            ) : (
                              'Send OTP'
                            )}
                          </Button>
                        </DialogFooter>
                      </form>
                    )}

                    {resetStep === 'otp' && (
                      <form onSubmit={handleVerifyResetOtp} className="space-y-4">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-xs">
                            <Label htmlFor="reset-otp">Verification Code (OTP)</Label>
                            <span className={otpExpirySeconds > 0 ? 'text-slate-500 font-mono' : 'text-rose-600 font-semibold'}>
                              {otpExpirySeconds > 0
                                ? `Expires in ${Math.floor(otpExpirySeconds / 60)}:${String(otpExpirySeconds % 60).padStart(2, '0')}`
                                : 'OTP Expired'}
                            </span>
                          </div>
                          <Input
                            id="reset-otp"
                            inputMode="numeric"
                            maxLength={8}
                            placeholder="Enter 6–8 digit OTP"
                            value={resetOtp}
                            onChange={(e) => setResetOtp(e.target.value.replace(/\D/g, ''))}
                            className="font-mono tracking-widest text-center text-base"
                            required
                          />
                        </div>

                        <div className="flex items-center justify-between text-xs">
                          <button
                            type="button"
                            className="text-slate-500 hover:text-slate-800 underline"
                            onClick={() => {
                              setResetStep('email');
                              setResetError(null);
                              setResetSuccess(null);
                            }}
                          >
                            Change Email
                          </button>
                          <button
                            type="button"
                            disabled={resendCooldown > 0 || isResetting}
                            onClick={() => void handleResendOtp()}
                            className="text-primary hover:underline font-medium disabled:opacity-50 flex items-center gap-1"
                          >
                            <RefreshCw className={`w-3 h-3 ${isResetting ? 'animate-spin' : ''}`} />
                            {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend OTP'}
                          </button>
                        </div>

                        <DialogFooter>
                          <Button type="button" variant="outline" onClick={() => setIsResetOpen(false)}>
                            Cancel
                          </Button>
                          <Button type="submit" disabled={isVerifyingOtp || otpExpirySeconds <= 0}>
                            {isVerifyingOtp ? (
                              <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> Verifying...</>
                            ) : (
                              'Verify OTP'
                            )}
                          </Button>
                        </DialogFooter>
                      </form>
                    )}

                    {resetStep === 'password' && (
                      <form onSubmit={handleCompleteOtpPasswordReset} className="space-y-4">
                        <div className="space-y-2">
                          <Label htmlFor="reset-new-password">New Password</Label>
                          <Input
                            id="reset-new-password"
                            type="password"
                            autoComplete="new-password"
                            placeholder="Min 8 chars (letters & numbers)"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            required
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="reset-confirm-password">Confirm New Password</Label>
                          <Input
                            id="reset-confirm-password"
                            type="password"
                            autoComplete="new-password"
                            placeholder="Re-enter new password"
                            value={confirmResetPassword}
                            onChange={(e) => setConfirmResetPassword(e.target.value)}
                            required
                          />
                        </div>
                        <DialogFooter>
                          <Button type="button" variant="outline" onClick={() => setIsResetOpen(false)}>
                            Cancel
                          </Button>
                          <Button type="submit" disabled={isUpdatingPassword}>
                            {isUpdatingPassword ? (
                              <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> Updating...</>
                            ) : (
                              'Reset Password'
                            )}
                          </Button>
                        </DialogFooter>
                      </form>
                    )}
                  </DialogContent>
                </Dialog>
              </div>
            </div>

            <Button
              type="submit"
              className="w-full h-12 text-sm font-semibold bg-[#002855] hover:bg-[#001d3d] text-white rounded-xl shadow-xs transition-all"
              disabled={submitting || isLoading}
            >
              {submitting || isLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Signing in...
                </>
              ) : (
                <>
                  <LogIn className="mr-2 h-4 w-4" />
                  Sign In
                </>
              )}
            </Button>
          </form>

          {/* First Login Dialog */}
          <FirstLoginDialog
            open={isFirstLoginOpen}
            onOpenChange={setIsFirstLoginOpen}
            defaultIdentifier={email}
            defaultRole={role}
          />

          {/* Dialog for setting new password when following a recovery link */}
          <Dialog open={isRecoveryOpen} onOpenChange={setIsRecoveryOpen}>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <KeyRound className="w-5 h-5 text-primary" />
                  Set New Password
                </DialogTitle>
                <DialogDescription>
                  Enter your new password to complete the account recovery process.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleSetNewPassword} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="new-password">New Password</Label>
                  <Input
                    id="new-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Enter new password (min. 6 chars)"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                  />
                </div>
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => setIsRecoveryOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={isUpdatingPassword}>
                    {isUpdatingPassword ? 'Updating...' : 'Save New Password'}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>

          {/* Centered Shield Security Divider */}
          <div className="pt-2 space-y-2 text-center">
            <div className="flex items-center gap-3">
              <span className="h-px flex-1 bg-[#002855]/15" />
              <ShieldCheck className="w-[18px] h-[18px] text-[#002855]/85 shrink-0" />
              <span className="h-px flex-1 bg-[#002855]/15" />
            </div>
            <p className="text-xs font-medium text-[#2c4360]">
              Secure access to your institution
            </p>
          </div>

          {!unified && onBack && (
            <Button
              variant="ghost"
              className="w-full text-[#002855] hover:bg-[#002855]/5"
              onClick={onBack}
            >
              ← Back to Portal Selection
            </Button>
          )}
          </div>
        </section>

        {/* Subtle dot matrix accent (bottom right above blue wave, desktop) */}
        <svg
          aria-hidden="true"
          className="hidden lg:block pointer-events-none absolute right-10 bottom-10 text-[#002855]/90"
          width="66"
          height="24"
          viewBox="0 0 66 24"
          fill="currentColor"
        >
          {[0, 14, 28, 42, 56].map((x) => (
            <g key={x}>
              <circle cx={x + 3} cy="5" r="2.2" />
              <circle cx={x + 3} cy="19" r="2.2" />
            </g>
          ))}
        </svg>
      </main>

      {/* Bottom Institutional Footer Strip */}
      <footer className="relative z-20 w-full min-h-[44px] py-2 sm:py-0 sm:h-[44px] border-t border-[#002855]/10 bg-white/75 lg:bg-[#f6f4ef]/65">
        <div className="w-full h-full max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-14 flex flex-col sm:flex-row items-center justify-between gap-1 text-[11px] text-[#243b5a]">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5" aria-hidden="true">
              <span className="w-1.5 h-1.5 rounded-full bg-[#002855]/30" />
              <span className="w-1.5 h-1.5 rounded-full bg-[#002855]/55" />
              <span className="w-1.5 h-1.5 rounded-full bg-[#002855]" />
            </span>
            <span className="tracking-[0.16em] uppercase font-medium">
              {institutionName ? `${institutionName} — Management System` : 'College Management System'}
            </span>
          </div>
          <p className="font-medium">© {new Date().getFullYear()} <InstitutionName />. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}
