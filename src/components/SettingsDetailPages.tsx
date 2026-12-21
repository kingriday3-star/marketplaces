import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft, ShieldCheck, Globe, ChevronRight, Lock, Mail, Phone, KeyRound,
  MapPin, Bell, Camera, Ban, CheckCircle2, Trash2, Eye, EyeOff
} from 'lucide-react';
import { User } from '../types';
import { getSavedLanguage, saveLanguage, LANGUAGE_CHANGE_EVENT } from '../utils/i18n';
import { changePasswordOnServer, deleteAccountOnServer, getAuthToken } from '../utils/auth';

export type SettingsDetailKind = 'account_security' | 'privacy_page' | 'permissions_page';

interface Props {
  kind: SettingsDetailKind;
  currentUser: User | null;
  onBack: () => void;
  onOpenLogin: () => void;
  onAccountDeleted?: () => void;
  onOpenSafetyCenter?: () => void;
}

function authHeaders(): Record<string, string> {
  const t = getAuthToken();
  return { 'Content-Type': 'application/json', ...(t ? { Authorization: `Bearer ${t}` } : {}) };
}
async function api(path: string, body?: unknown) {
  const res = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: authHeaders(), credentials: 'same-origin',
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed');
  return data;
}
const maskEmail = (e: string) => (e.includes('@') ? `${e.slice(0, 2)}***@${e.split('@')[1]}` : e);
const maskPhone = (p: string) => (p.length >= 7 ? `${p.slice(0, 3)}****${p.slice(-3)}` : p);

