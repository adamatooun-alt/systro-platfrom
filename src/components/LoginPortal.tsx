import React from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  AlertCircle,
  Activity,
  X,
  Mail,
  CheckCircle2,
  Lock,
  Smartphone,
  Settings,
  UserCheck,
  Save,
  Send
} from 'lucide-react';
import { setUserToken, setAdminToken, getAdminHeaders, safeParseJson } from '../utils/authFetch';
import { backupAdminVaultToFirestore, restoreAdminVaultFromFirestore } from '../utils/adminCloudSync';

interface AuthCapabilities {
  emailOtpEnabled: boolean;
  emailQuotaCooldown: boolean;
  smsOtpEnabled: boolean;
  googlePopupEnabled: boolean;
}

interface LoginPortalProps {
  lang: 'ar' | 'en' | 'he';
  setLang: (lang: 'ar' | 'en' | 'he') => void;
  toast: { text: string; type: 'success' | 'warning' | 'info' | 'error' } | null;
  enteredName: string;
  setEnteredName: (name: string) => void;
  enteredEmail: string;
  setEnteredEmail: (email: string) => void;
  showGoogleFallbackModal: boolean;
  setShowGoogleFallbackModal: (show: boolean) => void;
  showAppleFallbackModal?: boolean;
  setShowAppleFallbackModal?: (show: boolean) => void;
  handleRealGoogleSignIn: (isFallbackMode?: boolean, fallbackEmail?: string, fallbackName?: string) => Promise<void>;
  handleRealAppleSignIn?: (isFallbackMode?: boolean, fallbackEmail?: string, fallbackName?: string) => Promise<void>;
  handleGoogleSignIn: (email?: string, name?: string, forceOverride?: boolean) => Promise<void>;
  triggerToast: (text: string, type?: 'success' | 'warning' | 'info' | 'error') => void;
  t: any;
}

