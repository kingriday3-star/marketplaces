import React, { useState, useEffect } from 'react';
import { getDeviceIdentity } from '../utils/device';
import { CartItem, Order, User, SellerPaymentInfo } from '../types';
import { buildPaymentGroups } from '../utils/paymentSplits';
import { PaymentSplitNotice } from './PaymentSplitNotice';
import { formatTaka, toBengaliNumber, isRealBdNumber } from '../utils/bengali';
import {
  SupportedLanguage,
  t,
  getProductTitle,
  getDistrictLabel,
  resolveBaseLang
} from '../utils/i18n';
import {
  calculateDeliveryCharge,
  evaluateCoupon,
  PUBLIC_COUPONS,
  COUPONS_ENABLED,
  FREE_SHIPPING_THRESHOLD,
  getCartItemKey,
  isValidBangladeshPhone,
  normalizeBangladeshPhone
} from '../utils/checkout';
import { referralFetch } from '../utils/referral';
import {
  X,
  ArrowLeft,
  ShoppingBag,
  Trash2,
  Plus,
  Minus,
  Truck,
  ShieldCheck,
  MapPin,
  ArrowRight,
  AlertCircle,
  Tag,
  Wallet,
  Copy,
  Check
} from 'lucide-react';
import { DISTRICTS } from '../data/initialProducts';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  cartItems: CartItem[];
  checkoutItems?: CartItem[];
  startInCheckout?: boolean;
  onUpdateQuantity: (targetKey: string, delta: number) => void;
  onRemoveItem: (targetKey: string) => void;
  onClearCart: (orderedKeys?: string[]) => void;
  onCheckoutSuccess: (order: Order) => Promise<{ ok: boolean; error?: string } | void> | void;
  currentUser?: User | null;
  walletBalance?: number;
  walletKey?: string;
  isOnline?: boolean;
  bkashNumber?: string;
  nagadNumber?: string;
  sellers?: SellerPaymentInfo[];
  language?: SupportedLanguage;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  isOpen,
  onClose,
  cartItems,
  checkoutItems,
  startInCheckout = false,
  onUpdateQuantity,
  onRemoveItem,
  onClearCart,
  onCheckoutSuccess,
  currentUser,
  walletBalance = 0,
  walletKey = 'guest-default',
  isOnline = true,
  bkashNumber = '',
  nagadNumber = '',
  sellers = [],
  language = 'en'
}) => {
  const [isCheckingOut, setIsCheckingOut] = useState(startInCheckout);
  const [customerName, setCustomerName] = useState(currentUser?.name || '');
  const [customerPhone, setCustomerPhone] = useState(
    currentUser?.type === 'phone' ? currentUser.identifier : ''
  );
  const [deliveryAddress, setDeliveryAddress] = useState(currentUser?.address || '');
  const [selectedDistrict, setSelectedDistrict] = useState(
    currentUser?.district && DISTRICTS.includes(currentUser.district)
      ? currentUser.district
      : DISTRICTS[0]
  );
  const [paymentMethod, setPaymentMethod] = useState<Order['paymentMethod']>('cod');
  const [paymentSenderPhone, setPaymentSenderPhone] = useState('');
  const [paymentTrxId, setPaymentTrxId] = useState('');
  const [copiedPayNum, setCopiedPayNum] = useState(false);

  const [location, setLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [gettingLocation, setGettingLocation] = useState(false);
  const [orderSubmitting, setOrderSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [useWalletCredit, setUseWalletCredit] = useState(false);
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState('');
  const [couponError, setCouponError] = useState('');
  const [personalCoupon, setPersonalCoupon] = useState<{ code: string; discount: number } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setIsCheckingOut(startInCheckout);
      setFormError('');
    }
  }, [isOpen, startInCheckout]);

  // Keep URL + title in sync with cart vs checkout step.
  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    const path = isCheckingOut ? '/checkout' : '/cart';
    if (window.location.pathname !== path) window.history.replaceState(window.history.state, '', path);
    document.title = isCheckingOut
      ? (language.split('-')[0] === 'bn' ? 'চেকআউট — Market places' : 'Checkout — Market places')
      : (language.split('-')[0] === 'bn' ? 'কার্ট — Market places' : 'Cart — Market places');
  }, [isOpen, isCheckingOut, language]);

  useEffect(() => {
    if (currentUser?.name && !customerName) {
      setCustomerName(currentUser.name);
    }
    if (currentUser?.type === 'phone' && !customerPhone) {
      setCustomerPhone(currentUser.identifier);
    }
    if (currentUser?.address && !deliveryAddress) {
      setDeliveryAddress(currentUser.address);
    }
    if (currentUser?.district && DISTRICTS.includes(currentUser.district)) {
      setSelectedDistrict(currentUser.district);
    }
  }, [currentUser, isOpen]);

  if (!isOpen) return null;

  const baseLang = resolveBaseLang(language);
  const isBn = baseLang === 'bn';
  const isAr = baseLang === 'ar';

  const activeCartItems =
    checkoutItems && checkoutItems.length > 0 ? checkoutItems : cartItems;

  const totalQuantity = activeCartItems.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = activeCartItems.reduce(
    (sum, item) => sum + item.product.price * item.quantity,
    0
  );
  const couponCheck = appliedCoupon
    ? (personalCoupon && personalCoupon.code === appliedCoupon
        ? { valid: true, code: appliedCoupon, discount: Math.min(personalCoupon.discount, subtotal), freeShipping: false, messageBn: `${appliedCoupon} প্রয়োগ হয়েছে`, messageEn: `${appliedCoupon} applied` }
        : evaluateCoupon(appliedCoupon, subtotal))
    : null;
  const couponDiscount = couponCheck && couponCheck.valid ? couponCheck.discount : 0;
  const deliveryCharge = subtotal > 0 ? calculateDeliveryCharge(selectedDistrict, subtotal, appliedCoupon) : 0;
  const rawTotal = subtotal > 0 ? Math.max(0, subtotal - couponDiscount + deliveryCharge) : 0;
  const creditApplied = useWalletCredit && walletBalance > 0 ? Math.min(walletBalance, rawTotal) : 0;
  const totalAmount = Math.max(0, rawTotal - creditApplied);
  const remainingForFreeShipping = Math.max(0, FREE_SHIPPING_THRESHOLD - subtotal);
  const freeShippingProgress = Math.min(100, Math.round((subtotal / FREE_SHIPPING_THRESHOLD) * 100));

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
      const r = await referralFetch('/api/referral/coupon/validate', { method: 'POST', body: JSON.stringify({ code: target, subtotal, district: selectedDistrict, ...getDeviceIdentity() }) });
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

  const handleGetLocation = () => {
    setFormError('');
    if (!navigator.geolocation) {
      setFormError(
        isBn
          ? 'আপনার ডিভাইসে জিপিএস সুবিধা নেই। অনুগ্রহ করে ঠিকানা লিখে দিন।'
          : isAr
          ? 'جهازك لا يدعم GPS. يرجى كتابة العنوان يدوياً.'
          : 'GPS is not supported on your device. Please type your address.'
      );
      return;
    }
    setGettingLocation(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocation({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude
        });
        setGettingLocation(false);
      },
      () => {
        setGettingLocation(false);
        setFormError(
          isBn
            ? 'লোকেশন পাওয়া যায়নি। অনুগ্রহ করে ঠিকানায় বিস্তারিত লিখে দিন।'
            : isAr
            ? 'لم يتم العثور على الموقع. يرجى إدخال العنوان بالتفصيل.'
            : 'Unable to fetch GPS location. Please type your delivery address.'
        );
      },
      { timeout: 8000 }
    );
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (activeCartItems.length === 0) {
      setFormError(isBn ? 'আপনার কার্টে কোনো পণ্য নেই।' : 'Your cart is empty.');
      return;
    }

    for (const item of activeCartItems) {
      if (typeof item.product.stockLeft === 'number') {
        if (item.product.stockLeft <= 0) {
          setFormError(
            isBn
              ? `"${getProductTitle(item.product, language)}" এর স্টক বর্তমানে শেষ। কার্ট থেকে বাদ দিন।`
              : `"${getProductTitle(item.product, language)}" is out of stock. Please remove it from cart.`
          );
          return;
        }
        if (item.quantity > item.product.stockLeft) {
          setFormError(
            isBn
              ? `"${getProductTitle(item.product, language)}" এর মাত্র ${toBengaliNumber(item.product.stockLeft, language)}টি স্টকে আছে।`
              : `Only ${item.product.stockLeft} left in stock for "${getProductTitle(item.product, language)}".`
          );
          return;
        }
      }
    }

    if (!isOnline) {
      setFormError(
        isBn
          ? 'অর্ডার জমা দিতে ইন্টারনেট সংযোগ চালু করুন।'
          : isAr
          ? 'يرجى الاتصال بالإنترنت لإرسال الطلب.'
          : 'Please connect to the internet to submit your order.'
      );
      return;
    }

    if (!customerName.trim() || !customerPhone.trim() || !deliveryAddress.trim()) {
      setFormError(
        isBn
          ? 'দয়া করে আপনার নাম, ফোন নম্বর এবং সম্পূর্ণ ঠিকানা লিখুন।'
          : isAr
          ? 'يرجى كتابة الاسم ورقم الهاتف والعنوان بالكامل.'
          : 'Please enter your name, phone number, and complete delivery address.'
      );
      return;
    }

    const normalizedPhone = normalizeBangladeshPhone(customerPhone);
    if (!isValidBangladeshPhone(normalizedPhone)) {
      setFormError(
        isBn
          ? 'সঠিক ১১ সংখ্যার বাংলাদেশী মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)।'
          : 'Please enter a valid 11-digit Bangladesh mobile number (e.g. 017XXXXXXXX).'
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
            : `Please enter a valid 11-digit ${paymentMethod === 'bkash' ? 'bKash' : 'Nagad'} sender number.`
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

    setOrderSubmitting(true);

    const firstTitle = getProductTitle(activeCartItems[0].product, language);
    const extraCount = activeCartItems.length - 1;
    const summaryTitle =
      activeCartItems.length === 1
        ? activeCartItems[0].product.title
        : isBn
        ? `${firstTitle} এবং আরও ${toBengaliNumber(extraCount, language)}টি পণ্য`
        : `${firstTitle} + ${extraCount} more`;

    const variantSummary = activeCartItems
      .map((item) => {
        const vLabel = item.selectedVariant
          ? ` (${item.selectedVariant.color}, ${item.selectedVariant.model})`
          : '';
        return `${item.product.title}${vLabel} x${item.quantity}`;
      })
      .join(' | ');

    const newOrder: Order = {
      id: `ORD-${Date.now().toString().slice(-6)}`,
      productId: activeCartItems[0]?.product.id || 'cart-order',
      productTitle: summaryTitle,
      productPrice: subtotal,
      quantity: activeCartItems.reduce((sum, i) => sum + i.quantity, 0),
      items: activeCartItems.map((item) => ({
        productId: item.product.id,
        productTitle: item.product.title,
        unitPrice: item.product.price,
        quantity: item.quantity,
        variantSummary: item.selectedVariant
          ? `${item.selectedVariant.color} · ${item.selectedVariant.model}`
          : undefined
      })),
      deliveryCharge,
      totalAmount,
      customerName: customerName.trim(),
      customerPhone: normalizedPhone,
      deliveryAddress: deliveryAddress.trim(),
      district: selectedDistrict,
      paymentMethod,
      paymentSenderPhone: normalizedSenderPhone,
      paymentTrxId:
        paymentMethod === 'bkash' || paymentMethod === 'nagad'
          ? paymentTrxId.trim().toUpperCase()
          : undefined,
      status: 'pending',
      trackingStep: 1,
      createdAt: new Date().toISOString(),
      customerId: currentUser?.id,
      variantSummary: variantSummary || undefined,
      couponCode: couponCheck?.valid ? couponCheck.code : undefined,
      couponDiscount: couponDiscount > 0 ? couponDiscount : undefined,
      creditUsed: creditApplied > 0 ? creditApplied : undefined,
      walletKey: creditApplied > 0 ? walletKey : undefined,
      location: location
        ? {
            lat: location.lat,
            lng: location.lng,
            address: deliveryAddress.trim(),
            mapUrl: `https://www.google.com/maps?q=${location.lat},${location.lng}`
          }
        : undefined
    };

    try {
      const result = await onCheckoutSuccess(newOrder);
      if (result && !result.ok) {
        setFormError(result.error || (isBn ? 'অর্ডার জমা দেওয়া যায়নি।' : 'Order submission failed.'));
        return;
      }
      const orderedKeys = activeCartItems.map((item) =>
        getCartItemKey(item.product.id, item.selectedVariant)
      );
      onClearCart(orderedKeys);
      setIsCheckingOut(false);
      setAppliedCoupon('');
      setCouponInput('');
      setPaymentTrxId('');
      onClose();
    } finally {
      setOrderSubmitting(false);
    }
  };

  return (
    <div className="mp-modal-root fixed inset-0 z-50 flex justify-end bg-slate-950/70 backdrop-blur-xs transition-opacity animate-in fade-in">
      <div className="w-full sm:max-w-lg bg-white dark:bg-slate-900 h-[100dvh] shadow-2xl flex flex-col border-0 sm:border-l border-slate-200 dark:border-slate-800 animate-in slide-in-from-right duration-250 text-slate-900 dark:text-slate-100">
        {/* Header */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800/70">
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
            <ShoppingBag className="w-5 h-5 text-[#fb7701] shrink-0" />
            <h3 className="font-bold text-base text-slate-900 dark:text-white">
              {t('shoppingCart', language)} ({toBengaliNumber(activeCartItems.reduce((s,i)=>s+i.quantity,0), language)})
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            title={t('close', language)}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Free Shipping Progress Strip */}
        {activeCartItems.length > 0 && (
          <div className="px-4 py-2.5 bg-emerald-50/70 dark:bg-emerald-950/30 border-b border-emerald-200/70 dark:border-emerald-900/50 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
              <span className="flex items-center gap-1">
                <Truck className="w-3.5 h-3.5 text-emerald-600" />
                {remainingForFreeShipping === 0 || Boolean(couponCheck?.freeShipping)
                  ? isBn
                    ? 'আপনার ফ্রি ডেলিভারি আনলক হয়েছে!'
                    : 'Free Shipping Unlocked!'
                  : isBn
                  ? `আরও ${formatTaka(remainingForFreeShipping, language)} শপিংয়ে ফ্রি ডেলিভারি!`
                  : `Add ${formatTaka(remainingForFreeShipping, language)} more for Free Shipping`}
              </span>
              <span>{freeShippingProgress}%</span>
            </div>
            <div className="w-full h-1.5 bg-emerald-200/60 dark:bg-emerald-950 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-600 transition-all duration-300 rounded-full"
                style={{ width: `${couponCheck?.freeShipping ? 100 : freeShippingProgress}%` }}
              />
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {activeCartItems.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <ShoppingBag className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto" />
              <h4 className="font-bold text-sm text-slate-700 dark:text-slate-300">
                {isBn
                  ? 'আপনার কার্ট খালি রয়েছে'
                  : isAr
                  ? 'سلتك فارغة حالياً'
                  : 'Your cart is empty'}
              </h4>
              <p className="text-xs text-slate-400">
                {isBn
                  ? 'পছন্দের পণ্য বেছে নিয়ে কার্টে যোগ করুন।'
                  : isAr
                  ? 'اختر منتجاتك المفضلة وأضفها إلى السلة.'
                  : 'Pick your favorite items and add them to cart.'}
              </p>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 bg-[#fb7701] text-white text-xs font-bold rounded-xl shadow-sm cursor-pointer"
              >
                {isBn ? 'শপিং চালিয়ে যান' : isAr ? 'متابعة التسوق' : 'Continue Shopping'}
              </button>
            </div>
          ) : !isCheckingOut ? (
            <div className="space-y-3">
              {activeCartItems.map((item) => {
                const cartKey = getCartItemKey(item.product.id, item.selectedVariant);
                const maxStock = typeof item.product.stockLeft === 'number' ? item.product.stockLeft : undefined;
                return (
                  <div
                    key={cartKey}
                    className="p-3 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center gap-3 shadow-xs"
                  >
                    <img
                      src={item.product.image}
                      alt={getProductTitle(item.product, language)}
                      referrerPolicy="no-referrer"
                      className="w-16 h-16 rounded-lg object-cover shrink-0 bg-slate-100"
                    />
                    <div className="flex-1 min-w-0">
                      <h5 className="font-bold text-xs text-slate-900 dark:text-white truncate">
                        {getProductTitle(item.product, language)}
                      </h5>
                      {item.selectedVariant && (
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold block truncate">
                          {item.selectedVariant.color} · {item.selectedVariant.model}
                        </span>
                      )}
                      <span className="text-xs font-bold text-[#fb7701] block mt-0.5">
                        {formatTaka(item.product.price, language)}
                      </span>
                      <div className="flex items-center gap-2 mt-1.5">
                        <button
                          type="button"
                          onClick={() => onUpdateQuantity(cartKey, -1)}
                          className="w-6 h-6 rounded-md bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center hover:bg-slate-200 text-xs cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="text-xs font-bold font-mono px-1">
                          {toBengaliNumber(item.quantity, language)}
                        </span>
                        <button
                          type="button"
                          disabled={maxStock !== undefined && item.quantity >= maxStock}
                          onClick={() => onUpdateQuantity(cartKey, 1)}
                          className="w-6 h-6 rounded-md bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center hover:bg-slate-200 text-xs cursor-pointer disabled:opacity-40"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveItem(cartKey)}
                      className="text-slate-400 hover:text-red-500 p-1.5 rounded-lg transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            /* Checkout Form */
            <form onSubmit={handlePlaceOrder} className="space-y-3 animate-in fade-in">
              {formError && (
                <div className="p-2.5 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs rounded-xl font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="p-3 bg-emerald-50 dark:bg-slate-800 border border-emerald-200 dark:border-slate-700 rounded-xl text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                <Truck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  {isBn
                    ? `${toBengaliNumber(totalQuantity, language)}টি আইটেম চেকআউটের জন্য নির্বাচিত`
                    : `${totalQuantity} item(s) ready for checkout`}
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                  {t('customerName', language)} *
                </label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder={isBn ? 'পুরো নাম' : isAr ? 'الاسم الكامل' : 'Full Name'}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:border-[#fb7701]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                  {t('customerPhone', language)} *
                </label>
                <input
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="017XXXXXXXX"
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:border-[#fb7701]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                  {t('deliveryArea', language)}
                </label>
                <select
                  value={selectedDistrict}
                  onChange={(e) => setSelectedDistrict(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:border-[#fb7701]"
                >
                  {DISTRICTS.map((d) => (
                    <option key={d} value={d}>
                      {getDistrictLabel(d, language)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                  {t('deliveryAddress', language)} *
                </label>
                <textarea
                  rows={2}
                  required
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  placeholder={
                    isBn
                      ? 'বাড়ি/রোড নং, এলাকা, থানা...'
                      : isAr
                      ? 'رقم المنزل، الشارع، الحي، المدينة...'
                      : 'House/Road No, Area, City...'
                  }
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:border-[#fb7701]"
                />
              </div>

              {/* Payment Method Selector */}
              <div className="p-3 bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                  <Wallet className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{isBn ? 'পেমেন্ট পদ্ধতি' : 'Payment Method'}</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'cod', labelBn: 'ক্যাশ অন ডেলিভারি', labelEn: 'COD' },
                      { id: 'bkash', labelBn: 'বিকাশ (bKash)', labelEn: 'bKash' },
                      { id: 'nagad', labelBn: 'নগদ (Nagad)', labelEn: 'Nagad' }
                    ] as const
                  ).map((opt) => {
                    const optDisabled = opt.id !== 'cod' && !isRealBdNumber(opt.id === 'bkash' ? bkashNumber : nagadNumber) && !sellers.some((x) => isRealBdNumber(opt.id === 'bkash' ? x.bkashNumber : x.nagadNumber));
                    return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={optDisabled}
                      title={optDisabled ? (isBn ? 'নম্বর এখনো সেট করা হয়নি' : 'Number not set yet') : undefined}
                      onClick={() => setPaymentMethod(opt.id)}
                      className={`py-2 px-1.5 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                        paymentMethod === opt.id
                          ? 'border-[#fb7701] bg-orange-50 dark:bg-orange-950/40 text-[#fb7701]'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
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
                  <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-2 text-xs">
                    <PaymentSplitNotice
                      groups={buildPaymentGroups(activeCartItems, sellers, bkashNumber, nagadNumber)}
                      method={paymentMethod}
                      shopBkash={bkashNumber}
                      shopNagad={nagadNumber}
                      isBn={isBn}
                    />
                    <input
                      type="tel"
                      required
                      value={paymentSenderPhone}
                      onChange={(e) => setPaymentSenderPhone(e.target.value)}
                      placeholder={isBn ? 'প্রেরকের নম্বর (017XXXXXXXX)' : 'Sender Phone'}
                      className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none"
                    />
                    <input
                      type="text"
                      required
                      value={paymentTrxId}
                      onChange={(e) => setPaymentTrxId(e.target.value.toUpperCase())}
                      placeholder="TrxID (e.g. 9G5K2L8P)"
                      className="w-full px-2.5 py-1.5 text-xs font-mono uppercase bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg outline-none"
                    />
                  </div>
                )}
              </div>

              {/* Promo Coupon Section */}
              {COUPONS_ENABLED && (<>

              <div className="p-3 bg-orange-50/70 dark:bg-slate-800/70 rounded-xl border border-orange-200/80 dark:border-slate-700 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-200">
                  <span className="flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-[#fb7701]" />
                    <span>{isBn ? 'প্রোমো / ডিসকাউন্ট কুপন' : 'Promo Coupon'}</span>
                  </span>
                  {appliedCoupon && (
                    <button
                      type="button"
                      onClick={() => {
                        setAppliedCoupon('');
                        setCouponInput('');
                        setCouponError('');
                      }}
                      className="text-[11px] text-rose-600 hover:underline cursor-pointer"
                    >
                      {isBn ? 'বাতিল' : 'Remove'}
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    placeholder="WELCOME10 / MEGA100"
                    className="flex-1 px-2.5 py-1.5 text-xs font-mono uppercase bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg outline-none focus:border-[#fb7701]"
                  />
                  <button
                    type="button"
                    onClick={() => handleApplyCoupon()}
                    className="px-3 py-1.5 bg-[#fb7701] hover:bg-[#e65100] text-white text-xs font-bold rounded-lg cursor-pointer"
                  >
                    {isBn ? 'প্রয়োগ' : 'Apply'}
                  </button>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {PUBLIC_COUPONS.map((c) => (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => handleApplyCoupon(c.code)}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold border cursor-pointer transition-colors ${
                        appliedCoupon === c.code
                          ? 'bg-[#fb7701] text-white border-[#fb7701]'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#fb7701]'
                      }`}
                    >
                      {c.code}
                    </button>
                  ))}
                </div>

                {couponError && (
                  <p className="text-[11px] text-rose-600 font-bold">{couponError}</p>
                )}
              </div>

              
              </>)}
              {/* GPS Auto location */}
              <button
                type="button"
                onClick={handleGetLocation}
                disabled={gettingLocation}
                className={`w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border transition-all cursor-pointer ${
                  location
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-200'
                }`}
              >
                <MapPin className="w-3.5 h-3.5 text-red-500" />
                <span>
                  {gettingLocation
                    ? t('gpsDetecting', language)
                    : location
                    ? `✓ ${t('gpsSuccess', language)}`
                    : t('gpsDetectLocation', language)}
                </span>
              </button>

              {/* Apply Credit Balance Toggle */}
              {walletBalance > 0 && (
                <label className="flex items-center justify-between p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 cursor-pointer text-xs">
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    {isBn
                      ? `ক্রেডিট ব্যালেন্স ব্যবহার করুন (${formatTaka(walletBalance, language)})`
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

              <div className="p-2.5 bg-slate-50 dark:bg-slate-800 rounded-xl text-xs space-y-1">
                <div className="flex justify-between text-slate-600 dark:text-slate-300">
                  <span>{t('subtotal', language)}</span>
                  <span>{formatTaka(subtotal, language)}</span>
                </div>
                {couponDiscount > 0 && (
                  <div className="flex justify-between text-emerald-600 font-bold">
                    <span>{isBn ? `কুপন ছাড় (${appliedCoupon})` : `Coupon (${appliedCoupon})`}</span>
                    <span>-{formatTaka(couponDiscount, language)}</span>
                  </div>
                )}
                {couponCheck?.valid && couponCheck.freeShipping && (
                  <div className="flex justify-between text-emerald-600 font-bold">
                    <span>{isBn ? `কুপন (${appliedCoupon})` : `Coupon (${appliedCoupon})`}</span>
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
                  <span>
                    {deliveryCharge === 0
                      ? isBn
                        ? 'ফ্রি (৳০)'
                        : 'FREE'
                      : formatTaka(deliveryCharge, language)}
                  </span>
                </div>
                {creditApplied > 0 && (
                  <div className="flex justify-between text-emerald-600 font-bold">
                    <span>{isBn ? 'ক্রেডিট ডিসকাউন্ট' : 'Credit Applied'}</span>
                    <span>-{formatTaka(creditApplied, language)}</span>
                  </div>
                )}
                <div className="flex justify-between font-black text-slate-900 dark:text-white pt-1 border-t border-slate-200 dark:border-slate-700">
                  <span>{t('totalAmount', language)}</span>
                  <span className="text-[#fb7701]">{formatTaka(totalAmount, language)}</span>
                </div>
              </div>

              <div className="pt-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsCheckingOut(false)}
                  className="px-4 py-2.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold rounded-xl cursor-pointer"
                >
                  {t('back', language)}
                </button>
                <button
                  type="submit"
                  disabled={orderSubmitting}
                  className="flex-1 py-2.5 bg-[#fb7701] hover:bg-[#e65100] disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-md flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>
                    {orderSubmitting
                      ? isBn
                        ? 'অর্ডার জমা হচ্ছে...'
                        : 'Submitting...'
                      : t('confirmOrder', language)}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Footer with totals */}
        {activeCartItems.length > 0 && !isCheckingOut && (
          <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 space-y-2.5">
            <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
              <span>{t('subtotal', language)}</span>
              <span className="font-bold">{formatTaka(subtotal, language)}</span>
            </div>
            <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
              <span>{t('deliveryCharge', language)}</span>
              <span className="font-bold">
                {deliveryCharge === 0
                  ? isBn
                    ? 'ফ্রি (৳০)'
                    : 'FREE'
                  : formatTaka(deliveryCharge, language)}
              </span>
            </div>
            <div className="flex justify-between text-sm font-black text-slate-900 dark:text-white pt-2 border-t border-slate-200 dark:border-slate-700">
              <span>{t('totalAmount', language)}</span>
              <span className="text-[#fb7701]">{formatTaka(totalAmount, language)}</span>
            </div>

            <button
              type="button"
              onClick={() => setIsCheckingOut(true)}
              className="w-full py-3 bg-[#fb7701] hover:bg-[#e65100] text-white font-bold text-xs sm:text-sm rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>
                {isBn
                  ? 'চেকআউটে যান (COD / bKash / Nagad)'
                  : isAr
                  ? 'إتمام الشراء'
                  : 'Proceed to Checkout'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
