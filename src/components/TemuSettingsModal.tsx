import React, { useEffect, useState } from 'react';
import { User } from '../types';
import {
  ArrowLeft,
  Shield,
  Lock,
  Key,
  ShieldCheck,
  ChevronRight,
  Share2,
  LogOut,
  Check,
  Copy,
  CheckCircle2,
  Trash2,
  ExternalLink
} from 'lucide-react';
import { SupportedLanguage, LANGUAGES, resolveBaseLang, t, getSavedLanguage, saveLanguage, LANGUAGE_CHANGE_EVENT } from '../utils/i18n';
import { toBengaliNumber } from '../utils/bengali';
import { deleteAccountOnServer, changePasswordOnServer } from '../utils/auth';
import { getStoreBaseUrl } from '../utils/storeUrl';
import { COUNTRY_CODES, countryFlag, countryName, getManualCountry, setManualCountry, useCountry } from '../utils/country';
import { useSubLayerBack } from '../utils/useBackNavigation';
import { SettingsDetailPages, SettingsDetailKind } from './SettingsDetailPages';

interface TemuSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  onLogout: () => void;
  onAccountDeleted?: () => void;
  language: SupportedLanguage;
  onOpenLanguageSelector: () => void;
  isAdmin?: boolean;
  onOpenAdminPanel?: () => void;
  onOpenTrustTab?: (tab: 'privacy' | 'refund' | 'delivery') => void;
  publicSiteUrl?: string;
  onOpenLogin?: () => void;
  onOpenHelpArticles?: () => void;
  onOpenSafetyCenter?: () => void;
  initialSubModal?: string | null;
}