export const SettingsDetailPages: React.FC<Props> = ({ kind, currentUser, onBack, onOpenLogin, onAccountDeleted, onOpenSafetyCenter }) => {
  const [lang, setLang] = useState<string>(() => {
    try { return getSavedLanguage().split('-')[0]; } catch { return 'en'; }
  });
  useEffect(() => {
    const onLang = (e: Event) => setLang(((e as CustomEvent<string>).detail || 'en').split('-')[0]);
    window.addEventListener(LANGUAGE_CHANGE_EVENT, onLang);
    return () => window.removeEventListener(LANGUAGE_CHANGE_EVENT, onLang);
  }, []);
  const bn = lang === 'bn';
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // account security state
  const [sec, setSec] = useState<any>(null);
  const [editField, setEditField] = useState<'email' | 'phone' | 'password' | null>(null);
  const [editValue, setEditValue] = useState('');
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [totpSetup, setTotpSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [disableMode, setDisableMode] = useState(false);
  const [deleteMode, setDeleteMode] = useState(false);

  // privacy state
  const [personalised, setPersonalised] = useState(true);
  const [privType, setPrivType] = useState('access');
  const [privDetails, setPrivDetails] = useState('');

  // permissions state
  const [perm, setPerm] = useState<Record<string, string>>({});

  const loadSec = () => {
    if (!currentUser) return;
    api('/api/account/security').then((d) => { setSec(d); setPersonalised(d.personalisedRecommendations !== false); }).catch(() => {});
  };
  useEffect(loadSec, [currentUser?.id]);

  useEffect(() => {
    if (kind !== 'permissions_page') return;
    const read = async () => {
      const out: Record<string, string> = {};
      try {
        if ((navigator as any).permissions?.query) {
          for (const name of ['geolocation', 'notifications', 'camera']) {
            try { out[name] = (await (navigator as any).permissions.query({ name })).state; } catch { out[name] = 'unknown'; }
          }
        }
      } catch { /* ignore */ }
      if ('Notification' in window) out.notifications = Notification.permission === 'granted' ? 'granted' : Notification.permission === 'denied' ? 'denied' : 'prompt';
      setPerm(out);
    };
    read();
  }, [kind]);

  const toggleLang = () => {
    const next = bn ? 'en' : 'bn';
    setLang(next);
    try { saveLanguage(next); } catch { /* ignore */ }
  };
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError(''); setNotice('');
    try { await fn(); } catch (e: any) { setError(e?.message || 'Failed'); } finally { setBusy(false); }
  };

  const titles: Record<SettingsDetailKind, [string, string]> = {
    account_security: ['Account security', 'অ্যাকাউন্ট সিকিউরিটি'],
    privacy_page: ['Privacy', 'প্রাইভেসি'],
    permissions_page: ['Permissions', 'পারমিশন']
  };
  const inputCls = 'w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm outline-none focus:border-emerald-600';
  const rowCls = 'w-full px-4 py-4 flex items-center gap-3 text-left bg-white dark:bg-slate-900 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800';

  const guestPrompt = (
    <div className="px-4 pt-10 text-center space-y-4">
      <Lock className="w-12 h-12 mx-auto text-slate-400" />
      <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
        {bn ? 'এই অংশ দেখতে আগে লগইন বা সাইন আপ করুন।' : 'Please log in or sign up first to see this section.'}
      </p>
      <button type="button" onClick={onOpenLogin} className="px-8 py-3.5 rounded-full bg-[#fb7701] text-white text-sm font-black cursor-pointer active:scale-[0.98]">
        {bn ? 'লগইন / সাইন আপ' : 'Log in / Sign up'}
      </button>
    </div>
  );

  return (
    <div className="mp-modal-root fixed inset-0 z-[100001] bg-[#f4f4f4] dark:bg-slate-950 flex flex-col overflow-hidden text-slate-900 dark:text-slate-100">
      <div className="sticky top-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 z-10">
        <div className="max-w-3xl mx-auto px-4 h-14 flex items-center gap-2">
          <button type="button" aria-label="Back" onClick={onBack}
            className="min-w-[44px] min-h-[44px] -ml-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer">
            <ArrowLeft className="w-6 h-6 stroke-[2.2] rtl:rotate-180" />
          </button>
          <h1 className="text-lg font-black">{bn ? titles[kind][1] : titles[kind][0]}</h1>
          <button type="button" onClick={toggleLang}
            className="ms-auto flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-black cursor-pointer">
            <Globe className="w-4 h-4" />{bn ? 'English' : 'বাংলা'}
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto max-w-3xl w-full mx-auto pb-12">
        {(notice || error) && (
          <div className={`mx-4 mt-4 rounded-2xl px-4 py-3 text-sm font-bold border ${error ? 'bg-red-50 dark:bg-red-950 border-red-200 text-red-700 dark:text-red-300' : 'bg-emerald-50 dark:bg-emerald-950 border-emerald-200 text-emerald-700 dark:text-emerald-300'}`}>
            {error || notice}
          </div>
        )}

        {kind === 'account_security' && (!currentUser ? guestPrompt : (
          <>
            <div className="px-4 pt-5 pb-2">
              <h2 className="text-base font-black text-emerald-600 flex items-center gap-2">
                <ShieldCheck className="w-5 h-5" />{bn ? 'আপনার অ্যাকাউন্ট সুরক্ষিত' : 'Your account is protected'}
              </h2>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                {bn ? 'Market places আপনার ব্যক্তিগত তথ্য সুরক্ষিত রাখে এবং গোপনীয়তা বজায় রাখে।' : 'Market places protects your personal information and keeps it private, safe and secure.'}
              </p>
            </div>

            <div className="mt-3 bg-white dark:bg-slate-900 border-y border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              <button type="button" className={rowCls} onClick={() => { setEditField(editField === 'phone' ? null : 'phone'); setEditValue(''); setCurPw(''); }}>
                <Phone className="w-5 h-5 text-emerald-600 shrink-0" />
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-black">{bn ? 'মোবাইল নম্বর' : 'Mobile phone number'}</span>
                  <span className="block text-xs text-slate-500">{sec?.phone ? maskPhone(sec.phone) : bn ? 'যোগ করা হয়নি' : 'Not added'}</span>
                </span>
                <span className="text-xs font-black text-sky-700 dark:text-sky-400">{bn ? 'বদলান' : 'Edit'}</span>
                <ChevronRight className="w-4 h-4 text-slate-400 rtl:rotate-180" />
              </button>
              {editField === 'phone' && (
                <div className="px-4 py-4 space-y-2.5 bg-slate-50 dark:bg-slate-800/50">
                  <input className={inputCls} inputMode="tel" placeholder="01XXXXXXXXX" value={editValue} onChange={(e) => setEditValue(e.target.value)} />
                  <input className={inputCls} type="password" placeholder={bn ? 'বর্তমান পাসওয়ার্ড' : 'Current password'} value={curPw} onChange={(e) => setCurPw(e.target.value)} />
                  <button type="button" disabled={busy || !editValue || !curPw} className="w-full py-3 rounded-full bg-emerald-600 disabled:opacity-50 text-white text-sm font-black cursor-pointer"
                    onClick={() => run(async () => { await api('/api/account/contact', { field: 'phone', value: editValue, currentPassword: curPw }); setEditField(null); loadSec(); setNotice(bn ? '✅ মোবাইল নম্বর বদলানো হয়েছে' : '✅ Mobile number updated'); })}>
                    {bn ? 'সংরক্ষণ করুন' : 'Save'}
                  </button>
                </div>
              )}

              <button type="button" className={rowCls} onClick={() => { setEditField(editField === 'email' ? null : 'email'); setEditValue(''); setCurPw(''); }}>
                <Mail className="w-5 h-5 text-emerald-600 shrink-0" />
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-black">{bn ? 'ইমেইল' : 'Email'}</span>
                  <span className="block text-xs text-slate-500">{sec?.email ? maskEmail(sec.email) : bn ? 'যোগ করা হয়নি' : 'Not added'}</span>
                </span>
                <span className="text-xs font-black text-sky-700 dark:text-sky-400">{bn ? 'বদলান' : 'Edit'}</span>
                <ChevronRight className="w-4 h-4 text-slate-400 rtl:rotate-180" />
              </button>
              {editField === 'email' && (
                <div className="px-4 py-4 space-y-2.5 bg-slate-50 dark:bg-slate-800/50">
                  <input className={inputCls} type="email" placeholder="you@gmail.com" value={editValue} onChange={(e) => setEditValue(e.target.value)} />
                  <input className={inputCls} type="password" placeholder={bn ? 'বর্তমান পাসওয়ার্ড' : 'Current password'} value={curPw} onChange={(e) => setCurPw(e.target.value)} />
                  <button type="button" disabled={busy || !editValue || !curPw} className="w-full py-3 rounded-full bg-emerald-600 disabled:opacity-50 text-white text-sm font-black cursor-pointer"
                    onClick={() => run(async () => { await api('/api/account/contact', { field: 'email', value: editValue, currentPassword: curPw }); setEditField(null); loadSec(); setNotice(bn ? '✅ ইমেইল বদলানো হয়েছে' : '✅ Email updated'); })}>
                    {bn ? 'সংরক্ষণ করুন' : 'Save'}
                  </button>
                </div>
              )}

              <button type="button" className={rowCls} onClick={() => { setEditField(editField === 'password' ? null : 'password'); setCurPw(''); setNewPw(''); }}>
                <KeyRound className="w-5 h-5 text-emerald-600 shrink-0" />
                <span className="flex-1">
                  <span className="block text-sm font-black">{bn ? 'পাসওয়ার্ড' : 'Password'}</span>
                  <span className="block text-xs text-slate-500">••••••••</span>
                </span>
                <span className="text-xs font-black text-sky-700 dark:text-sky-400">{bn ? 'বদলান' : 'Change'}</span>
                <ChevronRight className="w-4 h-4 text-slate-400 rtl:rotate-180" />
              </button>
              {editField === 'password' && (
                <div className="px-4 py-4 space-y-2.5 bg-slate-50 dark:bg-slate-800/50">
                  <input className={inputCls} type="password" placeholder={bn ? 'বর্তমান পাসওয়ার্ড' : 'Current password'} value={curPw} onChange={(e) => setCurPw(e.target.value)} />
                  <div className="relative">
                    <input className={inputCls} type={showPw ? 'text' : 'password'} placeholder={bn ? 'নতুন পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)' : 'New password (at least 8 characters)'} value={newPw} onChange={(e) => setNewPw(e.target.value)} />
                    <button type="button" aria-label="Show password" onClick={() => setShowPw(!showPw)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 cursor-pointer">
                      {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <button type="button" disabled={busy || !curPw || newPw.length < 8} className="w-full py-3 rounded-full bg-emerald-600 disabled:opacity-50 text-white text-sm font-black cursor-pointer"
                    onClick={() => run(async () => {
                      const r = await changePasswordOnServer(curPw, newPw);
                      if (!r.ok) throw new Error(r.error || 'Failed');
                      setEditField(null); setNotice(bn ? '✅ পাসওয়ার্ড বদলানো হয়েছে' : '✅ Password changed');
                    })}>
                    {bn ? 'পাসওয়ার্ড বদলান' : 'Change password'}
                  </button>
                </div>
              )}

              <div className="px-4 py-4 flex items-center gap-3 bg-white dark:bg-slate-900">
                <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
                <span className="flex-1">
                  <span className="block text-sm font-black">{bn ? 'টু-ফ্যাক্টর অথেনটিকেশন (2FA)' : 'Two-factor authentication'}</span>
                  <span className="block text-xs text-slate-500">
                    {sec?.totpEnabled ? (bn ? 'চালু আছে — login-এ authenticator code লাগবে' : 'On — login needs an authenticator code') : (bn ? 'বন্ধ আছে' : 'Off')}
                  </span>
                </span>
                {!sec?.totpEnabled && !totpSetup && (
                  <button type="button" className="px-4 py-2 rounded-full bg-emerald-600 text-white text-xs font-black cursor-pointer"
                    onClick={() => { setEditField(null); setDisableMode(false); setCurPw(''); setTotpSetup({ secret: '', qr: '' }); }}>
                    {bn ? 'চালু করুন' : 'Turn on'}
                  </button>
                )}
                {sec?.totpEnabled && (
                  <button type="button" className="px-4 py-2 rounded-full border-2 border-red-500 text-red-600 text-xs font-black cursor-pointer"
                    onClick={() => { setDisableMode(!disableMode); setCurPw(''); setTotpCode(''); }}>
                    {bn ? 'বন্ধ করুন' : 'Turn off'}
                  </button>
                )}
              </div>

              {totpSetup && !sec?.totpEnabled && (
                <div className="px-4 py-4 space-y-3 bg-slate-50 dark:bg-slate-800/50">
                  {!totpSetup.secret ? (
                    <>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {bn ? 'Authenticator app (Google Authenticator ইত্যাদি) দিয়ে QR scan করে code বসাতে হবে। আগে বর্তমান পাসওয়ার্ড দিন।'
                            : 'You will scan a QR code with an authenticator app (e.g. Google Authenticator) and enter its code. First enter your current password.'}
                      </p>
                      <input className={inputCls} type="password" placeholder={bn ? 'বর্তমান পাসওয়ার্ড' : 'Current password'} value={curPw} onChange={(e) => setCurPw(e.target.value)} />
                      <button type="button" disabled={busy || !curPw} className="w-full py-3 rounded-full bg-emerald-600 disabled:opacity-50 text-white text-sm font-black cursor-pointer"
                        onClick={() => run(async () => {
                          const d = await api('/api/account/2fa/setup', { currentPassword: curPw });
                          const qr = await QRCode.toDataURL(d.otpauthUrl, { width: 220, margin: 1 });
                          setTotpSetup({ secret: d.secret, qr });
                        })}>
                        {bn ? 'QR code দেখান' : 'Show QR code'}
                      </button>
                    </>
                  ) : (
                    <>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {bn ? 'Authenticator app দিয়ে QR scan করুন, তারপর app-এর 6-digit code বসান। Scan না হলে এই key হাতে বসান:' : 'Scan the QR with your authenticator app, then enter its 6-digit code. If scanning fails, enter this key manually:'}
                      </p>
                      <img src={totpSetup.qr} alt="2FA QR code" className="mx-auto w-[200px] h-[200px] rounded-2xl border border-slate-200 bg-white p-2" />
                      <p className="text-center text-xs font-black tracking-widest break-all">{totpSetup.secret}</p>
                      <input className={inputCls} inputMode="numeric" placeholder="123456" value={totpCode} onChange={(e) => setTotpCode(e.target.value)} />
                      <button type="button" disabled={busy || totpCode.trim().length < 6} className="w-full py-3 rounded-full bg-emerald-600 disabled:opacity-50 text-white text-sm font-black cursor-pointer"
                        onClick={() => run(async () => {
                          const d = await api('/api/account/2fa/enable', { code: totpCode.trim() });
                          setRecoveryCodes(d.recoveryCodes || []);
                          setTotpSetup(null); setTotpCode(''); loadSec();
                          setNotice(bn ? '✅ 2FA চালু হয়েছে' : '✅ 2FA is on');
                        })}>
                        {bn ? 'Code দিয়ে চালু করুন' : 'Verify code & turn on'}
                      </button>
                    </>
                  )}
                </div>
              )}

              {recoveryCodes.length > 0 && (
                <div className="px-4 py-4 bg-amber-50 dark:bg-amber-950 border-y border-amber-200 dark:border-amber-800 space-y-2">
                  <p className="text-sm font-black text-amber-800 dark:text-amber-200">{bn ? 'Recovery code — এখনই লিখে রাখুন, আর দেখানো হবে না' : 'Recovery codes — write them down now, they will not be shown again'}</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {recoveryCodes.map((c) => <span key={c} className="text-center text-xs font-black tracking-widest bg-white dark:bg-slate-900 rounded-lg py-2 border border-amber-200">{c}</span>)}
                  </div>
                  <p className="text-xs text-amber-700 dark:text-amber-300">{bn ? 'Authenticator হারালে প্রতিটা code একবার করে login-এ ব্যবহার করা যাবে।' : 'If you lose your authenticator, each code can be used once at login.'}</p>
                </div>
              )}

              {disableMode && sec?.totpEnabled && (
                <div className="px-4 py-4 space-y-2.5 bg-slate-50 dark:bg-slate-800/50">
                  <input className={inputCls} type="password" placeholder={bn ? 'বর্তমান পাসওয়ার্ড' : 'Current password'} value={curPw} onChange={(e) => setCurPw(e.target.value)} />
                  <input className={inputCls} inputMode="numeric" placeholder={bn ? 'Authenticator code বা recovery code' : 'Authenticator code or recovery code'} value={totpCode} onChange={(e) => setTotpCode(e.target.value)} />
                  <button type="button" disabled={busy || !curPw || !totpCode} className="w-full py-3 rounded-full bg-red-600 disabled:opacity-50 text-white text-sm font-black cursor-pointer"
                    onClick={() => run(async () => {
                      await api('/api/account/2fa/disable', { currentPassword: curPw, code: totpCode.trim() });
                      setDisableMode(false); setTotpCode(''); loadSec();
                      setNotice(bn ? '2FA বন্ধ করা হয়েছে' : '2FA turned off');
                    })}>
                    {bn ? '2FA বন্ধ করুন' : 'Turn off 2FA'}
                  </button>
                </div>
              )}

              <div className="px-4 py-4 bg-white dark:bg-slate-900">
                <span className="block text-sm font-black">{bn ? 'অন্য অ্যাকাউন্ট (Google / Facebook)' : 'Third-party accounts (Google / Facebook)'}</span>
                <span className="block text-xs text-slate-500 mt-0.5">{bn ? 'শীঘ্রই আসছে — এখনো Google/Facebook দিয়ে login চালু হয়নি।' : 'Coming soon — Google/Facebook sign-in is not available yet.'}</span>
              </div>
            </div>

            <section className="mt-2.5 bg-white dark:bg-slate-900 border-y border-slate-200 dark:border-slate-800">
              <h3 className="px-4 pt-4 text-sm font-black">{bn ? 'Sign-in activity' : 'Sign in activity'}</h3>
              {(sec?.loginActivity || []).length === 0 ? (
                <p className="px-4 py-3 text-xs text-slate-500">{bn ? 'এখনো কোনো sign-in record নেই। পরের login থেকে এখানে দেখা যাবে।' : 'No sign-in records yet. They will appear here from your next login.'}</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {sec.loginActivity.map((a: any) => (
                    <div key={a.id} className="px-4 py-3 flex items-center gap-3">
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${a.success ? 'bg-emerald-500' : 'bg-red-500'}`} />
                      <span className="flex-1 min-w-0">
                        <span className="block text-xs font-black">{a.success ? (bn ? 'সফল sign-in' : 'Successful sign-in') : (bn ? 'ব্যর্থ চেষ্টা' : 'Failed attempt')} · {a.device}</span>
                        <span className="block text-[11px] text-slate-500">{new Date(a.createdAt).toLocaleString(bn ? 'bn-BD' : 'en-GB', { timeZone: 'Asia/Dhaka' })}</span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="mt-2.5 bg-white dark:bg-slate-900 border-y border-slate-200 dark:border-slate-800">
              <button type="button" className={rowCls} onClick={() => { setDeleteMode(!deleteMode); setCurPw(''); }}>
                <Trash2 className="w-5 h-5 text-red-600 shrink-0" />
                <span className="flex-1 text-sm font-black text-red-600">{bn ? 'আপনার Market places অ্যাকাউন্ট মুছুন' : 'Delete your Market places account'}</span>
                <ChevronRight className="w-4 h-4 text-slate-400 rtl:rotate-180" />
              </button>
              {deleteMode && (
                <div className="px-4 py-4 space-y-2.5 bg-red-50 dark:bg-red-950/30">
                  <p className="text-xs leading-relaxed text-red-700 dark:text-red-300">
                    {bn ? 'সতর্কতা: অ্যাকাউন্ট স্থায়ীভাবে মুছে যাবে, আর login করা যাবে না। আইনি প্রয়োজনে আগের অর্ডারের record দোকানের কাছে থাকতে পারে। নিশ্চিত করতে পাসওয়ার্ড দিন।'
                        : 'Warning: your account will be permanently deleted and you will not be able to log in. Past order records may be kept by the shop for legal purposes. Enter your password to confirm.'}
                  </p>
                  <input className={inputCls} type="password" placeholder={bn ? 'আপনার পাসওয়ার্ড' : 'Your password'} value={curPw} onChange={(e) => setCurPw(e.target.value)} />
                  <button type="button" disabled={busy || !curPw} className="w-full py-3 rounded-full bg-red-600 disabled:opacity-50 text-white text-sm font-black cursor-pointer"
                    onClick={() => run(async () => {
                      const r = await deleteAccountOnServer(currentUser.identifier, curPw);
                      if (!r.ok) throw new Error(r.error || 'Failed');
                      onAccountDeleted?.();
                      onBack();
                    })}>
                    {bn ? 'স্থায়ীভাবে মুছুন' : 'Delete forever'}
                  </button>
                </div>
              )}
            </section>
          </>
        ))}

        {kind === 'privacy_page' && (
          <>
            <section className="mt-2.5 bg-white dark:bg-slate-900 border-y border-slate-200 dark:border-slate-800 px-4 py-4 space-y-2">
              <h2 className="text-sm font-black">{bn ? 'দরকারি cookies ও প্রযুক্তি' : 'Required cookies & technologies'}</h2>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {bn ? 'Login session আর দোকানের মূল কাজের জন্য দরকারি cookie সবসময় চালু থাকে — এগুলো ছাড়া login থাকবে না। আমরা বিজ্ঞাপনের tracking cookie ব্যবহার করি না।'
                    : 'Cookies required for your login session and core shop functions are always on — without them you cannot stay logged in. We do not use advertising tracking cookies.'}
              </p>
              <span className="inline-block px-3 py-1.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-xs font-black">
                {bn ? 'সবসময় চালু' : 'Always on'}
              </span>
              <div className="flex gap-2 pt-1 text-xs font-black">
                <a href="/privacy-policy" target="_blank" rel="noopener noreferrer" className="px-3 py-2 rounded-full border border-slate-300 dark:border-slate-600 text-emerald-700 dark:text-emerald-400">Privacy Policy</a>
                <a href="/privacy-policy#cookies" target="_blank" rel="noopener noreferrer" className="px-3 py-2 rounded-full border border-slate-300 dark:border-slate-600 text-emerald-700 dark:text-emerald-400">Cookie policy</a>
              </div>
            </section>

            <section className="mt-2.5 bg-white dark:bg-slate-900 border-y border-slate-200 dark:border-slate-800 px-4 py-4">
              <div className="flex items-center gap-3">
                <span className="flex-1">
                  <span className="block text-sm font-black">{bn ? 'ব্যক্তিগত সুপারিশ (Personalised recommendations)' : 'Personalised recommendations'}</span>
                  <span className="block text-xs text-slate-500 mt-0.5 leading-relaxed">
                    {bn ? 'দোকানে বিজ্ঞাপন নেই; এই পছন্দ আপনার দেখা পণ্যের উপর ভিত্তি করে সুপারিশ সাজাতে ব্যবহার হয়। বন্ধ করলে সাধারণ সুপারিশ দেখবেন।'
                        : 'There are no ads in the shop; this preference is used to personalise product recommendations from what you view. Turn it off for general recommendations.'}
                  </span>
                </span>
                <button type="button" aria-label="Personalised recommendations" disabled={!currentUser || busy}
                  onClick={() => {
                    if (!currentUser) { onOpenLogin(); return; }
                    const next = !personalised;
                    run(async () => {
                      const d = await api('/api/account/privacy-preference', { personalisedRecommendations: next });
                      setPersonalised(d.personalisedRecommendations);
                      setNotice(next ? (bn ? '✅ ব্যক্তিগত সুপারিশ চালু' : '✅ Personalised recommendations on') : (bn ? 'ব্যক্তিগত সুপারিশ বন্ধ' : 'Personalised recommendations off'));
                    });
                  }}
                  className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 cursor-pointer disabled:opacity-50 ${personalised && currentUser ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-600'}`}>
                  <span className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${personalised && currentUser ? 'translate-x-5 rtl:-translate-x-5' : ''}`} />
                </button>
              </div>
              {!currentUser && <p className="text-[11px] font-semibold text-slate-500 mt-2">{bn ? 'পছন্দ সংরক্ষণ করতে লগইন করুন।' : 'Log in to save this preference.'}</p>}
            </section>

            <section className="mt-2.5 bg-white dark:bg-slate-900 border-y border-slate-200 dark:border-slate-800 px-4 py-4 space-y-3">
              <h2 className="text-sm font-black">{bn ? 'আরো privacy অপশন' : 'Additional privacy options'}</h2>
              {!currentUser ? (
                <button type="button" onClick={onOpenLogin} className="w-full py-3 rounded-full bg-[#fb7701] text-white text-sm font-black cursor-pointer">
                  {bn ? 'লগইন করে অনুরোধ পাঠান' : 'Log in to send a request'}
                </button>
              ) : (
                <>
                  <select value={privType} onChange={(e) => setPrivType(e.target.value)} className={inputCls}>
                    <option value="access">{bn ? 'আমার তথ্য দেখতে চাই (access)' : 'Request access to my data'}</option>
                    <option value="correction">{bn ? 'তথ্য ঠিক করতে চাই' : 'Correct my data'}</option>
                    <option value="deletion">{bn ? 'তথ্য মুছে ফেলতে চাই' : 'Delete my data'}</option>
                    <option value="other">{bn ? 'অন্য কিছু' : 'Other'}</option>
                  </select>
                  <textarea value={privDetails} onChange={(e) => setPrivDetails(e.target.value)} rows={3}
                    placeholder={bn ? 'বিস্তারিত লিখুন (ঐচ্ছিক)' : 'Details (optional)'} className={inputCls} />
                  <button type="button" disabled={busy} className="w-full py-3 rounded-full bg-emerald-600 disabled:opacity-50 text-white text-sm font-black cursor-pointer"
                    onClick={() => run(async () => {
                      await api('/api/privacy-requests', { type: privType, details: privDetails.trim() });
                      setPrivDetails('');
                      setNotice(bn ? 'ধন্যবাদ! আপনার অনুরোধ এডমিনের কাছে পৌঁছেছে।' : 'Thank you! Your request has reached the admin.');
                    })}>
                    {bn ? 'অনুরোধ পাঠান' : 'Send request'}
                  </button>
                </>
              )}
              {onOpenSafetyCenter && (
                <button type="button" onClick={onOpenSafetyCenter} className="w-full py-3 rounded-full border-2 border-emerald-600 text-emerald-700 dark:text-emerald-400 text-sm font-black cursor-pointer bg-white dark:bg-slate-900">
                  {bn ? 'সেফটি সেন্টার দেখুন' : 'Open Safety center'}
                </button>
              )}
              <p className="text-xs text-slate-500 leading-relaxed">
                {bn ? 'অ্যাকাউন্ট মুছতে Settings → Account security-তে যান।' : 'To delete your account, go to Settings → Account security.'}
              </p>
            </section>
          </>
        )}

        {kind === 'permissions_page' && (
          <>
            <p className="px-4 pt-5 text-sm font-bold text-slate-600 dark:text-slate-300">
              {bn ? 'আপনার অনুমতি নিয়ে কিছু ডিভাইস সুবিধা ব্যবহার হয়' : 'Access certain device features with your permission'}
            </p>
            <section className="mt-3 bg-white dark:bg-slate-900 border-y border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              {[
                { key: 'geolocation', icon: MapPin, en: 'Location', bn: 'লোকেশন',
                  descEn: 'Only when you tap the location button for your delivery address.',
                  descBn: 'শুধু ডেলিভারির ঠিকানার জন্য লোকেশন বাটনে চাপ দিলে।',
                  request: () => navigator.geolocation?.getCurrentPosition(() => setPerm((p) => ({ ...p, geolocation: 'granted' })), () => setPerm((p) => ({ ...p, geolocation: 'denied' }))) },
                { key: 'notifications', icon: Bell, en: 'Notifications', bn: 'নোটিফিকেশন',
                  descEn: 'Order updates and offers, only if you allow.',
                  descBn: 'অর্ডারের আপডেট ও অফার, শুধু অনুমতি দিলে।',
                  request: async () => { if ('Notification' in window) { const r = await Notification.requestPermission(); setPerm((p) => ({ ...p, notifications: r === 'granted' ? 'granted' : r === 'denied' ? 'denied' : 'prompt' })); } } },
                { key: 'camera', icon: Camera, en: 'Camera / photos', bn: 'ক্যামেরা / ছবি',
                  descEn: 'Only when you choose a photo for image search or a product (admin/agent).',
                  descBn: 'শুধু ছবি দিয়ে search বা পণ্যের ছবি বাছাই করার সময়।',
                  request: undefined as (() => void) | undefined }
              ].map((item) => {
                const Icon = item.icon;
                const st = perm[item.key];
                return (
                  <div key={item.key} className="px-4 py-4 flex items-center gap-3">
                    <Icon className="w-6 h-6 text-emerald-600 shrink-0" />
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-black">{bn ? item.bn : item.en}</span>
                      <span className="block text-xs text-slate-500 leading-relaxed">{bn ? item.descBn : item.descEn}</span>
                      <span className={`block text-xs font-black mt-0.5 ${st === 'granted' ? 'text-emerald-600' : 'text-slate-500'}`}>
                        {st === 'granted' ? (bn ? 'অনুমতি দেওয়া আছে' : 'Allowed') : st === 'denied' ? (bn ? 'অনুমতি দেওয়া নেই' : 'Not allowed') : (bn ? 'এখনো জিজ্ঞেস করা হয়নি' : 'Not asked yet')}
                      </span>
                    </span>
                    {item.request && st !== 'granted' && (
                      <button type="button" onClick={item.request} className="px-4 py-2 rounded-full bg-emerald-600 text-white text-xs font-black cursor-pointer shrink-0">
                        {bn ? 'অনুমতি দিন' : 'Allow'}
                      </button>
                    )}
                  </div>
                );
              })}
            </section>

            <p className="px-4 pt-6 text-sm font-bold text-slate-600 dark:text-slate-300">
              {bn ? 'নিচের ডিভাইস সুবিধাগুলো আমরা ব্যবহার করি না' : 'We DO NOT access the following device features'}
            </p>
            <section className="mt-3 bg-white dark:bg-slate-900 border-y border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              {[
                { en: 'Microphone', bn: 'মাইক্রোফোন' },
                { en: 'Contacts', bn: 'কন্টাক্ট' },
                { en: 'Bluetooth', bn: 'ব্লুটুথ' }
              ].map((item) => (
                <div key={item.en} className="px-4 py-4 flex items-center gap-3">
                  <Ban className="w-6 h-6 text-red-500 shrink-0" />
                  <span className="text-sm font-black">{bn ? item.bn : item.en}</span>
                  <span className="ms-auto text-xs font-bold text-slate-500">{bn ? 'ব্যবহার হয় না' : 'Not accessed'}</span>
                </div>
              ))}
              <div className="px-4 py-4">
                <p className="text-xs leading-relaxed text-slate-500">
                  {bn ? 'Clipboard শুধু আপনি "কপি" বাটনে চাপ দিলে লেখা কপি করতে ব্যবহার হয়, পড়া হয় না। Browser storage শুধু ভাষা, দেশ আর পছন্দ মনে রাখতে ব্যবহার হয়।'
                      : 'The clipboard is only written to when you tap a "copy" button — it is never read. Browser storage is only used to remember language, country and preferences.'}
                </p>
              </div>
            </section>
            <p className="px-4 pt-4 text-xs text-slate-500 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              {bn ? 'অনুমতি যেকোনো সময় browser-এর site settings থেকে বন্ধ করা যায়।' : 'You can turn any permission off anytime in your browser site settings.'}
            </p>
          </>
        )}
      </div>
    </div>
  );
};