export default function LoginPortal({
  lang,
  setLang,
  toast,
  showGoogleFallbackModal,
  setShowGoogleFallbackModal,
  showAppleFallbackModal = false,
  setShowAppleFallbackModal,
  handleRealGoogleSignIn,
  handleRealAppleSignIn,
  handleGoogleSignIn,
  triggerToast,
  t,
}: LoginPortalProps) {
  const [customName, setCustomName] = React.useState(() => sessionStorage.getItem('systro_saved_google_name') || '');
  const [customEmail, setCustomEmail] = React.useState(() => sessionStorage.getItem('systro_saved_google_email') || '');
  const [appleEmail, setAppleEmail] = React.useState(() => sessionStorage.getItem('systro_saved_apple_email') || '');
  const [appleName, setAppleName] = React.useState(() => sessionStorage.getItem('systro_saved_apple_name') || '');
  const [appleOtpSent, setAppleOtpSent] = React.useState(false);
  const [appleOtpCode, setAppleOtpCode] = React.useState('');
  const [appleOtpSending, setAppleOtpSending] = React.useState(false);
  const [appleOtpVerifying, setAppleOtpVerifying] = React.useState(false);
  const [appleInlineError, setAppleInlineError] = React.useState<string | null>(null);
  const [appleResendCooldown, setAppleResendCooldown] = React.useState(0);
  const [acceptedTerms, setAcceptedTerms] = React.useState(false);
  const [showTermsModal, setShowTermsModal] = React.useState(false);

  // Google Email OTP Verification state
  const [fallbackOtpSent, setFallbackOtpSent] = React.useState(false);
  const [fallbackOtpCode, setFallbackOtpCode] = React.useState('');
  const [fallbackOtpSending, setFallbackOtpSending] = React.useState(false);
  const [fallbackOtpVerifying, setFallbackOtpVerifying] = React.useState(false);
  const [fallbackInlineError, setFallbackInlineError] = React.useState<string | null>(null);
  const [fallbackErrorCode, setFallbackErrorCode] = React.useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = React.useState(0);

  // Server auth capabilities
  const [capabilities, setCapabilities] = React.useState<AuthCapabilities | null>(null);
  const [isGuestSigningIn, setIsGuestSigningIn] = React.useState(false);

  // Phone SMS OTP modal state (shown when SMS gateway is configured)
  const [showSmsModal, setShowSmsModal] = React.useState(false);
  const [smsPhone, setSmsPhone] = React.useState('');
  const [smsOtpSent, setSmsOtpSent] = React.useState(false);
  const [smsOtpCode, setSmsOtpCode] = React.useState('');
  const [smsSending, setSmsSending] = React.useState(false);
  const [smsVerifying, setSmsVerifying] = React.useState(false);
  const [smsInlineError, setSmsInlineError] = React.useState<string | null>(null);

  // Pre-login Admin Gateway & Quick SMTP Config Modal
  const [showAdminSetupModal, setShowAdminSetupModal] = React.useState(false);
  const [adminRequiresSetup, setAdminRequiresSetup] = React.useState(false);
  const [adminUnlockedLocal, setAdminUnlockedLocal] = React.useState(false);
  const [adminPassInput, setAdminPassInput] = React.useState('');
  const [adminConfirmInput, setAdminConfirmInput] = React.useState('');
  const [adminAuthLoading, setAdminAuthLoading] = React.useState(false);
  const [adminInlineError, setAdminInlineError] = React.useState<string | null>(null);
  const [smtpHost, setSmtpHost] = React.useState('smtp-relay.brevo.com');
  const [smtpPort, setSmtpPort] = React.useState('587');
  const [smtpUser, setSmtpUser] = React.useState('');
  const [smtpPass, setSmtpPass] = React.useState('');
  const [smtpFrom, setSmtpFrom] = React.useState('');
  const [smtpSaving, setSmtpSaving] = React.useState(false);
  const [smtpSavedOk, setSmtpSavedOk] = React.useState(false);
  const [smtpTestEmail, setSmtpTestEmail] = React.useState('');
  const [smtpTesting, setSmtpTesting] = React.useState(false);

  const fetchCapabilities = React.useCallback(async () => {
    try {
      const res = await fetch('/api/auth/capabilities');
      const parsed = await safeParseJson(res);
      if (parsed.ok && parsed.data) {
        setCapabilities(parsed.data as AuthCapabilities);
      }
    } catch {
      // Ignore network hiccup
    }
  }, []);

  React.useEffect(() => {
    fetchCapabilities();
  }, [fetchCapabilities]);

  const handleGuestContinue = async () => {
    setIsGuestSigningIn(true);
    try {
      setShowGoogleFallbackModal(false);
      if (setShowAppleFallbackModal) setShowAppleFallbackModal(false);
      setShowSmsModal(false);
      await handleGoogleSignIn();
      triggerToast(
        lang === 'ar'
          ? 'تم الدخول بنجاح بصفة زائر معتمد! 👋'
          : lang === 'he'
          ? 'נכנסת בהצלחה כאורח מורשה! 👋'
          : 'Signed in as an Authorized Guest! 👋',
        'success'
      );
    } catch {
      triggerToast(
        lang === 'ar' ? 'تعذر بدء جلسة الزائر!' : 'Unable to start guest session!',
        'error'
      );
    } finally {
      setIsGuestSigningIn(false);
    }
  };

  const openAdminSetupPortal = async () => {
    setShowGoogleFallbackModal(false);
    if (setShowAppleFallbackModal) setShowAppleFallbackModal(false);
    setAdminInlineError(null);
    setSmtpSavedOk(false);
    setShowAdminSetupModal(true);
    try {
      const res = await fetch('/api/admin/auth-status', {
        credentials: 'same-origin',
        headers: getAdminHeaders()
      });
      const parsed = await safeParseJson(res);
      if (parsed.ok && parsed.data) {
        let nextRequiresSetup = Boolean(parsed.data.requiresSetup);
        if (parsed.data.authenticated && parsed.data.token) {
          setAdminToken(parsed.data.token);
        }
        if (nextRequiresSetup) {
          const restored = await restoreAdminVaultFromFirestore();
          if (restored?.restored && restored.requiresSetup === false) {
            nextRequiresSetup = false;
          }
        }
        setAdminRequiresSetup(nextRequiresSetup);
        setAdminUnlockedLocal(Boolean(parsed.data.authenticated));
      }
    } catch {
      // keep default state
    }
  };

  const handleEmailChange = (val: string) => {
    setCustomEmail(val);
    setFallbackInlineError(null);
    setFallbackErrorCode(null);
    if (val.includes('@')) {
      const localPart = val.split('@')[0];
      const generatedName = localPart
        .split(/[\._\-]/)
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
      setCustomName(generatedName);
    } else {
      setCustomName('');
    }
  };

  React.useEffect(() => {
    if (showGoogleFallbackModal) {
      setCustomName(sessionStorage.getItem('systro_saved_google_name') || '');
      setCustomEmail(sessionStorage.getItem('systro_saved_google_email') || '');
      setFallbackOtpSent(false);
      setFallbackOtpCode('');
      setFallbackInlineError(null);
      setFallbackErrorCode(null);
      setResendCooldown(0);
      fetchCapabilities();
    } else {
      setCustomName('');
      setCustomEmail('');
      setFallbackOtpSent(false);
      setFallbackOtpCode('');
      setFallbackInlineError(null);
      setFallbackErrorCode(null);
      setResendCooldown(0);
    }
  }, [showGoogleFallbackModal, fetchCapabilities]);

  React.useEffect(() => {
    if (showAppleFallbackModal) {
      setAppleName(sessionStorage.getItem('systro_saved_apple_name') || '');
      setAppleEmail(sessionStorage.getItem('systro_saved_apple_email') || '');
      setAppleOtpSent(false);
      setAppleOtpCode('');
      setAppleInlineError(null);
      setAppleResendCooldown(0);
      fetchCapabilities();
    } else {
      setAppleName('');
      setAppleEmail('');
      setAppleOtpSent(false);
      setAppleOtpCode('');
      setAppleInlineError(null);
      setAppleResendCooldown(0);
    }
  }, [showAppleFallbackModal, fetchCapabilities]);

  React.useEffect(() => {
    let timer: any;
    if (resendCooldown > 0) {
      timer = setInterval(() => {
        setResendCooldown(prev => prev - 1);
      }, 1000);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [resendCooldown]);

  React.useEffect(() => {
    let timer: any;
    if (appleResendCooldown > 0) {
      timer = setInterval(() => {
        setAppleResendCooldown(prev => prev - 1);
      }, 1000);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [appleResendCooldown]);

  React.useEffect(() => {
    if (!fallbackOtpSent) {
      setResendCooldown(0);
    }
  }, [fallbackOtpSent]);

  const handleSendFallbackOtp = async () => {
    setFallbackInlineError(null);
    setFallbackErrorCode(null);
    const trimmedEmail = customEmail.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      const errMsg = lang === 'ar'
        ? 'يرجى إدخال بريد إلكتروني صحيح!'
        : lang === 'he'
        ? 'אנא הזן כתובת אימייל תקינה!'
        : 'Please enter a valid email address!';
      setFallbackInlineError(errMsg);
      triggerToast(errMsg, 'warning');
      return;
    }

    if (!fallbackOtpSent && !acceptedTerms) {
      const errMsg = lang === 'ar'
        ? 'يجب الموافقة على شروط الخدمة وسياسة الخصوصية للمتابعة! 📜'
        : lang === 'he'
        ? 'עליך להסכים לתנאי השימוש ומדיניות הפרטיות כדי להמשיך! 📜'
        : 'You must agree to the Terms of Service & Privacy Policy to proceed! 📜';
      setFallbackInlineError(errMsg);
      triggerToast(errMsg, 'warning');
      return;
    }

    setFallbackOtpSending(true);
    try {
      const response = await fetch('/api/send-otp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept-Language': lang
        },
        body: JSON.stringify({ email: trimmedEmail })
      });

      const parsed = await safeParseJson(response);
      const data = parsed.data;
      if (parsed.ok && data?.success && data?.sentViaSmtp === true) {
        setFallbackOtpSent(true);
        setResendCooldown(60);
        setFallbackOtpCode('');
        setFallbackInlineError(null);
        setFallbackErrorCode(null);
        triggerToast(
          lang === 'ar'
            ? 'تم إرسال رمز التحقق لبريدك الإلكتروني بنجاح! ✉️ يرجى إدخاله في خانة الرمز للتحقق.'
            : lang === 'he'
            ? 'קוד האימות נשלח לאימייל שלך בהצלחה! ✉️'
            : 'Verification code sent to your email inbox successfully! ✉️ Please enter it below.',
          'success'
        );
      } else {
        const fallbackMsg = parsed.isHtmlError
          ? (lang === 'ar'
              ? 'خادم إرسال البريد غير متاح حالياً على هذا الرابط، يرجى التحقق من نشر الخادم أو الدخول عبر الضيف.'
              : lang === 'he'
              ? 'שרת השליחה אינו זמין כרגע בכתובת זו.'
              : 'Email server endpoint is unavailable right now; please use Guest login.')
          : (lang === 'ar' ? 'تعذر إرسال رمز التحقق حالياً!' : lang === 'he' ? 'שליחת קוד האימות נכשלה!' : 'Failed to send verification code!');
        const msgText = data?.error || fallbackMsg;
        setFallbackErrorCode(data?.code || null);
        setFallbackInlineError(msgText);
        triggerToast(msgText, 'error');
      }
    } catch {
      const netMsg = lang === 'ar'
        ? 'فشل في الاتصال بالخادم لإرسال الرمز!'
        : lang === 'he'
        ? 'שגיאת חיבור לשרת לשליחת הקוד!'
        : 'Failed to connect to server to send code!';
      setFallbackInlineError(netMsg);
      triggerToast(netMsg, 'error');
    } finally {
      setFallbackOtpSending(false);
    }
  };

  const handleVerifyFallbackOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setFallbackInlineError(null);
    const trimmedEmail = customEmail.trim();
    const trimmedName = customName.trim() || (lang === 'ar' ? 'مستخدم سيسترو' : lang === 'he' ? 'משתמש סיסטרו' : 'Systro User');
    const enteredCode = fallbackOtpCode.trim();

    if (enteredCode.length < 6) {
      const warnMsg = lang === 'ar'
        ? 'يرجى إدخال رمز التحقق المكون من 6 أرقام!'
        : lang === 'he'
        ? 'אנא הזן את קוד האימות בן 6 הספרות!'
        : 'Please enter the 6-digit verification code!';
      setFallbackInlineError(warnMsg);
      triggerToast(warnMsg, 'warning');
      return;
    }

    setFallbackOtpVerifying(true);

    try {
      const response = await fetch('/api/verify-otp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept-Language': lang
        },
        body: JSON.stringify({ email: trimmedEmail, code: enteredCode })
      });

      const parsed = await safeParseJson(response);
      const data = parsed.data;
      if (parsed.ok && data?.success) {
        if (data.token) {
          setUserToken(data.token);
        }
        sessionStorage.setItem('systro_saved_google_email', trimmedEmail);
        sessionStorage.setItem('systro_saved_google_name', trimmedName);

        setFallbackInlineError(null);
        setShowGoogleFallbackModal(false);
        await handleGoogleSignIn(trimmedEmail, trimmedName, true);
        triggerToast(
          lang === 'ar'
            ? 'تم التحقق من حسابك وتأكيده بنجاح! 🔐'
            : lang === 'he'
            ? 'חשבונך אומת והתחברת בהצלחה! 🔐'
            : 'Account verified and logged in successfully! 🔐',
          'success'
        );
      } else {
        const errMsg = data?.error || (lang === 'ar' ? 'رمز التحقق غير صحيح أو منتهي الصلاحية!' : lang === 'he' ? 'קוד האימות שגוי או שפג תוקפו!' : 'Incorrect or expired verification code!');
        setFallbackInlineError(errMsg);
        triggerToast(errMsg, 'error');
      }
    } catch {
      const connMsg = lang === 'ar' ? 'خطأ في الاتصال بالخادم!' : lang === 'he' ? 'שגיאת חיבור לשרת!' : 'Server connection error!';
      setFallbackInlineError(connMsg);
      triggerToast(connMsg, 'error');
    } finally {
      setFallbackOtpVerifying(false);
    }
  };

  const handleSendAppleOtp = async () => {
    setAppleInlineError(null);
    if (!appleEmail.trim() || !appleEmail.includes('@')) {
      const warn = lang === 'ar' ? 'يرجى إدخال بريد إلكتروني صحيح!' : 'Please enter a valid email address!';
      setAppleInlineError(warn);
      triggerToast(warn, 'warning');
      return;
    }
    if (!appleOtpSent && !acceptedTerms) {
      const warn = lang === 'ar' ? 'يرجى الموافقة على شروط الخدمة أولاً! 📜' : 'Please accept terms of service first! 📜';
      setAppleInlineError(warn);
      triggerToast(warn, 'warning');
      return;
    }
    setAppleOtpSending(true);
    const trimmedAppleEmail = appleEmail.trim();
    sessionStorage.setItem('systro_saved_apple_email', trimmedAppleEmail);
    sessionStorage.setItem('systro_saved_apple_name', appleName.trim() || 'Apple User');

    try {
      const response = await fetch('/api/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept-Language': lang },
        body: JSON.stringify({ email: trimmedAppleEmail })
      });
      const parsed = await safeParseJson(response);
      const data = parsed.data;
      if (parsed.ok && data?.success && data?.sentViaSmtp === true) {
        setAppleOtpSent(true);
        setAppleResendCooldown(60);
        setAppleOtpCode('');
        setAppleInlineError(null);
        triggerToast(
          lang === 'ar'
            ? `تم إرسال رمز التحقق إلى حساب Apple ID (${trimmedAppleEmail}) بنجاح! ✉️`
            : `Verification code sent to Apple ID (${trimmedAppleEmail})! ✉️`,
          'success'
        );
      } else {
        const fallbackMsg = parsed.isHtmlError
          ? (lang === 'ar'
              ? 'خادم إرسال البريد غير متاح حالياً، يرجى الدخول كزائر معتمد.'
              : 'Email server endpoint unavailable; please use Guest login.')
          : (lang === 'ar' ? 'تعذر إرسال رمز التحقق حالياً!' : 'Failed to send verification code!');
        const errMsg = data?.error || fallbackMsg;
        setAppleInlineError(errMsg);
        triggerToast(errMsg, 'error');
      }
    } catch {
      const connErr = lang === 'ar'
        ? 'فشل في الاتصال بالخادم لإرسال الرمز!'
        : 'Failed to connect to server to send code!';
      setAppleInlineError(connErr);
      triggerToast(connErr, 'error');
    } finally {
      setAppleOtpSending(false);
    }
  };

  const handleAdminUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminInlineError(null);
    const pass = adminPassInput.trim();
    if (!pass) {
      setAdminInlineError(lang === 'ar' ? 'يرجى إدخال رمز مرور الإدارة.' : 'Please enter administrator passcode.');
      return;
    }
    if (adminRequiresSetup) {
      if (pass.length < 8) {
        setAdminInlineError(lang === 'ar' ? 'يجب أن يكون رمز المرور 8 أحرف على الأقل.' : 'Passcode must be at least 8 characters.');
        return;
      }
      if (pass !== adminConfirmInput.trim()) {
        setAdminInlineError(lang === 'ar' ? 'تأكيد رمز المرور غير متطابق.' : 'Passcode confirmation does not match.');
        return;
      }
    }

    setAdminAuthLoading(true);
    try {
      const endpoint = adminRequiresSetup ? '/api/admin/setup' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: pass })
      });
      const parsed = await safeParseJson(res);
      const data = parsed.data;
      if (parsed.ok && data?.success && data?.token) {
        setAdminToken(data.token);
        setAdminRequiresSetup(false);
        setAdminUnlockedLocal(true);
        setAdminPassInput('');
        setAdminConfirmInput('');
        setAdminInlineError(null);
        void backupAdminVaultToFirestore();
        const statusRes = await fetch('/api/smtp-status', {
          credentials: 'same-origin',
          headers: getAdminHeaders()
        });
        const statusParsed = await safeParseJson(statusRes);
        if (statusParsed.ok && statusParsed.data) {
          if (statusParsed.data.host) setSmtpHost(statusParsed.data.host);
          if (statusParsed.data.port) setSmtpPort(statusParsed.data.port);
        }
        triggerToast(lang === 'ar' ? 'تم التحقق من صلاحية الإدارة بنجاح!' : 'Administrator verified!', 'success');
      } else {
        if (data?.requiresSetup) setAdminRequiresSetup(true);
        setAdminInlineError(data?.error || (lang === 'ar' ? 'رمز المرور غير صحيح.' : 'Incorrect passcode.'));
      }
    } catch {
      setAdminInlineError(lang === 'ar' ? 'تعذر الاتصال بخادم التحقق.' : 'Unable to reach verification server.');
    } finally {
      setAdminAuthLoading(false);
    }
  };

  const handleSaveQuickSmtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminInlineError(null);
    if (!smtpHost.trim() || !smtpUser.trim() || !smtpPass.trim()) {
      setAdminInlineError(lang === 'ar' ? 'يرجى تعبئة الخادم واسم المستخدم وكلمة المرور / مفتاح API.' : 'Host, user, and password/API key are required.');
      return;
    }
    setSmtpSaving(true);
    try {
      const res = await fetch('/api/save-smtp-config', {
        method: 'POST',
        credentials: 'same-origin',
        headers: getAdminHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          host: smtpHost.trim(),
          port: smtpPort.trim() || '587',
          user: smtpUser.trim(),
          pass: smtpPass.trim(),
          from: smtpFrom.trim()
        })
      });
      const parsed = await safeParseJson(res);
      const data = parsed.data;
      if (parsed.ok && data?.success) {
        setSmtpPass('');
        setSmtpSavedOk(true);
        await fetchCapabilities();
        triggerToast(lang === 'ar' ? 'تم حفظ وتفعيل خادم البريد SMTP بنجاح!' : 'SMTP mail server saved and activated!', 'success');
      } else {
        setAdminInlineError(data?.error || (lang === 'ar' ? 'تعذر حفظ إعدادات البريد.' : 'Failed to save SMTP settings.'));
      }
    } catch {
      setAdminInlineError(lang === 'ar' ? 'خطأ في الاتصال بالخادم.' : 'Server connection error.');
    } finally {
      setSmtpSaving(false);
    }
  };

  const handleTestQuickSmtp = async () => {
    setAdminInlineError(null);
    if (!smtpTestEmail.trim() || !smtpTestEmail.includes('@')) {
      setAdminInlineError(lang === 'ar' ? 'أدخل بريداً صحيحاً لاختبار الإرسال.' : 'Enter a valid email to test.');
      return;
    }
    setSmtpTesting(true);
    try {
      const res = await fetch('/api/test-smtp', {
        method: 'POST',
        credentials: 'same-origin',
        headers: getAdminHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ testEmail: smtpTestEmail.trim() })
      });
      const parsed = await safeParseJson(res);
      if (parsed.ok && parsed.data?.success) {
        triggerToast(lang === 'ar' ? 'تم إرسال رسالة الاختبار بنجاح! تحقق من بريدك.' : 'Test email sent! Check your inbox.', 'success');
      } else {
        setAdminInlineError(parsed.data?.error || (lang === 'ar' ? 'فشل إرسال رسالة الاختبار.' : 'Test email failed.'));
      }
    } catch {
      setAdminInlineError(lang === 'ar' ? 'خطأ أثناء اختبار البريد.' : 'SMTP test error.');
    } finally {
      setSmtpTesting(false);
    }
  };

  const handleSendSmsOtpModal = async () => {
    setSmsInlineError(null);
    if (!smsPhone.trim() || smsPhone.trim().length < 6) {
      setSmsInlineError(lang === 'ar' ? 'يرجى إدخال رقم هاتف صحيح.' : 'Please enter a valid phone number.');
      return;
    }
    setSmsSending(true);
    try {
      const res = await fetch('/api/send-sms-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: smsPhone.trim() })
      });
      const parsed = await safeParseJson(res);
      if (parsed.ok && parsed.data?.success) {
        setSmsOtpSent(true);
        triggerToast(lang === 'ar' ? 'تم إرسال رمز التحقق إلى هاتفك عبر SMS!' : 'Verification code sent via SMS!', 'success');
      } else {
        setSmsInlineError(parsed.data?.error || (lang === 'ar' ? 'تعذر إرسال رمز SMS.' : 'Failed to send SMS code.'));
      }
    } catch {
      setSmsInlineError(lang === 'ar' ? 'تعذر الاتصال ببوابة SMS.' : 'SMS gateway connection error.');
    } finally {
      setSmsSending(false);
    }
  };

  const handleVerifySmsOtpModal = async (e: React.FormEvent) => {
    e.preventDefault();
    setSmsInlineError(null);
    if (!smsOtpCode.trim() || smsOtpCode.trim().length < 6) {
      setSmsInlineError(lang === 'ar' ? 'أدخل رمز التحقق المكون من 6 أرقام.' : 'Enter the 6-digit verification code.');
      return;
    }
    setSmsVerifying(true);
    try {
      const res = await fetch('/api/verify-sms-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: smsPhone.trim(), code: smsOtpCode.trim() })
      });
      const parsed = await safeParseJson(res);
      if (parsed.ok && parsed.data?.success) {
        if (parsed.data.token) setUserToken(parsed.data.token);
        const cleanDigits = smsPhone.trim().replace(/[^0-9]/g, '');
        setShowSmsModal(false);
        await handleGoogleSignIn(`${cleanDigits}@systro.live`, smsPhone.trim(), true);
        triggerToast(lang === 'ar' ? 'تم التحقق وتسجيل الدخول عبر الهاتف بنجاح!' : 'Signed in via SMS verification!', 'success');
      } else {
        setSmsInlineError(parsed.data?.error || (lang === 'ar' ? 'رمز التحقق غير صحيح.' : 'Invalid verification code.'));
      }
    } catch {
      setSmsInlineError(lang === 'ar' ? 'خطأ أثناء التحقق من الرمز.' : 'Verification error.');
    } finally {
      setSmsVerifying(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans antialiased selection:bg-amber-500 selection:text-slate-950 flex flex-col justify-start items-center relative overflow-y-auto overflow-x-hidden pb-8">

      {/* Header Announcement Bar & Language Selector */}
      <div className="w-full relative z-50 flex flex-col items-center bg-white/95 backdrop-blur-md border-b border-slate-200 shrink-0 shadow-xs">

        {/* Top Banner */}
        <div id="ali-premium-top-banner" className="w-full bg-gradient-to-r from-amber-50 via-orange-50 to-amber-50 py-2 px-3 text-center select-none flex items-center justify-between gap-2 border-b border-amber-200/80">
          <div className="flex items-center gap-2 mx-auto">
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-500 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-500"></span>
            </span>
            <span className="text-[11px] sm:text-xs font-black text-amber-800 tracking-wide leading-snug">
              {lang === 'ar'
                ? 'المنصة الرقمية المعتمدة للإنقاذ السريع والخدمات الصناعية 🛠️✨'
                : lang === 'he'
                ? 'פלטפורמת החילוץ המוסמכת והשירותים התעשייתיים 🛠️✨'
                : 'The Certified Digital Platform for Rapid Rescue & Road Services 🛠️✨'}
            </span>
          </div>

          {/* Quick Force Refresh Button */}
          <button
            type="button"
            onClick={async () => {
              try {
                if ('serviceWorker' in navigator) {
                  const regs = await navigator.serviceWorker.getRegistrations();
                  for (const r of regs) await r.unregister();
                }
                if ('caches' in window) {
                  const keys = await caches.keys();
                  for (const k of keys) await caches.delete(k);
                }
                sessionStorage.clear();
                localStorage.removeItem('cache_purged');
                window.location.reload();
              } catch {
                window.location.reload();
              }
            }}
            className="text-[10px] font-black bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 px-2.5 py-1 rounded-xl transition-all flex items-center gap-1 shrink-0 cursor-pointer"
            title="تحديث الصفحة وتفريغ الكاش لرؤية التحديثات الجديدة"
          >
            <span>🔄</span>
            <span className="hidden sm:inline">{lang === 'ar' ? 'تحديث الموقع' : 'Refresh App'}</span>
          </button>
        </div>

        {/* Language Switcher Bar */}
        <div className="w-full flex justify-center py-1.5 border-t border-slate-100 bg-slate-50/80">
          <div className="flex items-center gap-1 bg-white border border-slate-200 p-1 rounded-2xl shadow-xs">
            {[
              { code: 'ar', label: 'عربي' },
              { code: 'he', label: 'עברית' },
              { code: 'en', label: 'English' }
            ].map((item) => (
              <button
                key={item.code}
                onClick={() => setLang(item.code as any)}
                className={`px-3 py-1 text-xs font-black rounded-xl transition-all cursor-pointer ${
                  lang === item.code
                    ? 'bg-sky-100 text-sky-900 border border-sky-300 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Soft Background Blurs */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none z-0">
        <div className="absolute -top-[20%] left-[10%] w-[60%] h-[50%] rounded-full bg-cyan-500/5 blur-[130px]"></div>
        <div className="absolute top-[30%] -right-[15%] w-[50%] h-[50%] rounded-full bg-teal-500/5 blur-[140px]"></div>
        <div className="absolute -bottom-[10%] left-[15%] w-[45%] h-[45%] rounded-full bg-amber-500/5 blur-[120px]"></div>
      </div>

      {/* Dynamic Toast Alerts */}
      {toast && (
        <div className={`fixed top-6 left-1/2 -translate-x-1/2 z-[150] flex items-center gap-3 p-4 px-6 rounded-2xl border shadow-xl backdrop-blur-md animate-fade-in transition-all max-w-[92vw] ${
          toast.type === 'success'
            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
            : toast.type === 'warning'
            ? 'bg-amber-50 border-amber-200 text-amber-900'
            : toast.type === 'error'
            ? 'bg-red-50 border-red-200 text-red-900'
            : 'bg-white border-blue-200 text-blue-900'
        }`}>
          {toast.type === 'success' && <ShieldCheck className="w-5 h-5 shrink-0 text-emerald-600" />}
          {toast.type === 'warning' && <AlertTriangle className="w-5 h-5 shrink-0 text-amber-600" />}
          {toast.type === 'error' && <AlertCircle className="w-5 h-5 shrink-0 text-red-600" />}
          {toast.type === 'info' && <Activity className="w-5 h-5 shrink-0 text-blue-600" />}
          <span className="text-xs sm:text-sm font-black font-sans leading-snug">{toast.text}</span>
        </div>
      )}

      {/* Central Content Area (Header + Card) */}
      <main className="w-full max-w-[460px] mx-auto px-4 pt-3 sm:pt-6 flex flex-col items-center gap-3 sm:gap-5 relative z-10 my-auto">

        {/* Central Logo & Brand Header Area */}
        <div className="flex flex-col items-center gap-3 text-center w-full">
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4 select-none animate-fade-in">
            <img
              src="/icon.svg"
              alt="Systro Logo"
              className="w-24 h-24 sm:w-28 sm:h-28 rounded-3xl shadow-lg object-contain border-2 border-sky-300 bg-white p-2.5 transition-transform duration-300 hover:scale-105"
            />
            <span className="text-3xl sm:text-5xl font-black tracking-wide text-transparent bg-clip-text bg-gradient-to-b from-[#0284c7] via-[#0ea5e9] to-[#2563eb] select-none font-sans">
              Systro
            </span>
          </div>

          <div className="flex flex-col items-center gap-2.5 animate-fade-in w-full pt-1">
            <div className="flex items-center gap-2">
              <span className="w-3.5 h-3.5 rounded-full bg-amber-500 shadow-sm shrink-0 animate-pulse"></span>
              <h1 className="text-2xl sm:text-3xl font-black tracking-wide text-slate-900 select-none">
                {lang === 'ar' ? 'لننطلق' : lang === 'he' ? 'בואו נתחיל' : "Let's Go"}
              </h1>
            </div>

            <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 px-5 py-3 rounded-2xl shadow-xs max-w-md w-full">
              <p className="text-xs sm:text-sm font-black leading-relaxed select-none text-center text-emerald-900 tracking-wide">
                {lang === 'ar'
                  ? 'مرحباً بك في شبكة سيسترو - اختر طريقة تسجيل الدخول المفضلّة للوصول الفوري'
                  : lang === 'he'
                  ? 'ברוכים הבאים לרשת סיסטרו - בחר שיטת התחברות לגישה מיידית'
                  : 'Welcome to Systro Network - Choose your preferred sign-in method for instant access'}
              </p>
            </div>
          </div>
        </div>

        {/* Main Login Card Container */}
        <div className="w-full relative">
          <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-gradient-to-r from-blue-600 via-sky-600 to-blue-700 text-white text-[11px] sm:text-xs font-black px-4 py-1.5 rounded-full shadow-md z-20 whitespace-nowrap border border-sky-400/30 flex items-center gap-1.5">
            <span>🔐</span>
            <span>{lang === 'ar' ? 'تسجيل دخول آمن ومباشر' : lang === 'he' ? 'כניסה מאובטחת ומיידית' : 'Direct Secure Sign-In'}</span>
          </div>

          <div className="bg-white border border-slate-200 rounded-[28px] sm:rounded-[36px] pt-8 pb-6 px-5 sm:pt-9 sm:pb-8 sm:px-8 space-y-4 shadow-xl relative overflow-hidden">
            <div className="absolute -top-12 -right-12 w-28 h-28 bg-amber-500/5 rounded-full blur-xl"></div>

            <div className="space-y-4 pt-1">
              <div className="space-y-3">
                {/* Button 1: Gmail / Google Sign In */}
                <button
                  type="button"
                  onClick={() => {
                    if (setShowAppleFallbackModal) setShowAppleFallbackModal(false);
                    handleRealGoogleSignIn();
                  }}
                  className="w-full py-3.5 px-4 bg-white hover:bg-slate-50 active:bg-slate-100 text-slate-900 font-extrabold rounded-2xl text-xs sm:text-sm transition-all flex items-center justify-center gap-2.5 shadow-sm cursor-pointer border-2 border-slate-200 group"
                >
                  <svg className="w-5 h-5 shrink-0 group-hover:scale-110 transition-transform" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" fillRule="evenodd" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                  </svg>
                  <span>
                    {lang === 'ar' ? 'تسجيل الدخول عبر Gmail' : lang === 'he' ? 'התחברות באמצעות Gmail' : 'Sign in with Gmail'}
                  </span>
                </button>

                {/* Button 2: Sign in with Apple */}
                <button
                  type="button"
                  onClick={() => {
                    setShowGoogleFallbackModal(false);
                    if (handleRealAppleSignIn) {
                      handleRealAppleSignIn();
                    } else if (setShowAppleFallbackModal) {
                      setShowAppleFallbackModal(true);
                    }
                  }}
                  className="w-full py-3.5 px-4 bg-slate-900 hover:bg-slate-800 active:bg-slate-950 text-white font-extrabold rounded-2xl text-xs sm:text-sm transition-all flex items-center justify-center gap-2.5 shadow-md cursor-pointer border border-slate-800 group"
                >
                  <svg className="w-5 h-5 fill-current text-white shrink-0 group-hover:scale-110 transition-transform" viewBox="0 0 170 170">
                    <path d="M150.37 130.25c-2.45 5.66-5.35 10.87-8.71 15.66-4.58 6.53-8.33 11.05-11.22 13.56-4.48 4.12-9.28 6.23-14.42 6.35-3.69 0-8.14-1.05-13.32-3.18-5.19-2.12-9.97-3.17-14.34-3.17-4.58 0-9.49 1.05-14.75 3.17-5.26 2.13-9.5 3.24-12.74 3.35-4.34.13-9.13-1.9-14.38-6.08-3.6-2.93-7.53-7.69-11.79-14.28-6.19-9.5-11.03-20.13-14.52-31.88-3.48-11.75-5.23-22.85-5.23-33.3 0-14.2 3.52-25.85 10.57-34.96 7.05-9.12 15.89-13.78 26.51-13.98 4.95 0 10.29 1.22 16.03 3.65 5.74 2.43 9.77 3.65 12.09 3.65 1.82 0 5.82-1.25 12.02-3.75 6.19-2.5 11.39-3.68 15.59-3.56 11.4.63 20.67 4.95 27.81 12.98-10.01 6.08-14.89 14.65-14.64 25.72.25 8.7 3.55 16.14 9.9 22.32 6.35 6.18 13.99 9.8 22.92 10.87-2.31 6.83-5.24 13.68-8.79 20.55zM119.22 31.84c0-7.22 2.61-14.21 7.83-20.97 5.22-6.76 11.83-10.87 19.83-12.33.13 1.13.2 2.01.2 2.64 0 7.35-2.65 14.42-7.95 21.21-5.3 6.79-11.95 10.97-19.95 12.54-.13-.75-.2-1.78-.2-3.09z"/>
                  </svg>
                  <span>
                    {lang === 'ar' ? 'تسجيل الدخول باستخدام Apple' : lang === 'he' ? 'התחבר באמצעות Apple' : 'Sign in with Apple'}
                  </span>
                </button>

                {/* Button 3: SMS OTP Sign In (shown when SMS gateway is configured) */}
                {capabilities?.smsOtpEnabled && (
                  <button
                    type="button"
                    onClick={() => {
                      setSmsInlineError(null);
                      setSmsOtpSent(false);
                      setSmsOtpCode('');
                      setShowSmsModal(true);
                    }}
                    className="w-full py-3.5 px-4 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 font-extrabold rounded-2xl text-xs sm:text-sm transition-all flex items-center justify-center gap-2.5 shadow-xs cursor-pointer border border-emerald-200"
                  >
                    <Smartphone className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      {lang === 'ar' ? 'الدخول برقم الهاتف (SMS)' : lang === 'he' ? 'התחברות עם מספר טלפון (SMS)' : 'Sign in with Phone (SMS)'}
                    </span>
                  </button>
                )}

                {/* Authorized Guest Access (always available so users are never stranded if mail isn't configured) */}
                <button
                  type="button"
                  disabled={isGuestSigningIn}
                  onClick={handleGuestContinue}
                  className="w-full py-3 px-4 bg-slate-100 hover:bg-slate-200/80 active:bg-slate-200 text-slate-800 font-bold rounded-2xl text-xs sm:text-sm transition-all flex items-center justify-center gap-2 cursor-pointer border border-slate-200 disabled:opacity-50"
                >
                  <UserCheck className="w-4 h-4 text-sky-600 shrink-0" />
                  <span>
                    {isGuestSigningIn
                      ? (lang === 'ar' ? 'جاري الدخول...' : lang === 'he' ? 'מתחבר...' : 'Signing in...')
                      : (t?.portalDemoBtn || (lang === 'ar' ? 'الدخول بصفة زائر معتمد (بدون حساب)' : lang === 'he' ? 'המשך כאורח מורשה' : 'Continue as Authorized Guest'))}
                  </span>
                </button>
              </div>

              {/* Security Note */}
              <div className="pt-2 border-t border-slate-100 flex items-center justify-center gap-1.5 text-[10px] sm:text-[11px] text-emerald-700 font-bold select-none text-center">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>{lang === 'ar' ? 'بوابة مشفرة ومحمية بالكامل 100% بدون كلمة سر' : lang === 'he' ? 'התחברות מאובטחת ומוצפנת 100%' : '100% Encrypted & Passwordless Secure Sign-In'}</span>
              </div>

              {/* Admin / SMTP Configuration Recovery Link */}
              <div className="pt-1 flex justify-center">
                <button
                  type="button"
                  onClick={openAdminSetupPortal}
                  className="text-[11px] font-bold text-slate-500 hover:text-amber-700 flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'ar'
                      ? 'بوابة الإدارة وإعداد خادم البريد (SMTP)'
                      : lang === 'he'
                      ? 'שער ניהול והגדרות שרת דואר (SMTP)'
                      : 'Admin Gateway & Mail Server (SMTP) Setup'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Google Interactive Account Modal Fallback */}
      {showGoogleFallbackModal && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-[100] flex items-center justify-center p-4 animate-fade-in overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-[28px] max-w-sm w-full p-6 space-y-5 shadow-2xl text-slate-800 relative my-auto">

            <button
              onClick={() => setShowGoogleFallbackModal(false)}
              className="absolute top-4 left-4 p-1.5 hover:bg-slate-100 rounded-full transition-colors cursor-pointer text-slate-400 hover:text-slate-600"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="space-y-4 pt-2">
              <div className="flex flex-col items-center gap-2 text-center">
                <svg className="w-7 h-7" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" fillRule="evenodd" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                </svg>
                <span className="text-[11px] font-bold text-slate-500 tracking-wide font-sans">
                  {lang === 'ar' ? 'بوابة جوجل الآمنة الموحدة' : 'Secure Google Portal'}
                </span>
              </div>

              <div className="space-y-1 text-center">
                <h2 className="text-lg font-bold text-slate-900 tracking-tight leading-tight select-none font-sans">
                  {fallbackOtpSent
                    ? (lang === 'ar' ? 'تأكيد الرمز لحماية حسابك' : 'Confirm Code for Security')
                    : (lang === 'ar' ? 'تسجيل دخول آمن بدون كلمة سر' : 'Passwordless Secure Sign-In')}
                </h2>
              </div>
            </div>

            <div className="space-y-4">
              {!fallbackOtpSent ? (
                <>
                  <p className="text-xs text-slate-500 font-bold leading-relaxed px-1 text-center">
                    {lang === 'ar'
                      ? 'يرجى كتابة بريدك الإلكتروني وسنرسل لك رمز تحقق سريعاً لتسجيل الدخول فوراً وبأمان كامل.'
                      : 'Please enter your email address to receive an instant verification code.'}
                  </p>

                  {capabilities && !capabilities.emailOtpEnabled && !fallbackInlineError && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-bold leading-relaxed space-y-2">
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <span>
                          {lang === 'ar'
                            ? 'خدمة إرسال رمز التحقق عبر البريد غير مفعّلة بعد على هذا الخادم.'
                            : lang === 'he'
                            ? 'שליחת קודי אימות באימייל עדיין לא הוגדרה בשרת זה.'
                            : 'Email OTP delivery is not configured on this server yet.'}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={handleGuestContinue}
                          className="flex-1 py-1.5 px-2.5 bg-white border border-amber-300 hover:bg-amber-100 rounded-lg text-[10px] font-black text-slate-800 cursor-pointer"
                        >
                          {lang === 'ar' ? 'دخول كزائر معتمد' : 'Continue as Guest'}
                        </button>
                        <button
                          type="button"
                          onClick={openAdminSetupPortal}
                          className="flex-1 py-1.5 px-2.5 bg-amber-500 hover:bg-amber-400 rounded-lg text-[10px] font-black text-slate-950 cursor-pointer"
                        >
                          {lang === 'ar' ? 'تفعيل البريد (للمشرف)' : 'Admin SMTP Setup'}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className={`block text-[10px] font-extrabold text-slate-500 uppercase tracking-wide ${lang === 'ar' ? 'text-right' : 'text-left'}`}>
                        {lang === 'ar' ? 'البريد الإلكتروني (Gmail):' : lang === 'he' ? 'כתובת אימייל (Gmail):' : 'Gmail Email Address:'}
                      </label>
                      {customEmail && (
                        <button
                          type="button"
                          onClick={() => {
                            setCustomEmail('');
                            setCustomName('');
                            sessionStorage.removeItem('systro_saved_google_email');
                            sessionStorage.removeItem('systro_saved_google_name');
                          }}
                          className="text-[10px] font-bold text-sky-600 hover:text-sky-800 underline cursor-pointer"
                        >
                          {lang === 'ar' ? 'حساب جديد 🔄' : 'New Account 🔄'}
                        </button>
                      )}
                    </div>
                    <input
                      type="email"
                      required
                      value={customEmail}
                      onChange={(e) => handleEmailChange(e.target.value)}
                      placeholder="name@gmail.com"
                      className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 font-mono text-sm focus:outline-none focus:border-sky-500 text-left"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className={`block text-[10px] font-extrabold text-slate-500 uppercase tracking-wide ${lang === 'ar' ? 'text-right' : 'text-left'}`}>
                      {lang === 'ar' ? 'الاسم بالكامل:' : lang === 'he' ? 'שם מלא:' : 'Full Name:'}
                    </label>
                    <input
                      type="text"
                      required
                      value={customName}
                      onChange={(e) => setCustomName(e.target.value)}
                      placeholder={lang === 'ar' ? 'أدخل اسمك الكريم' : lang === 'he' ? 'הזן את שמך המלא' : 'Enter your full name'}
                      className={`w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 font-bold text-sm focus:outline-none focus:border-sky-500 ${lang === 'ar' ? 'text-right' : 'text-left'}`}
                    />
                  </div>

                  <div className="flex items-start gap-2.5 text-right bg-slate-50 p-3 rounded-xl border border-slate-100">
                    <input
                      type="checkbox"
                      id="fallback-terms-checkbox"
                      checked={acceptedTerms}
                      onChange={(e) => {
                        setAcceptedTerms(e.target.checked);
                        setFallbackInlineError(null);
                      }}
                      className="mt-1 w-4.5 h-4.5 text-sky-600 border-slate-300 rounded focus:ring-sky-500 cursor-pointer"
                    />
                    <label htmlFor="fallback-terms-checkbox" className="text-[11px] text-slate-600 font-bold select-none cursor-pointer leading-relaxed text-right w-full">
                      {lang === 'ar' ? (
                        <>
                          أوافق على <button type="button" onClick={() => setShowTermsModal(true)} className="text-sky-600 hover:underline inline font-black cursor-pointer">شروط الخدمة وسياسة الخصوصية</button> الخاصة بمنصة سيسترو.
                        </>
                      ) : (
                        <>
                          I agree to the <button type="button" onClick={() => setShowTermsModal(true)} className="text-sky-600 hover:underline inline font-black cursor-pointer">Terms of Service & Privacy Policy</button> of Systro.
                        </>
                      )}
                    </label>
                  </div>

                  {fallbackInlineError && (
                    <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-bold leading-relaxed space-y-2.5">
                      <div className="flex items-start gap-2.5">
                        <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                        <span>{fallbackInlineError}</span>
                      </div>
                      {(fallbackErrorCode === 'SMTP_NOT_CONFIGURED' ||
                        fallbackErrorCode === 'SMTP_QUOTA_EXCEEDED' ||
                        fallbackErrorCode === 'SMTP_AUTH_FAILED') && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          <button
                            type="button"
                            onClick={handleGuestContinue}
                            className="flex-1 py-2 px-3 bg-white hover:bg-slate-50 border border-red-200 rounded-xl text-[11px] font-black text-slate-800 cursor-pointer"
                          >
                            {lang === 'ar' ? 'المتابعة كزائر معتمد' : 'Continue as Guest'}
                          </button>
                          <button
                            type="button"
                            onClick={openAdminSetupPortal}
                            className="flex-1 py-2 px-3 bg-amber-500 hover:bg-amber-400 rounded-xl text-[11px] font-black text-slate-950 cursor-pointer"
                          >
                            {lang === 'ar' ? 'إعداد البريد (للمشرف)' : 'Admin SMTP Setup'}
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex flex-col gap-2 pt-1">
                    <button
                      type="button"
                      disabled={!customEmail || !customEmail.includes('@') || fallbackOtpSending}
                      onClick={handleSendFallbackOtp}
                      className="w-full py-4 bg-sky-600 hover:bg-sky-700 active:bg-sky-800 text-white font-black rounded-2xl text-xs sm:text-sm transition-all flex items-center justify-center gap-3 shadow-md shadow-sky-600/20 hover:shadow-lg cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {fallbackOtpSending ? (
                        <span>{lang === 'ar' ? 'جاري إرسال رمز التحقق...' : lang === 'he' ? 'שולח קוד אימות...' : 'Sending verification code...'}</span>
                      ) : (
                        <>
                          <Mail className="w-5 h-5 shrink-0" />
                          <span>
                            {lang === 'ar' ? 'إرسال رمز التحقق لـ Gmail ✉️' : lang === 'he' ? 'שלח קוד אימות ל-Gmail ✉️' : 'Send Verification Code to Gmail ✉️'}
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                </>
              ) : (
                <form onSubmit={handleVerifyFallbackOtp} className="space-y-4">
                  <div className="text-center space-y-2 bg-emerald-50 border border-emerald-200 p-3.5 rounded-2xl">
                    <p className="text-xs text-emerald-800 font-extrabold leading-relaxed">
                      {lang === 'ar'
                        ? 'تم إرسال رمز تحقق آمن لمرة واحدة إلى البريد التالي:'
                        : lang === 'he'
                        ? 'קוד אימות חד-פעמי נשלח לכתובת הבאה:'
                        : 'A one-time verification code was sent to:'}
                    </p>
                    <p className="font-mono text-xs text-slate-800 font-bold break-all bg-white py-1 px-3.5 rounded-lg inline-block border border-slate-200">
                      {customEmail}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label className={`block text-[10px] font-extrabold text-slate-500 uppercase tracking-wide ${lang === 'ar' ? 'text-right' : 'text-left'}`}>
                      {lang === 'ar' ? 'رمز التحقق (6 أرقام)' : lang === 'he' ? 'קוד אימות (6 ספרות)' : 'Verification Code (6-digits)'}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      autoFocus
                      required
                      maxLength={6}
                      value={fallbackOtpCode}
                      onChange={(e) => {
                        setFallbackOtpCode(e.target.value.replace(/\D/g, ''));
                        setFallbackInlineError(null);
                      }}
                      placeholder="******"
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-mono text-center text-lg font-bold tracking-widest focus:outline-none focus:border-sky-500"
                    />
                  </div>

                  {fallbackInlineError && (
                    <div role="alert" className="flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-bold leading-relaxed">
                      <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                      <span>{fallbackInlineError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={fallbackOtpVerifying || fallbackOtpCode.trim().length < 6}
                    className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-black rounded-2xl text-xs sm:text-sm transition-all flex items-center justify-center gap-3 shadow-md shadow-emerald-600/20 hover:shadow-lg cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {fallbackOtpVerifying ? (
                      <span>{lang === 'ar' ? 'جاري التحقق...' : lang === 'he' ? 'מאמת קוד...' : 'Verifying code...'}</span>
                    ) : (
                      <>
                        <ShieldCheck className="w-5 h-5 shrink-0" />
                        <span>
                          {lang === 'ar' ? 'تحقق' : lang === 'he' ? 'אמת והתחבר' : 'Verify'}
                        </span>
                      </>
                    )}
                  </button>

                  <div className="text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setFallbackOtpSent(false);
                        setFallbackOtpCode('');
                        setFallbackInlineError(null);
                      }}
                      className="text-[11px] text-sky-600 hover:text-sky-700 hover:underline font-bold transition-all cursor-pointer"
                    >
                      {lang === 'ar' ? '← تغيير البريد الإلكتروني' : lang === 'he' ? '← שנה כתובת אימייל' : '← Change email address'}
                    </button>
                  </div>

                  <div className="text-center mt-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      disabled={resendCooldown > 0 || fallbackOtpSending}
                      onClick={handleSendFallbackOtp}
                      className="text-[11px] text-sky-600 hover:text-sky-700 disabled:text-slate-400 font-bold transition-all cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-1.5 mx-auto"
                    >
                      {fallbackOtpSending ? (
                        <span>{lang === 'ar' ? 'جاري الإرسال...' : lang === 'he' ? 'שולח...' : 'Sending...'}</span>
                      ) : resendCooldown > 0 ? (
                        <span>
                          {lang === 'ar'
                            ? `إعادة إرسال الرمز بعد (${Math.floor(resendCooldown / 60)}:${String(resendCooldown % 60).padStart(2, '0')})`
                            : lang === 'he'
                            ? `שלח קוד מחדש בעוד (${Math.floor(resendCooldown / 60)}:${String(resendCooldown % 60).padStart(2, '0')})`
                            : `Resend code in (${Math.floor(resendCooldown / 60)}:${String(resendCooldown % 60).padStart(2, '0')})`}
                        </span>
                      ) : (
                        <span>{lang === 'ar' ? '✉️ إعادة إرسال الرمز' : lang === 'he' ? '✉️ שלח קוד מחדש' : '✉️ Resend verification code'}</span>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Apple Interactive Account Modal Fallback */}
      {showAppleFallbackModal && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-[100] flex items-center justify-center p-4 animate-fade-in overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-[28px] max-w-sm w-full p-6 space-y-5 shadow-2xl text-slate-900 relative my-auto">

            <button
              onClick={() => setShowAppleFallbackModal && setShowAppleFallbackModal(false)}
              className="absolute top-4 left-4 p-1.5 hover:bg-slate-100 rounded-full transition-colors cursor-pointer text-slate-500 hover:text-slate-900"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="space-y-4 pt-2">
              <div className="flex flex-col items-center gap-2 text-center">
                <svg className="w-9 h-9 fill-current text-slate-900" viewBox="0 0 170 170">
                  <path d="M150.37 130.25c-2.45 5.66-5.35 10.87-8.71 15.66-4.58 6.53-8.33 11.05-11.22 13.56-4.48 4.12-9.28 6.23-14.42 6.35-3.69 0-8.14-1.05-13.32-3.18-5.19-2.12-9.97-3.17-14.34-3.17-4.58 0-9.49 1.05-14.75 3.17-5.26 2.13-9.5 3.24-12.74 3.35-4.34.13-9.13-1.9-14.38-6.08-3.6-2.93-7.53-7.69-11.79-14.28-6.19-9.5-11.03-20.13-14.52-31.88-3.48-11.75-5.23-22.85-5.23-33.3 0-14.2 3.52-25.85 10.57-34.96 7.05-9.12 15.89-13.78 26.51-13.98 4.95 0 10.29 1.22 16.03 3.65 5.74 2.43 9.77 3.65 12.09 3.65 1.82 0 5.82-1.25 12.02-3.75 6.19-2.5 11.39-3.68 15.59-3.56 11.4.63 20.67 4.95 27.81 12.98-10.01 6.08-14.89 14.65-14.64 25.72.25 8.7 3.55 16.14 9.9 22.32 6.35 6.18 13.99 9.8 22.92 10.87-2.31 6.83-5.24 13.68-8.79 20.55zM119.22 31.84c0-7.22 2.61-14.21 7.83-20.97 5.22-6.76 11.83-10.87 19.83-12.33.13 1.13.2 2.01.2 2.64 0 7.35-2.65 14.42-7.95 21.21-5.3 6.79-11.95 10.97-19.95 12.54-.13-.75-.2-1.78-.2-3.09z"/>
                </svg>
                <span className="text-[11px] font-bold text-slate-500 tracking-wide font-sans">Sign in with Apple ID</span>
              </div>

              <div className="space-y-1 text-center">
                <h2 className="text-lg font-bold text-slate-900 tracking-tight leading-tight select-none font-sans">
                  {lang === 'ar' ? 'تسجيل الدخول باستخدام Apple' : lang === 'he' ? 'התחבר באמצעות Apple' : 'Sign in with Apple'}
                </h2>
                <p className="text-xs text-slate-600 font-medium leading-relaxed px-1">
                  {lang === 'ar'
                    ? 'أدخل حساب Apple ID أو iCloud الخاص بك للدخول السريع والآمن.'
                    : lang === 'he'
                    ? 'הזן את חשבון ה-Apple ID או ה-iCloud שלך לכניסה מהירה ומאובטחת.'
                    : 'Enter your Apple ID or iCloud email address for fast, secure sign-in.'}
                </p>
              </div>
            </div>

            <div className="space-y-4">
              {!appleOtpSent ? (
                <>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className={`block text-[10px] font-extrabold text-slate-500 uppercase tracking-wide ${lang === 'ar' ? 'text-right' : 'text-left'}`}>
                        {lang === 'ar' ? 'البريد الإلكتروني لـ Apple ID / iCloud:' : 'Apple ID / iCloud Email:'}
                      </label>
                      {appleEmail && (
                        <button
                          type="button"
                          onClick={() => {
                            setAppleEmail('');
                            setAppleName('');
                            sessionStorage.removeItem('systro_saved_apple_email');
                            sessionStorage.removeItem('systro_saved_apple_name');
                          }}
                          className="text-[10px] font-bold text-sky-600 hover:text-sky-800 underline cursor-pointer"
                        >
                          {lang === 'ar' ? 'حساب جديد 🔄' : 'New Account 🔄'}
                        </button>
                      )}
                    </div>
                    <input
                      type="email"
                      required
                      value={appleEmail}
                      onChange={(e) => {
                        setAppleEmail(e.target.value);
                        setAppleInlineError(null);
                        if (e.target.value.includes('@') && !appleName) {
                          const username = e.target.value.split('@')[0];
                          const formattedName = username
                            .split(/[._-]/)
                            .map(part => part.charAt(0).toUpperCase() + part.slice(1))
                            .join(' ');
                          setAppleName(formattedName || (lang === 'ar' ? 'مستخدم Apple' : 'Apple User'));
                        }
                      }}
                      placeholder="name@icloud.com"
                      className="w-full px-4 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-mono text-sm focus:outline-none focus:border-sky-500 text-left"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className={`block text-[10px] font-extrabold text-slate-500 uppercase tracking-wide ${lang === 'ar' ? 'text-right' : 'text-left'}`}>
                      {lang === 'ar' ? 'الاسم بالكامل:' : lang === 'he' ? 'שם מלא:' : 'Full Name:'}
                    </label>
                    <input
                      type="text"
                      required
                      value={appleName}
                      onChange={(e) => setAppleName(e.target.value)}
                      placeholder={lang === 'ar' ? 'أدخل اسمك الكريم' : lang === 'he' ? 'הזן את שמך המלא' : 'Enter full name'}
                      className={`w-full px-4 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-bold text-sm focus:outline-none focus:border-sky-500 ${lang === 'ar' ? 'text-right' : 'text-left'}`}
                    />
                  </div>

                  <div className="flex items-start gap-2.5 text-right bg-slate-50 p-3 rounded-xl border border-slate-200">
                    <input
                      type="checkbox"
                      id="apple-terms-checkbox"
                      checked={acceptedTerms}
                      onChange={(e) => {
                        setAcceptedTerms(e.target.checked);
                        setAppleInlineError(null);
                      }}
                      className="mt-1 w-4.5 h-4.5 text-sky-600 border-slate-300 rounded focus:ring-sky-500 cursor-pointer"
                    />
                    <label htmlFor="apple-terms-checkbox" className="text-[11px] text-slate-600 font-bold select-none cursor-pointer leading-relaxed text-right w-full">
                      {lang === 'ar' ? (
                        <>
                          أوافق على <button type="button" onClick={() => setShowTermsModal(true)} className="text-sky-600 hover:underline inline font-black cursor-pointer">شروط الخدمة وسياسة الخصوصية</button> الخاصة بـ Apple و Systro.
                        </>
                      ) : (
                        <>
                          I agree to the <button type="button" onClick={() => setShowTermsModal(true)} className="text-sky-600 hover:underline inline font-black cursor-pointer">Terms & Privacy Policy</button> of Apple & Systro.
                        </>
                      )}
                    </label>
                  </div>

                  <div className="flex flex-col gap-2 pt-1">
                    <button
                      type="button"
                      disabled={!appleEmail || !appleEmail.includes('@') || appleOtpSending}
                      onClick={handleSendAppleOtp}
                      className="w-full py-4 bg-slate-900 hover:bg-slate-800 active:bg-slate-950 text-white font-black rounded-2xl text-xs sm:text-sm transition-all flex items-center justify-center gap-3 shadow-md cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {appleOtpSending ? (
                        <span>{lang === 'ar' ? 'جاري إرسال رمز التحقق...' : 'Sending verification code...'}</span>
                      ) : (
                        <>
                          <Mail className="w-5 h-5 shrink-0 text-white" />
                          <span>
                            {lang === 'ar' ? 'إرسال رمز التحقق لـ Apple ID ✉️' : 'Send Verification Code to Apple ID ✉️'}
                          </span>
                        </>
                      )}
                    </button>

                    {appleInlineError && (
                      <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-bold leading-relaxed space-y-2">
                        <div className="flex items-start gap-2.5">
                          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                          <span>{appleInlineError}</span>
                        </div>
                        <div className="flex flex-wrap gap-2 pt-1">
                          <button
                            type="button"
                            onClick={handleGuestContinue}
                            className="flex-1 py-2 px-3 bg-white hover:bg-slate-50 border border-red-200 rounded-xl text-[11px] font-black text-slate-800 cursor-pointer"
                          >
                            {lang === 'ar' ? 'المتابعة كزائر معتمد' : 'Continue as Guest'}
                          </button>
                          <button
                            type="button"
                            onClick={openAdminSetupPortal}
                            className="flex-1 py-2 px-3 bg-amber-500 hover:bg-amber-400 rounded-xl text-[11px] font-black text-slate-950 cursor-pointer"
                          >
                            {lang === 'ar' ? 'إعداد البريد (للمشرف)' : 'Admin SMTP Setup'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div className="text-center space-y-2 bg-slate-50 border border-slate-200 p-3.5 rounded-2xl">
                    <p className="text-xs text-slate-700 font-extrabold leading-relaxed">
                      {lang === 'ar'
                        ? 'لقد أرسلنا رمز التحقق إلى حساب Apple ID التالي:'
                        : 'Verification code sent to Apple ID:'}
                    </p>
                    <p className="font-mono text-xs text-slate-900 font-bold break-all bg-white py-1 px-3.5 rounded-lg inline-block border border-slate-200">
                      {appleEmail}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label className={`block text-[10px] font-extrabold text-slate-500 uppercase tracking-wide ${lang === 'ar' ? 'text-right' : 'text-left'}`}>
                      {lang === 'ar' ? 'رمز التحقق المكون من 6 أرقام:' : '6-Digit Verification Code:'}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      autoFocus
                      required
                      maxLength={6}
                      value={appleOtpCode}
                      onChange={(e) => {
                        setAppleOtpCode(e.target.value.replace(/\D/g, ''));
                        setAppleInlineError(null);
                      }}
                      placeholder="******"
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-mono text-center text-lg font-bold tracking-widest focus:outline-none focus:border-sky-500"
                    />
                  </div>

                  {appleInlineError && (
                    <div role="alert" className="flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-bold leading-relaxed">
                      <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                      <span>{appleInlineError}</span>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={appleOtpVerifying || appleOtpCode.length < 6}
                    onClick={async () => {
                      setAppleInlineError(null);
                      setAppleOtpVerifying(true);
                      const enteredCode = appleOtpCode.trim();

                      try {
                        const response = await fetch('/api/verify-otp', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json', 'Accept-Language': lang },
                          body: JSON.stringify({ email: appleEmail.trim(), code: enteredCode })
                        });
                        const parsed = await safeParseJson(response);
                        const data = parsed.data;
                        if (parsed.ok && data?.success) {
                          if (data.token) {
                            setUserToken(data.token);
                          }
                          if (handleRealAppleSignIn) {
                            await handleRealAppleSignIn(true, appleEmail.trim(), appleName.trim() || 'Apple User');
                          } else {
                            await handleGoogleSignIn(appleEmail.trim(), appleName.trim() || 'Apple User', true);
                            if (setShowAppleFallbackModal) setShowAppleFallbackModal(false);
                          }
                          triggerToast(
                            lang === 'ar' ? 'تم تسجيل الدخول بنجاح عبر حساب Apple! ' : 'Signed in successfully via Apple ID! ',
                            'success'
                          );
                        } else {
                          const errMsg = data?.error || (lang === 'ar' ? 'رمز التحقق غير صحيح!' : 'Invalid code!');
                          setAppleInlineError(errMsg);
                          triggerToast(errMsg, 'error');
                        }
                      } catch {
                        const errMsg = lang === 'ar' ? 'خطأ أثناء التحقق!' : 'Error verifying code!';
                        setAppleInlineError(errMsg);
                        triggerToast(errMsg, 'error');
                      } finally {
                        setAppleOtpVerifying(false);
                      }
                    }}
                    className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-2xl text-xs sm:text-sm transition-all flex items-center justify-center gap-3 shadow-md cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {appleOtpVerifying ? (
                      <span>{lang === 'ar' ? 'جاري التحقق...' : 'Verifying...'}</span>
                    ) : (
                      <>
                        <ShieldCheck className="w-5 h-5 shrink-0" />
                        <span>
                          {lang === 'ar' ? 'تحقق' : lang === 'he' ? 'אמת והתחבר' : 'Verify'}
                        </span>
                      </>
                    )}
                  </button>

                  <div className="text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setAppleOtpSent(false);
                        setAppleOtpCode('');
                        setAppleInlineError(null);
                      }}
                      className="text-[11px] text-sky-600 hover:text-sky-800 hover:underline font-bold transition-all cursor-pointer"
                    >
                      {lang === 'ar' ? '← تغيير حساب Apple ID' : '← Change Apple ID email'}
                    </button>
                  </div>

                  <div className="text-center mt-1 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      disabled={appleResendCooldown > 0 || appleOtpSending}
                      onClick={handleSendAppleOtp}
                      className="text-[11px] text-sky-600 hover:text-sky-700 disabled:text-slate-400 font-bold transition-all cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-1.5 mx-auto"
                    >
                      {appleOtpSending ? (
                        <span>{lang === 'ar' ? 'جاري الإرسال...' : 'Sending...'}</span>
                      ) : appleResendCooldown > 0 ? (
                        <span>
                          {lang === 'ar'
                            ? `إعادة إرسال الرمز بعد (${Math.floor(appleResendCooldown / 60)}:${String(appleResendCooldown % 60).padStart(2, '0')})`
                            : `Resend code in (${Math.floor(appleResendCooldown / 60)}:${String(appleResendCooldown % 60).padStart(2, '0')})`}
                        </span>
                      ) : (
                        <span>{lang === 'ar' ? '✉️ إعادة إرسال الرمز' : '✉️ Resend code'}</span>
                      )}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Phone SMS OTP Modal */}
      {showSmsModal && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-[100] flex items-center justify-center p-4 animate-fade-in overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-[28px] max-w-sm w-full p-6 space-y-5 shadow-2xl text-slate-900 relative my-auto">
            <button
              onClick={() => setShowSmsModal(false)}
              className="absolute top-4 left-4 p-1.5 hover:bg-slate-100 rounded-full transition-colors cursor-pointer text-slate-400 hover:text-slate-600"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex flex-col items-center gap-2 pt-2 text-center">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
                <Smartphone className="w-6 h-6" />
              </div>
              <h2 className="text-lg font-bold text-slate-900">
                {lang === 'ar' ? 'الدخول برقم الهاتف (SMS)' : 'Phone SMS Sign-In'}
              </h2>
            </div>

            {!smsOtpSent ? (
              <div className="space-y-4">
                <div className="space-y-1">
                  <label className="block text-[10px] font-extrabold text-slate-500 uppercase">
                    {lang === 'ar' ? 'رقم الهاتف (مع رمز الدولة):' : 'Phone Number (with country code):'}
                  </label>
                  <input
                    type="tel"
                    value={smsPhone}
                    onChange={(e) => {
                      setSmsPhone(e.target.value);
                      setSmsInlineError(null);
                    }}
                    placeholder="+972501234567"
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-sm text-left focus:outline-none focus:border-emerald-500"
                  />
                </div>

                {smsInlineError && (
                  <div role="alert" className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-bold">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span>{smsInlineError}</span>
                  </div>
                )}

                <button
                  type="button"
                  disabled={smsSending}
                  onClick={handleSendSmsOtpModal}
                  className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-2xl text-xs sm:text-sm cursor-pointer disabled:opacity-50"
                >
                  {smsSending ? (lang === 'ar' ? 'جاري الإرسال...' : 'Sending...') : (lang === 'ar' ? 'إرسال رمز التحقق SMS' : 'Send SMS Code')}
                </button>
              </div>
            ) : (
              <form onSubmit={handleVerifySmsOtpModal} className="space-y-4">
                <div className="space-y-1">
                  <label className="block text-[10px] font-extrabold text-slate-500 uppercase">
                    {lang === 'ar' ? 'رمز التحقق (6 أرقام):' : '6-Digit Code:'}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={smsOtpCode}
                    onChange={(e) => {
                      setSmsOtpCode(e.target.value.replace(/\D/g, ''));
                      setSmsInlineError(null);
                    }}
                    placeholder="******"
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-300 rounded-xl font-mono text-center text-lg font-bold tracking-widest"
                  />
                </div>

                {smsInlineError && (
                  <div role="alert" className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-bold">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span>{smsInlineError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={smsVerifying || smsOtpCode.length < 6}
                  className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-2xl text-xs sm:text-sm cursor-pointer disabled:opacity-50"
                >
                  {smsVerifying ? (lang === 'ar' ? 'جاري التحقق...' : 'Verifying...') : (lang === 'ar' ? 'تحقق' : 'Verify')}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Pre-login Admin Gateway & Quick SMTP Configuration Modal */}
      {showAdminSetupModal && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-[100] flex items-center justify-center p-4 animate-fade-in overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-[28px] max-w-md w-full p-6 space-y-4 shadow-2xl text-slate-900 relative my-auto">
            <button
              onClick={() => setShowAdminSetupModal(false)}
              className="absolute top-4 left-4 p-1.5 hover:bg-slate-100 rounded-full transition-colors cursor-pointer text-slate-400 hover:text-slate-600"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex flex-col items-center gap-2 pt-1 text-center">
              <div className="w-11 h-11 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
                <Settings className="w-5 h-5" />
              </div>
              <h2 className="text-base font-black text-slate-900">
                {lang === 'ar' ? 'بوابة الإدارة — تفعيل خادم البريد (SMTP)' : 'Admin Gateway — Live SMTP Setup'}
              </h2>
            </div>

            {!adminUnlockedLocal ? (
              <form onSubmit={handleAdminUnlock} className="space-y-3">
                <p className="text-xs text-slate-600 font-semibold text-center leading-relaxed">
                  {adminRequiresSetup
                    ? (lang === 'ar'
                        ? 'قم بتعيين رمز مرور الإدارة لأول مرة (8 أحرف على الأقل) للوصول لإعدادات الخادم.'
                        : 'Set your initial administrator passcode (8+ characters) to configure server mail delivery.')
                    : (lang === 'ar'
                        ? 'أدخل رمز مرور الإدارة لإضافة أو تحديث إعدادات خادم البريد (SMTP).'
                        : 'Enter administrator passcode to configure or update SMTP server settings.')}
                </p>

                <input
                  type="password"
                  value={adminPassInput}
                  onChange={(e) => {
                    setAdminPassInput(e.target.value);
                    setAdminInlineError(null);
                  }}
                  placeholder={adminRequiresSetup ? (lang === 'ar' ? 'رمز مرور جديد (8+ أحرف)' : 'New passcode (8+ chars)') : (lang === 'ar' ? 'أدخل رمز مرور الإدارة' : 'Admin passcode')}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-center font-mono focus:outline-none focus:border-amber-500"
                />

                {adminRequiresSetup && (
                  <input
                    type="password"
                    value={adminConfirmInput}
                    onChange={(e) => {
                      setAdminConfirmInput(e.target.value);
                      setAdminInlineError(null);
                    }}
                    placeholder={lang === 'ar' ? 'تأكيد رمز المرور' : 'Confirm passcode'}
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-center font-mono focus:outline-none focus:border-amber-500"
                  />
                )}

                {adminInlineError && (
                  <div role="alert" className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-bold">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span>{adminInlineError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={adminAuthLoading}
                  className="w-full py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-xl text-xs sm:text-sm cursor-pointer disabled:opacity-50"
                >
                  {adminAuthLoading ? (lang === 'ar' ? 'جاري التحقق...' : 'Verifying...') : (adminRequiresSetup ? (lang === 'ar' ? 'تعيين وفتح الإعدادات' : 'Set Passcode & Continue') : (lang === 'ar' ? 'تحقق وفتح الإعدادات' : 'Unlock Settings'))}
                </button>
              </form>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => { setSmtpHost('smtp-relay.brevo.com'); setSmtpPort('587'); }}
                    className="px-2.5 py-1 text-[10px] font-black rounded-lg bg-slate-100 hover:bg-amber-100 border border-slate-200 cursor-pointer"
                  >
                    Brevo
                  </button>
                  <button
                    type="button"
                    onClick={() => { setSmtpHost('smtp.resend.com'); setSmtpPort('465'); if (!smtpUser) setSmtpUser('resend'); }}
                    className="px-2.5 py-1 text-[10px] font-black rounded-lg bg-slate-100 hover:bg-amber-100 border border-slate-200 cursor-pointer"
                  >
                    Resend
                  </button>
                  <button
                    type="button"
                    onClick={() => { setSmtpHost('smtp.gmail.com'); setSmtpPort('587'); }}
                    className="px-2.5 py-1 text-[10px] font-black rounded-lg bg-slate-100 hover:bg-amber-100 border border-slate-200 cursor-pointer"
                  >
                    Gmail
                  </button>
                </div>

                <form onSubmit={handleSaveQuickSmtp} className="space-y-2.5">
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      required
                      value={smtpHost}
                      onChange={(e) => setSmtpHost(e.target.value)}
                      placeholder="SMTP Host"
                      className="col-span-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-left"
                    />
                    <input
                      type="text"
                      required
                      value={smtpPort}
                      onChange={(e) => setSmtpPort(e.target.value)}
                      placeholder="587"
                      className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-left"
                    />
                  </div>
                  <input
                    type="text"
                    required
                    value={smtpUser}
                    onChange={(e) => setSmtpUser(e.target.value)}
                    placeholder="SMTP User / Email"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-left"
                  />
                  <input
                    type="password"
                    required
                    value={smtpPass}
                    onChange={(e) => setSmtpPass(e.target.value)}
                    placeholder="SMTP Password / API Key"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-left"
                  />
                  <input
                    type="text"
                    value={smtpFrom}
                    onChange={(e) => setSmtpFrom(e.target.value)}
                    placeholder="From (optional): Systro <no-reply@domain.com>"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-left"
                  />

                  {adminInlineError && (
                    <div role="alert" className="flex items-start gap-2 p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-bold">
                      <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                      <span>{adminInlineError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={smtpSaving}
                    className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-xl text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-4 h-4" />
                    <span>{smtpSaving ? (lang === 'ar' ? 'جاري الحفظ...' : 'Saving...') : (lang === 'ar' ? 'حفظ وتفعيل خادم البريد' : 'Save & Activate SMTP')}</span>
                  </button>
                </form>

                <div className="flex gap-2 pt-1 border-t border-slate-100">
                  <input
                    type="email"
                    value={smtpTestEmail}
                    onChange={(e) => setSmtpTestEmail(e.target.value)}
                    placeholder={lang === 'ar' ? 'بريد لاختبار الإرسال' : 'Test email'}
                    className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-left"
                  />
                  <button
                    type="button"
                    disabled={smtpTesting}
                    onClick={handleTestQuickSmtp}
                    className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-xl text-xs flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{smtpTesting ? '...' : (lang === 'ar' ? 'اختبار' : 'Test')}</span>
                  </button>
                </div>

                {smtpSavedOk && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowAdminSetupModal(false);
                      setShowGoogleFallbackModal(true);
                    }}
                    className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl text-xs cursor-pointer flex items-center justify-center gap-2"
                  >
                    <Mail className="w-4 h-4" />
                    <span>{lang === 'ar' ? 'العودة لتسجيل الدخول عبر Gmail وإرسال الرمز ✉️' : 'Return to Gmail Sign-In ✉️'}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Terms of Service & Privacy Modal */}
      {showTermsModal && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-[120] flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white border border-slate-200 rounded-3xl max-w-lg w-full p-6 sm:p-8 space-y-5 shadow-2xl text-slate-800 max-h-[85vh] flex flex-col relative">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div className="flex items-center gap-2">
                <Lock className="w-5 h-5 text-amber-600" />
                <h3 className="font-extrabold text-lg text-slate-900">
                  {lang === 'ar' ? 'شروط الخدمة وسياسة الخصوصية' : 'Terms of Service & Privacy Policy'}
                </h3>
              </div>
              <button
                onClick={() => setShowTermsModal(false)}
                className="p-1.5 hover:bg-slate-100 rounded-full transition-colors text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-4 pr-2 text-xs sm:text-sm text-slate-700 leading-relaxed font-sans text-right" dir="rtl">
              <p className="font-bold text-amber-700">
                أهلاً بك في شبكة Systro للخدمات الرقمية والإنقاذ السريع.
              </p>
              <p>
                1. <strong>الخصوصية وأمان البيانات:</strong> نحن نلتزم بحماية بياناتك الشخصية وعدم مشاركتها مع أي طرف ثالث خارج إطار تقديم الخدمة وتسهيل التواصل.
              </p>
              <p>
                2. <strong>التحقق الآمن:</strong> يتم التحقق من الحسابات عبر بريد جوجل (Gmail) أو رمز البريد الإلكتروني المباشر (iOS Mail) أو بوابة الهاتف المعتمدة لضمان بيئة آمنة وخالية من الحسابات الوهمية.
              </p>
              <p>
                3. <strong>الاستخدام العادل:</strong> يتعين على جميع المستخدمين والسائقين الالتزام بالمعايير الأخلاقية والمهنية أثناء طلب أو تقديم الخدمات.
              </p>
            </div>

            <div className="pt-3 border-t border-slate-200 flex justify-end">
              <button
                onClick={() => {
                  setAcceptedTerms(true);
                  setShowTermsModal(false);
                }}
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl text-xs sm:text-sm transition-all flex items-center justify-center gap-2 cursor-pointer shadow-md"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{lang === 'ar' ? 'موافقة وإغلاق' : 'Accept & Close'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
