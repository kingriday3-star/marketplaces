import React, { useState, useEffect } from 'react';
import { User } from '../types';
import {
  authenticateWithServer,
  sendSignupOtp,
  verifySignupOtp,
  registerWithOtpServer,
  fetchResetOptions,
  requestPasswordReset,
  resetPasswordWithCode,
  isEmailAddress,
  normalizePhoneNumber
} from '../utils/auth';
import { getSavedRefCode } from '../utils/referral';
import { SupportedLanguage, t, resolveBaseLang } from '../utils/i18n';
import { toBengaliNumber } from '../utils/bengali';
import { BrandLockup } from './BrandLockup';
import {
  X,
  ArrowLeft,
  Mail,
  Phone,
  Lock,
  Eye,
  EyeOff,
  User as UserIcon,
  CheckCircle2,
  ArrowRight,
  Smartphone,
  ShieldCheck,
  KeyRound,
  RefreshCw,
  ExternalLink
} from 'lucide-react';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthSuccess: (user: User) => void;
  initialMode?: 'login' | 'register';
  initialMethod?: 'gmail' | 'phone';
  language?: SupportedLanguage;
  onOpenTrustTab?: (tab: 'privacy' | 'refund' | 'delivery') => void;
  onOpenSupport?: () => void;
}

type RegisterStep = 'form' | 'otp' | 'password';

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  onAuthSuccess,
  initialMode = 'login',
  initialMethod = 'gmail',
  language = 'en',
  onOpenTrustTab,
  onOpenSupport
}) => {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>(initialMode);
  const [forgotStep, setForgotStep] = useState<'request' | 'reset' | 'done'>('request');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [smsConfigured, setSmsConfigured] = useState<boolean | null>(null);
  const [loginMethod, setLoginMethod] = useState<'gmail' | 'phone'>(initialMethod);
  const [registerStep, setRegisterStep] = useState<RegisterStep>('form');

  // Form fields
  const [name, setName] = useState('');
  const [gmailInput, setGmailInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [otpEmailInput, setOtpEmailInput] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [totpCode, setTotpCode] = useState('');
  const [referralCodeInput, setReferralCodeInput] = useState(() => getSavedRefCode());
  const [needs2fa, setNeeds2fa] = useState(false);

  // OTP state
  const [otpCode, setOtpCode] = useState('');
  const [verificationToken, setVerificationToken] = useState('');
  const [maskedTarget, setMaskedTarget] = useState('');
  const [deliveredTo, setDeliveredTo] = useState('');
  const [deliveryChannel, setDeliveryChannel] = useState<'email_gateway' | 'sms_gateway' | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  // UI feedback
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [loading, setLoading] = useState(false);
  // Remembered account for the Temu-style sign-in screen.
  // Only name + masked identifier are stored locally — never the password.
  const [remembered, setRemembered] = useState<{ name: string; masked: string } | null>(() => {
    try { const raw = localStorage.getItem('mp_remembered_account'); return raw ? JSON.parse(raw) : null; } catch { return null; }
  });
  const [showRemembered, setShowRemembered] = useState(true);
  const [showTrouble, setShowTrouble] = useState(false);
  const rememberAccount = (user: User) => {
    const id = user.identifier || '';
    const masked = id.includes('@')
      ? `${id.slice(0, 1)}***@${id.split('@')[1] || ''}`
      : id.length > 4 ? `${id.slice(0, 3)}***${id.slice(-2)}` : '***';
    const rec = { name: user.name || 'Customer', masked };
    setRemembered(rec);
    try { localStorage.setItem('mp_remembered_account', JSON.stringify(rec)); } catch { /* ignore */ }
  };

  const baseLang = resolveBaseLang(language);

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      if (initialMethod) setLoginMethod(initialMethod);
      setRegisterStep('form');
      setOtpCode('');
      setVerificationToken('');
      setDeliveryChannel(null);
      setDeliveredTo('');
      setResendCooldown(0);
      setError('');
      setSuccessMsg('');
      setShowRemembered(true);
      setShowTrouble(false);
      setForgotStep('request');
      setResetCode('');
      setNewPassword('');
      setConfirmNewPassword('');
      setReferralCodeInput((prev) => prev || getSavedRefCode());
      fetchResetOptions().then((o) => setSmsConfigured(o.smsConfigured)).catch(() => setSmsConfigured(false));
    }
  }, [isOpen, initialMode, initialMethod]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  if (!isOpen) return null;

  const getTargetIdentifier = () =>
    loginMethod === 'gmail' ? gmailInput.trim() : phoneInput.trim();

  const validateIdentifier = (): string | null => {
    const targetIdentifier = getTargetIdentifier();
    if (!targetIdentifier) {
      return baseLang === 'bn'
        ? loginMethod === 'gmail'
          ? 'অনুগ্রহ করে আপনার জিমেইল আইডি লিখুন'
          : 'অনুগ্রহ করে আপনার মোবাইল নম্বর লিখুন'
        : baseLang === 'ar'
          ? loginMethod === 'gmail'
            ? 'يرجى إدخال بريدك الإلكتروني (Gmail)'
            : 'يرجى إدخال رقم هاتفك المحمول'
          : loginMethod === 'gmail'
            ? 'Please enter your Gmail address'
            : 'Please enter your mobile number';
    }

    if (loginMethod === 'gmail') {
      if (!isEmailAddress(targetIdentifier)) {
        return baseLang === 'bn'
          ? 'সঠিক জিমেইল আইডি প্রদান করুন (যেমন: user@gmail.com)'
          : baseLang === 'ar'
            ? 'يرجى إدخال بريد إلكتروني صحيح'
            : 'Please enter a valid email address (e.g. user@gmail.com)';
      }
    } else {
      const clean = normalizePhoneNumber(targetIdentifier);
      if (clean.length < 10) {
        return baseLang === 'bn'
          ? 'সঠিক মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)'
          : baseLang === 'ar'
            ? 'أدخل رقم هاتف محمول صحيح'
            : 'Enter a valid mobile number (at least 10 digits)';
      }
    }
    return null;
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const idError = validateIdentifier();
    if (idError) {
      setError(idError);
      return;
    }

    if (!password) {
      setError(baseLang === 'bn' ? 'পাসওয়ার্ড প্রদান করুন' : baseLang === 'ar' ? 'يرجى إدخال كلمة المرور' : 'Please enter your password');
      return;
    }

    setLoading(true);
    const result = await authenticateWithServer(getTargetIdentifier(), password, totpCode.trim() || undefined);
    setLoading(false);

    if (result.needs2fa) {
      setNeeds2fa(true);
      setError(result.error || '');
      return;
    }
    if (result.error) {
      setError(result.error);
      return;
    }

    if (result.user) {
      setSuccessMsg(baseLang === 'bn' ? 'লগইন সফল হয়েছে!' : baseLang === 'ar' ? 'تم تسجيل الدخول بنجاح!' : 'Login successful!');
      rememberAccount(result.user);
      setTimeout(() => {
        onAuthSuccess(result.user!);
        onClose();
      }, 250);
    }
  };

  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!name.trim()) {
      setError(baseLang === 'bn' ? 'আপনার পুরো নাম লিখুন' : baseLang === 'ar' ? 'يرجى إدخال الاسم الكامل' : 'Please enter your full name');
      return;
    }

    const idError = validateIdentifier();
    if (idError) {
      setError(idError);
      return;
    }

    const targetId = getTargetIdentifier();
    const fallbackMail = loginMethod === 'phone' ? otpEmailInput.trim() : undefined;

    if (loginMethod === 'phone' && (!fallbackMail || !isEmailAddress(fallbackMail))) {
      setError(
        baseLang === 'bn'
          ? '৬-ডিজিটের কোড পেতে আপনার সঠিক Gmail এড্রেসটি লিখুন (যেমন: name@gmail.com)'
          : 'Please enter a valid Gmail address to receive your 6-digit code'
      );
      return;
    }

    setLoading(true);
    const result = await sendSignupOtp(targetId, loginMethod, fallbackMail);
    setLoading(false);

    if (!result.ok) {
      // Never show technical server/config errors to customers.
      const technical = /GMAIL|RESEND|SMTP|Secrets|API[_ ]?KEY/i.test(result.error || '');
      if (result.codeDeliveryFailed || result.gatewayNotConfigured || technical) {
        setError(
          baseLang === 'bn'
            ? 'code পাঠাতে সমস্যা হচ্ছে, একটু পরে আবার চেষ্টা করুন'
            : baseLang === 'ar'
              ? 'حدثت مشكلة في إرسال الرمز، يرجى المحاولة مرة أخرى بعد قليل'
              : 'There was a problem sending the code, please try again in a little while'
        );
      } else {
        setError(result.error || (baseLang === 'bn' ? 'কোড পাঠানো যায়নি। আবার চেষ্টা করুন।' : 'Could not send verification code.'));
      }
      return;
    }

    setMaskedTarget(result.maskedTarget || targetId);
    setDeliveredTo(result.deliveredTo || fallbackMail || (loginMethod === 'gmail' ? targetId : ''));
    setDeliveryChannel(result.deliveryChannel || 'email_gateway');
    setResendCooldown(60);
    setRegisterStep('otp');
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const cleanCode = otpCode.replace(/\D/g, '').trim();
    if (cleanCode.length !== 6) {
      setError(
        baseLang === 'bn'
          ? 'দয়া করে সঠিক ৬-ডিজিটের ভেরিফিকেশন কোড দিন'
          : baseLang === 'ar'
            ? 'يرجى إدخال رمز التحقق المكون من 6 أرقام'
            : 'Please enter the 6-digit verification code'
      );
      return;
    }

    setLoading(true);
    const result = await verifySignupOtp(getTargetIdentifier(), loginMethod, cleanCode);
    setLoading(false);

    if (!result.ok || !result.verificationToken) {
      setError(result.error || (baseLang === 'bn' ? 'ভেরিফিকেশন কোড মেলেনি!' : 'Invalid verification code.'));
      return;
    }

    setVerificationToken(result.verificationToken);
    setRegisterStep('password');
    setSuccessMsg(
      baseLang === 'bn'
        ? 'ভেরিফিকেশন সফল! এখন আপনার একাউন্টের পাসওয়ার্ড সেট করুন।'
        : baseLang === 'ar'
          ? 'تم التحقق بنجاح! قم بتعيين كلمة المرور الآن.'
          : 'Verified! Now set a strong password for your account.'
    );
  };

  const handleCompleteRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (password.length < 6) {
      setError(baseLang === 'bn' ? 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে' : 'Password must be at least 6 characters');
      return;
    }
    if (password !== confirmPassword) {
      setError(baseLang === 'bn' ? 'উভয় পাসওয়ার্ড হুবহু মেলেনি' : 'Passwords do not match');
      return;
    }

    setLoading(true);
    const result = await registerWithOtpServer(
      name.trim(),
      getTargetIdentifier(),
      password,
      loginMethod,
      verificationToken,
      referralCodeInput
    );
    setLoading(false);

    if (result.error) {
      setError(result.error);
      return;
    }

    if (result.user) {
      setSuccessMsg(
        baseLang === 'bn'
          ? 'ভেরিফাইড একাউন্ট সফলভাবে তৈরি হয়েছে!'
          : baseLang === 'ar'
            ? 'تم إنشاء حسابك الموثق بنجاح!'
            : 'Verified account created successfully!'
      );
      rememberAccount(result.user);
      setTimeout(() => {
        onAuthSuccess(result.user!);
        onClose();
      }, 300);
    }
  };


  const openForgot = () => {
    setShowRemembered(false);
    setMode('forgot');
    setForgotStep('request');
    setError('');
    setSuccessMsg('');
    setPassword('');
    fetchResetOptions().then((o) => setSmsConfigured(o.smsConfigured)).catch(() => setSmsConfigured(false));
  };

  const handleRequestReset = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError('');
    setSuccessMsg('');
    const idError = validateIdentifier();
    if (idError) { setError(idError); return; }
    if (loginMethod === 'phone' && smsConfigured === false) {
      setError(baseLang === 'bn' ? 'SMS এখনো সেট করা হয়নি — Gmail দিয়ে code নিন।' : 'SMS is not set up yet — please use Gmail for the code.');
      return;
    }
    setLoading(true);
    const result = await requestPasswordReset(getTargetIdentifier(), loginMethod);
    setLoading(false);
    if (!result.ok) {
      if (result.smsNotConfigured) setSmsConfigured(false);
      setError(result.error || (baseLang === 'bn' ? 'code পাঠানো যায়নি। আবার চেষ্টা করুন।' : 'Could not send the code. Please try again.'));
      return;
    }
    setMaskedTarget(result.maskedTarget || getTargetIdentifier());
    setResendCooldown(60);
    setForgotStep('reset');
    setSuccessMsg(baseLang === 'bn'
      ? 'একাউন্ট থাকলে ৬-ডিজিটের code পাঠানো হয়েছে। code-টি ৫ মিনিট চলবে, কাউকে দেবেন না।'
      : 'If an account exists, a 6-digit code was sent. It works for 5 minutes — never share it.');
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    if (resetCode.replace(/\D/g, '').length !== 6) {
      setError(baseLang === 'bn' ? '৬-ডিজিটের code দিন।' : 'Enter the 6-digit code.');
      return;
    }
    if (newPassword.length < 8) {
      setError(baseLang === 'bn' ? 'নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।' : 'New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError(baseLang === 'bn' ? 'উভয় পাসওয়ার্ড মেলেনি।' : 'Passwords do not match.');
      return;
    }
    setLoading(true);
    const result = await resetPasswordWithCode(getTargetIdentifier(), loginMethod, resetCode, newPassword);
    setLoading(false);
    if (!result.ok) { setError(result.error || (baseLang === 'bn' ? 'পাসওয়ার্ড বদলানো যায়নি।' : 'Could not reset the password.')); return; }
    setForgotStep('done');
    setPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
    setResetCode('');
  };

  const handleAppendGmailDomain = () => {
    if (gmailInput && !gmailInput.includes('@')) {
      setGmailInput(`${gmailInput.trim()}@gmail.com`);
    }
  };

  const handleBackArrow = () => {
    if (mode === 'forgot' && forgotStep === 'reset') {
      setForgotStep('request');
      setError('');
      return;
    }
    if (mode === 'forgot') {
      setMode('login');
      setError('');
      return;
    }
    if (mode === 'register' && registerStep === 'otp') {
      setRegisterStep('form');
      setError('');
      return;
    }
    if (mode === 'register' && registerStep === 'password') {
      setRegisterStep('otp');
      setError('');
      return;
    }
    onClose();
  };

  return (
    <div className="mp-modal-root fixed inset-0 z-[100020] flex items-center justify-center p-0 sm:p-4 bg-white dark:bg-slate-900 sm:bg-slate-950/75 sm:backdrop-blur-xs overflow-y-auto">
      <div className="relative w-full min-h-[100dvh] sm:min-h-0 sm:max-w-md bg-white dark:bg-slate-900 rounded-none sm:rounded-3xl shadow-none sm:shadow-2xl border-0 sm:border border-slate-200 dark:border-slate-800 overflow-hidden sm:my-6 animate-in fade-in duration-200">
        
        {/* Header with Back button */}
        <div className="bg-slate-900 text-white p-5 sm:p-6 relative">
          <button
            type="button"
            onClick={handleBackArrow}
            className="absolute top-4 left-4 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-all cursor-pointer active:scale-95"
            title={t('back', language)}
            aria-label="Back"
          >
            <ArrowLeft className="w-4 h-4 stroke-[2.5]" />
          </button>

          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 text-slate-400 hover:text-white p-1.5 rounded-full hover:bg-white/10 transition-colors cursor-pointer"
            title={t('close', language)}
          >
            <X className="w-5 h-5" />
          </button>
          
          <div className="flex flex-col items-center text-center mt-2">
            <div className="w-13 h-13 bg-[#0f1829] rounded-2xl overflow-hidden shadow-md border border-white/15 mb-2">
              <img src="/logo.png" alt="Market places" className="w-full h-full object-cover" />
            </div>
            <BrandLockup size="lg" inverted className="mb-1.5" />
            <h3 className="text-lg sm:text-xl font-black">
              {mode === 'forgot'
                ? (baseLang === 'bn' ? 'পাসওয়ার্ড ভুলে গেছেন?' : 'Forgot your password?')
                : mode === 'login'
                ? (baseLang === 'bn' ? 'Market places একাউন্টে লগইন' : baseLang === 'ar' ? 'تسجيل الدخول إلى Market places' : 'Sign in to Market places')
                : (baseLang === 'bn' ? 'ভেরিফাইড গ্রাহক একাউন্ট তৈরি' : baseLang === 'ar' ? 'إنشاء حساب موثق' : 'Create Verified Account')}
            </h3>
            <p className="text-xs text-slate-300 mt-1">
              {mode === 'forgot'
                ? (baseLang === 'bn'
                    ? 'Gmail বা মোবাইল SMS-এ code নিয়ে নতুন পাসওয়ার্ড বসান'
                    : 'Get a code by Gmail or mobile SMS and set a new password')
                : mode === 'login'
                ? (baseLang === 'bn'
                    ? 'জিমেইল বা মোবাইল নম্বর এবং পাসওয়ার্ড দিয়ে প্রবেশ করুন'
                    : baseLang === 'ar'
                      ? 'سجل الدخول باستخدام البريد الإلكتروني أو الهاتف'
                      : 'Sign in securely with your Gmail or mobile number')
                : t('otpStep1Hint', language)}
            </p>
          </div>
        </div>

        {mode === 'login' && remembered && showRemembered ? (
          <div className="px-6 py-6 space-y-4 text-center">
            <div className="flex items-center justify-center gap-1.5 text-emerald-600 text-xs font-black">
              <Lock className="w-4 h-4" />
              <span>{baseLang === 'bn' ? 'সব তথ্য সুরক্ষিত' : 'All data is safeguarded'}</span>
            </div>
            <div className="mx-auto w-20 h-20 rounded-full bg-rose-600 text-white flex items-center justify-center font-black text-3xl shadow-md">
              {(remembered.name || 'C').charAt(0).toUpperCase()}
            </div>
            <div>
              <div className="text-lg font-black text-slate-900 dark:text-white">{remembered.name}</div>
              <div className="text-sm font-semibold text-slate-500">{remembered.masked}</div>
            </div>
            <button type="button" onClick={() => setShowRemembered(false)}
              className="w-full py-3.5 rounded-full bg-[#fb7701] hover:bg-[#e65100] text-white text-base font-black shadow-md cursor-pointer active:scale-[0.98]">
              {baseLang === 'bn' ? 'সাইন ইন করুন' : 'Sign in'}
            </button>
            <button type="button" onClick={() => { setShowRemembered(false); setMode('register'); setRegisterStep('form'); }}
              className="block w-full text-sm font-bold text-slate-700 dark:text-slate-200 hover:underline cursor-pointer">
              {baseLang === 'bn' ? 'রেজিস্টার / অন্য অ্যাকাউন্ট দিয়ে সাইন ইন' : 'Register / Sign in with another account'}
            </button>
            <div className="flex items-center justify-center gap-2 text-xs font-semibold text-slate-500">
              <button type="button" onClick={() => { setRemembered(null); try { localStorage.removeItem('mp_remembered_account'); } catch { /* ignore */ } setShowRemembered(false); }} className="hover:underline cursor-pointer">
                {baseLang === 'bn' ? 'অ্যাকাউন্ট সরান' : 'Remove account'}
              </button>
              <span>|</span>
              <button type="button" onClick={() => setShowTrouble(!showTrouble)} className="hover:underline cursor-pointer">
                {baseLang === 'bn' ? 'সাইন ইন করতে সমস্যা?' : 'Trouble signing in?'}
              </button>
            </div>
            {showTrouble && (
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800 p-3.5 text-xs font-semibold text-slate-600 dark:text-slate-300 space-y-2 text-left">
                <p>{baseLang === 'bn' ? 'পাসওয়ার্ড ভুলে গেলে Gmail বা মোবাইল SMS-এ code নিয়ে নতুন পাসওয়ার্ড বসাতে পারবেন। কাউকে আপনার PIN/OTP দেবেন না।' : 'Forgot your password? Get a code by Gmail or mobile SMS and set a new one. Never share your PIN/OTP with anyone.'}</p>
                <button type="button" onClick={openForgot} className="block text-[#fb7701] font-black hover:underline cursor-pointer">
                  {baseLang === 'bn' ? 'পাসওয়ার্ড ভুলে গেছেন?' : 'Forgot password?'}
                </button>
                {onOpenSupport && (
                  <button type="button" onClick={onOpenSupport} className="text-[#fb7701] font-black hover:underline cursor-pointer">
                    {baseLang === 'bn' ? 'সাপোর্টে যান' : 'Go to Support'}
                  </button>
                )}
              </div>
            )}
            <p className="pt-2 text-[11px] text-slate-500 leading-relaxed">
              {baseLang === 'bn' ? 'সাইন ইন করে আপনি আমাদের ' : 'By signing in, you agree to our '}
              <button type="button" onClick={() => onOpenTrustTab?.('privacy')} className="underline font-bold cursor-pointer">{baseLang === 'bn' ? 'ব্যবহারের শর্ত' : 'Terms of Use'}</button>
              {baseLang === 'bn' ? ' ও ' : ' and '}
              <button type="button" onClick={() => onOpenTrustTab?.('privacy')} className="underline font-bold cursor-pointer">{baseLang === 'bn' ? 'গোপনীয়তা নীতি' : 'Privacy Policy'}</button>
              {baseLang === 'bn' ? ' মেনে নিচ্ছেন।' : '.'}
            </p>
          </div>
        ) : (
        <>
        {/* Tab Switcher: Login vs Sign Up */}
        <div className="grid grid-cols-2 p-1.5 bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-xs font-bold text-center">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setLoginMethod('gmail');
              setRegisterStep('form');
              setForgotStep('request');
              setError('');
              setSuccessMsg('');
            }}
            className={`py-2.5 rounded-xl transition-all cursor-pointer ${
              mode === 'login'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
            }`}
          >
            {baseLang === 'bn' ? 'লগইন করুন' : baseLang === 'ar' ? 'تسجيل الدخول' : 'Login'}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setLoginMethod('gmail');
              setRegisterStep('form');
              setForgotStep('request');
              setError('');
              setSuccessMsg('');
            }}
            className={`py-2.5 rounded-xl transition-all cursor-pointer ${
              mode === 'register'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
            }`}
          >
            {baseLang === 'bn' ? 'নতুন একাউন্ট (OTP)' : baseLang === 'ar' ? 'حساب جديد (OTP)' : 'Sign Up (OTP)'}
          </button>
        </div>

        {/* Registration 3-Step Indicator */}
        {mode === 'register' && (
          <div className="px-6 pt-3 pb-1">
            <div className="flex items-center justify-between text-[10px] font-black text-slate-500 dark:text-slate-400">
              <span className={`flex items-center gap-1 ${registerStep === 'form' ? 'text-[#fb7701]' : 'text-emerald-600'}`}>
                <span className="w-4 h-4 rounded-full bg-current/15 flex items-center justify-center">
                  {registerStep === 'form' ? toBengaliNumber(1, language) : '✓'}
                </span>
                <span>{baseLang === 'bn' ? 'তথ্য' : 'Details'}</span>
              </span>
              <span className="flex-1 h-0.5 bg-slate-200 dark:bg-slate-700 mx-2" />
              <span className={`flex items-center gap-1 ${registerStep === 'otp' ? 'text-[#fb7701]' : registerStep === 'password' ? 'text-emerald-600' : ''}`}>
                <span className="w-4 h-4 rounded-full bg-current/15 flex items-center justify-center">
                  {registerStep === 'password' ? '✓' : toBengaliNumber(2, language)}
                </span>
                <span>{baseLang === 'bn' ? '৬-ডিজিট কোড' : 'OTP Code'}</span>
              </span>
              <span className="flex-1 h-0.5 bg-slate-200 dark:bg-slate-700 mx-2" />
              <span className={`flex items-center gap-1 ${registerStep === 'password' ? 'text-[#fb7701]' : ''}`}>
                <span className="w-4 h-4 rounded-full bg-current/15 flex items-center justify-center">
                  {toBengaliNumber(3, language)}
                </span>
                <span>{baseLang === 'bn' ? 'পাসওয়ার্ড' : 'Password'}</span>
              </span>
            </div>
          </div>
        )}

        {/* Method Selector (Gmail vs Phone) shown in Login or Register Step 1 */}
        {(mode === 'login' || (mode === 'register' && registerStep === 'form') || (mode === 'forgot' && forgotStep === 'request')) && (
          <div className="px-6 pt-3 pb-1">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
              {baseLang === 'bn' ? 'মাধ্যম নির্বাচন করুন:' : baseLang === 'ar' ? 'اختر الطريقة:' : 'Choose Verification Method:'}
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setLoginMethod('gmail');
                  setError('');
                }}
                className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  loginMethod === 'gmail'
                    ? 'border-[#0284c7] bg-sky-50 dark:bg-sky-950/50 text-[#0284c7] dark:text-sky-300 shadow-xs ring-1 ring-[#0284c7]/30'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50'
                }`}
              >
                <Mail className="w-4 h-4 text-rose-500 shrink-0" />
                <span>{baseLang === 'bn' ? 'জিমেইল (Gmail)' : 'Gmail'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setLoginMethod('phone');
                  setError('');
                }}
                className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  loginMethod === 'phone'
                    ? 'border-[#0284c7] bg-sky-50 dark:bg-sky-950/50 text-[#0284c7] dark:text-sky-300 shadow-xs ring-1 ring-[#0284c7]/30'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50'
                }`}
              >
                <Smartphone className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{baseLang === 'bn' ? 'মোবাইল নম্বর' : 'Mobile Phone'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Messages */}
        <div className="px-6 pt-3 space-y-2">
          {error && (
            <div className="p-3 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs rounded-xl font-semibold">
              ⚠️ {error}
            </div>
          )}

          {successMsg && (
            <div className="p-3 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs rounded-xl font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}
        </div>

        {/* ================= LOGIN FORM ================= */}
        {mode === 'login' && (
          <form onSubmit={handleLoginSubmit} className="p-6 pt-3 space-y-3.5">
            {loginMethod === 'gmail' ? (
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-rose-500" />
                    <span>{baseLang === 'bn' ? 'আপনার জিমেইল (Gmail)' : 'Gmail Address'}</span>
                    <span className="text-red-500">*</span>
                  </label>
                  {gmailInput && !gmailInput.includes('@') && (
                    <button
                      type="button"
                      onClick={handleAppendGmailDomain}
                      className="text-[11px] text-[#0284c7] font-bold hover:underline cursor-pointer"
                    >
                      + @gmail.com
                    </button>
                  )}
                </div>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="user@gmail.com"
                  value={gmailInput}
                  onChange={(e) => setGmailInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm font-bold text-slate-900 bg-white placeholder:text-slate-400 border-2 border-slate-300 rounded-xl focus:outline-none focus:border-[#0284c7] caret-blue-600 shadow-xs"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{baseLang === 'bn' ? 'মোবাইল নম্বর' : 'Mobile Number'}</span>
                  <span className="text-red-500">*</span>
                </label>
                <div className="flex">
                  <span className="inline-flex items-center px-3 text-xs font-bold text-slate-700 bg-slate-100 border-2 border-r-0 border-slate-300 rounded-l-xl">
                    +88
                  </span>
                  <input
                    type="tel"
                    required
                    autoComplete="tel"
                    placeholder="017XXXXXXXX"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-base sm:text-sm font-bold text-slate-900 bg-white placeholder:text-slate-400 border-2 border-slate-300 rounded-r-xl focus:outline-none focus:border-[#0284c7] caret-blue-600 shadow-xs"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-slate-400" />
                <span>{baseLang === 'bn' ? 'পাসওয়ার্ড' : 'Password'}</span>
                <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  placeholder={baseLang === 'bn' ? 'আপনার পাসওয়ার্ড লিখুন' : 'Enter your password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-3.5 pr-10 py-2.5 text-base sm:text-sm font-bold text-slate-900 bg-white placeholder:text-slate-400 border-2 border-slate-300 rounded-xl focus:outline-none focus:border-[#fb7701] caret-orange-600 shadow-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 p-1 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {needs2fa && (
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{baseLang === 'bn' ? 'Authenticator code (6-digit) বা recovery code' : 'Authenticator code (6-digit) or recovery code'}</span>
                </label>
                <input type="text" inputMode="numeric" autoComplete="one-time-code" autoFocus
                  placeholder="123456" value={totpCode} onChange={(e) => setTotpCode(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm font-bold tracking-widest text-slate-900 bg-white placeholder:text-slate-400 border-2 border-emerald-500 rounded-xl focus:outline-none shadow-xs" />
              </div>
            )}

            <div className="text-right">
              <button type="button" onClick={openForgot} className="text-xs font-black text-[#0284c7] hover:underline cursor-pointer">
                {baseLang === 'bn' ? 'পাসওয়ার্ড ভুলে গেছেন?' : baseLang === 'ar' ? 'نسيت كلمة المرور؟' : 'Forgot password?'}
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 py-3 px-4 bg-gradient-to-r from-[#fb7701] to-[#ff5000] hover:brightness-105 active:scale-[0.99] text-white text-sm font-black rounded-xl shadow-md shadow-orange-500/20 transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              <span>
                {loading
                  ? t('verifyingCodeBtn', language)
                  : loginMethod === 'gmail'
                    ? (baseLang === 'bn' ? 'জিমেইল দিয়ে লগইন করুন' : 'Sign in with Gmail')
                    : (baseLang === 'bn' ? 'মোবাইল নম্বর দিয়ে লগইন করুন' : 'Sign in with Phone')}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}


        {/* ================= FORGOT PASSWORD: REQUEST CODE ================= */}
        {mode === 'forgot' && forgotStep === 'request' && (
          <form onSubmit={handleRequestReset} className="p-6 pt-3 space-y-3.5">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 leading-relaxed">
              {baseLang === 'bn'
                ? 'আপনার একাউন্টের Gmail বা মোবাইল নম্বর দিন। ৬-ডিজিটের code পাঠানো হবে, সেটা দিয়ে নতুন পাসওয়ার্ড বসাতে পারবেন।'
                : 'Enter your account Gmail or mobile number. We will send a 6-digit code to set a new password.'}
            </p>
            {loginMethod === 'gmail' ? (
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-rose-500" />
                  <span>{baseLang === 'bn' ? 'আপনার জিমেইল (Gmail)' : 'Gmail Address'}</span>
                  <span className="text-red-500">*</span>
                </label>
                <input type="email" required autoComplete="email" placeholder="user@gmail.com"
                  value={gmailInput} onChange={(e) => setGmailInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm font-bold text-slate-900 bg-white placeholder:text-slate-400 border-2 border-slate-300 rounded-xl focus:outline-none focus:border-[#0284c7] caret-blue-600 shadow-xs" />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{baseLang === 'bn' ? 'মোবাইল নম্বর' : 'Mobile Number'}</span>
                  <span className="text-red-500">*</span>
                </label>
                <div className="flex">
                  <span className="inline-flex items-center px-3 text-xs font-bold text-slate-700 bg-slate-100 border-2 border-r-0 border-slate-300 rounded-l-xl">+88</span>
                  <input type="tel" required autoComplete="tel" placeholder="017XXXXXXXX"
                    value={phoneInput} onChange={(e) => setPhoneInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-base sm:text-sm font-bold text-slate-900 bg-white placeholder:text-slate-400 border-2 border-slate-300 rounded-r-xl focus:outline-none focus:border-[#0284c7] caret-blue-600 shadow-xs" />
                </div>
                {smsConfigured === false && (
                  <div className="mt-2 p-3 bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs rounded-xl font-semibold space-y-1.5">
                    <p>{baseLang === 'bn' ? 'SMS এখনো সেট করা হয়নি, তাই মোবাইলে code যাবে না। Gmail দিয়ে code নিন।' : 'SMS is not set up yet, so a code cannot be sent to your mobile. Please use Gmail.'}</p>
                    <button type="button" onClick={() => { setLoginMethod('gmail'); setError(''); }} className="font-black text-[#0284c7] hover:underline cursor-pointer">
                      {baseLang === 'bn' ? 'Gmail দিয়ে code নিন' : 'Use Gmail instead'}
                    </button>
                  </div>
                )}
              </div>
            )}
            <button type="submit" disabled={loading || (loginMethod === 'phone' && smsConfigured === false)}
              className="w-full py-3 px-4 bg-gradient-to-r from-[#fb7701] to-[#ff5000] hover:brightness-105 active:scale-[0.99] text-white text-sm font-black rounded-xl shadow-md shadow-orange-500/20 transition-all flex items-center justify-center gap-2 disabled:opacity-40 disabled:grayscale disabled:cursor-not-allowed disabled:shadow-none cursor-pointer">
              <KeyRound className="w-4 h-4" />
              <span>{loading ? t('sendingOtpBtn', language) : loginMethod === 'phone' && smsConfigured === false ? (baseLang === 'bn' ? 'SMS সেট করা হয়নি — Gmail ব্যবহার করুন' : 'SMS not set up — use Gmail') : loginMethod === 'gmail'
                ? (baseLang === 'bn' ? 'Gmail-এ code পাঠান' : 'Send code to Gmail')
                : (baseLang === 'bn' ? 'SMS-এ code পাঠান' : 'Send code by SMS')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button type="button" onClick={() => { setMode('login'); setError(''); setSuccessMsg(''); }}
              className="block w-full text-center text-xs font-bold text-slate-600 dark:text-slate-300 hover:underline cursor-pointer">
              {baseLang === 'bn' ? 'লগইনে ফিরে যান' : 'Back to login'}
            </button>
          </form>
        )}

        {/* ================= FORGOT PASSWORD: CODE + NEW PASSWORD ================= */}
        {mode === 'forgot' && forgotStep === 'reset' && (
          <form onSubmit={handleResetPassword} className="p-6 pt-3 space-y-3.5">
            <div className="p-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300">
              {baseLang === 'bn'
                ? <>code পাঠানো হয়েছে: <b className="text-slate-900 dark:text-white">{maskedTarget}</b> — {loginMethod === 'gmail' ? 'Gmail ইনবক্স (না পেলে Spam) দেখুন।' : 'মোবাইলের SMS দেখুন।'} code কাউকে দেবেন না।</>
                : <>Code sent to: <b className="text-slate-900 dark:text-white">{maskedTarget}</b> — {loginMethod === 'gmail' ? 'check your Gmail inbox (or Spam).' : 'check your mobile SMS.'} Never share the code.</>}
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                {baseLang === 'bn' ? '৬-ডিজিটের code' : '6-digit code'} <span className="text-red-500">*</span>
              </label>
              <input type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required autoFocus
                placeholder="• • • • • •" value={resetCode}
                onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="w-full px-4 py-3 text-center text-xl font-mono font-black tracking-[0.4em] text-slate-900 bg-white placeholder:text-slate-300 border-2 border-slate-300 rounded-xl focus:outline-none focus:border-[#fb7701] caret-orange-600 shadow-xs" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-slate-400" />
                <span>{baseLang === 'bn' ? 'নতুন পাসওয়ার্ড' : 'New Password'}</span>
                <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <input type={showPassword ? 'text' : 'password'} required minLength={8} autoComplete="new-password"
                  placeholder={baseLang === 'bn' ? 'কমপক্ষে ৮ অক্ষরের পাসওয়ার্ড' : 'Minimum 8 characters'}
                  value={newPassword} onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full pl-3.5 pr-10 py-2.5 text-base sm:text-sm font-bold text-slate-900 bg-white placeholder:text-slate-400 border-2 border-slate-300 rounded-xl focus:outline-none focus:border-[#fb7701] caret-orange-600 shadow-xs" />
                <button type="button" onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 p-1 cursor-pointer">
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                {baseLang === 'bn' ? 'নতুন পাসওয়ার্ড আবার লিখুন' : 'Confirm New Password'} <span className="text-red-500">*</span>
              </label>
              <input type={showPassword ? 'text' : 'password'} required minLength={8} autoComplete="new-password"
                placeholder={baseLang === 'bn' ? 'আবার নতুন পাসওয়ার্ড লিখুন' : 'Re-enter new password'}
                value={confirmNewPassword} onChange={(e) => setConfirmNewPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 text-base sm:text-sm font-bold text-slate-900 bg-white placeholder:text-slate-400 border-2 border-slate-300 rounded-xl focus:outline-none focus:border-[#fb7701] caret-orange-600 shadow-xs" />
            </div>
            <div className="flex items-center justify-between text-xs pt-1">
              {resendCooldown > 0 ? (
                <span className="text-slate-500 dark:text-slate-400 font-semibold">
                  {t('resendOtpIn', language)} {toBengaliNumber(resendCooldown, language)}s
                </span>
              ) : (
                <button type="button" onClick={() => handleRequestReset()} disabled={loading}
                  className="text-[#0284c7] font-bold hover:underline flex items-center gap-1 cursor-pointer">
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{t('resendOtpNow', language)}</span>
                </button>
              )}
            </div>
            <button type="submit" disabled={loading || resetCode.length < 6}
              className="w-full py-3 px-4 bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-105 active:scale-[0.99] text-white text-sm font-black rounded-xl shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer">
              <ShieldCheck className="w-4 h-4" />
              <span>{loading ? t('verifyingCodeBtn', language) : (baseLang === 'bn' ? 'নতুন পাসওয়ার্ড বসান' : 'Set New Password')}</span>
            </button>
          </form>
        )}

        {/* ================= FORGOT PASSWORD: DONE ================= */}
        {mode === 'forgot' && forgotStep === 'done' && (
          <div className="p-6 pt-3 space-y-3.5 text-center">
            <CheckCircle2 className="w-14 h-14 text-emerald-600 mx-auto" />
            <p className="text-sm font-black text-slate-900 dark:text-white">
              {baseLang === 'bn' ? 'পাসওয়ার্ড বদলে গেছে ✅' : 'Password changed ✅'}
            </p>
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 leading-relaxed">
              {baseLang === 'bn'
                ? 'এখন নতুন পাসওয়ার্ড দিয়ে লগইন করুন। আগের সব login বন্ধ করে দেওয়া হয়েছে।'
                : 'Now log in with your new password. All previous logins have been signed out.'}
            </p>
            <button type="button" onClick={() => { setMode('login'); setForgotStep('request'); setError(''); setSuccessMsg(''); }}
              className="w-full py-3 px-4 bg-gradient-to-r from-[#fb7701] to-[#ff5000] hover:brightness-105 active:scale-[0.99] text-white text-sm font-black rounded-xl shadow-md shadow-orange-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer">
              <span>{baseLang === 'bn' ? 'লগইন করুন' : 'Log in'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* ================= REGISTER STEP 1: CONTACT DETAILS & LIVE GMAIL OTP ================= */}
        {mode === 'register' && registerStep === 'form' && (
          <form onSubmit={handleSendOtp} className="p-6 pt-3 space-y-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
                <UserIcon className="w-3.5 h-3.5 text-slate-400" />
                <span>{baseLang === 'bn' ? 'আপনার পুরো নাম' : 'Full Name'}</span>
                <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                placeholder={baseLang === 'bn' ? 'যেমন: মোঃ সাকিব হোসেন' : 'e.g. John Doe'}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-base sm:text-sm font-bold text-slate-900 bg-white placeholder:text-slate-400 border-2 border-slate-300 rounded-xl focus:outline-none focus:border-[#0284c7] caret-blue-600 shadow-xs"
              />
            </div>

            {loginMethod === 'gmail' ? (
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-rose-500" />
                    <span>{baseLang === 'bn' ? 'আপনার সচল জিমেইল' : 'Active Gmail Address'}</span>
                    <span className="text-red-500">*</span>
                  </label>
                  {gmailInput && !gmailInput.includes('@') && (
                    <button
                      type="button"
                      onClick={handleAppendGmailDomain}
                      className="text-[11px] text-[#0284c7] font-bold hover:underline cursor-pointer"
                    >
                      + @gmail.com
                    </button>
                  )}
                </div>
                <input
                  type="email"
                  required
                  placeholder="name@gmail.com"
                  value={gmailInput}
                  onChange={(e) => setGmailInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm font-bold text-slate-900 bg-white placeholder:text-slate-400 border-2 border-slate-300 rounded-xl focus:outline-none focus:border-[#0284c7] caret-blue-600 shadow-xs"
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                  {baseLang === 'bn'
                    ? 'সরাসরি এই জিমেইলের ইনবক্সে ৬-ডিজিটের রিয়েল ভেরিফিকেশন কোড পাঠানো হবে।'
                    : 'A live 6-digit verification code will be sent directly to this Gmail inbox.'}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="p-3 bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs rounded-xl font-semibold">
                  {baseLang === 'bn'
                    ? 'মোবাইল নম্বরে অ্যাকাউন্ট হবে, কিন্তু SMS এখনো সেট করা হয়নি — তাই ৬-ডিজিট কোড আপনার Gmail-এ যাবে। কোড বাধ্যতামূলক।'
                    : 'Your account will use your mobile number, but SMS is not set up yet — the mandatory 6-digit code will go to your Gmail.'}
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-emerald-600" />
                    <span>{baseLang === 'bn' ? 'আপনার সচল মোবাইল নম্বর' : 'Active Mobile Phone'}</span>
                    <span className="text-red-500">*</span>
                  </label>
                  <div className="flex">
                    <span className="inline-flex items-center px-3 text-xs font-bold text-slate-700 bg-slate-100 border-2 border-r-0 border-slate-300 rounded-l-xl">
                      +88
                    </span>
                    <input
                      type="tel"
                      required
                      placeholder="017XXXXXXXX"
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-base sm:text-sm font-bold text-slate-900 bg-white placeholder:text-slate-400 border-2 border-slate-300 rounded-r-xl focus:outline-none focus:border-[#0284c7] caret-blue-600 shadow-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-rose-500" />
                    <span>
                      {baseLang === 'bn'
                        ? 'কোড পাওয়ার জন্য আপনার Gmail'
                        : 'Your Gmail to Receive Code'}
                    </span>
                    <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="name@gmail.com"
                    value={otpEmailInput}
                    onChange={(e) => setOtpEmailInput(e.target.value)}
                    className="w-full px-3.5 py-2 text-base sm:text-sm font-bold text-slate-900 bg-white placeholder:text-slate-400 border-2 border-slate-300 rounded-xl focus:outline-none focus:border-[#0284c7] caret-blue-600 shadow-xs"
                  />
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    {baseLang === 'bn'
                      ? 'এই জিমেইলের ইনবক্সে আপনার ৬-ডিজিটের রিয়েল কোড যাবে।'
                      : 'Your 6-digit verification code will be sent directly to this Gmail inbox.'}
                  </p>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                🎁 {baseLang === 'bn' ? 'বন্ধুর রেফারেল কোড (থাকলে)' : "Friend's referral code (optional)"}
              </label>
              <input
                type="text"
                placeholder={baseLang === 'bn' ? 'যেমন: MPABC123' : 'e.g. MPABC123'}
                value={referralCodeInput}
                onChange={(e) => setReferralCodeInput(e.target.value.toUpperCase())}
                className="w-full px-3.5 py-2.5 text-base sm:text-sm font-bold uppercase text-slate-900 bg-white placeholder:text-slate-400 border-2 border-slate-300 rounded-xl focus:outline-none focus:border-[#fb7701] shadow-xs"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                {baseLang === 'bn' ? 'কোড দিলে বন্ধুর গিফট গেমে কয়েন বাড়বে।' : "With a code, your friend's gift-game coins grow."}
              </p>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-4 bg-gradient-to-r from-[#fb7701] to-[#ff5000] hover:brightness-105 active:scale-[0.99] text-white text-sm font-black rounded-xl shadow-md shadow-orange-500/20 transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
              <span>
                {loading
                  ? t('sendingOtpBtn', language)
                  : baseLang === 'bn'
                    ? 'Gmail ইনবক্সে ৬-ডিজিট কোড পাঠান'
                    : 'Send 6-Digit Code to Gmail'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}

        {/* ================= REGISTER STEP 2: VERIFY 6-DIGIT OTP FROM PERSONAL INBOX ================= */}
        {mode === 'register' && registerStep === 'otp' && (
          <form onSubmit={handleVerifyOtp} className="p-6 pt-3 space-y-3.5">
            <div className="p-4 bg-[#141519] text-white border border-slate-700 rounded-2xl text-xs space-y-3 shadow-md">
              <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-[#2979ff] flex items-center justify-center shrink-0">
                    <Mail className="w-4 h-4 text-white" />
                  </div>
                  <span className="font-black text-white text-xs">
                    {deliveryChannel === 'sms_gateway'
                      ? (baseLang === 'bn' ? 'SMS ইনবক্সে কোড পাঠানো হয়েছে' : 'Code Sent via SMS')
                      : (baseLang === 'bn' ? 'আপনার Gmail ইনবক্সে কোড পাঠানো হয়েছে!' : 'Code Sent to Your Gmail Inbox!')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setRegisterStep('form');
                    setError('');
                  }}
                  className="text-[11px] text-[#fb7701] font-extrabold hover:underline cursor-pointer shrink-0"
                >
                  {t('changeContactInfo', language)}
                </button>
              </div>

              <div className="bg-[#202229] rounded-xl p-3 border border-white/10 space-y-1">
                <div className="text-[10px] text-slate-400">
                  {baseLang === 'bn' ? 'ভেরিফিকেশন ইমেইল পাঠানো হয়েছে:' : 'Delivered to Gmail Inbox:'}
                </div>
                <div className="font-mono font-black text-white text-sm truncate">
                  {deliveredTo || maskedTarget}
                </div>
              </div>

              <p className="text-[11px] text-slate-300 leading-relaxed">
                {baseLang === 'bn'
                  ? 'আপনার পার্সোনাল Gmail অ্যাপ / ইনবক্সে "Market places Verification Code" নামে একটি ডার্ক কার্ড মেইল গেছে (না পেলে Spam বা All Mail চেক করুন)। সেখান থেকে ৬-ডিজিটের কোডটি নিয়ে নিচে বসান।'
                  : 'Open your personal Gmail inbox (or Spam / All Mail), find the verification code email from Market places, and enter the 6-digit code below.'}
              </p>

              {deliveryChannel !== 'sms_gateway' && (
                <a
                  href="https://mail.google.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2 px-3 bg-[#2979ff] hover:bg-blue-500 text-white font-black text-xs rounded-xl flex items-center justify-center gap-1.5 transition-colors shadow-sm"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>{baseLang === 'bn' ? 'পার্সোনাল Gmail ইনবক্স খুলুন' : 'Open Personal Gmail Inbox'}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                {t('enterOtpTitle', language)} <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={7}
                required
                autoFocus
                placeholder="• • • • • •"
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="w-full px-4 py-3 text-center text-xl font-mono font-black tracking-[0.4em] text-slate-900 bg-white placeholder:text-slate-300 border-2 border-slate-300 rounded-xl focus:outline-none focus:border-[#fb7701] caret-orange-600 shadow-xs"
              />
            </div>

            <div className="flex items-center justify-between text-xs pt-1">
              {resendCooldown > 0 ? (
                <span className="text-slate-500 dark:text-slate-400 font-semibold">
                  {t('resendOtpIn', language)} {toBengaliNumber(resendCooldown, language)}s
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => handleSendOtp()}
                  disabled={loading}
                  className="text-[#0284c7] font-bold hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{t('resendOtpNow', language)}</span>
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={loading || otpCode.length < 6}
              className="w-full py-3 px-4 bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-105 active:scale-[0.99] text-white text-sm font-black rounded-xl shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{loading ? t('verifyingCodeBtn', language) : t('verifyCodeBtn', language)}</span>
            </button>
          </form>
        )}

        {/* ================= REGISTER STEP 3: SET PASSWORD ================= */}
        {mode === 'register' && registerStep === 'password' && (
          <form onSubmit={handleCompleteRegistration} className="p-6 pt-3 space-y-3.5">
            <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-xl flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="font-bold text-emerald-900 dark:text-emerald-200 truncate">
                  {getTargetIdentifier()}
                </span>
              </div>
              <span className="px-2 py-0.5 bg-emerald-600 text-white text-[10px] font-black rounded-full shrink-0">
                ✓ {t('verifiedBadgeLabel', language)}
              </span>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-slate-400" />
                <span>{baseLang === 'bn' ? 'নতুন পাসওয়ার্ড সেট করুন' : 'Create Password'}</span>
                <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoFocus
                  placeholder={baseLang === 'bn' ? 'কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড' : 'Minimum 6 characters'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-3.5 pr-10 py-2.5 text-base sm:text-sm font-bold text-slate-900 bg-white placeholder:text-slate-400 border-2 border-slate-300 rounded-xl focus:outline-none focus:border-[#fb7701] caret-orange-600 shadow-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 p-1 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                {baseLang === 'bn' ? 'পাসওয়ার্ড নিশ্চিত করুন' : 'Confirm Password'} <span className="text-red-500">*</span>
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                placeholder={baseLang === 'bn' ? 'আবার পাসওয়ার্ড লিখুন' : 'Re-enter password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 text-base sm:text-sm font-bold text-slate-900 bg-white placeholder:text-slate-400 border-2 border-slate-300 rounded-xl focus:outline-none focus:border-[#fb7701] caret-orange-600 shadow-xs"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 py-3 px-4 bg-gradient-to-r from-[#fb7701] to-[#ff5000] hover:brightness-105 active:scale-[0.99] text-white text-sm font-black rounded-xl shadow-md shadow-orange-500/20 transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{loading ? t('verifyingCodeBtn', language) : t('createVerifiedAccountBtn', language)}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}
        <p className="px-6 pb-6 pt-2 text-center text-[11px] text-slate-500 leading-relaxed">
          {baseLang === 'bn' ? 'সাইন ইন করে আপনি আমাদের ' : 'By signing in, you agree to our '}
          <button type="button" onClick={() => onOpenTrustTab?.('privacy')} className="underline font-bold cursor-pointer">{baseLang === 'bn' ? 'ব্যবহারের শর্ত' : 'Terms of Use'}</button>
          {baseLang === 'bn' ? ' ও ' : ' and '}
          <button type="button" onClick={() => onOpenTrustTab?.('privacy')} className="underline font-bold cursor-pointer">{baseLang === 'bn' ? 'গোপনীয়তা নীতি' : 'Privacy Policy'}</button>
          {baseLang === 'bn' ? ' মেনে নিচ্ছেন।' : '.'}
        </p>
        </>
        )}

      </div>
    </div>
  );
};
