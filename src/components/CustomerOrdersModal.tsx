import React, { useState, useRef } from 'react';
import { Order, User, Product, RefundClaim } from '../types';
import {
  ArrowLeft,
  Search,
  ChevronRight,
  ShieldCheck,
  Truck,
  CheckCircle2,
  Package,
  MapPin,
  Phone,
  X
} from 'lucide-react';
import {
  SupportedLanguage,
  formatMoney,
  getDistrictLabel,
  getProductTitle,
  getLocalizedStoredProductTitle,
  resolveBaseLang,
  t
} from '../utils/i18n';
import { toBengaliNumber } from '../utils/bengali';
import { useSubLayerBack } from '../utils/useBackNavigation';

interface CustomerOrdersModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  orders: Order[];
  products?: Product[];
  myOrderIds?: string[];
  isAdmin?: boolean;
  onReorderProduct?: (productTitle: string) => void;
  refundClaims?: RefundClaim[];
  onOpenRefundCenter?: (orderId?: string) => void;
  onCancelOrder?: (orderId: string, reason?: string) => Promise<{ ok: boolean; error?: string }>;
  language?: SupportedLanguage;
}

type OrderTab = 'all' | 'processing' | 'shipped' | 'delivered' | 'returns';

const normalizeDigits = (val?: string): string =>
  (val || '').replace(/\D/g, '').slice(-10);

