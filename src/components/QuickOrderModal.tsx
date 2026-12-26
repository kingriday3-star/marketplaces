import React, { useState } from 'react';
import { getDeviceIdentity } from '../utils/device';
import type { Product, Order, User, OrderLocation, SellerPaymentInfo } from '../types';
import { buildPaymentGroups } from '../utils/paymentSplits';
import { PaymentSplitNotice } from './PaymentSplitNotice';
import { formatTaka, toBengaliNumber, isRealBdNumber } from '../utils/bengali';
import { DISTRICTS } from '../data/initialProducts';
import {
  SupportedLanguage,
  t,
  getProductTitle,
  getProductDescription,
  getDistrictLabel,
  resolveBaseLang
} from '../utils/i18n';
import {
  calculateDeliveryCharge,
  evaluateCoupon,
  PUBLIC_COUPONS,
  COUPONS_ENABLED,
  FREE_SHIPPING_THRESHOLD,
  isValidBangladeshPhone,
  normalizeBangladeshPhone
} from '../utils/checkout';
import { referralFetch } from '../utils/referral';
import {
  X,
  ArrowLeft,
  ShoppingBag,
  Truck,
  MapPin,
  Phone,
  User as UserIcon,
  CheckCircle2,
  ShieldCheck,
  Navigation,
  ExternalLink,
  LocateFixed,
  AlertCircle,
  Tag,
  Wallet,
  Copy,
  Check
} from 'lucide-react';

interface QuickOrderModalProps {
  product: Product;
  onClose: () => void;
  onSuccess: (order: Order) => Promise<{ ok: boolean; error?: string } | void> | void;
  currentUser?: User | null;
  walletBalance?: number;
  walletKey?: string;
  initialVariant?: { color: string; model: string } | null;
  initialQuantity?: number;
  isOnline?: boolean;
  bkashNumber?: string;
  nagadNumber?: string;
  sellers?: SellerPaymentInfo[];
  language?: SupportedLanguage;
}

