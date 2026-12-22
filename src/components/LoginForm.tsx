import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useAuth, UserRole } from '@/context/AuthContext';
import { toast } from '@/hooks/use-toast';
import { Loader2, User, Mail, Lock, KeyRound, ShieldAlert, Sparkles, CheckCircle2, RefreshCw, Eye, EyeOff } from 'lucide-react';
import { ROLE_CONFIGS } from '@/config/roles';
import { parentLinkingService } from '@/services/parentLinkingService';
import { studentParentAuthService } from '@/services/studentParentAuthService';
import { FirstLoginDialog } from '@/components/auth/FirstLoginDialog';
import { InstitutionName } from '@/lib/institution';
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
  onBack: () => void;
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
  naac_coordinator: 'NAAC Coordinator Dashboard',
};

export function LoginForm({ role, onBack }: LoginFormProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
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

  const currentRoleTitle = role ? (ROLE_LABELS[role] || `${role} Portal`) : 'Institutional Portal Sign In';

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
    return {
      label: 'Email Address or Mobile',
      placeholder: 'e.g. staff@adhityan.edu.in or registered mobile',
    };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    const identifier = email.trim();
    if (!identifier) return;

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
    <div className="min-h-screen flex items-center justify-center bg-gradient-hero p-4">
      <Card className="w-full max-w-md shadow-xl">
        <CardHeader className="text-center space-y-3">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-white p-1.5 shadow-md border border-slate-100 flex items-center justify-center">
            <img 
              src="/lovable-uploads/8ea95178-bb37-43e2-ae4d-595e31707954.png" 
              alt="Adithyan College Logo" 
              className="w-full h-full object-contain"
            />
          </div>
          <div>
            <span className="text-[11px] font-bold uppercase tracking-widest text-primary block"><InstitutionName /></span>
            <CardTitle className="text-2xl font-bold mt-1">
              {currentRoleTitle}
            </CardTitle>
          </div>
          <CardDescription>
            Enter your authenticated credentials to access your dashboard
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">{getIdentifierConfig().label}</Label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground w-4 h-4" />
                <Input
                  id="email"
                  type="text"
                  placeholder={getIdentifierConfig().placeholder}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="pl-10 text-sm"
                  required
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Password</Label>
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
                      className="text-xs text-primary hover:underline font-medium"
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
                            placeholder="name@adhityan.edu.in"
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
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground w-4 h-4" />
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pl-10 pr-10"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  title={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <Button 
              type="submit" 
              className="w-full bg-gradient-primary hover:bg-primary-dark transition-smooth"
              disabled={isLoading}
            >
              {isLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Signing in...
                </>
              ) : (
                'Sign In'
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
          
          <div className="rounded-md bg-muted/40 p-3 text-center border border-muted">
            <p className="text-xs text-muted-foreground flex items-center justify-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-muted-foreground" />
              Accounts are provisioned exclusively by Institutional Administration.
            </p>
          </div>
          
          <Button 
            variant="ghost" 
            className="w-full"
            onClick={onBack}
          >
            ← Back to Portal Selection
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