export const CustomerOrdersModal: React.FC<CustomerOrdersModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  orders,
  products = [],
  myOrderIds = [],
  isAdmin = false,
  onReorderProduct,
  onCancelOrder,
  refundClaims = [],
  onOpenRefundCenter,
  language = 'en'
}) => {
  const [activeTab, setActiveTab] = useState<OrderTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTrackingOrder, setSelectedTrackingOrder] = useState<Order | null>(null);
  const [showRefundModal, setShowRefundModal] = useState<boolean>(false);
  const [refundDetailOrder, setRefundDetailOrder] = useState<Order | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [thumbErrors, setThumbErrors] = useState<Record<string, boolean>>({});
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancelReasonInput, setCancelReasonInput] = useState('');
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  // Phone back closes tracking/refund sheet first, not all of orders.
  useSubLayerBack(isOpen && !!selectedTrackingOrder, () => setSelectedTrackingOrder(null));
  useSubLayerBack(isOpen && showRefundModal, () => setShowRefundModal(false));
  useSubLayerBack(isOpen && !!refundDetailOrder, () => setRefundDetailOrder(null));

  if (!isOpen) return null;

  const baseLang = resolveBaseLang(language);
  const isBn = baseLang === 'bn';
  const isAr = baseLang === 'ar';

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const findMatchedProduct = (ord: Order): Product | undefined => {
    return products.find(
      (p) =>
        (ord.productId && p.id === ord.productId) ||
        p.title === ord.productTitle ||
        p.titleEn === ord.productTitle
    );
  };

  const userPhoneTail = currentUser?.type === 'phone' ? normalizeDigits(currentUser.identifier) : '';

  const scopedOrders = isAdmin
    ? orders
    : orders.filter((ord) => {
        if (currentUser?.id && ord.customerId === currentUser.id) return true;
        if (userPhoneTail && normalizeDigits(ord.customerPhone) === userPhoneTail) return true;
        if (myOrderIds.includes(ord.id)) return true;
        return false;
      });

  const filteredOrders = scopedOrders.filter((ord) => {
    if (activeTab === 'processing' && ord.status !== 'pending') return false;
    if (activeTab === 'shipped' && ord.status !== 'confirmed') return false;
    if (activeTab === 'delivered' && ord.status !== 'delivered') return false;
    if (activeTab === 'returns' && ord.status !== 'cancelled' && !refundClaims.some((c) => c.orderId === ord.id)) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const qNoHash = q.replace(/^#/, '');
      const matchedProduct = findMatchedProduct(ord);
      const localizedTitle = matchedProduct ? getProductTitle(matchedProduct, language).toLowerCase() : '';
      const englishTitle = matchedProduct?.titleEn?.toLowerCase() || '';
      const baseTitle = matchedProduct?.title?.toLowerCase() || '';

      return (
        ord.id.toLowerCase().includes(q) ||
        (qNoHash.length > 0 && ord.id.toLowerCase().includes(qNoHash)) ||
        ord.productTitle.toLowerCase().includes(q) ||
        localizedTitle.includes(q) ||
        englishTitle.includes(q) ||
        baseTitle.includes(q) ||
        ord.customerName.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const getStepNumber = (status: Order['status'], trackingStep?: number): number => {
    if (status === 'delivered') return 4;
    if (status === 'confirmed') return trackingStep && trackingStep >= 2 ? trackingStep : 3;
    if (status === 'pending') return 2;
    return 1;
  };

  const dateLocale = isBn ? 'bn-BD' : isAr ? 'ar-SA' : 'en-GB';

  return (
    <div className="mp-modal-root fixed inset-0 z-50 bg-[#f4f4f4] dark:bg-slate-950 flex flex-col overflow-hidden text-slate-900 dark:text-slate-100 font-sans animate-in slide-in-from-right duration-200">
      {/* Top Navigation Bar */}
      <div className="sticky top-0 z-30 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-4xl mx-auto px-4 h-12 flex items-center justify-between">
          <button
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] -ml-2 text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full flex items-center justify-center transition-colors cursor-pointer"
            title={t('back', language)}
          >
            <ArrowLeft className="w-6 h-6 stroke-[2.2]" />
          </button>

          <h1 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
            {t('myOrders', language)}
          </h1>

          <button
            type="button"
            onClick={() => searchInputRef.current?.focus()}
            className="min-w-[44px] min-h-[44px] -mr-2 text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full flex items-center justify-center transition-colors cursor-pointer"
            title={t('search', language)}
            aria-label={t('search', language)}
          >
            <Search className="w-5 h-5 stroke-[2.2]" />
          </button>
        </div>

        {/* Persistent Search Bar */}
        <div className="max-w-4xl mx-auto px-4 pb-2.5">
          <div className="relative flex items-center">
            <Search className="absolute left-3.5 w-4 h-4 text-slate-400 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isBn
                  ? 'পণ্যের নাম বা অর্ডার আইডি দিয়ে খুঁজুন...'
                  : isAr
                  ? 'ابحث باسم المنتج أو رقم الطلب...'
                  : 'Search by product name or order ID...'
              }
              aria-label={
                isBn
                  ? 'পণ্যের নাম বা অর্ডার আইডি দিয়ে খুঁজুন'
                  : isAr
                  ? 'ابحث باسم المنتج أو رقم الطلب'
                  : 'Search orders by product name or order ID'
              }
              className="w-full pl-9 pr-9 py-2 text-xs sm:text-sm font-medium bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 rounded-full border border-slate-200 dark:border-slate-700 outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-[#fb7701] transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  searchInputRef.current?.focus();
                }}
                aria-label={t('clearSearch', language)}
                className="absolute right-2.5 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-full hover:bg-slate-200/70 dark:hover:bg-slate-700 cursor-pointer transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Status Filter Tabs */}
        <div className="max-w-4xl mx-auto flex items-center justify-between px-2 overflow-x-auto no-scrollbar border-t border-slate-100 dark:border-slate-800/80">
          {[
            { id: 'all' as OrderTab, bn: 'সকল অর্ডার', ar: 'جميع الطلبات', en: 'All orders' },
            { id: 'processing' as OrderTab, bn: 'প্রসেসিং', ar: 'قيد المعالجة', en: 'Processing' },
            { id: 'shipped' as OrderTab, bn: 'শিপড', ar: 'تم الشحن', en: 'Shipped' },
            { id: 'delivered' as OrderTab, bn: 'ডেলিভার্ড', ar: 'تم التوصيل', en: 'Delivered' },
            { id: 'returns' as OrderTab, bn: 'রিফান্ডেড/রিটার্ন', ar: 'المستردة/المرتجعات', en: 'Refunded/Returns' }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex-1 py-2.5 px-2 text-center text-xs sm:text-[13px] font-bold relative transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === tab.id
                  ? 'text-slate-950 dark:text-white font-black'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
              }`}
            >
              {isBn ? tab.bn : isAr ? tab.ar : tab.en}
              {activeTab === tab.id && (
                <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-8 h-[2.5px] bg-slate-950 dark:bg-white rounded-full" />
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Main Body */}
      <div className="flex-1 overflow-y-auto max-w-4xl w-full mx-auto p-3 sm:p-4 space-y-3 pb-24">
        {/* Green Order Guarantee Strip */}
        <div
          onClick={() => setShowRefundModal(true)}
          className="bg-emerald-50/90 dark:bg-emerald-950/30 border border-emerald-200/90 dark:border-emerald-800/80 rounded-xl px-3 py-2 flex items-center justify-between gap-2 shadow-xs cursor-pointer hover:bg-emerald-100/70 transition-colors"
        >
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-800 dark:text-emerald-300 min-w-0">
            <span className="flex items-center gap-1 font-black shrink-0">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>{t('deliveryGuarantee', language)}</span>
            </span>
            <span className="text-emerald-300 dark:text-emerald-700">|</span>
            <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 truncate">
              {isBn
                ? 'সমস্যা হলে অর্ডার নম্বর দিয়ে রিফান্ড আবেদন • রিফান্ড = দামের ৭০%'
                : isAr
                ? 'طلب استرداد برقم الطلب • الاسترداد ٧٠٪ من السعر'
                : 'Refund with order number • Refund = 70% of price'}
            </span>
          </div>
          <ChevronRight className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
        </div>

        {/* Orders List */}
        {filteredOrders.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-8 text-center border border-slate-200 dark:border-slate-800 my-4 shadow-xs">
            <Package className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
            <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
              {searchQuery.trim()
                ? isBn
                  ? `"${searchQuery.trim()}" অনুযায়ী কোনো অর্ডার পাওয়া যায়নি`
                  : isAr
                  ? `لم يتم العثور على طلبات مطابقة لـ "${searchQuery.trim()}"`
                  : `No orders matching "${searchQuery.trim()}"`
                : isBn
                ? 'এই ক্যাটাগরিতে কোনো অর্ডার পাওয়া যায়নি'
                : isAr
                ? 'لم يتم العثور على طلبات في هذا القسم'
                : 'No orders found in this section'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {searchQuery.trim()
                ? isBn
                  ? 'অন্য পণ্যের নাম বা অর্ডার আইডি দিয়ে চেষ্টা করুন অথবা ফিল্টার পরিষ্কার করুন।'
                  : isAr
                  ? 'جرّب البحث باسم منتج آخر أو رقم طلب مختلف.'
                  : 'Try another product name or order ID, or clear the search.'
                : isBn
                ? 'হোমে ফিরে গিয়ে আপনার পছন্দের পণ্য অর্ডার করুন।'
                : isAr
                ? 'تصفح المتجر لاكتشاف منتجاتك المفضلة.'
                : 'Browse our store to find your favorite products.'}
            </p>
            {searchQuery.trim() ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setActiveTab('all');
                }}
                className="mt-4 px-5 py-2 bg-[#fb7701] hover:bg-[#e65100] text-white text-xs font-bold rounded-full shadow-xs cursor-pointer transition-transform active:scale-95"
              >
                {t('clearSearch', language)}
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="mt-4 px-5 py-2 bg-[#fb7701] hover:bg-[#e65100] text-white text-xs font-bold rounded-full shadow-xs cursor-pointer transition-transform active:scale-95"
              >
                {isBn ? 'শপিং শুরু করুন' : isAr ? 'ابدأ التسوق' : 'Start shopping'}
              </button>
            )}
          </div>
        ) : (
          filteredOrders.map((ord) => {
            const isDelivered = ord.status === 'delivered';
            const isCanceled = ord.status === 'cancelled';
            const formattedDate = new Date(ord.createdAt || Date.now()).toLocaleDateString(dateLocale, {
              day: 'numeric',
              month: 'short',
              year: 'numeric'
            });
            const claim = refundClaims.find((c) => c.orderId === ord.id);
            const matchedProduct = findMatchedProduct(ord);
            const displayProductTitle = matchedProduct
              ? getProductTitle(matchedProduct, language)
              : ord.productTitle;
            const thumbImage = matchedProduct?.image;
            const hasThumbError = thumbErrors[ord.id];

            return (
              <div
                key={ord.id}
                className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-xs space-y-3"
              >
                {/* Status Header */}
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800/80 pb-2.5">
                  <span className="text-xs sm:text-sm font-black text-slate-950 dark:text-white">
                    {claim
                      ? claim.status === 'approved' || claim.status === 'resolved'
                        ? isBn ? `রিফান্ড হয়েছে • ${formatMoney(claim.refundAmount || claim.requestedAmount, language)}` : `Refunded • ${formatMoney(claim.refundAmount || claim.requestedAmount, language)}`
                        : claim.status === 'rejected'
                        ? isBn ? 'রিফান্ড আবেদন বাতিল হয়েছে' : 'Refund request rejected'
                        : isBn ? 'রিফান্ড আবেদন অপেক্ষমাণ' : 'Refund requested • Pending'
                      : isDelivered
                      ? isBn
                        ? `${formattedDate}-এ ডেলিভার্ড`
                        : isAr
                        ? `تم التوصيل في ${formattedDate}`
                        : `Delivered on ${formattedDate}`
                      : isCanceled
                      ? isBn
                        ? 'অর্ডার বাতিল'
                        : isAr
                        ? 'تم الإلغاء'
                        : 'Canceled'
                      : ord.status === 'confirmed'
                      ? isBn
                        ? 'অন দ্য ওয়ে • ট্রানজিটে রয়েছে'
                        : isAr
                        ? 'تم الشحن • في الطريق'
                        : 'Shipped • In transit'
                      : isBn
                      ? 'প্রক্রিয়াধীন (Processing)'
                      : isAr
                      ? 'قيد المعالجة'
                      : 'Processing'}
                  </span>

                  <span className="text-[11px] font-mono text-slate-400">
                    #{ord.id.slice(-6)}
                  </span>
                </div>

                {/* Product Row with Real Matched Product Thumbnail + Package Fallback */}
                <div
                  className="flex items-center justify-between gap-3 cursor-pointer"
                  onClick={() => setSelectedTrackingOrder(ord)}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="relative w-16 h-16 rounded-xl bg-slate-100 dark:bg-slate-800 overflow-hidden shrink-0 border border-slate-200/60 dark:border-slate-700 flex items-center justify-center">
                      {thumbImage && !hasThumbError ? (
                        <img
                          src={thumbImage}
                          alt={displayProductTitle}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                          onError={() =>
                            setThumbErrors((prev) => ({ ...prev, [ord.id]: true }))
                          }
                        />
                      ) : (
                        <Package className="w-7 h-7 text-slate-400" />
                      )}
                      {ord.quantity > 1 && (
                        <div className="absolute bottom-1 right-1 bg-black/75 text-white text-[9px] font-black px-1 rounded">
                          x{toBengaliNumber(ord.quantity, language)}
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white line-clamp-2 leading-snug">
                        {displayProductTitle}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {getDistrictLabel(ord.district, language)}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            ord.paymentMethod === 'bkash'
                              ? 'bg-pink-50 dark:bg-pink-950/50 text-[#E2136E] dark:text-pink-300'
                              : ord.paymentMethod === 'nagad'
                              ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                              : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {ord.paymentMethod === 'bkash'
                            ? `${isBn ? 'বিকাশ' : 'bKash'}${ord.paymentTrxId ? ` · ${ord.paymentTrxId}` : ''}`
                            : ord.paymentMethod === 'nagad'
                            ? `${isBn ? 'নগদ' : 'Nagad'}${ord.paymentTrxId ? ` · ${ord.paymentTrxId}` : ''}`
                            : isBn
                            ? 'COD'
                            : 'COD'}
                        </span>
                        {ord.variantSummary && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                            {ord.variantSummary}
                          </span>
                        )}
                        {ord.couponCode && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-orange-50 dark:bg-orange-950/40 text-[#fb7701]">
                            {ord.couponCode}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Price & Items Count on Right */}
                  <div className="text-right shrink-0">
                    <div className="flex items-center justify-end gap-1 text-sm sm:text-base font-black text-slate-900 dark:text-white">
                      <span>{formatMoney(ord.totalAmount, language)}</span>
                      <ChevronRight className="w-4 h-4 text-slate-400" />
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">
                      {toBengaliNumber(ord.quantity || 1, language)} {t('itemsCountLabel', language)}
                    </div>
                  </div>
                </div>

                {/* Inline Customer Cancel Confirmation for Pending Orders */}
                {ord.status === 'pending' && confirmCancelId === ord.id && onCancelOrder && (
                  <div className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 rounded-xl p-3 space-y-2 text-xs">
                    <p className="font-bold text-red-700 dark:text-red-300">
                      {isBn
                        ? 'আপনি কি নিশ্চিত যে এই অর্ডারটি বাতিল করতে চান?'
                        : 'Are you sure you want to cancel this order?'}
                    </p>
                    <input
                      type="text"
                      value={cancelReasonInput}
                      onChange={(e) => setCancelReasonInput(e.target.value)}
                      placeholder={isBn ? 'বাতিলের কারণ (ঐচ্ছিক)' : 'Reason (optional)'}
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-red-200 dark:border-red-800 rounded-lg outline-none"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmCancelId(null);
                          setCancelReasonInput('');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold cursor-pointer"
                      >
                        {isBn ? 'না, থাক' : 'Keep Order'}
                      </button>
                      <button
                        type="button"
                        disabled={cancellingId === ord.id}
                        onClick={async () => {
                          setCancellingId(ord.id);
                          const res = await onCancelOrder(ord.id, cancelReasonInput.trim() || undefined);
                          setCancellingId(null);
                          setConfirmCancelId(null);
                          setCancelReasonInput('');
                          showToast(
                            res.ok
                              ? isBn
                                ? 'অর্ডার সফলভাবে বাতিল করা হয়েছে।'
                                : 'Order cancelled successfully.'
                              : res.error || (isBn ? 'অর্ডার বাতিল করা যায়নি।' : 'Could not cancel order.')
                          );
                        }}
                        className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold cursor-pointer disabled:opacity-50"
                      >
                        {cancellingId === ord.id
                          ? isBn
                            ? 'বাতিল হচ্ছে...'
                            : 'Cancelling...'
                          : isBn
                          ? 'হ্যাঁ, বাতিল করুন'
                          : 'Confirm Cancel'}
                      </button>
                    </div>
                  </div>
                )}

                {claim && (
                  <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl p-3 text-xs space-y-1">
                    <p className="font-black text-emerald-800 dark:text-emerald-300">{isBn ? 'রিফান্ড বিবরণ' : 'Refund details'} · #{claim.orderId}</p>
                    <p>{isBn ? 'পণ্যের দাম' : 'Product price'}: {formatMoney(claim.productPrice || ord.productPrice || ord.totalAmount, language)} · {isBn ? '৩০% বাদ' : '30% deducted'}: −{formatMoney(claim.deductionAmount || Math.round((claim.productPrice || ord.productPrice || 0) * 0.3), language)}</p>
                    <p className="font-black">{isBn ? 'আপনি পাবেন/পেয়েছেন' : 'You receive'}: {formatMoney(claim.refundAmount || claim.requestedAmount, language)} · {claim.status}</p>
                    <p className="text-slate-500">{new Date(claim.decidedAt || claim.createdAt).toLocaleDateString(dateLocale)}</p>
                  </div>
                )}
                {/* Canceled Refund Detail */}
                {isCanceled && (
                  <div className="bg-[#fffbf6] dark:bg-amber-950/20 border border-orange-200/80 dark:border-amber-900/40 rounded-xl p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between text-orange-600 dark:text-orange-400 font-extrabold text-[12px]">
                      <span>
                        {isBn
                          ? 'ক্যাশ অন ডেলিভারি আইটেম বাতিল। রিফান্ড ইস্যু হয়েছে'
                          : isAr
                          ? 'تم إلغاء الطلب وإصدار الاسترداد'
                          : 'Order canceled'}
                      </span>
                      <ChevronRight className="w-4 h-4" />
                    </div>
                    {ord.cancelReason && (
                      <p className="text-[11px] font-bold text-red-600 dark:text-red-400">
                        {isBn ? 'বাতিলের কারণ:' : isAr ? 'سبب الإلغاء:' : 'Reason:'} {ord.cancelReason}
                      </p>
                    )}
                    <p className="text-[11px] text-orange-800/90 dark:text-orange-300 leading-relaxed">
                      {formatMoney(ord.totalAmount, language)}{' '}
                      {isBn
                        ? 'মূল্যের অর্ডারটি বাতিল হিসেবে চিহ্নিত হয়েছে।'
                        : isAr
                        ? 'تم إلغاء هذا الطلب.'
                        : 'order has been marked cancelled.'}
                    </p>
                    <div className="text-[10px] text-slate-400 pt-0.5">
                      {isBn ? 'আপডেটের সময়:' : isAr ? 'تاريخ الطلب:' : 'Updated on'} {formattedDate}
                    </div>
                  </div>
                )}

                {/* Action Buttons Row */}
                <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-100 dark:border-slate-800/80 flex-wrap">
                  {ord.status === 'pending' && onCancelOrder && confirmCancelId !== ord.id && (
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmCancelId(ord.id);
                        setCancelReasonInput('');
                      }}
                      className="px-3 py-1.5 text-xs font-bold rounded-full border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                    >
                      {isBn ? 'অর্ডার বাতিল' : 'Cancel order'}
                    </button>
                  )}

                  <button
                    onClick={() => setSelectedTrackingOrder(ord)}
                    className="px-3.5 py-1.5 text-xs font-bold rounded-full border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    {isBn ? 'ট্র্যাক করুন' : isAr ? 'تتبع الطلب' : 'Track order'}
                  </button>

                  <button
                    onClick={() => claim || isCanceled ? setRefundDetailOrder(ord) : onOpenRefundCenter ? onOpenRefundCenter(ord.id) : setShowRefundModal(true)}
                    className="px-3.5 py-1.5 text-xs font-bold rounded-full border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    {claim || isCanceled
                      ? isBn
                        ? 'রিফান্ড বিবরণ'
                        : isAr
                        ? 'تفاصيل الاسترداد'
                        : 'Refund details'
                      : isBn
                      ? 'রিটার্ন/রিফান্ড'
                      : isAr
                      ? 'إرجاع/استرداد'
                      : 'Return/Refund'}
                  </button>

                  <button
                    onClick={() => {
                      if (onReorderProduct) {
                        onReorderProduct(ord.productTitle);
                      }
                      showToast(
                        isBn
                          ? 'পণ্যটি পুনরায় কার্টে যোগ করা হয়েছে!'
                          : isAr
                          ? 'تمت إعادة إضافة المنتج إلى السلة!'
                          : 'Item re-added to your cart!'
                      );
                    }}
                    className="px-4 py-1.5 text-xs font-black text-white bg-[#fb7701] hover:bg-[#e65100] rounded-full shadow-xs transition-transform active:scale-95 cursor-pointer"
                  >
                    {isBn ? 'আবার কিনুন' : isAr ? 'اشترِ مجدداً' : 'Buy this again'}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Live Tracking Modal */}
      {selectedTrackingOrder && (
        <div className="mp-modal-root fixed inset-0 z-50 bg-white dark:bg-slate-900 sm:bg-black/60 sm:backdrop-blur-xs flex items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
          <div className="w-full h-[100dvh] sm:h-auto sm:max-w-lg bg-white dark:bg-slate-900 rounded-none sm:rounded-3xl p-5 border-0 sm:border border-slate-200 dark:border-slate-800 shadow-none sm:shadow-2xl sm:max-h-[85vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Truck className="w-5 h-5 text-[#fb7701]" />
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  {t('orderTracking', language)}
                </h3>
              </div>
              <button
                onClick={() => setSelectedTrackingOrder(null)}
                className="p-1 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* 4-Step Visual Progress Bar */}
            <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 space-y-3">
              <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
                <span className="truncate pr-2">
                  {findMatchedProduct(selectedTrackingOrder)
                    ? getProductTitle(findMatchedProduct(selectedTrackingOrder)!, language)
                    : getLocalizedStoredProductTitle(selectedTrackingOrder.productId, selectedTrackingOrder.productTitle, language)}
                </span>
                <span className="text-emerald-600 dark:text-emerald-400 font-black shrink-0">
                  {toBengaliNumber(
                    getStepNumber(selectedTrackingOrder.status, selectedTrackingOrder.trackingStep),
                    language
                  )}
                  /{toBengaliNumber(4, language)}
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1 text-center text-[10px] font-bold">
                {[
                  { step: 1, label: t('trackStep1', language) },
                  { step: 2, label: t('trackStep2', language) },
                  { step: 3, label: t('trackStep3', language) },
                  { step: 4, label: t('trackStep4', language) }
                ].map((s) => {
                  const active =
                    getStepNumber(
                      selectedTrackingOrder.status,
                      selectedTrackingOrder.trackingStep
                    ) >= s.step;
                  return (
                    <div key={s.step} className="flex flex-col items-center">
                      <div
                        className={`w-7 h-7 rounded-full flex items-center justify-center mb-1 shadow-xs ${
                          active
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {active ? '✓' : toBengaliNumber(s.step, language)}
                      </div>
                      <span className="line-clamp-2">{s.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Delivery address & Courier Info */}
            <div className="text-xs space-y-2 bg-white dark:bg-slate-800 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700">
              <div className="flex items-start gap-2 text-slate-700 dark:text-slate-300">
                <MapPin className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">{t('deliveryAddress', language)}: </span>
                  <span>
                    {selectedTrackingOrder.deliveryAddress},{' '}
                    {getDistrictLabel(selectedTrackingOrder.district, language)}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                <Phone className="w-4 h-4 text-slate-400 shrink-0" />
                <div>
                  <span className="font-bold">{t('customerPhone', language)}: </span>
                  <span className="font-mono">{selectedTrackingOrder.customerPhone}</span>
                </div>
              </div>
            </div>

            <button
              onClick={() => setSelectedTrackingOrder(null)}
              className="w-full py-2.5 bg-slate-900 text-white dark:bg-white dark:text-slate-950 font-bold text-xs rounded-xl cursor-pointer"
            >
              {t('close', language)}
            </button>
          </div>
        </div>
      )}

      {refundDetailOrder && (() => { const c = refundClaims.find((x) => x.orderId === refundDetailOrder.id); const price = c?.productPrice || refundDetailOrder.productPrice || refundDetailOrder.totalAmount; const ded = c?.deductionAmount ?? Math.round(price * 0.3); const amt = c?.refundAmount ?? c?.requestedAmount ?? price - ded; return (
        <div className="mp-modal-root fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-5 space-y-3 max-h-[90dvh] overflow-y-auto">
            <div className="flex justify-between items-center"><h3 className="font-black">{isBn ? 'রিফান্ড বিবরণ' : 'Refund details'}</h3><button onClick={() => setRefundDetailOrder(null)} className="p-2 cursor-pointer"><X className="w-5 h-5" /></button></div>
            <p className="text-xs text-slate-500">#{refundDetailOrder.id} · {refundDetailOrder.productTitle}</p>
            <div className="text-sm space-y-2 bg-slate-50 dark:bg-slate-800 rounded-2xl p-4">
              <p className="flex justify-between"><span>{isBn ? 'পণ্যের দাম' : 'Product price'}</span><b>{formatMoney(price, language)}</b></p>
              <p className="flex justify-between"><span>{isBn ? '৩০% বাদ' : '30% deducted'}</span><b>−{formatMoney(ded, language)}</b></p>
              <p className="flex justify-between text-emerald-700 dark:text-emerald-300"><span>{isBn ? 'রিফান্ড পরিমাণ (৭০%)' : 'Refund amount (70%)'}</span><b>{formatMoney(amt, language)}</b></p>
              <p className="flex justify-between"><span>{isBn ? 'অবস্থা' : 'Status'}</span><b>{c ? c.status : refundDetailOrder.status}</b></p>
              {c && <p className="text-xs text-slate-500">{c.description}{c.adminNote ? ` · ${c.adminNote}` : ''}</p>}
              {!c && <p className="text-xs">{isBn ? 'এই অর্ডারে এখনো রিফান্ড আবেদন নেই। সমস্যা থাকলে Return/Refund থেকে আবেদন করুন।' : 'No refund claim yet for this order.'}</p>}
            </div>
            {!c && onOpenRefundCenter && <button onClick={() => onOpenRefundCenter(refundDetailOrder.id)} className="w-full py-3 bg-[#fb7701] text-white font-black rounded-full cursor-pointer">{isBn ? 'রিটার্ন/রিফান্ড আবেদন' : 'Return/Refund'}</button>}
          </div>
        </div>); })()}
      {/* Refund Details Modal */}
      {showRefundModal && (
        <div className="mp-modal-root fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-2xl space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-black text-sm">
                <CheckCircle2 className="w-5 h-5" />
                <span>
                  {isBn
                    ? 'রিফান্ড ও রিটার্ন প্রটেকশন'
                    : isAr
                    ? 'حماية الاسترجاع والاسترداد'
                    : 'Refund & Return Protection'}
                </span>
              </div>
              <button
                onClick={() => setShowRefundModal(false)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {isBn
                ? 'পণ্যে সমস্যা থাকলে অর্ডার নম্বর ও সমস্যার বিবরণ দিয়ে রিফান্ড আবেদন করুন। অনুমোদন হলে পণ্যের দামের ৩০% বাদ দিয়ে ৭০% রিফান্ড পাবেন।'
                : isAr
                ? 'إذا كانت هناك مشكلة، قدّم طلب استرداد برقم الطلب. عند الموافقة تحصل على ٧٠٪ من سعر المنتج.'
                : 'If there is a problem, apply for a refund with your order number and the issue. If approved, you receive 70% of the product price (30% deducted).'}
            </p>
            <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 rounded-xl text-xs text-emerald-800 dark:text-emerald-300 font-bold space-y-1">
              <div>
                ✔{' '}
                {isBn
                  ? 'অর্ডার নম্বর ও সমস্যা লিখে আবেদন'
                  : isAr
                  ? 'التقديم برقم الطلب ووصف المشكلة'
                  : 'Apply with order number + problem'}
              </div>
              <div>
                ✔{' '}
                {isBn
                  ? 'রিফান্ড = পণ্যের দাম − ৩০%'
                  : isAr
                  ? 'الاسترداد = السعر − ٣٠٪'
                  : 'Refund = price − 30%'}
              </div>
              <div>
                ✔{' '}
                {isBn
                  ? 'অনুমোদনের পর ওয়ালেটে রিফান্ড'
                  : isAr
                  ? 'الاسترداد في المحفظة بعد الموافقة'
                  : 'Wallet refund after approval'}
              </div>
            </div>
            <button
              onClick={() => setShowRefundModal(false)}
              className="w-full py-2 bg-[#fb7701] text-white font-bold text-xs rounded-xl shadow-xs cursor-pointer"
            >
              {isBn ? 'বুঝেছি' : isAr ? 'فهمت' : 'Got it'}
            </button>
          </div>
        </div>
      )}

      {/* Floating Action Toast */}
      {toastMessage && (
        <div className="fixed bottom-10 left-1/2 -translate-x-1/2 z-50 bg-slate-900/95 text-white text-xs font-bold px-4 py-2 rounded-full shadow-2xl flex items-center gap-2 animate-in fade-in duration-200 pointer-events-none">
          <CheckCircle2 className="w-4 h-4 text-[#fb7701]" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
};