export const QuickOrderModal: React.FC<QuickOrderModalProps> = ({
  product,
  onClose,
  onSuccess,
  currentUser,
  walletBalance = 0,
  walletKey = 'guest-default',
  initialVariant = null,
  initialQuantity = 1,
  isOnline = true,
  bkashNumber = '',
  nagadNumber = '',
  sellers = [],
  language = 'en'
}) => {
  const maxStock = typeof product.stockLeft === 'number' ? product.stockLeft : undefined;
  const isOutOfStock = maxStock !== undefined && maxStock <= 0;

  const [quantity, setQuantity] = useState(() => {
    const base = Math.max(1, initialQuantity);
    return maxStock !== undefined && maxStock > 0 ? Math.min(base, maxStock) : base;
  });
  const [customerName, setCustomerName] = useState(currentUser?.name || '');
  const [customerPhone, setCustomerPhone] = useState(
    currentUser?.type === 'phone' ? currentUser.identifier : ''
  );
  const [deliveryAddress, setDeliveryAddress] = useState(currentUser?.address || '');
  const [district, setDistrict] = useState(
    currentUser?.district && DISTRICTS.includes(currentUser.district)
      ? currentUser.district
      : DISTRICTS[0]
  );
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<Order['paymentMethod']>('cod');
  const [paymentSenderPhone, setPaymentSenderPhone] = useState('');
  const [paymentTrxId, setPaymentTrxId] = useState('');
  const [copiedPayNum, setCopiedPayNum] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [useWalletCredit, setUseWalletCredit] = useState(false);
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState('');
  const [couponError, setCouponError] = useState('');
  const [personalCoupon, setPersonalCoupon] = useState<{ code: string; discount: number } | null>(null);

  // GPS Location Tracking State
  const [detectedLocation, setDetectedLocation] = useState<OrderLocation | null>(null);
  const [isDetectingLocation, setIsDetectingLocation] = useState(false);
  const [locationStatusMsg, setLocationStatusMsg] = useState<{
    text: string;
    isError?: boolean;
  } | null>(null);

  const baseLang = resolveBaseLang(language);
  const isBn = baseLang === 'bn';
  const isAr = baseLang === 'ar';

  const subtotal = product.price * quantity;
  const couponCheck = appliedCoupon
    ? (personalCoupon && personalCoupon.code === appliedCoupon
        ? { valid: true, code: appliedCoupon, discount: Math.min(personalCoupon.discount, subtotal), freeShipping: false, messageBn: `${appliedCoupon} প্রয়োগ হয়েছে`, messageEn: `${appliedCoupon} applied` }
        : evaluateCoupon(appliedCoupon, subtotal))
    : null;
  const couponDiscount = couponCheck && couponCheck.valid ? couponCheck.discount : 0;
  const deliveryCharge = calculateDeliveryCharge(district, subtotal, appliedCoupon);
  const rawTotal = Math.max(0, subtotal - couponDiscount + deliveryCharge);
  const creditApplied = useWalletCredit && walletBalance > 0 ? Math.min(walletBalance, rawTotal) : 0;
  const totalAmount = Math.max(0, rawTotal - creditApplied);

  const activeMerchantNumber = paymentMethod === 'bkash' ? bkashNumber : nagadNumber;

  const handleCopyPayNumber = () => {
    const cleanNum = activeMerchantNumber.replace(/[^\d+]/g, '');
    navigator.clipboard?.writeText(cleanNum).catch(() => {});
    setCopiedPayNum(true);
    setTimeout(() => setCopiedPayNum(false), 1800);
  };

  const handleApplyCoupon = async (rawCode?: string) => {
    setCouponError('');
    const target = (rawCode !== undefined ? rawCode : couponInput).trim().toUpperCase();
    if (!target) {
      setAppliedCoupon('');
      setPersonalCoupon(null);
      return;
    }
    if (target.startsWith('REF-')) {
      const r = await referralFetch('/api/referral/coupon/validate', { method: 'POST', body: JSON.stringify({ code: target, subtotal, district: district, ...getDeviceIdentity() }) });
      if (!r.valid) { setCouponError(r.error || (isBn ? 'কুপনটি চলবে না' : 'Coupon not valid')); return; }
      setPersonalCoupon({ code: target, discount: Number(r.discount) || 0 });
      setCouponInput(target);
      setAppliedCoupon(target);
      return;
    }
    setPersonalCoupon(null);
    const res = evaluateCoupon(target, subtotal);
    if (!res.valid) {
      setCouponError(isBn ? res.messageBn : res.messageEn);
      return;
    }
    setCouponInput(res.code);
    setAppliedCoupon(res.code);
  };

  // Handle GPS detection
  const handleDetectGPSLocation = () => {
    if (!navigator.geolocation) {
      setLocationStatusMsg({
        text: isBn
          ? 'আপনার ব্রাউজারে জিপিএস সুবিধা সমর্থিত নয়। দয়া করে নিচে ঠিকানা লিখুন।'
          : isAr
          ? 'خدمة تحديد المواقع غير مدعومة في متصفحك. يرجى كتابة العنوان يدوياً.'
          : 'GPS is not supported in your browser. Please enter your delivery address manually.',
        isError: true
      });
      return;
    }

    setIsDetectingLocation(true);
    setLocationStatusMsg({ text: t('gpsDetecting', language) });

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        const accuracy = Math.round(position.coords.accuracy);
        const mapUrl = `https://www.google.com/maps?q=${lat},${lng}`;

        const loc: OrderLocation = {
          lat,
          lng,
          accuracy,
          mapUrl
        };

        setDetectedLocation(loc);
        setIsDetectingLocation(false);
        setLocationStatusMsg({
          text: `${t('gpsSuccess', language)} (${lat.toFixed(4)}, ${lng.toFixed(4)})`
        });

        if (!deliveryAddress.trim()) {
          setDeliveryAddress(`[GPS: ${lat.toFixed(5)}, ${lng.toFixed(5)}] `);
        }
      },
      (error) => {
        setIsDetectingLocation(false);
        let errorText = isBn
          ? 'লোকেশন পাওয়া যায়নি। ব্রাউজারের লোকেশন পারমিশন এলাউ করুন।'
          : isAr
          ? 'تعذر الحصول على الموقع. يرجى تفعيل إذن الموقع أو كتابة العنوان.'
          : 'Unable to fetch location. Please allow permission or enter your address manually.';
        if (error.code === error.PERMISSION_DENIED) {
          errorText = isBn
            ? 'লোকেশন পারমিশন বন্ধ আছে। অনুগ্রহ করে পারমিশন চালু করুন অথবা সরাসরি ঠিকানা লিখুন।'
            : isAr
            ? 'تم رفض إذن الموقع. يرجى تفعيله من الإعدادات أو كتابة العنوان.'
            : 'Location permission denied. Enable location access or type your address.';
        }
        setLocationStatusMsg({ text: errorText, isError: true });
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0
      }
    );
  };

  // Verified server-backed order submission
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (isOutOfStock) {
      setFormError(isBn ? 'দুঃখিত, এই পণ্যটির স্টক বর্তমানে শেষ।' : 'Sorry, this product is currently out of stock.');
      return;
    }

    if (maxStock !== undefined && quantity > maxStock) {
      setFormError(
        isBn
          ? `সর্বোচ্চ ${toBengaliNumber(maxStock, language)}টি পণ্য অর্ডার করা যাবে।`
          : `Only ${maxStock} item(s) available in stock.`
      );
      return;
    }

    if (!isOnline) {
      setFormError(
        isBn
          ? 'অর্ডার জমা দিতে ইন্টারনেট সংযোগ চালু করুন।'
          : isAr
          ? 'يرجى الاتصال بالإنترنت لإرسال الطلب.'
          : 'Please connect to the internet to place your order.'
      );
      return;
    }

    if (!customerName.trim()) {
      setFormError(
        isBn
          ? 'অনুগ্রহ করে আপনার নাম লিখুন'
          : isAr
          ? 'يرجى إدخال اسمك الكامل'
          : 'Please enter your full name'
      );
      return;
    }

    const normalizedPhone = normalizeBangladeshPhone(customerPhone);
    if (!isValidBangladeshPhone(normalizedPhone)) {
      setFormError(
        isBn
          ? 'সঠিক বাংলাদেশী মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)'
          : isAr
          ? 'يرجى إدخال رقم هاتف بنغلاديشي صحيح (017XXXXXXXX)'
          : 'Please enter a valid 11-digit Bangladesh mobile number (e.g. 017XXXXXXXX)'
      );
      return;
    }

    if (!deliveryAddress.trim() || deliveryAddress.trim().length < 5) {
      setFormError(
        isBn
          ? 'অনুগ্রহ করে বিস্তারিত ডেলিভারি ঠিকানা প্রদান করুন'
          : isAr
          ? 'يرجى إدخال عنوان التوصيل بالتفصيل'
          : 'Please enter your detailed delivery address'
      );
      return;
    }

    let normalizedSenderPhone: string | undefined;
    if (paymentMethod === 'bkash' || paymentMethod === 'nagad') {
      normalizedSenderPhone = normalizeBangladeshPhone(paymentSenderPhone);
      if (!isValidBangladeshPhone(normalizedSenderPhone)) {
        setFormError(
          isBn
            ? `যে ${paymentMethod === 'bkash' ? 'বিকাশ' : 'নগদ'} নম্বর থেকে টাকা পাঠিয়েছেন সেই ১১ সংখ্যার নম্বর দিন।`
            : `Please enter the valid 11-digit ${paymentMethod === 'bkash' ? 'bKash' : 'Nagad'} sender number.`
        );
        return;
      }
      if (paymentTrxId.trim().length < 4) {
        setFormError(
          isBn
            ? 'সঠিক ট্রানজেকশন আইডি (TrxID) লিখুন।'
            : 'Please enter a valid Transaction ID (TrxID).'
        );
        return;
      }
    }

    setSubmitting(true);

    const variantSummary = initialVariant
      ? `${initialVariant.color} · ${initialVariant.model}`
      : undefined;

    const newOrder: Order = {
      id: `ORD-${Date.now().toString().slice(-6)}`,
      productId: product.id,
      productTitle: product.title,
      productPrice: product.price,
      quantity,
      items: [
        {
          productId: product.id,
          productTitle: product.title,
          unitPrice: product.price,
          quantity,
          variantSummary
        }
      ],
      deliveryCharge,
      totalAmount,
      customerName: customerName.trim(),
      customerPhone: normalizedPhone,
      deliveryAddress: deliveryAddress.trim(),
      district,
      notes: notes.trim(),
      paymentMethod,
      paymentSenderPhone: normalizedSenderPhone,
      paymentTrxId:
        paymentMethod === 'bkash' || paymentMethod === 'nagad'
          ? paymentTrxId.trim().toUpperCase()
          : undefined,
      status: 'pending',
      trackingStep: 1,
      location: detectedLocation
        ? {
            ...detectedLocation,
            address: `${deliveryAddress.trim()}, ${district}`
          }
        : undefined,
      createdAt: new Date().toISOString(),
      customerId: currentUser?.id,
      variantSummary,
      couponCode: couponCheck?.valid ? couponCheck.code : undefined,
      couponDiscount: couponDiscount > 0 ? couponDiscount : undefined,
      creditUsed: creditApplied > 0 ? creditApplied : undefined,
      walletKey: creditApplied > 0 ? walletKey : undefined
    };

    try {
      const result = await onSuccess(newOrder);
      if (result && !result.ok) {
        setFormError(result.error || (isBn ? 'অর্ডার জমা দেওয়া যায়নি। আবার চেষ্টা করুন।' : 'Could not submit order.'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mp-modal-root fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-white dark:bg-slate-900 sm:bg-slate-900/70 sm:backdrop-blur-xs overflow-y-auto">
      <div className="relative w-full min-h-[100dvh] sm:min-h-0 sm:max-w-xl bg-white dark:bg-slate-900 rounded-none sm:rounded-2xl shadow-none sm:shadow-2xl border-0 sm:border border-slate-200 dark:border-slate-800 overflow-hidden sm:my-6 text-slate-900 dark:text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-slate-200/80 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-all cursor-pointer active:scale-95 shrink-0"
              title={t('back', language)}
              aria-label="Back"
            >
              <ArrowLeft className="w-4 h-4 stroke-[2.5]" />
            </button>
            <ShoppingBag className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <h3 className="font-bold text-slate-900 dark:text-white text-base sm:text-lg">
              {t('quickOrder', language)}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            title={t('close', language)}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Product Summary Bar */}
        <div className="p-4 sm:p-5 bg-emerald-50/40 dark:bg-emerald-950/20 border-b border-emerald-100/60 dark:border-emerald-800/40 flex items-center gap-4">
          <img
            src={product.image}
            alt={getProductTitle(product, language)}
            className="w-16 h-16 object-cover rounded-lg border border-slate-200 dark:border-slate-700 shrink-0"
            referrerPolicy="no-referrer"
          />
          <div className="flex-1 min-w-0">
            <h4 className="font-bold text-slate-900 dark:text-white text-sm sm:text-base line-clamp-1">
              {getProductTitle(product, language)}
            </h4>
            {initialVariant && (
              <span className="inline-block text-[10px] font-bold bg-orange-100 dark:bg-orange-950/60 text-[#fb7701] px-2 py-0.5 rounded-full mt-0.5">
                {initialVariant.color} · {initialVariant.model}
              </span>
            )}
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 line-clamp-2 leading-relaxed">
              {getProductDescription(product, language)}
            </p>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center justify-between">
              <span>
                {t('price', language)}:{' '}
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  {formatTaka(product.price, language)}
                </span>
              </span>
              {subtotal >= FREE_SHIPPING_THRESHOLD && (
                <span className="text-[10px] font-black text-emerald-600 dark:text-emerald-400">
                  ✓ {t('freeDelivery', language)}
                </span>
              )}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <span>{isBn ? 'পরিমাণ:' : isAr ? 'الكمية:' : 'Quantity:'}</span>
                <div className="inline-flex items-center border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800">
                  <button
                    type="button"
                    disabled={quantity <= 1}
                    onClick={() => setQuantity(Math.max(1, quantity - 1))}
                    className="px-2.5 py-0.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 font-bold cursor-pointer disabled:opacity-40"
                  >
                    -
                  </button>
                  <span className="px-2.5 py-0.5 text-xs font-bold text-slate-900 dark:text-white">
                    {toBengaliNumber(quantity, language)}
                  </span>
                  <button
                    type="button"
                    disabled={isOutOfStock || (maxStock !== undefined && quantity >= maxStock)}
                    onClick={() =>
                      setQuantity((q) => (maxStock !== undefined ? Math.min(maxStock, q + 1) : q + 1))
                    }
                    className="px-2.5 py-0.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 font-bold cursor-pointer disabled:opacity-40"
                  >
                    +
                  </button>
                </div>
              </div>
              {maxStock !== undefined && (
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    isOutOfStock
                      ? 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                      : 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {isOutOfStock
                    ? isBn
                      ? 'স্টক শেষ'
                      : 'Out of Stock'
                    : isBn
                    ? `স্টকে আছে: ${toBengaliNumber(maxStock, language)}টি`
                    : `${maxStock} in stock`}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 max-h-[70vh] overflow-y-auto">
          {formError && (
            <div className="p-3 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs rounded-lg font-medium flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
              <UserIcon className="w-3.5 h-3.5 text-slate-500" />
              <span>{t('customerName', language)}</span> <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              placeholder={isBn ? 'যেমন: মোঃ সাকিব হোসেন' : isAr ? 'أدخل اسمك الكامل' : 'e.g. Full Name'}
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-slate-500" />
              <span>{t('customerPhone', language)}</span> <span className="text-red-500">*</span>
            </label>
            <input
              type="tel"
              required
              placeholder="017XXXXXXXX"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-slate-500" />
                <span>{t('deliveryArea', language)}</span>
              </label>
              <select
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                {DISTRICTS.map((dist, idx) => (
                  <option key={idx} value={dist}>
                    {getDistrictLabel(dist, language)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t('orderNotes', language)}
              </label>
              <input
                type="text"
                placeholder={isBn ? 'যেমন: সাইজ L, বিশেষ সময়' : isAr ? 'مثال: المقاس أو الموعد' : 'e.g. Size, time'}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          {/* GPS Location Tracker */}
          <div className="bg-sky-50/60 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/60 rounded-xl p-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-2">
              <div className="flex items-center gap-2">
                <LocateFixed className="w-4 h-4 text-[#0284c7] dark:text-sky-400" />
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  {t('gpsDetectLocation', language)}
                </span>
              </div>
              <button
                type="button"
                onClick={handleDetectGPSLocation}
                disabled={isDetectingLocation}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold rounded-lg shadow-2xs transition-all disabled:opacity-50 cursor-pointer"
              >
                <Navigation
                  className={`w-3.5 h-3.5 ${isDetectingLocation ? 'animate-spin' : ''}`}
                />
                <span>
                  {isDetectingLocation
                    ? t('gpsDetecting', language)
                    : t('gpsDetectLocation', language)}
                </span>
              </button>
            </div>

            {locationStatusMsg && (
              <div
                className={`text-xs p-2 rounded-lg mt-1 font-medium ${
                  locationStatusMsg.isError
                    ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                    : 'bg-sky-100/70 dark:bg-sky-900/40 text-sky-800 dark:text-sky-200 border border-sky-300 dark:border-sky-700'
                }`}
              >
                {locationStatusMsg.text}
              </div>
            )}

            {detectedLocation && (
              <div className="mt-2.5 p-2.5 bg-white dark:bg-slate-800 rounded-lg border border-sky-200 dark:border-sky-700/60 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white">GPS: </span>
                    <span>
                      {detectedLocation.lat.toFixed(5)}, {detectedLocation.lng.toFixed(5)}
                    </span>
                  </div>
                </div>
                <a
                  href={detectedLocation.mapUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-600 dark:text-sky-400 hover:underline shrink-0 bg-sky-50 dark:bg-sky-950/60 px-2 py-1 rounded"
                >
                  <span>{t('viewOnMap', language)}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-slate-500" />
              <span>{t('deliveryAddress', language)}</span> <span className="text-red-500">*</span>
            </label>
            <textarea
              required
              rows={2}
              placeholder={
                isBn
                  ? 'যেমন: বাড়ি ১২, রোড ৫, সেক্টর ৩, উত্তরা, ঢাকা'
                  : isAr
                  ? 'مثال: الشارع، الحي، رقم المنزل، المدينة'
                  : 'e.g. House 12, Road 5, Sector 3, City'
              }
              value={deliveryAddress}
              onChange={(e) => setDeliveryAddress(e.target.value)}
              className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 resize-none"
            />
          </div>

          {/* Payment Method Selector (COD / bKash / Nagad) */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
              <Wallet className="w-3.5 h-3.5 text-emerald-600" />
              <span>{isBn ? 'পেমেন্ট পদ্ধতি নির্বাচন করুন' : 'Payment Method'}</span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'cod', labelBn: 'ক্যাশ অন ডেলিভারি', labelEn: 'Cash on Delivery', accent: 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200' },
                  { id: 'bkash', labelBn: 'বিকাশ (bKash)', labelEn: 'bKash', accent: 'border-[#E2136E] bg-pink-50 dark:bg-pink-950/40 text-[#E2136E] dark:text-pink-300' },
                  { id: 'nagad', labelBn: 'নগদ (Nagad)', labelEn: 'Nagad', accent: 'border-[#F7941D] bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300' }
                ] as const
              ).map((opt) => {
                const active = paymentMethod === opt.id;
                const optDisabled = opt.id !== 'cod' && !isRealBdNumber(opt.id === 'bkash' ? bkashNumber : nagadNumber) && !sellers.some((x) => isRealBdNumber(opt.id === 'bkash' ? x.bkashNumber : x.nagadNumber));
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={optDisabled}
                    title={optDisabled ? (isBn ? 'নম্বর এখনো সেট করা হয়নি' : 'Number not set yet') : undefined}
                    onClick={() => setPaymentMethod(opt.id)}
                    className={`py-2 px-2 rounded-xl border text-[11px] font-bold transition-all cursor-pointer text-center ${
                      active
                        ? `${opt.accent} ring-1 ring-current`
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300'
                    }`}
                  >
                    {isBn ? opt.labelBn : opt.labelEn}
                  </button>
                );
              })}
            </div>

            {(!isRealBdNumber(bkashNumber) && !isRealBdNumber(nagadNumber)) && (
              <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300">{isBn ? 'ℹ️ বিকাশ/নগদ নম্বর এখনো সেট করা হয়নি — আপাতত ক্যাশ অন ডেলিভারিতে অর্ডার করুন।' : 'ℹ️ bKash/Nagad numbers are not set yet — please order with Cash on Delivery for now.'}</p>
            )}
            {(paymentMethod === 'bkash' || paymentMethod === 'nagad') && (
              <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-2.5 text-xs">
                <PaymentSplitNotice
                  groups={buildPaymentGroups([{ product, quantity }], sellers, bkashNumber, nagadNumber)}
                  method={paymentMethod}
                  shopBkash={bkashNumber}
                  shopNagad={nagadNumber}
                  isBn={isBn}
                />
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  {isBn
                    ? `উপরের হিসাব মতো টাকা Send Money করে আপনার নম্বর ও TrxID নিচে দিন (মোট ${formatTaka(totalAmount, language)}):`
                    : `Send money as shown above (total ${formatTaka(totalAmount, language)}), then enter your sender number & TrxID:`}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="tel"
                    required
                    value={paymentSenderPhone}
                    onChange={(e) => setPaymentSenderPhone(e.target.value)}
                    placeholder={isBn ? 'প্রেরকের নম্বর (017XXXXXXXX)' : 'Sender Phone (017XXXXXXXX)'}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none focus:border-emerald-500"
                  />
                  <input
                    type="text"
                    required
                    value={paymentTrxId}
                    onChange={(e) => setPaymentTrxId(e.target.value.toUpperCase())}
                    placeholder="TrxID (e.g. 9G5K2L8P)"
                    className="w-full px-3 py-2 text-xs font-mono uppercase bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Promo Coupon Box */}
              {COUPONS_ENABLED && (<>

          <div className="p-3 rounded-xl bg-orange-50/70 dark:bg-orange-950/20 border border-orange-200 dark:border-orange-900/50 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-200">
              <span className="flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5 text-[#fb7701]" />
                <span>{isBn ? 'প্রোমো কোড / কুপন' : 'Promo Code / Coupon'}</span>
              </span>
              {subtotal >= FREE_SHIPPING_THRESHOLD && (
                <span className="text-[10px] font-black text-emerald-600 dark:text-emerald-400">
                  {isBn ? 'ফ্রি ডেলিভারি আনলকড!' : 'Free Shipping Unlocked!'}
                </span>
              )}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={couponInput}
                onChange={(e) => {
                  setCouponInput(e.target.value.toUpperCase());
                  setCouponError('');
                }}
                placeholder={isBn ? 'কোড লিখুন (যেমন: WELCOME10)' : 'Enter code (e.g. WELCOME10)'}
                className="flex-1 px-3 py-1.5 text-xs font-bold uppercase bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#fb7701]"
              />
              <button
                type="button"
                onClick={() => handleApplyCoupon()}
                className="px-3.5 py-1.5 bg-[#fb7701] hover:bg-[#ff5000] text-white text-xs font-black rounded-lg cursor-pointer shrink-0"
              >
                {appliedCoupon && couponInput === appliedCoupon
                  ? isBn ? 'সক্রিয়' : 'Applied'
                  : isBn ? 'প্রয়োগ' : 'Apply'}
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PUBLIC_COUPONS.map((c) => (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => handleApplyCoupon(c.code)}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition-colors cursor-pointer ${
                    appliedCoupon === c.code
                      ? 'bg-[#fb7701] text-white border-[#fb7701]'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#fb7701]'
                  }`}
                >
                  {c.code} · {isBn ? c.titleBn : c.titleEn}
                </button>
              ))}
            </div>
            {couponError && (
              <p className="text-[11px] font-bold text-red-600 dark:text-red-400">{couponError}</p>
            )}
          </div>

          
              </>)}
              {/* Apply Credit Balance Toggle */}
          {walletBalance > 0 && (
            <label className="flex items-center justify-between p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 cursor-pointer text-xs">
              <span className="font-bold text-slate-800 dark:text-slate-200">
                {isBn
                  ? `ওয়ালেট ক্রেডিট ব্যবহার করুন (${formatTaka(walletBalance, language)})`
                  : `Apply Credit Balance (${formatTaka(walletBalance, language)})`}
              </span>
              <input
                type="checkbox"
                checked={useWalletCredit}
                onChange={(e) => setUseWalletCredit(e.target.checked)}
                className="w-4 h-4 accent-[#fb7701] cursor-pointer"
              />
            </label>
          )}

          {/* Pricing Summary */}
          <div className="p-3.5 bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-700 text-xs space-y-1.5">
            <div className="flex justify-between text-slate-600 dark:text-slate-300">
              <span>
                {t('subtotal', language)} ({toBengaliNumber(quantity, language)})
              </span>
              <span className="font-medium text-slate-900 dark:text-white">
                {formatTaka(subtotal, language)}
              </span>
            </div>
            {couponDiscount > 0 && (
              <div className="flex justify-between text-[#fb7701] font-bold">
                <span>
                  {isBn ? 'কুপন ছাড়' : 'Coupon Discount'} ({appliedCoupon})
                </span>
                <span>-{formatTaka(couponDiscount, language)}</span>
              </div>
            )}
            {couponCheck?.valid && couponCheck.freeShipping && (
              <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-bold">
                <span>{isBn ? 'কুপন' : 'Coupon'} ({appliedCoupon})</span>
                <span>{isBn ? 'ডেলিভারি ফ্রি' : 'Free delivery'}</span>
              </div>
            )}
            {couponCheck && !couponCheck.valid && appliedCoupon && (
              <div className="text-rose-600 font-bold">
                {isBn ? couponCheck.messageBn : couponCheck.messageEn}
              </div>
            )}
            <div className="flex justify-between text-slate-600 dark:text-slate-300">
              <span>{t('deliveryCharge', language)}</span>
              {deliveryCharge === 0 ? (
                <span className="font-black text-emerald-600 dark:text-emerald-400">FREE</span>
              ) : (
                <span className="font-medium text-slate-900 dark:text-white">
                  {formatTaka(deliveryCharge, language)}
                </span>
              )}
            </div>
            {creditApplied > 0 && (
              <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-bold">
                <span>{isBn ? 'ক্রেডিট ডিসকাউন্ট' : 'Credit Applied'}</span>
                <span>-{formatTaka(creditApplied, language)}</span>
              </div>
            )}
            <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex justify-between text-sm font-bold text-slate-900 dark:text-white">
              <span>{t('totalAmount', language)}</span>
              <span className="text-base text-emerald-600 dark:text-emerald-400 font-black">
                {formatTaka(totalAmount, language)}
              </span>
            </div>
          </div>

          {/* Trust reassurance */}
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              {paymentMethod === 'cod'
                ? t('cashOnDeliveryPromise', language)
                : isBn
                ? 'পেমেন্ট যাচাই হওয়া মাত্রই ডেলিভারি প্রক্রিয়া শুরু হবে।'
                : 'Order ships immediately after payment verification.'}
            </span>
          </div>

          {/* Buttons */}
          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {t('close', language)}
            </button>
            <button
              type="submit"
              disabled={submitting || isOutOfStock}
              className="inline-flex items-center gap-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-sm font-bold rounded-lg shadow-sm transition-all disabled:opacity-50 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {submitting
                  ? isBn
                    ? 'অর্ডার জমা হচ্ছে...'
                    : 'Placing Order...'
                  : t('confirmOrder', language)}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
