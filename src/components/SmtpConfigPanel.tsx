import React, { useState, useEffect } from 'react';
import {
  Server,
  RefreshCw,
  Send,
  ShieldAlert,
  Info,
  Check,
  Save,
  AlertTriangle
} from 'lucide-react';
import { getAdminHeaders, safeParseJson } from '../utils/authFetch';

interface SmtpStatus {
  configured: boolean;
  host: string;
  port: string;
  user: string;
  from: string;
  hasPass: boolean;
}

interface SmtpConfigPanelProps {
  lang: 'ar' | 'en' | 'he';
  status: SmtpStatus | null;
  onRefresh: () => Promise<void>;
  triggerToast: (text: string, type: 'success' | 'warning' | 'info' | 'error') => void;
}

export default function SmtpConfigPanel({
  lang,
  status,
  onRefresh,
  triggerToast
}: SmtpConfigPanelProps) {
  const [host, setHost] = useState('');
  const [port, setPort] = useState('587');
  const [user, setUser] = useState('');
  const [pass, setPass] = useState('');
  const [fromAddr, setFromAddr] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const [testEmail, setTestEmail] = useState('');
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [activeGuide, setActiveGuide] = useState<'gmail' | 'brevo' | 'resend'>('brevo');

  useEffect(() => {
    if (status?.host && !host) setHost(status.host);
    if (status?.port && (!port || port === '587')) setPort(status.port);
  }, [status]);

  const applyProviderPreset = (provider: 'gmail' | 'brevo' | 'resend') => {
    setActiveGuide(provider);
    if (provider === 'gmail') {
      setHost('smtp.gmail.com');
      setPort('587');
    } else if (provider === 'brevo') {
      setHost('smtp-relay.brevo.com');
      setPort('587');
    } else if (provider === 'resend') {
      setHost('smtp.resend.com');
      setPort('465');
      if (!user) setUser('resend');
    }
  };

  const handleSaveConfig = async (e?: React.FormEvent): Promise<boolean> => {
    if (e) e.preventDefault();
    if (!host.trim() || !user.trim() || (!pass.trim() && !status?.hasPass)) {
      triggerToast(
        lang === 'ar'
          ? 'يرجى إدخال خادم SMTP واسم المستخدم وكلمة المرور / مفتاح API!'
          : lang === 'he'
          ? 'אנא הזן שרת SMTP, שם משתמש וסיסמה / מפתח API!'
          : 'Please enter SMTP Host, User, and Password / API Key!',
        'warning'
      );
      return false;
    }

    setIsSaving(true);
    try {
      const response = await fetch('/api/save-smtp-config', {
        method: 'POST',
        headers: getAdminHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          host: host.trim(),
          port: port.trim() || '587',
          user: user.trim(),
          pass: pass.trim(),
          from: fromAddr.trim()
        })
      });
      const parsed = await safeParseJson(response);
      const data = parsed.data;
      if (parsed.ok && data?.success) {
        setPass('');
        triggerToast(
          lang === 'ar'
            ? 'تم حفظ وتفعيل إعدادات خادم البريد (SMTP) بنجاح!'
            : lang === 'he'
            ? 'הגדרות שרת הדואר (SMTP) נשמרו והופעלו בהצלחה!'
            : 'SMTP server settings saved and activated!',
          'success'
        );
        await onRefresh();
        return true;
      } else {
        triggerToast(
          data?.error || (lang === 'ar' ? 'تعذر حفظ إعدادات SMTP!' : 'Failed to save SMTP settings!'),
          'error'
        );
        return false;
      }
    } catch {
      triggerToast(lang === 'ar' ? 'تعذر الاتصال بالخادم لحفظ الإعدادات!' : 'Server connection error!', 'error');
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const handleTestSmtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testEmail.trim() || !testEmail.includes('@')) {
      triggerToast(
        lang === 'ar'
          ? 'الرجاء إدخال بريد إلكتروني صحيح لإجراء الاختبار!'
          : lang === 'he'
          ? 'אנא הזן כתובת אימייל תקינה לבדיקה!'
          : 'Please enter a valid email address to run test!',
        'warning'
      );
      return;
    }

    if (host.trim() && user.trim() && pass.trim()) {
      const saved = await handleSaveConfig();
      if (!saved) return;
    }

    setIsTesting(true);
    setTestResult(null);

    try {
      const response = await fetch('/api/test-smtp', {
        method: 'POST',
        headers: getAdminHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ testEmail: testEmail.trim() })
      });

      const parsed = await safeParseJson(response);
      const data = parsed.data;
      if (parsed.ok && data?.success) {
        setTestResult({
          success: true,
          message:
            data.message ||
            (lang === 'ar'
              ? 'تم إرسال بريد الاختبار بنجاح! تفقد صندوق الوارد والبريد غير الهام (Spam).'
              : lang === 'he'
              ? 'אימייל הבדיקה נשלח בהצלחה! אנא בדוק את תיבת הדואר הנכנס או ספאם.'
              : 'Test email sent successfully! Please check your Inbox/Spam folder.')
        });
        triggerToast(
          lang === 'ar'
            ? 'نجح الاتصال بالخادم وتم إرسال بريد الاختبار!'
            : lang === 'he'
            ? 'החיבור לשרת הצליח ואימייל הבדיקה נשלח!'
            : 'SMTP connection succeeded! Test email delivered.',
          'success'
        );
      } else {
        setTestResult({
          success: false,
          message:
            data?.error ||
            (lang === 'ar'
              ? 'فشل الاتصال بخادم SMTP. يرجى مراجعة بيانات الاعتماد والمنافذ.'
              : lang === 'he'
              ? 'ההתחברות לשרת SMTP נכשלה. אנא בדוק את פרטי החיבור והפורטים.'
              : 'Failed to connect to SMTP server. Check configuration and ports.')
        });
        triggerToast(
          lang === 'ar'
            ? 'خطأ في المصادقة أو التوصيل بخادم SMTP!'
            : lang === 'he'
            ? 'שגיאת אימות או חיבור לשרת ה-SMTP!'
            : 'Authentication or connection error to SMTP!',
          'error'
        );
      }
    } catch {
      triggerToast(
        lang === 'ar' ? 'حدث خطأ غير متوقع!' : 'An unexpected error occurred!',
        'error'
      );
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <div id="smtp-config-control-panel" className="bg-white border border-slate-200 rounded-3xl p-6 space-y-6 shadow-sm">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-amber-500/10 text-amber-600 rounded-xl">
            <Server className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-black text-slate-900 uppercase tracking-wide">
              {lang === 'ar' ? 'إعدادات خادم البريد الحقيقي (SMTP) 📨' : lang === 'he' ? 'הגדרות שרת דואר (SMTP) 📨' : 'SMTP Mail Server & Live OTP Delivery 📨'}
            </h3>
            <p className="text-[11px] text-slate-500 font-bold">
              {lang === 'ar' ? 'تهيئة واختبار إرسال رموز التحقق (OTP) وتنبيهات الإنقاذ عبر البريد الإلكتروني.' : lang === 'he' ? 'הגדרה ובדיקה של שליחת קודי אימות (OTP) והתראות חילוץ באימייל.' : 'Configure and test real SMTP dispatch for login OTP codes and dispatch alerts.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          className="px-3 py-1.5 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-all flex items-center gap-2 cursor-pointer shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>{lang === 'ar' ? 'تحديث الحالة' : lang === 'he' ? 'רענן מצב' : 'Refresh Status'}</span>
        </button>
      </div>

      {/* Warning Notice when SMTP is not configured */}
      {!status?.configured && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-2xl flex items-start gap-3 text-right">
          <div className="p-2 bg-red-100 text-red-600 rounded-xl shrink-0 mt-0.5">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div className="space-y-1">
            <h4 className="text-xs font-black text-red-800">
              {lang === 'ar' ? 'خادم البريد (SMTP) غير مهيأ حالياً على هذا الخادم' : lang === 'he' ? 'שרת הדואר (SMTP) אינו מוגדר כרגע' : 'SMTP Mail Server Is Not Configured'}
            </h4>
            <p className="text-[11px] text-red-700 leading-relaxed font-bold">
              {lang === 'ar'
                ? 'لإرسال رموز التحقق عبر البريد (Gmail / Apple)، أدخل بيانات مزود البريد (مثل Brevo أو Resend أو كلمة مرور تطبيق Gmail) في النموذج أدناه واضغط حفظ لتفعيله فوراً. وللتثبيت الدائم بعد إعادة النشر أضف نفس المتغيرات في إعدادات الخادم (Secrets).'
                : lang === 'he'
                ? 'כדי לשלוח קודי אימות באימייל, הזן את פרטי שרת ה-SMTP למטה ולחץ על שמירה.'
                : 'To send real email OTP verification codes, enter your SMTP provider credentials below and click Save to activate immediately. Add the same keys to server Secrets for persistence across restarts.'}
            </p>
          </div>
        </div>
      )}

      {/* Status + Live Save Form */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="md:col-span-1 p-4 rounded-2xl border flex flex-col justify-between space-y-3 bg-slate-50 border-slate-200/80">
          <div className="space-y-2">
            <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block">
              {lang === 'ar' ? 'حالة التوصيل الفعلي:' : lang === 'he' ? 'מצב חיבור:' : 'Connection Status:'}
            </span>
            {status?.configured ? (
              <div className="flex items-center gap-2">
                <div className="w-2.5 h-2.5 bg-emerald-500 rounded-full animate-pulse"></div>
                <span className="text-xs font-black text-emerald-700 uppercase">
                  {lang === 'ar' ? 'متصل ومفعّل حقيقي' : lang === 'he' ? 'מחובר ופעיל' : 'Live SMTP Active'}
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <div className="w-2.5 h-2.5 bg-red-500 rounded-full"></div>
                <span className="text-xs font-black text-red-700 uppercase">
                  {lang === 'ar' ? 'غير مهيأ (بحاجة لإعداد)' : lang === 'he' ? 'לא מוגדר' : 'Not Configured'}
                </span>
              </div>
            )}

            <div className="pt-2 space-y-1.5 text-[11px]">
              <div className="flex items-center justify-between bg-white px-2.5 py-1.5 rounded-lg border border-slate-200">
                <span className="font-mono font-bold text-slate-700 truncate max-w-[130px]">{status?.host || '—'}</span>
                <span className="text-[10px] font-black text-slate-400">Host</span>
              </div>
              <div className="flex items-center justify-between bg-white px-2.5 py-1.5 rounded-lg border border-slate-200">
                <span className="font-mono font-bold text-slate-700">{status?.port || '587'}</span>
                <span className="text-[10px] font-black text-slate-400">Port</span>
              </div>
              <div className="flex items-center justify-between bg-white px-2.5 py-1.5 rounded-lg border border-slate-200">
                <span className="font-mono font-bold text-slate-700 truncate max-w-[130px]">{status?.user || '—'}</span>
                <span className="text-[10px] font-black text-slate-400">User</span>
              </div>
              <div className="flex items-center justify-between bg-white px-2.5 py-1.5 rounded-lg border border-slate-200">
                {status?.hasPass ? (
                  <span className="flex items-center gap-1 text-emerald-700 font-black text-[10px]">
                    <Check className="w-3 h-3" />
                    {lang === 'ar' ? 'محفوظة' : 'Saved'}
                  </span>
                ) : (
                  <span className="text-red-600 font-bold text-[10px]">{lang === 'ar' ? 'غير محددة' : 'Missing'}</span>
                )}
                <span className="text-[10px] font-black text-slate-400">Pass</span>
              </div>
            </div>
          </div>
        </div>

        {/* Editable SMTP Credentials Form */}
        <div className="md:col-span-2 p-4 rounded-2xl border border-slate-200/80 bg-slate-50/60 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] font-black text-slate-500 uppercase tracking-wider">
              {lang === 'ar' ? 'تحديث بيانات خادم البريد (تفعيل فوري):' : lang === 'he' ? 'הגדרת שרת SMTP (הפעלה מיידית):' : 'Configure SMTP Credentials (Live Activation):'}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyProviderPreset('brevo')}
                className="px-2.5 py-1 text-[10px] font-black rounded-lg bg-white border border-slate-200 hover:border-amber-400 text-slate-700 cursor-pointer"
              >
                Brevo
              </button>
              <button
                type="button"
                onClick={() => applyProviderPreset('resend')}
                className="px-2.5 py-1 text-[10px] font-black rounded-lg bg-white border border-slate-200 hover:border-amber-400 text-slate-700 cursor-pointer"
              >
                Resend
              </button>
              <button
                type="button"
                onClick={() => applyProviderPreset('gmail')}
                className="px-2.5 py-1 text-[10px] font-black rounded-lg bg-white border border-slate-200 hover:border-amber-400 text-slate-700 cursor-pointer"
              >
                Gmail
              </button>
            </div>
          </div>

          <form onSubmit={handleSaveConfig} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-extrabold text-slate-600 mb-1">
                  {lang === 'ar' ? 'SMTP Host (عنوان الخادم):' : 'SMTP Host:'}
                </label>
                <input
                  type="text"
                  required
                  value={host}
                  onChange={(e) => setHost(e.target.value)}
                  placeholder="smtp-relay.brevo.com"
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono text-slate-900 focus:outline-none focus:border-amber-500 text-left"
                />
              </div>
              <div>
                <label className="block text-[10px] font-extrabold text-slate-600 mb-1">
                  {lang === 'ar' ? 'Port (المنفذ):' : 'Port:'}
                </label>
                <input
                  type="text"
                  required
                  value={port}
                  onChange={(e) => setPort(e.target.value)}
                  placeholder="587"
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono text-slate-900 focus:outline-none focus:border-amber-500 text-left"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] font-extrabold text-slate-600 mb-1">
                  {lang === 'ar' ? 'SMTP User (اسم المستخدم / البريد):' : 'SMTP User:'}
                </label>
                <input
                  type="text"
                  required
                  value={user}
                  onChange={(e) => setUser(e.target.value)}
                  placeholder="your-account@example.com"
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono text-slate-900 focus:outline-none focus:border-amber-500 text-left"
                />
              </div>
              <div>
                <label className="block text-[10px] font-extrabold text-slate-600 mb-1">
                  {lang === 'ar' ? 'SMTP Password / App Key:' : 'SMTP Password / Key:'}
                </label>
                <input
                  type="password"
                  value={pass}
                  onChange={(e) => setPass(e.target.value)}
                  placeholder={status?.hasPass ? '••••••••••••' : 'App Password / SMTP Key'}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono text-slate-900 focus:outline-none focus:border-amber-500 text-left"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-extrabold text-slate-600 mb-1">
                {lang === 'ar' ? 'SMTP From (بريد المرسل - اختياري):' : 'Sender From Address (Optional):'}
              </label>
              <input
                type="text"
                value={fromAddr}
                onChange={(e) => setFromAddr(e.target.value)}
                placeholder="Systro Rescue Network <no-reply@yourdomain.com>"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono text-slate-900 focus:outline-none focus:border-amber-500 text-left"
              />
            </div>

            <button
              type="submit"
              disabled={isSaving}
              className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-xl text-xs transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shadow-sm"
            >
              <Save className="w-4 h-4 shrink-0" />
              <span>
                {isSaving
                  ? (lang === 'ar' ? 'جاري الحفظ...' : 'Saving...')
                  : (lang === 'ar' ? 'حفظ وتفعيل خادم البريد (SMTP)' : 'Save & Activate SMTP Server')}
              </span>
            </button>
          </form>
        </div>
      </div>

      {/* SMTP Interactive Tester */}
      <div className="p-5 bg-amber-50/40 border border-amber-200/60 rounded-2xl space-y-4">
        <div className="flex items-center gap-2">
          <Send className="w-4 h-4 text-amber-500" />
          <h4 className="text-xs font-black text-amber-950 uppercase tracking-wide">
            {lang === 'ar' ? 'مختبر الاتصال الفوري وإرسال رسالة اختبار' : lang === 'he' ? 'בדיקת חיבור מיידית ושליחת אימייל ניסיון' : 'Instant Connection Tester & Dispatch Tool'}
          </h4>
        </div>

        <form onSubmit={handleTestSmtp} className="flex flex-col sm:flex-row gap-3">
          <input
            type="email"
            required
            value={testEmail}
            onChange={(e) => setTestEmail(e.target.value)}
            placeholder={lang === 'ar' ? 'مثال: check-me@gmail.com' : lang === 'he' ? 'לדוגמה: test@gmail.com' : 'e.g. your-email@gmail.com'}
            className="flex-1 px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs outline-none focus:border-amber-500 font-bold"
          />
          <button
            type="submit"
            disabled={isTesting}
            className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 disabled:bg-slate-200 disabled:text-slate-500 text-slate-950 font-black text-xs rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm shrink-0"
          >
            {isTesting ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>{lang === 'ar' ? 'جاري الفحص والإرسال...' : lang === 'he' ? 'בודק ושולח...' : 'Testing...'}</span>
              </>
            ) : (
              <span>{lang === 'ar' ? 'إرسال رسالة تجريبية 🚀' : lang === 'he' ? 'שלח אימייל בדיקה 🚀' : 'Send Test Email 🚀'}</span>
            )}
          </button>
        </form>

        {testResult && (
          <div
            className={`p-4 rounded-xl text-xs space-y-1 text-right ${
              testResult.success
                ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                : 'bg-red-50 border border-red-200 text-red-800'
            }`}
          >
            <p className="font-extrabold flex items-center gap-1.5 justify-end">
              <span>
                {testResult.success
                  ? (lang === 'ar' ? 'نجاح الاختبار بنجاح 🎉' : lang === 'he' ? 'הבדיקה הצליחה בהצלחה 🎉' : 'Test Succeeded! 🎉')
                  : (lang === 'ar' ? 'فشل فحص الاتصال ❌' : lang === 'he' ? 'בדיקת החיבור נכשלה ❌' : 'Test Failed ❌')}
              </span>
            </p>
            <p className="text-[11px] leading-relaxed font-semibold">{testResult.message}</p>
          </div>
        )}
      </div>

      {/* Comprehensive SMTP Configuration Setup Guide */}
      <div className="p-5 bg-slate-50 border border-slate-200/60 rounded-2xl space-y-4">
        <div className="flex items-center gap-2">
          <Info className="w-4 h-4 text-slate-500" />
          <h4 className="text-xs font-black text-slate-800 uppercase tracking-wide">
            {lang === 'ar' ? 'دليل ربط مزودي البريد الموصى بهم' : lang === 'he' ? 'מדריך חיבור ספקי SMTP מומלצים' : 'Recommended SMTP Provider Setup Guide'}
          </h4>
        </div>

        <div className="flex border-b border-slate-200/60">
          {(['brevo', 'resend', 'gmail'] as const).map((guide) => (
            <button
              key={guide}
              type="button"
              onClick={() => setActiveGuide(guide)}
              className={`px-4 py-2 text-[10px] font-black uppercase transition-all border-b-2 cursor-pointer ${
                activeGuide === guide
                  ? 'border-amber-500 text-amber-600 font-extrabold'
                  : 'border-transparent text-slate-400 hover:text-slate-600'
              }`}
            >
              {guide === 'brevo' ? 'Brevo (300/day Free)' : guide === 'resend' ? 'Resend.com' : 'Google Gmail'}
            </button>
          ))}
        </div>

        <div className="space-y-3 text-right">
          {activeGuide === 'brevo' && (
            <div className="space-y-2 text-xs text-slate-600 leading-relaxed font-bold">
              <p className="text-slate-800 font-black text-[11px]">
                {lang === 'ar' ? '1. إعدادات خادم Brevo (الأفضل لتفادي قيود Gmail اليومية):' : '1. Brevo Relay SMTP (Recommended to avoid Gmail daily caps):'}
              </p>
              <div className="bg-slate-100 border border-slate-200 text-slate-800 p-3.5 rounded-xl font-mono text-[10px] space-y-1 text-left select-all overflow-x-auto">
                <div>SMTP_HOST="smtp-relay.brevo.com"</div>
                <div>SMTP_PORT="587"</div>
                <div>SMTP_USER="your-brevo-login-email"</div>
                <div>SMTP_PASS="your-brevo-smtp-key"</div>
              </div>
            </div>
          )}

          {activeGuide === 'resend' && (
            <div className="space-y-2 text-xs text-slate-600 leading-relaxed font-bold">
              <p className="text-slate-800 font-black text-[11px]">
                {lang === 'ar' ? '2. إعدادات خادم Resend.com:' : '2. Resend.com SMTP:'}
              </p>
              <div className="bg-slate-100 border border-slate-200 text-slate-800 p-3.5 rounded-xl font-mono text-[10px] space-y-1 text-left select-all overflow-x-auto">
                <div>SMTP_HOST="smtp.resend.com"</div>
                <div>SMTP_PORT="465"</div>
                <div>SMTP_USER="resend"</div>
                <div>SMTP_PASS="re_your_api_key"</div>
              </div>
            </div>
          )}

          {activeGuide === 'gmail' && (
            <div className="space-y-2 text-xs text-slate-600 leading-relaxed font-bold">
              <p className="text-slate-800 font-black text-[11px]">
                {lang === 'ar' ? '3. إعدادات Gmail عبر كلمة مرور التطبيقات (App Password):' : '3. Google Gmail App Password:'}
              </p>
              <div className="bg-slate-100 border border-slate-200 text-slate-800 p-3.5 rounded-xl font-mono text-[10px] space-y-1 text-left select-all overflow-x-auto">
                <div>SMTP_HOST="smtp.gmail.com"</div>
                <div>SMTP_PORT="587"</div>
                <div>SMTP_USER="your-email@gmail.com"</div>
                <div>SMTP_PASS="16-char-app-password"</div>
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-slate-200/60 text-[10px] text-slate-500 font-bold flex items-center justify-end gap-1">
            <span>{lang === 'ar' ? 'للتثبيت الدائم عبر النشر، أضف المتغيرات أيضاً في Secrets / Cloud Run.' : 'For permanent persistence across redeploys, add these variables in Secrets / Cloud Run.'}</span>
            <ShieldAlert className="w-3.5 h-3.5 text-slate-400" />
          </div>
        </div>
      </div>
    </div>
  );
}
