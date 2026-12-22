import React, { useState, useEffect } from 'react';
import { Product, User, WalletAccount } from '../types';
import { referralFetch, UserNotification } from '../utils/referral';
import {
  ArrowLeft,
  MessageSquare,
  Tag,
  Package,
  Wallet,
  ChevronRight,
  ChevronDown,
  Headphones,
  Check,
  Zap,
  CheckCircle2,
  Gift,
  Sparkles,
  ArrowUpRight,
  ArrowDownLeft,
  Lock,
  Info,
  ShieldCheck
} from 'lucide-react';
import { SupportedLanguage, formatMoney, resolveBaseLang, t } from '../utils/i18n';
import { toBengaliNumber } from '../utils/bengali';
import { ProductGridCard } from './ProductGridCard';
import { claimPromoCredit } from '../utils/realtimeClient';
import { PUBLIC_COUPONS } from '../utils/checkout';
const PromotionsHub = React.lazy(() => import('./PromotionsHub').then(m => ({ default: m.PromotionsHub })));

export type MessagesSubSection = 'inbox' | 'promotions' | 'orders' | 'wallet';

interface TemuMessagesModalProps {
  isOpen: boolean;
  initialSection?: MessagesSubSection;
  onClose: () => void;
  products?: Product[];
  wallet?: WalletAccount | null;
  walletKey?: string;
  onWalletUpdated?: (wallet: WalletAccount) => void;
  onOpenProductDetail?: (product: Product) => void;
  onQuickOrder?: (product: Product) => void;
  onAddToCart?: (product: Product) => void;
  onOpenReviews?: (product: Product) => void;
  onOpenOrders?: () => void;
  onOpenSupportCenter?: () => void;
  onOpenTrustTab?: (tab: 'privacy' | 'refund' | 'delivery') => void;
  onOpenReferral?: () => void;
  onRequireLogin?: () => void;
  currentUser?: User | null;
  language?: SupportedLanguage;
}