export const TemuSettingsModal: React.FC<TemuSettingsModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onLogout,
  onAccountDeleted,
  language: appLanguage = 'en',
  onOpenLanguageSelector,
  isAdmin = false,
  onOpenAdminPanel,
  onOpenTrustTab,
  publicSiteUrl,
  onOpenLogin,
  onOpenHelpArticles,
  onOpenSafetyCenter,
  initialSubModal
}) => {
  const [copiedLink, setCopiedLink] = useState(false);
  const [activeSubModal, setActiveSubModal] = useState<string | null>(initialSubModal || null);
  // Phone back closes the settings sub-page first, not all of settings.
  useSubLayerBack(isOpen && !!activeSubModal, () => setActiveSubModal(null));
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [curPassword, setCurPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwError, setPwError] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  // Settings follows the support/guest-profile language: English first,
  // remembered choice (mp_support_language) wins over the shop language.
  const [settingsLang, setSettingsLang] = useState<string>(() => {
    try { return getSavedLanguage().split('-')[0]; } catch { return 'en'; }
  });
  useEffect(() => {
    const onLang = (e: Event) => setSettingsLang(((e as CustomEvent<string>).detail || 'en').split('-')[0]);
    window.addEventListener(LANGUAGE_CHANGE_EVENT, onLang);
    return () => window.removeEventListener(LANGUAGE_CHANGE_EVENT, onLang);
  }, []);
  useEffect(() => {
    if (isOpen) {
      try { setSettingsLang(getSavedLanguage().split('-')[0]); } catch { /* ignore */ }
    }
  }, [isOpen]);
  const language = (LANGUAGES.some((l) => l.code === settingsLang) ? settingsLang : appLanguage) as SupportedLanguage;
  const toggleSettingsLang = () => {
    const next = settingsLang === 'bn' ? 'en' : 'bn';
    setSettingsLang(next);
    try { saveLanguage(next); } catch { /* ignore */ }
  };
  const country = useCountry();
  const [countrySearch, setCountrySearch] = useState('');
  const [largeText, setLargeText] = useState<boolean>(() => {
    try { return localStorage.getItem('mp_large_text') === '1'; } catch { return false; }
  });
  const toggleLargeText = () => {
    const next = !largeText;
    setLargeText(next);
    try { localStorage.setItem('mp_large_text', next ? '1' : '0'); } catch { /* ignore */ }
    document.documentElement.style.fontSize = next ? '112.5%' : '';
  };

  if (!isOpen) return null;

  const baseLang = resolveBaseLang(language);
  const isBn = baseLang === 'bn';
  const isAr = baseLang === 'ar';

  const activeLangObj = LANGUAGES.find((l) => l.code === language) || LANGUAGES[0];
  const appShareUrl = getStoreBaseUrl(publicSiteUrl);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2800);
  };

  const handleShareApp = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Market places',
          text: isBn
            ? 'Market places - ১০০+ ভাষায় অনলাইন শপিং ও প্রোডাক্ট এক্সপ্লোর করুন!'
            : 'Market places - Global Online Shopping in 100+ Languages!',
          url: appShareUrl
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    try {
      await navigator.clipboard.writeText(appShareUrl);
      setCopiedLink(true);
      showToast(isBn ? 'অ্যাপ লিংক কপি করা হয়েছে!' : isAr ? 'تم نسخ الرابط!' : 'App link copied!');
      setTimeout(() => setCopiedLink(false), 3000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="mp-modal-root fixed inset-0 z-50 bg-[#f4f4f4] dark:bg-slate-950 flex flex-col overflow-hidden text-slate-900 dark:text-slate-100 font-sans animate-in slide-in-from-right duration-200">
      {/* Header */}
      <div className="sticky top-0 z-30 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-4xl mx-auto px-4 h-12 flex items-center">
          <button
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] -ml-2 text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full flex items-center justify-center transition-colors cursor-pointer"
            title={t('back', language)}
          >
            <ArrowLeft className="w-6 h-6 stroke-[2.2]" />
          </button>

          <h1 className="text-base sm:text-lg font-black text-slate-900 dark:text-white ml-2">
            {isBn ? 'সেটিংস' : isAr ? 'الإعدادات' : 'Settings'}
          </h1>
          <button type="button" onClick={onOpenLanguageSelector}
            className="ms-auto flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-black cursor-pointer shrink-0"
            aria-label={`Language: ${activeLangObj.name} (${LANGUAGES.length}+ languages)`}>
            🌐 <span data-no-translate className="max-w-[110px] truncate">{activeLangObj.nativeName}</span>
          </button>
        </div>
      </div>

      {/* Main Body */}
      <div className="flex-1 overflow-y-auto max-w-4xl w-full mx-auto pb-24">
        {/* Top Account Protection Section */}
        <div className="p-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 space-y-3">
          <div>
            <h2 className="text-sm sm:text-base font-black text-emerald-600 dark:text-emerald-400">
              {isBn
                ? 'আপনার অ্যাকাউন্ট সম্পূর্ণ সুরক্ষিত'
                : isAr
                ? 'حسابك محمي بالكامل'
                : 'Your account is protected'}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              {isBn
                ? 'Market places আপনার ব্যক্তিগত তথ্য সুরক্ষিত রাখে এবং গোপনীয়তা বজায় রাখে।'
                : isAr
                ? 'تحافظ Market places على أمان وخصوصية معلوماتك الشخصية بالكامل.'
                : 'Market places protects your personal information and keeps it private, safe and secure.'}
            </p>
          </div>

          {/* 2x2 Grid of Security Cards */}
          <div className="grid grid-cols-2 gap-2 pt-1">
            {[
              {
                id: 'security',
                icon: Shield,
                bn: 'অ্যাকাউন্ট সিকিউরিটি',
                ar: 'أمان الحساب',
                en: 'Account security'
              },
              {
                id: 'privacy',
                icon: Lock,
                bn: 'প্রাইভেসি',
                ar: 'الخصوصية',
                en: 'Privacy'
              },
              {
                id: 'permissions',
                icon: Key,
                bn: 'পারমিশন',
                ar: 'الأذونات',
                en: 'Permissions'
              },
              {
                id: 'safety',
                icon: ShieldCheck,
                bn: 'সেফটি সেন্টার',
                ar: 'مركز الأمان',
                en: 'Safety center'
              }
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    if (item.id === 'safety' && onOpenSafetyCenter) {
                      onOpenSafetyCenter();
                      return;
                    }
                    const map: Record<string, string> = { security: 'account_security', privacy: 'privacy_page', permissions: 'permissions_page', safety: 'safety' };
                    setActiveSubModal(map[item.id] || item.id);
                  }}
                  className="bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-700 flex items-center justify-between text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-6 h-6 rounded-lg bg-emerald-100 dark:bg-emerald-950 flex items-center justify-center text-emerald-600 shrink-0">
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                      {isBn ? item.bn : isAr ? item.ar : item.en}
                    </span>
                  </div>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>
              );
            })}
          </div>

          {/* Admin Control Center Access (strictly visible to authenticated owner only) */}
          {isAdmin && onOpenAdminPanel && (
            <div
              onClick={() => {
                onClose();
                onOpenAdminPanel();
              }}
              className="mt-3 p-3 bg-gradient-to-r from-emerald-600 to-teal-700 text-white rounded-xl flex items-center justify-between cursor-pointer hover:brightness-105 active:scale-[0.99] transition-all shadow-xs"
            >
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 text-emerald-200" />
                <div>
                  <div className="text-xs font-black">
                    {isBn ? '🛡️ সুপার এডমিন কন্ট্রোল ড্যাশবোর্ড' : '🛡️ Super Admin Control Dashboard'}
                  </div>
                  <div className="text-[10px] text-emerald-100">
                    {isBn
                      ? 'পণ্য, অর্ডার, ট্র্যাকিং ও এজেন্ট নিয়ন্ত্রণ করুন'
                      : 'Control products, live orders & agents'}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-emerald-200" />
            </div>
          )}
        </div>

        {/* Settings Menu Rows */}
        <div className="mt-2.5 bg-white dark:bg-slate-900 border-y border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-xs sm:text-[13px] font-bold">
          {!currentUser && (
            <div onClick={onOpenLogin} className="px-4 py-3.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer">
              <span className="text-[#fb7701]">{isBn ? 'সাইন ইন / রেজিস্টার' : 'Sign in / Register'}</span>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </div>
          )}
          <div
            onClick={() => setActiveSubModal('payment')}
            className="px-4 py-3.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <span>{isBn ? 'আপনার পেমেন্ট মেথড' : isAr ? 'طرق الدفع' : 'Your payment methods'}</span>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </div>

          <div
            onClick={() => setActiveSubModal('country')}
            className="px-4 py-3.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <span>{isBn ? 'দেশ ও অঞ্চল' : isAr ? 'البلد والمنطقة' : 'Country & region'}</span>
            <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-semibold">
              <span>
                {countryFlag(country)} {countryName(country, isBn ? 'bn' : 'en')} ({country})
              </span>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </div>
          </div>

          <div
            onClick={onOpenLanguageSelector}
            className="px-4 py-3.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <span>{t('selectLanguageLabel', language)}</span>
            <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-semibold">
              <span>
                {activeLangObj.nativeName} ({toBengaliNumber(LANGUAGES.length, language)}+)
              </span>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </div>
          </div>

          <div
            onClick={onOpenLanguageSelector}
            className="px-4 py-3.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <span>{isBn ? 'দোকানের মুদ্রা (Shop currency)' : isAr ? 'عملة المتجر' : 'Shop currency'}</span>
            <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-semibold">
              <span className="font-bold text-[#fb7701]">
                BDT (৳)
              </span>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </div>
          </div>

          <div
            onClick={() => setActiveSubModal('notifications')}
            className="px-4 py-3.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <span>{isBn ? 'নোটিফিকেশন অ্যালার্ট' : isAr ? 'الإشعارات' : 'Notifications'}</span>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </div>

          <div onClick={() => setActiveSubModal('privacy_page')} className="px-4 py-3.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer">
            <span>{isBn ? 'প্রাইভেসি' : isAr ? 'الخصوصية' : 'Privacy'}</span>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </div>
          <div onClick={() => setActiveSubModal('permissions_page')} className="px-4 py-3.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer">
            <span>{isBn ? 'পারমিশন' : isAr ? 'الأذونات' : 'Permissions'}</span>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </div>
          <div onClick={() => (onOpenSafetyCenter ? onOpenSafetyCenter() : setActiveSubModal('safety'))} className="px-4 py-3.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer">
            <span>{isBn ? 'সেফটি সেন্টার' : isAr ? 'مركز الأمان' : 'Safety center'}</span>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </div>
          <div onClick={() => setActiveSubModal('accessibility')} className="px-4 py-3.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer">
            <span>{isBn ? 'অ্যাক্সেসিবিলিটি' : 'Accessibility'}</span>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </div>
          {onOpenHelpArticles && (
            <div onClick={onOpenHelpArticles} className="px-4 py-3.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer">
              <span>{isBn ? 'সাহায্য আর্টিকেল' : 'Help articles'}</span>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </div>
          )}
        </div>

        {/* Secondary Settings Section */}
        <div className="mt-2.5 bg-white dark:bg-slate-900 border-y border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-xs sm:text-[13px] font-bold">
          <div
            onClick={() => setActiveSubModal('about')}
            className="px-4 py-3.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <span>{isBn ? 'অ্যাপ পরিচিতি' : isAr ? 'عن التطبيق' : 'About this app'}</span>
            <div className="flex items-center gap-1.5 text-slate-400 text-xs font-normal">
              <span>v2.5.0</span>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </div>
          </div>

          <div
            onClick={() => setActiveSubModal('terms')}
            className="px-4 py-3.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <span>
              {isBn ? 'আইনগত শর্তাবলী ও নীতি' : isAr ? 'الشروط والسياسات' : 'Legal terms & policies'}
            </span>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </div>

          <div
            onClick={handleShareApp}
            className="px-4 py-3.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <Share2 className="w-4 h-4 text-[#fb7701]" />
              <span>{t('shareApp', language)}</span>
            </div>
            <div className="flex items-center gap-1 text-[#fb7701] text-xs">
              {copiedLink ? (
                <span className="flex items-center gap-1 text-emerald-600 font-bold">
                  <Check className="w-3.5 h-3.5" />
                  <span>{isBn ? 'কপি হয়েছে' : isAr ? 'تم النسخ' : 'Copied'}</span>
                </span>
              ) : (
                <span className="flex items-center gap-1 font-bold">
                  <Copy className="w-3.5 h-3.5" />
                  <span>{isBn ? 'লিংক কপি' : isAr ? 'نسخ الرابط' : 'Copy link'}</span>
                </span>
              )}
              <ChevronRight className="w-4 h-4 text-slate-400 ml-1" />
            </div>
          </div>
        </div>

        {/* Account Actions */}
        <div className="mt-2.5 bg-white dark:bg-slate-900 border-y border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-xs sm:text-[13px] font-bold">
          {currentUser && (
          <button
            onClick={() =>
              showToast(
                isBn
                  ? 'অ্যাকাউন্ট পরিবর্তনের জন্য সাইন আউট করে নতুন অ্যাকাউন্টে লগইন করুন।'
                  : isAr
                  ? 'قم بتسجيل الخروج للتبديل إلى حساب آخر.'
                  : 'Sign out to switch to another verified account.'
              )
            }
            className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <span>{isBn ? 'অ্যাকাউন্ট পরিবর্তন করুন' : isAr ? 'تبديل الحساب' : 'Switch accounts'}</span>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </button>
          )}

          {currentUser && (
            <button
              onClick={() => { setCurPassword(''); setNewPassword(''); setPwError(''); setActiveSubModal('change_password'); }}
              className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <span>{isBn ? '🔒 পাসওয়ার্ড বদলান' : '🔒 Change password'}</span>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </button>
          )}

          {currentUser && !isAdmin && (
            <button
              onClick={() => {
                setDeletePassword('');
                setDeleteError('');
                setActiveSubModal('delete_account');
              }}
              className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-red-50 dark:hover:bg-red-950/20 text-rose-600 transition-colors cursor-pointer"
            >
              <span>{isBn ? 'অ্যাকাউন্ট মুছে ফেলুন' : isAr ? 'حذف الحساب' : 'Delete account'}</span>
              <Trash2 className="w-4 h-4" />
            </button>
          )}

          {currentUser && (
          <button
            onClick={() => {
              onLogout();
              onClose();
            }}
            className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-red-50 dark:hover:bg-red-950/20 text-red-600 transition-colors cursor-pointer"
          >
            <span>{t('logout', language)}</span>
            <LogOut className="w-4 h-4" />
          </button>
          )}
        </div>
      </div>

      {activeSubModal && ['account_security', 'privacy_page', 'permissions_page'].includes(activeSubModal) && (
        <SettingsDetailPages
          kind={activeSubModal as SettingsDetailKind}
          currentUser={currentUser}
          onBack={() => setActiveSubModal(null)}
          onOpenLogin={() => { if (onOpenLogin) onOpenLogin(); }}
          onAccountDeleted={onAccountDeleted}
          onOpenSafetyCenter={onOpenSafetyCenter}
        />
      )}

      {/* Sub Modals */}
      {activeSubModal && !['account_security', 'privacy_page', 'permissions_page'].includes(activeSubModal) && (
        <div className="mp-modal-root fixed inset-0 z-50 bg-white dark:bg-slate-900 sm:bg-black/60 sm:backdrop-blur-xs flex items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200 overflow-y-auto">
          <div className="w-full min-h-[100dvh] sm:min-h-0 sm:max-w-md bg-white dark:bg-slate-900 rounded-none sm:rounded-2xl p-5 border-0 sm:border border-slate-200 dark:border-slate-800 shadow-none sm:shadow-2xl space-y-3">
            <h3 className="text-sm font-black text-slate-900 dark:text-white capitalize">
              {activeSubModal === 'delete_account'
                ? isBn ? 'অ্যাকাউন্ট স্থায়ীভাবে মুছে ফেলুন' : 'Delete Account Permanently'
                : activeSubModal === 'change_password'
                ? isBn ? 'পাসওয়ার্ড বদলান' : 'Change Password'
                : activeSubModal === 'country'
                ? isBn ? 'দেশ ও অঞ্চল' : 'Country & region'
                : activeSubModal}
            </h3>

            {activeSubModal === 'country' ? (
              <div className="space-y-3">
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {isBn
                    ? 'আপনি যে দেশে আছেন সেটা নিজে থেকে ধরা হয়, নামের পাশে ছোট করে দেশের কোড দেখায়। চাইলে নিজে বেছে নিতে পারেন।'
                    : 'Your country is detected automatically and shown small beside the app name. You can also choose it yourself.'}
                </p>
                <input type="text" value={countrySearch} onChange={(e) => setCountrySearch(e.target.value)}
                  placeholder={isBn ? 'দেশ খুঁজুন (যেমন Bangladesh, SA)' : 'Search country (e.g. Bangladesh, SA)'}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-[#fb7701]" />
                <div className="max-h-[50vh] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
                  <button type="button" onClick={() => { setManualCountry(null); setActiveSubModal(null); showToast(isBn ? '✅ দেশ নিজে থেকে ধরা হবে' : '✅ Country will be detected automatically'); }}
                    className="w-full px-3.5 py-3 flex items-center justify-between text-left hover:bg-orange-50 dark:hover:bg-slate-800 cursor-pointer">
                    <span className="text-xs font-black">🌐 {isBn ? 'নিজে থেকে ধরুন (Auto)' : 'Auto-detect'}</span>
                    {!getManualCountry() && <Check className="w-4 h-4 text-[#fb7701]" />}
                  </button>
                  {COUNTRY_CODES
                    .filter((code) => {
                      const q = countrySearch.trim().toLowerCase();
                      return !q || code.toLowerCase().includes(q) || countryName(code).toLowerCase().includes(q);
                    })
                    .map((code) => (
                      <button key={code} type="button"
                        onClick={() => { setManualCountry(code); setActiveSubModal(null); showToast(`✅ ${countryFlag(code)} ${countryName(code)} (${code})`); }}
                        className="w-full px-3.5 py-3 flex items-center justify-between text-left hover:bg-orange-50 dark:hover:bg-slate-800 cursor-pointer">
                        <span className="text-xs font-bold">{countryFlag(code)} {countryName(code, isBn ? 'bn' : 'en')}</span>
                        <span className="flex items-center gap-1.5 text-[11px] font-black text-slate-500">
                          {code}
                          {country === code && getManualCountry() === code && <Check className="w-4 h-4 text-[#fb7701]" />}
                        </span>
                      </button>
                    ))}
                </div>
                <button type="button" onClick={() => setActiveSubModal(null)}
                  className="w-full py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs rounded-xl cursor-pointer">
                  {isBn ? 'বন্ধ করুন' : 'Close'}
                </button>
              </div>
            ) : activeSubModal === 'change_password' ? (
              <div className="space-y-3">
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {isBn ? 'নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের দিন। পাসওয়ার্ড কাউকে বলবেন না।' : 'New password must be at least 8 characters. Never share your password.'}
                </p>
                <input type="password" value={curPassword} onChange={(e) => { setCurPassword(e.target.value); setPwError(''); }}
                  placeholder={isBn ? 'বর্তমান পাসওয়ার্ড' : 'Current password'}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                <input type="password" value={newPassword} onChange={(e) => { setNewPassword(e.target.value); setPwError(''); }}
                  placeholder={isBn ? 'নতুন পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)' : 'New password (at least 8 characters)'}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                {pwError && <p className="text-xs font-bold text-red-600 dark:text-red-400">{pwError}</p>}
                <div className="flex gap-2 pt-1">
                  <button type="button" onClick={() => setActiveSubModal(null)}
                    className="flex-1 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs rounded-xl cursor-pointer">
                    {isBn ? 'বাতিল' : 'Cancel'}
                  </button>
                  <button type="button" disabled={pwBusy || !curPassword || newPassword.length < 8}
                    onClick={async () => {
                      setPwBusy(true); setPwError('');
                      const res = await changePasswordOnServer(curPassword, newPassword);
                      setPwBusy(false);
                      if (!res.ok) { setPwError(res.error || 'Failed'); return; }
                      setActiveSubModal(null);
                      showToast(isBn ? '✅ পাসওয়ার্ড বদলানো হয়েছে' : '✅ Password changed');
                    }}
                    className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-black text-xs rounded-xl cursor-pointer">
                    {pwBusy ? '...' : isBn ? 'পাসওয়ার্ড বদলান' : 'Change Password'}
                  </button>
                </div>
              </div>
            ) : activeSubModal === 'delete_account' ? (
              <div className="space-y-3">
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {isBn
                    ? `অ্যাকাউন্ট (${currentUser?.identifier || ''}) ও সম্পর্কিত ডাটা স্থায়ীভাবে মুছে ফেলতে আপনার পাসওয়ার্ড দিন।`
                    : `Enter your password to permanently delete account (${currentUser?.identifier || ''}) and associated personal data.`}
                </p>
                <input
                  type="password"
                  value={deletePassword}
                  onChange={(e) => {
                    setDeletePassword(e.target.value);
                    setDeleteError('');
                  }}
                  placeholder={isBn ? 'আপনার পাসওয়ার্ড লিখুন' : 'Enter your password'}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
                {deleteError && (
                  <p className="text-xs font-bold text-red-600 dark:text-red-400">{deleteError}</p>
                )}
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setActiveSubModal(null)}
                    className="flex-1 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs rounded-xl cursor-pointer"
                  >
                    {isBn ? 'বাতিল' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    disabled={deletingAccount || !deletePassword.trim()}
                    onClick={async () => {
                      if (!currentUser) return;
                      setDeletingAccount(true);
                      setDeleteError('');
                      const res = await deleteAccountOnServer(currentUser.identifier, deletePassword);
                      setDeletingAccount(false);
                      if (!res.ok) {
                        setDeleteError(res.error || (isBn ? 'অ্যাকাউন্ট মুছে ফেলা যায়নি।' : 'Failed to delete account.'));
                        return;
                      }
                      setActiveSubModal(null);
                      onAccountDeleted?.();
                      onClose();
                    }}
                    className="flex-1 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-black text-xs rounded-xl cursor-pointer"
                  >
                    {deletingAccount ? '...' : isBn ? 'স্থায়ীভাবে মুছুন' : 'Delete Forever'}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {activeSubModal === 'payment' &&
                    (isBn
                      ? 'ক্যাশ অন ডেলিভারি (COD) প্রতিটি অর্ডারে সাপোর্ট করা হয়।'
                      : isAr
                      ? 'الدفع عند الاستلام متاح لجميع المنتجات.'
                      : 'Cash on delivery is supported for all products.')}
                  {activeSubModal === 'about' &&
                    (isBn
                      ? 'Market places - ১০০+ দেশের ভাষা সমর্থিত প্রফেশনাল অনলাইন মার্কেটপ্লেস।'
                      : isAr
                      ? 'Market places - متجر إلكتروني عالمي يدعم أكثر من 100 لغة.'
                      : 'Market places - Multilingual global e-commerce storefront (v2.5.0).')}
                  {activeSubModal === 'terms' &&
                    (isBn
                      ? 'রিফান্ডের জন্য অর্ডার নম্বর ও সমস্যা জানাতে হবে; ফেরত পাবেন পণ্যের দামের ৩০% কম।'
                      : isAr
                      ? 'للاسترداد يلزم رقم الطلب ووصف المشكلة؛ المبلغ المسترد هو السعر ناقص 30٪.'
                      : 'Refunds need your order number and the problem described; you receive the product price minus 30%.')}
                  {activeSubModal === 'security' &&
                    (isBn
                      ? 'আপনার সেশন ও পাসওয়ার্ড সম্পূর্ণ নিরাপদ এবং সুরক্ষিত।'
                      : isAr
                      ? 'جلستك وبيانات اعتمادك محمية ومشفرة بالكامل.'
                      : 'Your session and credentials are protected and encrypted.')}
                  {activeSubModal === 'privacy' &&
                    (isBn
                      ? 'আমরা কখনোই তৃতীয় পক্ষের সাথে আপনার ব্যক্তিগত তথ্য শেয়ার করি না।'
                      : isAr
                      ? 'نحن نحمي خصوصية المستخدم ولا نشارك بياناتك أبداً.'
                      : 'We strictly protect user privacy and never share your details with third parties.')}
                  {activeSubModal === 'permissions' &&
                    (isBn
                      ? 'নোটিফিকেশন ও অফলাইন ক্যাশিং সুবিধাসমূহ সক্রিয় রয়েছে।'
                      : isAr
                      ? 'الإشعارات والتخزين المؤقت للعمل دون اتصال نشطة.'
                      : 'Notifications, GPS delivery helper, and offline caching permissions are active.')}
                  {activeSubModal === 'safety' &&
                    (isBn
                      ? '১০০% ভেরিফাইড বিক্রেতা ও পণ্যের গুণমান নিশ্চিতকরণ।'
                      : isAr
                      ? 'شبكة بائعين موثوقين مع حماية كاملة للعملاء.'
                      : 'Verified seller network with comprehensive customer protection.')}
                  {activeSubModal === 'accessibility' &&
                    (isBn
                      ? 'পড়তে সুবিধার জন্য বড় লেখা চালু করতে পারেন।'
                      : 'Turn on larger text to make the app easier to read.')}
                  {activeSubModal === 'notifications' &&
                    (isBn
                      ? 'লাইভ অর্ডার স্ট্যাটাস ও ডিসকাউন্ট নোটিফিকেশন চালু আছে।'
                      : isAr
                      ? 'إشعارات حالة الطلبات المباشرة والعروض مفعلة.'
                      : 'Real-time order status and promotional alerts are enabled.')}
                </p>

                {activeSubModal === 'accessibility' && (
                  <button onClick={toggleLargeText} className="w-full flex items-center justify-between px-3.5 py-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 cursor-pointer">
                    <span className="text-xs font-black">{isBn ? 'বড় লেখা' : 'Larger text'}</span>
                    <span className={`w-11 h-6 rounded-full p-0.5 transition-colors ${largeText ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-600'}`}>
                      <span className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${largeText ? 'translate-x-5' : ''}`} />
                    </span>
                  </button>
                )}

                {(activeSubModal === 'terms' || activeSubModal === 'privacy') && (
                  <div className="flex flex-wrap gap-2 pt-1 text-[11px] font-bold">
                    <a
                      href="/privacy-policy"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[#fb7701] hover:underline"
                    >
                      <span>Privacy Policy</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href="/terms"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[#fb7701] hover:underline"
                    >
                      <span>Terms</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href="/delete-account"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-rose-600 hover:underline"
                    >
                      <span>Account Deletion</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}

                <button
                  onClick={() => setActiveSubModal(null)}
                  className="w-full py-2 bg-[#fb7701] text-white font-bold text-xs rounded-xl shadow-xs cursor-pointer"
                >
                  {isBn ? 'ঠিক আছে' : isAr ? 'حسناً' : 'OK'}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-10 left-1/2 -translate-x-1/2 z-50 bg-slate-900/95 text-white text-xs font-bold px-4 py-2.5 rounded-full shadow-2xl flex items-center gap-2 animate-in fade-in duration-200 pointer-events-none">
          <CheckCircle2 className="w-4 h-4 text-[#fb7701]" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
};