export const TemuMessagesModal: React.FC<TemuMessagesModalProps> = ({
  isOpen,
  initialSection = 'inbox',
  onClose,
  products = [],
  wallet,
  walletKey = 'guest-default',
  onWalletUpdated,
  onOpenProductDetail,
  onQuickOrder,
  onAddToCart,
  onOpenReviews,
  onOpenOrders,
  onOpenSupportCenter,
  onOpenTrustTab,
  onOpenReferral,
  onRequireLogin,
  currentUser,
  language = 'en'
}) => {
  const [section, setSection] = useState<MessagesSubSection>(initialSection);
  const [showPreviousMessages, setShowPreviousMessages] = useState(false);
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [showWalletInfo, setShowWalletInfo] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [claimingPromoId, setClaimingPromoId] = useState<string | null>(null);
  const [copiedCoupon, setCopiedCoupon] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  useEffect(() => {
    if (!isOpen || !currentUser) { setNotifications([]); return; }
    referralFetch('/api/notifications/me').then((r) => { if (r.ok) setNotifications(r.notifications || []); }).catch(() => {});
  }, [isOpen, currentUser?.id]);
  const notifBy = (cat: UserNotification['category']) => notifications.filter((n) => n.category === cat);
  const latestNotif = (cat: UserNotification['category']) => notifBy(cat)[0];
  const unreadBy = (cat: UserNotification['category']) => notifBy(cat).filter((n) => !n.readAt).length;
  const fmtWhen = (iso?: string) => {
    if (!iso) return '';
    const d = new Date(iso); const now = new Date();
    const sameDay = d.toDateString() === now.toDateString();
    return sameDay
      ? d.toLocaleTimeString(isBn ? 'bn-BD' : 'en-US', { hour: 'numeric', minute: '2-digit' })
      : d.toLocaleDateString(isBn ? 'bn-BD' : 'en-US', { month: 'short', day: 'numeric', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
  };
  const rowMeta = (cat: UserNotification['category']) => (
    <div className="text-right shrink-0 ml-2">
      <div className="text-[10px] text-slate-400 font-semibold whitespace-nowrap">{fmtWhen(latestNotif(cat)?.createdAt)}</div>
      {unreadBy(cat) > 0 && (
        <span className="inline-flex mt-1 bg-[#fb7701] text-white text-[10px] font-black min-w-[18px] h-[18px] px-1 rounded-full items-center justify-center shadow-xs">
          {toBengaliNumber(unreadBy(cat), language)}
        </span>
      )}
    </div>
  );
  const renderNotifs = (cat: UserNotification['category']) => {
    const list = notifBy(cat);
    if (!list.length) return null;
    return (
      <div className="space-y-2">
        {list.slice(0, 20).map((n) => (
          <div key={n.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-4 py-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-black">{isBn ? n.titleBn : n.titleEn}</div>
              <div className="text-[10px] text-slate-400 shrink-0">{new Date(n.createdAt).toLocaleString(isBn ? 'bn-BD' : 'en-GB')}</div>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">{isBn ? n.bodyBn : n.bodyEn}</p>
          </div>
        ))}
      </div>
    );
  };

  useEffect(() => {
    if (isOpen) {
      setSection(initialSection);
      setShowAllHistory(false);
    }
  }, [isOpen, initialSection]);

  const promoProducts = React.useMemo(() => {
    const promos = products.filter(
      (p) =>
        p.lightningDeal ||
        (p.originalPrice && p.originalPrice > p.price) ||
        (p.badge && /sale|অফার|ফ্ল্যাশ|সেরা|পছন্দ/i.test(p.badge))
    );
    return promos.length > 0 ? promos : products;
  }, [products]);

  if (!isOpen) return null;

  const baseLang = resolveBaseLang(language);
  const isBn = baseLang === 'bn';
  const isAr = baseLang === 'ar';

  const balance = wallet?.balance ?? 0;
  const claimedPromos = wallet?.claimedPromos ?? [];
  const transactions = wallet?.transactions ?? [];
  const visibleTransactions = showAllHistory ? transactions : transactions.slice(0, 4);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleClaimBonus = async (promoId: 'PROMO_250' | 'FREE_GIFT_50' | 'WELCOME_100') => {
    if (claimedPromos.includes(promoId)) {
      showToast(isBn ? 'এই বোনাস ক্রেডিট ইতিমধ্যে সংগ্রহ করা হয়েছে।' : 'This bonus is already claimed.');
      return;
    }
    setClaimingPromoId(promoId);
    const res = await claimPromoCredit(walletKey, promoId);
    setClaimingPromoId(null);
    if (res.ok && res.wallet) {
      onWalletUpdated?.(res.wallet);
      showToast(
        isBn
          ? `অভিনন্দন! আপনার ক্রেডিট ব্যালেন্সে ${formatMoney(res.creditedAmount || 0, language)} যোগ হয়েছে!`
          : `Added ${formatMoney(res.creditedAmount || 0, language)} to your Credit balance!`
      );
    } else if (res.wallet) {
      onWalletUpdated?.(res.wallet);
      showToast(res.error || 'Already claimed');
    } else {
      showToast(res.error || 'Could not claim bonus');
    }
  };

  return (
    <div className="mp-modal-root fixed inset-0 z-50 bg-[#f4f4f4] dark:bg-slate-950 flex flex-col overflow-hidden text-slate-900 dark:text-slate-100 font-sans animate-in slide-in-from-right duration-200">
      {/* Header */}
      <div className="sticky top-0 z-30 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
        <div className="w-full max-w-4xl mx-auto px-3 sm:px-5 h-13 flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              if (section !== 'inbox' && initialSection === 'inbox') setSection('inbox');
              else onClose();
            }}
            className="min-w-[44px] min-h-[44px] -ml-1 text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full flex items-center justify-center transition-colors cursor-pointer"
            title={t('back', language)}
            aria-label={t('back', language)}
          >
            <ArrowLeft className="w-6 h-6 stroke-[2.2]" />
          </button>

          {section === 'wallet' ? (
            <div className="text-center">
              <h1 className="text-base sm:text-lg font-black text-slate-950 dark:text-white leading-tight">
                {isBn ? 'ক্রেডিট ব্যালেন্স' : isAr ? 'رصيد الائتمان' : 'Credit balance'}
              </h1>
              <div className="text-[11px] font-bold text-[#008248] dark:text-emerald-400 flex items-center justify-center gap-1">
                <Lock className="w-3 h-3" />
                <span>{isBn ? 'সকল তথ্য নিরাপদ ও সুরক্ষিত' : 'All data is safeguarded'}</span>
              </div>
            </div>
          ) : (
            <h1 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
              {section === 'orders'
                ? isBn ? 'অর্ডার ও শিপিং' : 'Orders & Shipping'
                : section === 'promotions'
                ? isBn
                  ? 'প্রমোশন ও ডিসকাউন্ট পণ্য'
                  : isAr
                  ? 'العروض والمنتجات المخفضة'
                  : 'Promotions & Deals'
                : isBn
                ? 'মেসেজ ও নোটিফিকেশন'
                : isAr
                ? 'الرسائل والإشعارات'
                : 'Messages'}
            </h1>
          )}

          {section === 'wallet' ? (
            <button
              type="button"
              onClick={() => setShowWalletInfo(!showWalletInfo)}
              className="min-w-[44px] min-h-[44px] -mr-1 text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full flex items-center justify-center transition-colors cursor-pointer"
              title="Info"
              aria-label="Wallet Information"
            >
              <Info className="w-5 h-5 stroke-[2.2]" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                referralFetch('/api/notifications/read', { method: 'POST', body: '{}' }).then(() => setNotifications((prev) => prev.map((n) => ({ ...n, readAt: n.readAt || new Date().toISOString() })))).catch(() => {});
                showToast(
                  isBn
                    ? 'সকল মেসেজ পঠিত হিসেবে চিহ্নিত করা হয়েছে।'
                    : isAr
                    ? 'تم تحديد جميع الإشعارات كمقروءة.'
                    : 'All notifications marked as read.'
                );
              }}
              className="min-w-[44px] min-h-[44px] -mr-1 text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full flex items-center justify-center transition-colors cursor-pointer"
              title="Mark all read"
            >
              <MessageSquare className="w-5 h-5 stroke-[2.2]" />
            </button>
          )}
        </div>

        {/* Sub-Header Bar: Anti-Scam Green Bar in Wallet (Screenshot 4), Trust Bar in Inbox/Promotions */}
        {section === 'wallet' ? (
          <div className="bg-[#007c3e] text-white px-4 py-2 text-[11px] sm:text-xs font-bold flex items-center justify-center gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-100" />
            <span className="line-clamp-2 max-w-4xl">
              {isBn
                ? 'প্রতারণা ও ভুয়া মেসেজ থেকে সতর্ক থাকুন। Market places কখনো SMS বা অতিরিক্ত ফি দাবি করে না।'
                : 'Be wary of scams and messages imitating Market places. We never ask customers for extra fees via SMS or external links.'}
            </span>
          </div>
        ) : (
          <div
            onClick={() => onOpenTrustTab?.('delivery')}
            className="bg-[#fcfaf7] dark:bg-slate-800/80 px-4 py-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] font-bold text-slate-700 dark:text-slate-300 cursor-pointer"
          >
            <div className="max-w-4xl mx-auto w-full flex items-center justify-between">
              <div className="flex items-center gap-3 overflow-x-auto no-scrollbar">
                <span className="flex items-center gap-1 text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{t('freeShipping', language)}</span>
                </span>
                <span className="text-slate-300 dark:text-slate-700">|</span>
                <span className="flex items-center gap-1 text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span>
                    {isBn
                      ? 'সমস্যা হলে রিফান্ড আবেদন করা যাবে'
                      : isAr
                      ? 'استرداد عند وجود مشكلة'
                      : 'Refund if there is a problem'}
                  </span>
                </span>
              </div>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </div>
          </div>
        )}
      </div>

      {/* Main Scrollable Body (Full phone width edge-to-edge on mobile) */}
      <div className="flex-1 overflow-y-auto w-full max-w-4xl mx-auto pb-24">
        {section === 'inbox' && (
          <>
            <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              {/* Promotions Item */}
              <div
                onClick={() => setSection('promotions')}
                className="px-4 py-3.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-full bg-gradient-to-tr from-[#fb7701] to-amber-500 flex items-center justify-center text-white shrink-0 shadow-xs">
                    <Tag className="w-5 h-5 stroke-[2.3]" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                      <span>{isBn ? 'প্রমোশন ও ডিসকাউন্ট' : isAr ? 'العروض والتخفيضات' : 'Promotions'}</span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold truncate mt-0.5">
                      {latestNotif('promotions') ? (isBn ? latestNotif('promotions')!.titleBn : latestNotif('promotions')!.titleEn) : (isBn ? 'কুপন: WELCOME10 • MEGA100 • FREESHIP' : 'Coupons: WELCOME10 • MEGA100 • FREESHIP')}</div>
                  </div>
                </div>

                {rowMeta('promotions')}
              </div>

              {/* Orders & Shipping Item */}
              <div
                onClick={() => setSection('orders')}
                className="px-4 py-3.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-full bg-gradient-to-tr from-amber-500 to-orange-400 flex items-center justify-center text-white shrink-0 shadow-xs">
                    <Package className="w-5 h-5 stroke-[2.3]" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-black text-slate-900 dark:text-white">
                      {isBn ? 'অর্ডার ও শিপিং আপডেট' : isAr ? 'الطلبات والشحن' : 'Orders & Shipping'}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold truncate mt-0.5">
                      {latestNotif('orders') ? (isBn ? latestNotif('orders')!.titleBn : latestNotif('orders')!.titleEn) : (isBn ? 'আপনার অর্ডার লাইভ ট্র্যাক করুন' : 'Tap to track your live order shipments')}
                    </div>
                  </div>
                </div>

                {rowMeta('orders')}
              </div>

              {/* Credit Balance Item */}
              <div
                onClick={() => setSection('wallet')}
                className="px-4 py-3.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-full bg-gradient-to-tr from-[#fb7701] to-amber-600 flex items-center justify-center text-white shrink-0 shadow-xs">
                    <Wallet className="w-5 h-5 stroke-[2.3]" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                      <span>{isBn ? 'ক্রেডিট ব্যালেন্স' : isAr ? 'رصيد الحساب' : 'Credit balance'}</span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[11px] font-black tabular-nums">
                        {formatMoney(balance, language)}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold truncate mt-0.5">
                      {latestNotif('credit') ? (isBn ? latestNotif('credit')!.titleBn : latestNotif('credit')!.titleEn) : (isBn ? 'সুরক্ষিত ওয়ালেট, রিফান্ড ও ডিসকাউন্ট ক্রেডিট' : 'Wallet & refund balance')}
                    </div>
                  </div>
                </div>

                {rowMeta('credit')}
              </div>
            </div>

            {/* Previous messages accordion */}
            <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-center py-2.5">
              <button
                type="button"
                onClick={() => setShowPreviousMessages(!showPreviousMessages)}
                className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white transition-colors cursor-pointer"
              >
                <span>
                  {isBn ? 'পূর্ববর্তী মেসেজসমূহ' : isAr ? 'الرسائل السابقة' : 'Previous messages'}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${showPreviousMessages ? 'rotate-180' : ''}`}
                />
              </button>
              {showPreviousMessages && (
                <div className="p-3 text-left space-y-2">
                  {notifications.length === 0 ? (
                    <div className="text-xs text-slate-400 text-center">
                      {currentUser
                        ? (isBn ? 'এখনো কোনো মেসেজ নেই। অফার, অর্ডার বা ক্রেডিটের খবর এলে এখানে দেখা যাবে।' : 'No messages yet. Offer, order and credit updates will appear here.')
                        : (isBn ? 'লগইন করলে আপনার অফার, অর্ডার ও ক্রেডিটের মেসেজ এখানে দেখা যাবে। অফার দেখতে লগইন লাগবে না।' : 'Log in to see your offer, order and credit messages here. Viewing offers needs no login.')}
                    </div>
                  ) : notifications.slice(0, 20).map((n) => (
                    <div key={n.id} className="flex items-start justify-between gap-2 bg-slate-50 dark:bg-slate-800 rounded-xl px-3 py-2">
                      <div className="min-w-0">
                        <div className="text-xs font-black truncate">{isBn ? n.titleBn : n.titleEn}</div>
                        <div className="text-[11px] text-slate-500 truncate">{isBn ? n.bodyBn : n.bodyEn}</div>
                      </div>
                      <div className="text-[10px] text-slate-400 shrink-0">{fmtWhen(n.createdAt)}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Support Center */}
            <div
              onClick={() => onOpenSupportCenter?.()}
              className="p-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-orange-50 dark:bg-slate-800 border border-orange-200 dark:border-slate-700 flex items-center justify-center text-[#fb7701]">
                  <Headphones className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs sm:text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                    <span>
                      {isBn
                        ? 'Market places সাপোর্ট সেন্টার'
                        : isAr
                        ? 'مركز دعم Market places'
                        : 'Market places Support Center'}
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isBn
                      ? 'হ্যালো, আমরা আপনাকে কীভাবে সাহায্য করতে পারি?'
                      : isAr
                      ? 'مرحباً، كيف يمكننا مساعدتك اليوم؟'
                      : 'Hi, how can we help you today?'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenSupportCenter?.();
                }}
                className="px-3.5 py-2 bg-[#fb7701] hover:bg-[#e65100] text-white text-xs font-black rounded-full transition-colors cursor-pointer shadow-xs shrink-0"
              >
                {isBn ? 'সাপোর্ট' : isAr ? 'الدعم' : 'Support'}
              </button>
            </div>

            {/* Free item waiting -> gift game in Promotions (honest: condition + admin approval) */}
            <div
              onClick={() => setSection('promotions')}
              className="p-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-emerald-600 flex items-center justify-center text-white shrink-0 shadow-xs">
                  <Gift className="w-5 h-5 stroke-[2.3]" />
                </div>
                <div>
                  <div className="text-sm font-black text-slate-900 dark:text-white">{isBn ? 'ফ্রি গিফট অপেক্ষা করছে' : 'Free gift waiting'}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold">{isBn ? '৫টা গিফট বেছে কয়েন জমালেই আবেদন যাবে — লগইন লাগবে না' : 'Pick 5 gifts and collect coins to apply — no login needed'}</div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
            </div>

            {/* Recommended Feed underneath */}
            <div className="p-3 sm:p-4 space-y-3">
              <h2 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                <Zap className="w-4 h-4 text-[#fb7701] fill-[#fb7701]" />
                <span>
                  {isBn ? 'আপনার জন্য সুপারিশকৃত পণ্য' : isAr ? 'موصى به لك' : 'Recommended for you'}
                </span>
              </h2>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
                {products.slice(0, 6).map((prod) => (
                  <ProductGridCard
                    key={prod.id}
                    product={prod}
                    language={language}
                    onProductClick={onOpenProductDetail}
                    onOrderClick={onQuickOrder || (() => {})}
                    onAddToCart={onAddToCart}
                    onEditClick={() => {}}
                    onDeleteClick={() => {}}
                    onReviewClick={onOpenReviews}
                    isAdmin={false}
                  />
                ))}
              </div>
            </div>
          </>
        )}

        {/* SUB-SECTION 1: PROMOTIONS PRODUCTS & BONUS SHOWCASE */}
        {section === 'promotions' && (
          <div className="p-3 sm:p-4 space-y-4">
            {renderNotifs('promotions')}
            <React.Suspense fallback={<div className="p-4 text-sm">{isBn?'অফার লোড হচ্ছে…':'Loading offers…'}</div>}><PromotionsHub isBn={isBn} currentUser={currentUser} onOpenReferral={onOpenReferral} onRequireLogin={onRequireLogin} /></React.Suspense>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#fb7701]" />
                <span>
                  {isBn ? 'প্রমোশন ও ডিসকাউন্টের সকল পণ্য' : isAr ? 'المنتجات الترويجية والعروض' : 'Promotional Sale Products'}
                </span>
              </h2>
              <span className="text-xs font-bold text-slate-500 tabular-nums">
                {toBengaliNumber(promoProducts.length, language)} {t('itemsCountLabel', language)}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
              {promoProducts.map((prod) => (
                <ProductGridCard
                  key={prod.id}
                  product={prod}
                  language={language}
                  onProductClick={onOpenProductDetail}
                  onOrderClick={onQuickOrder || (() => {})}
                  onAddToCart={onAddToCart}
                  onEditClick={() => {}}
                  onDeleteClick={() => {}}
                  onReviewClick={onOpenReviews}
                  isAdmin={false}
                />
              ))}
            </div>
          </div>
        )}

        {section === 'orders' && (
          <div className="p-3 sm:p-4 space-y-3">
            {notifBy('orders').length === 0 && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-4 py-5 text-center text-xs text-slate-500">
                {isBn ? 'এখনো অর্ডারের কোনো খবর নেই। অর্ডার করলে অবস্থার খবর এখানে আসবে।' : 'No order updates yet. Order status updates will appear here.'}
              </div>
            )}
            {renderNotifs('orders')}
            <button type="button" onClick={() => onOpenOrders?.()} className="w-full py-3 rounded-full bg-[#fb7701] text-white text-sm font-black cursor-pointer">
              {isBn ? 'আমার অর্ডার দেখুন / ট্র্যাক করুন' : 'View / track my orders'}
            </button>
          </div>
        )}

        {/* SUB-SECTION 2: CREDIT BALANCE & WALLET */}
        {section === 'wallet' && (
          <div className="bg-white dark:bg-slate-900 min-h-full">
            {notifBy('credit').length > 0 && <div className="p-3 sm:p-4 pb-0">{renderNotifs('credit')}</div>}
            {showWalletInfo && (
              <div className="mx-4 mt-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                {isBn
                  ? 'আপনার অর্ডারের রিফান্ড ও প্রমো বোনাস ক্রেডিট ব্যালেন্সে জমা হয়। যেকোনো অর্ডার চেকআউট করার সময় এটি ডিসকাউন্ট হিসেবে ব্যবহার করা যায়।'
                  : 'Market places Credit does not expire. Approved refunds and bonus rewards are added here and can be applied directly at checkout.'}
              </div>
            )}

            {/* Soft Sage / Mint Green Total Card (Screenshot 4 style) */}
            <div className="p-4">
              <div className="p-4 sm:p-5 rounded-2xl bg-[#eaf6ee] dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/60 space-y-1">
                <div className="text-xs sm:text-sm font-bold text-slate-800 dark:text-emerald-200">
                  {isBn ? 'মোট ব্যালেন্স:' : 'Total:'}
                </div>
                <div className="text-3xl sm:text-4xl font-black text-slate-950 dark:text-white tracking-tight tabular-nums">
                  {formatMoney(balance, language)}
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 pt-1">
                  {isBn
                    ? 'চেকআউটে ক্রেডিট ব্যবহার করে অর্ডারের মূল্য কমান'
                    : 'Apply credit at checkout to save on any order'}
                </p>
              </div>
            </div>

            {/* History Section */}
            <div className="px-4 pb-4 space-y-3 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-sm sm:text-base font-black text-slate-950 dark:text-white">
                {isBn ? 'হিস্ট্রি' : 'History'}
              </h2>

              {transactions.length === 0 ? (
                <div className="py-5 text-center text-xs text-slate-500 dark:text-slate-400">
                  {isBn
                    ? 'এখনো কোনো ক্রেডিট লেনদেন হয়নি। নিচে থেকে ফ্রি বোনাস ক্লেইম করুন।'
                    : 'No credit transactions yet. Claim available bonus credits below.'}
                </div>
              ) : (
                <>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {visibleTransactions.map((tx) => (
                      <div key={tx.id} className="py-3 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                              tx.type === 'credit'
                                ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-600'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {tx.type === 'credit' ? (
                              <ArrowDownLeft className="w-4 h-4" />
                            ) : (
                              <ArrowUpRight className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                              {tx.reason}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {new Date(tx.createdAt).toLocaleDateString()}
                            </div>
                          </div>
                        </div>

                        <span
                          className={`text-sm font-extrabold shrink-0 tabular-nums ${
                            tx.type === 'credit'
                              ? 'text-[#008248] dark:text-emerald-400'
                              : 'text-slate-950 dark:text-white'
                          }`}
                        >
                          {tx.type === 'credit' ? '+' : '-'}
                          {formatMoney(tx.amount, language)}
                        </span>
                      </div>
                    ))}
                  </div>

                  {transactions.length > 4 && (
                    <div className="pt-1 text-center">
                      <button
                        type="button"
                        onClick={() => setShowAllHistory(!showAllHistory)}
                        className="inline-flex items-center gap-1 px-5 py-2 rounded-full border border-slate-300 dark:border-slate-700 text-xs sm:text-sm font-bold text-slate-900 dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <span>
                          {showAllHistory
                            ? isBn
                              ? 'সংক্ষেপে দেখুন'
                              : 'Show less'
                            : isBn
                            ? 'সব হিস্ট্রি দেখুন'
                            : 'View all history'}
                        </span>
                        <ChevronRight
                          className={`w-4 h-4 transition-transform ${showAllHistory ? 'rotate-90' : ''}`}
                        />
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Recommended Products Grid right below Credit Balance (Screenshot 4) */}
            <div className="p-3 sm:p-4 space-y-3 bg-[#f7f7f7] dark:bg-slate-950">
              <h3 className="text-sm font-black text-slate-950 dark:text-white">
                {isBn ? 'ক্রেডিট দিয়ে কিনুন — জনপ্রিয় পণ্য' : 'Shop with your credit'}
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
                {products.slice(0, 6).map((prod) => (
                  <ProductGridCard
                    key={prod.id}
                    product={prod}
                    language={language}
                    onProductClick={onOpenProductDetail}
                    onOrderClick={onQuickOrder || (() => {})}
                    onAddToCart={onAddToCart}
                    onEditClick={() => {}}
                    onDeleteClick={() => {}}
                    onReviewClick={onOpenReviews}
                    isAdmin={false}
                  />
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-10 left-1/2 -translate-x-1/2 z-50 bg-slate-900/95 text-white text-xs font-bold px-4 py-2.5 rounded-full shadow-2xl flex items-center gap-2 pointer-events-none">
          <CheckCircle2 className="w-4 h-4 text-[#fb7701]" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
};
