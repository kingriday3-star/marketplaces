import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Product, User, Review } from '../types';
import { formatTaka, toBengaliNumber } from '../utils/bengali';
import {
  SupportedLanguage,
  getCategoryName,
  getProductTitle,
  getProductDescription,
  getProductDetailField,
  getProductFeatures,
  resolveBaseLang,
  t
} from '../utils/i18n';
import { getProductRatingStats, getProductReviews, addProductReview } from '../utils/reviews';
import { getVariantOptionsForProduct, FREE_SHIPPING_THRESHOLD } from '../utils/checkout';
import { getProductShareUrl } from '../utils/storeUrl';
import { ProductGridCard } from './ProductGridCard';
import {
  ArrowLeft,
  Star,
  Truck,
  ShieldCheck,
  ShoppingCart,
  CheckCircle2,
  Share2,
  Sparkles,
  Check,
  Heart,
  Search,
  Minus,
  Plus,
  Ruler,
  ChevronRight,
  ChevronDown,
  Award,
  Flame,
  Send
} from 'lucide-react';

interface ProductDetailModalProps {
  isOpen: boolean;
  product: Product | null;
  allProducts?: Product[];
  currentUser?: User | null;
  onClose: () => void;
  onOrderNow: (
    product: Product,
    selectedVariant?: { color: string; model: string },
    quantity?: number
  ) => void;
  onAddToCart: (
    product: Product,
    selectedVariant?: { color: string; model: string },
    quantity?: number
  ) => void;
  onOpenReviews: (product: Product) => void;
  onSelectProduct?: (product: Product) => void;
  onOpenSearch?: () => void;
  onReviewAdded?: () => void;
  onRequireLogin?: () => void;
  isWishlisted?: boolean;
  onToggleWishlist?: (product: Product) => void;
  wishlistIds?: string[];
  publicSiteUrl?: string;
  language?: SupportedLanguage;
}

type DetailTab = 'overview' | 'reviews' | 'recommended';

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  isOpen,
  product,
  allProducts = [],
  currentUser = null,
  onClose,
  onOrderNow,
  onAddToCart,
  onOpenReviews,
  onSelectProduct,
  onOpenSearch,
  onReviewAdded,
  onRequireLogin,
  isWishlisted = false,
  onToggleWishlist,
  wishlistIds = [],
  publicSiteUrl,
  language = 'en'
}) => {
  const opts = getVariantOptionsForProduct(product);
  const [activeTab, setActiveTab] = useState<DetailTab>('overview');
  const [copiedShare, setCopiedShare] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [addedNotice, setAddedNotice] = useState(false);
  const [selectedColor, setSelectedColor] = useState(opts.colors[0]);
  const [selectedModel, setSelectedModel] = useState(opts.models[0]);
  const [quantity, setQuantity] = useState(1);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [showSizeGuide, setShowSizeGuide] = useState(false);
  const [showWhatsIncluded, setShowWhatsIncluded] = useState(false);

  // Inline review form state
  const [reviewsList, setReviewsList] = useState<Review[]>([]);
  const [newRating, setNewRating] = useState(5);
  const [newComment, setNewComment] = useState('');
  const [reviewerName, setReviewerName] = useState(currentUser?.name || '');
  const [reviewSubmittedNotice, setReviewSubmittedNotice] = useState(false);

  const scrollBodyRef = useRef<HTMLDivElement>(null);
  const overviewRef = useRef<HTMLDivElement>(null);
  const reviewsRef = useRef<HTMLDivElement>(null);
  const recommendedRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setImageError(false);
    const nextOpts = getVariantOptionsForProduct(product);
    setSelectedColor(nextOpts.colors[0]);
    setSelectedModel(nextOpts.models[0]);
    setQuantity(1);
    setActivePhotoIndex(0);
    setActiveTab('overview');
    setShowSizeGuide(false);
    setShowWhatsIncluded(false);
    if (product?.id) {
      setReviewsList(getProductReviews(product.id));
    }
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTo({ top: 0 });
    }
  }, [product?.id, product?.image]);

  useEffect(() => {
    if (currentUser?.name) {
      setReviewerName(currentUser.name);
    }
  }, [currentUser?.name]);

  const gallerySlides = useMemo(() => {
    if (!product?.image) return [];
    // Only real distinct images; never fabricate zoom slides of one photo.
    const srcs = Array.from(new Set((product.images && product.images.length ? product.images : [product.image]).filter(Boolean)));
    return srcs.map((src, i) => ({ id: `img-${i}`, src, imgClass: 'object-cover scale-100', labelBn: `ছবি ${i + 1}`, labelEn: `Photo ${i + 1}` }));
  }, [product?.image, product?.images]);

  const recommendedProducts = useMemo(() => {
    if (!product) return [];
    const sameCategory = allProducts.filter(
      (p) => p.id !== product.id && p.category === product.category
    );
    const others = allProducts.filter(
      (p) => p.id !== product.id && p.category !== product.category
    );
    return [...sameCategory, ...others].slice(0, 6);
  }, [allProducts, product]);

  if (!isOpen || !product) return null;

  const title = getProductTitle(product, language);
  const description = getProductDescription(product, language);
  const categoryName = getCategoryName(product.category, language);
  const stats = getProductRatingStats(product.id, product.rating, product.reviewCount);
  const baseLang = resolveBaseLang(language);
  const isBn = baseLang === 'bn';
  const isAr = baseLang === 'ar';

  const discountPercent =
    product.originalPrice && product.originalPrice > product.price
      ? Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)
      : 0;

  const savingsAmount =
    product.originalPrice && product.originalPrice > product.price
      ? product.originalPrice - product.price
      : 0;

  const soldText = product.soldCount ? `${product.soldCount.replace(/\s*sold/i, '').trim()} ${t('sold', language)}` : (isBn ? 'নতুন পণ্য' : 'New product');

  const currentVariant = { color: selectedColor, model: selectedModel };
  const activeSlide = gallerySlides[activePhotoIndex] || gallerySlides[0];
  const freeShipMin = formatTaka(FREE_SHIPPING_THRESHOLD, language);

  const scrollToSection = (tab: DetailTab) => {
    setActiveTab(tab);
    const target =
      tab === 'overview'
        ? overviewRef.current
        : tab === 'reviews'
        ? reviewsRef.current
        : recommendedRef.current;
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleCopyLink = async () => {
    if (typeof window === 'undefined') return;
    const shareUrl = getProductShareUrl(product.id, publicSiteUrl);
    if (navigator.share) {
      try {
        await navigator.share({ title, url: shareUrl });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleAddAndNotify = () => {
    onAddToCart(product, currentVariant, quantity);
    setAddedNotice(true);
    setTimeout(() => setAddedNotice(false), 2200);
  };

  const handleReviewSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) { onRequireLogin?.(); return; }
    if (!newComment.trim()) return;
    addProductReview(
      product.id,
      currentUser?.name || reviewerName.trim() || (isBn ? 'ক্রেতা' : 'Customer'),
      newRating,
      newComment,
      currentUser?.identifier
    );
    setReviewsList(getProductReviews(product.id));
    setNewComment('');
    setNewRating(5);
    setReviewSubmittedNotice(true);
    onReviewAdded?.();
    setTimeout(() => setReviewSubmittedNotice(false), 2500);
  };

  return (
    <div className="mp-modal-root fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-white dark:bg-slate-950 sm:bg-slate-950/75 sm:backdrop-blur-xs overflow-hidden animate-in fade-in duration-150">
      <div className="relative w-full h-[100dvh] sm:h-auto sm:max-h-[94vh] sm:max-w-2xl bg-white dark:bg-slate-900 rounded-none sm:rounded-3xl shadow-none sm:shadow-2xl border-0 sm:border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col text-slate-900 dark:text-slate-100">
        {/* Sticky Top Navigation Header (Temu Style: <  Overview | Reviews | Recommended  Search  Share) */}
        <div className="sticky top-0 z-30 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-2 sm:px-4 h-12 flex items-center justify-between gap-1 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 text-slate-900 dark:text-white flex items-center justify-center transition-all cursor-pointer shrink-0"
            title={t('back', language)}
            aria-label={t('back', language)}
          >
            <ArrowLeft className="w-5 h-5 stroke-[2.3]" />
          </button>

          {/* 3 Section Tabs */}
          <nav className="flex items-center justify-center gap-3 sm:gap-5 flex-1 min-w-0 overflow-x-auto scrollbar-none">
            {(
              [
                { id: 'overview', label: isBn ? 'ওভারভিউ' : isAr ? 'نظرة عامة' : 'Overview' },
                {
                  id: 'reviews',
                  label: `${isBn ? 'রিভিউ' : isAr ? 'التقييمات' : 'Reviews'} (${toBengaliNumber(stats.count, language)})`
                },
                { id: 'recommended', label: isBn ? 'সাজেস্টেড' : isAr ? 'مقترحات' : 'Recommended' }
              ] as const
            ).map((tabItem) => {
              const isActive = activeTab === tabItem.id;
              return (
                <button
                  key={tabItem.id}
                  type="button"
                  onClick={() => scrollToSection(tabItem.id)}
                  className={`relative py-2.5 text-xs sm:text-sm whitespace-nowrap transition-colors cursor-pointer ${
                    isActive
                      ? 'font-black text-slate-950 dark:text-white'
                      : 'font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span>{tabItem.label}</span>
                  {isActive && (
                    <span className="absolute bottom-0 left-1 right-1 h-0.5 bg-slate-950 dark:bg-white rounded-full" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Search & Share Actions */}
          <div className="flex items-center shrink-0">
            {onOpenSearch && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSearch();
                }}
                className="min-w-[40px] min-h-[44px] text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full flex items-center justify-center transition-colors cursor-pointer"
                title={t('search', language)}
                aria-label={t('search', language)}
              >
                <Search className="w-5 h-5 stroke-[2.2]" />
              </button>
            )}
            <button
              type="button"
              onClick={handleCopyLink}
              className="min-w-[40px] min-h-[44px] text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full flex items-center justify-center transition-colors cursor-pointer"
              title={t('share', language)}
              aria-label={t('share', language)}
            >
              {copiedShare ? (
                <Check className="w-5 h-5 text-emerald-600" />
              ) : (
                <Share2 className="w-5 h-5 stroke-[2.2]" />
              )}
            </button>
          </div>
        </div>

        {/* Scrollable Product Page Body */}
        <div ref={scrollBodyRef} className="flex-1 overflow-y-auto bg-[#f7f7f7] dark:bg-slate-950 pb-4">
          {/* SECTION 1: OVERVIEW */}
          <div ref={overviewRef} className="bg-white dark:bg-slate-900">
            {/* Edge-to-Edge Main Image Showcase */}
            <div className="relative w-full aspect-square sm:aspect-[4/3] bg-slate-100 dark:bg-slate-800 overflow-hidden">
              {!imageError && activeSlide?.src ? (
                <img
                  src={activeSlide.src}
                  alt={title}
                  referrerPolicy="no-referrer"
                  className={`w-full h-full transition-transform duration-300 ${activeSlide.imgClass}`}
                  onError={() => setImageError(true)}
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-6 text-slate-400">
                  <Sparkles className="w-12 h-12 mb-2 text-[#fb7701]" />
                  <span className="text-sm font-semibold">{categoryName}</span>
                </div>
              )}

              {/* Bottom-right Photo Counter */}
              {gallerySlides.length > 0 && (
                <div className="absolute bottom-3 right-3 bg-black/65 text-white text-[11px] font-bold px-2.5 py-0.5 rounded-full tabular-nums">
                  {toBengaliNumber(activePhotoIndex + 1, language)}/{toBengaliNumber(gallerySlides.length, language)}
                </div>
              )}

              {/* Top-left Quick Wishlist Toggle */}
              {onToggleWishlist && (
                <button
                  type="button"
                  onClick={() => onToggleWishlist(product)}
                  aria-label="Wishlist"
                  className="absolute top-3 right-3 w-10 h-10 rounded-full bg-white/90 dark:bg-slate-900/90 shadow-md flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer active:scale-95 transition-transform"
                >
                  <Heart
                    className={`w-5 h-5 ${isWishlisted ? 'fill-rose-500 text-rose-500' : ''}`}
                  />
                </button>
              )}
            </div>

            {/* Thumbnail Angle Switcher Strip */}
            {!imageError && gallerySlides.length > 1 && (
              <div className="px-3 py-2 flex items-center gap-2 overflow-x-auto scrollbar-none bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800">
                {gallerySlides.map((slide, idx) => (
                  <button
                    key={slide.id}
                    type="button"
                    onClick={() => setActivePhotoIndex(idx)}
                    className={`relative w-14 h-14 rounded-lg overflow-hidden shrink-0 border-2 cursor-pointer transition-all ${
                      activePhotoIndex === idx
                        ? 'border-slate-950 dark:border-white scale-105'
                        : 'border-slate-200 dark:border-slate-700 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={slide.src}
                      alt={slide.labelEn}
                      referrerPolicy="no-referrer"
                      className={`w-full h-full ${slide.imgClass}`}
                    />
                  </button>
                ))}
              </div>
            )}

            {/* Flush Full-Width Clearance / Free Shipping Promotional Banner */}
            <div className="w-full bg-gradient-to-r from-[#d9261c] via-[#e63e00] to-[#fb7701] text-white px-3.5 py-2 flex items-center justify-between gap-2 text-xs font-bold">
              <div className="flex items-center gap-2 min-w-0">
                <span className="bg-amber-300 text-slate-950 text-[10px] font-black uppercase px-2 py-0.5 rounded shrink-0">
                  {isBn ? 'ছাড়ের পণ্য' : 'Discounted'}
                </span>
                <span className="truncate flex items-center gap-1">
                  <Truck className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {isBn
                      ? `${freeShipMin}+ অর্ডারে সম্পূর্ণ ফ্রি ডেলিভারি`
                      : `Free delivery on orders of ${freeShipMin}+`}
                  </span>
                </span>
              </div>
              <ChevronRight className="w-4 h-4 shrink-0 opacity-90" />
            </div>

            {/* Main Core Details Block */}
            <div className="px-3.5 sm:px-5 pt-3 pb-4 space-y-3">
              {/* Green Warehouse Delivery Row */}
              <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 text-xs font-extrabold">
                <Truck className="w-4 h-4 shrink-0" />
                <span>
                  {isBn
                    ? 'ডেলিভারি: ২-৫ কর্মদিবস · চার্জ এলাকা অনুযায়ী, ৳১,৫০০+ অর্ডারে ফ্রি'
                    : isAr
                    ? 'التوصيل: 2-5 أيام عمل · مجاني للطلبات 1500৳+'
                    : 'Delivery: 2-5 working days · charge by district, free on ৳1,500+ orders'}
                </span>
              </div>

              {/* Title & Expandable Description Trigger */}
              <h2 className="text-base sm:text-lg font-bold text-slate-950 dark:text-white leading-snug">
                {title}
              </h2>

              {/* Seller & Rating Line */}
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="inline-flex items-center gap-1 bg-purple-700 text-white text-[10px] font-black px-2 py-0.5 rounded shrink-0">
                    <Award className="w-3 h-3" />
                    <span>{product.sellerName || (isBn ? 'স্টার সেলার' : 'Star seller')}</span>
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 truncate">
                    {categoryName}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => scrollToSection('reviews')}
                  className="flex items-center gap-1 font-bold text-slate-800 dark:text-slate-200 cursor-pointer shrink-0 tabular-nums"
                >
                  {stats.count > 0 ? (<>
                  <span>{toBengaliNumber(stats.average, language)}</span>
                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                  </>) : <span>{isBn ? 'রিভিউ নেই' : 'No reviews yet'}</span>}
                  <span className="text-slate-300 dark:text-slate-600">|</span>
                  <span className="text-slate-600 dark:text-slate-400">{soldText}</span>
                </button>
              </div>

              {/* Pricing Strip (Temu Style: Strikethrough + Bold Sale + % OFF + Stock Signal) */}
              <div className="flex flex-wrap items-baseline gap-2 pt-0.5 tabular-nums">
                {product.originalPrice && product.originalPrice > product.price && (
                  <span className="text-sm text-slate-400 line-through font-bold">
                    {formatTaka(product.originalPrice, language)}
                  </span>
                )}
                <span className="text-2xl sm:text-3xl font-black text-[#d9261c] dark:text-[#fb7701]">
                  {formatTaka(product.price, language)}
                </span>
                {discountPercent > 0 && (
                <span className="text-xs font-extrabold text-[#d9261c] dark:text-[#fb7701] border border-[#d9261c]/40 dark:border-[#fb7701]/40 px-1.5 py-0.5 rounded">
                  -{toBengaliNumber(discountPercent, language)}% OFF
                </span>)}
                {typeof product.stockLeft === 'number' && product.stockLeft > 0 && product.stockLeft <= 10 && (
                  <span className="text-[11px] font-extrabold text-[#b45309] dark:text-amber-400 border border-amber-300 dark:border-amber-700 px-1.5 py-0.5 rounded">
                    {isBn
                      ? `মাত্র ${toBengaliNumber(product.stockLeft, language)}টি বাকি`
                      : `${product.stockLeft} left in stock`}
                  </span>
                )}
              </div>

              {/* Warm Scarcity Strip ("Almost sold out, in carts") */}
              <div className="px-3 py-2 bg-[#fff7ed] dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 rounded-xl flex items-center justify-between text-xs font-bold text-slate-800 dark:text-amber-200">
                <div className="flex items-center gap-1.5">
                  <Flame className="w-4 h-4 text-[#fb7701] shrink-0" />
                  <span>
                    {isBn
                      ? 'ক্যাশ অন ডেলিভারি · সমস্যা হলে অর্ডার নম্বর + সমস্যা দিয়ে রিফান্ড আবেদন (দাম − ৩০%)'
                      : 'Cash on delivery · Refund: order number + problem (price − 30%)'}
                  </span>
                </div>
                <span className="text-[#fb7701] font-extrabold">{t('cashOnDelivery', language)}</span>
              </div>
            </div>

            {/* Visual Color Swatches, Size Selector & Qty Stepper Box */}
            <div className="mx-3.5 sm:mx-5 mb-4 p-3.5 sm:p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 space-y-3.5">
              {/* Color Swatches with Product Thumbnail Previews */}
              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-extrabold text-slate-800 dark:text-slate-200">
                    {isBn ? opts.colorLabelBn : opts.colorLabelEn}:{' '}
                    <span className="text-[#fb7701]">{selectedColor}</span>
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {opts.colors.map((c, idx) => {
                    const isSelected = selectedColor === c;
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setSelectedColor(c)}
                        className={`flex items-center gap-2 pr-3 pl-1.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer min-h-[44px] ${
                          isSelected
                            ? 'border-2 border-slate-950 dark:border-white bg-slate-50 dark:bg-slate-800 text-slate-950 dark:text-white shadow-xs'
                            : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-850 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <div className="w-7 h-7 rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-700 shrink-0">
                          {!imageError && product.image ? (
                            <img
                              src={product.image}
                              alt={c}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                              style={{ filter: idx === 1 ? 'brightness(1.08) saturate(0.8)' : idx === 2 ? 'sepia(0.25)' : undefined }}
                            />
                          ) : (
                            <Sparkles className="w-4 h-4 text-[#fb7701] m-1.5" />
                          )}
                        </div>
                        <span>{c}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Size / Model Selector + Size Guide */}
              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-extrabold text-slate-800 dark:text-slate-200">
                    {isBn ? opts.variantLabelBn : opts.variantLabelEn}:{' '}
                    <span className="text-[#fb7701]">{selectedModel}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowSizeGuide(!showSizeGuide)}
                    className="flex items-center gap-1 text-xs font-bold text-slate-700 dark:text-slate-300 hover:text-[#fb7701] cursor-pointer py-1 px-2 rounded-lg bg-slate-100 dark:bg-slate-800"
                  >
                    <Ruler className="w-3.5 h-3.5" />
                    <span>{isBn ? 'সাইজ গাইড' : 'Size guide'}</span>
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  {opts.models.map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setSelectedModel(v)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer min-h-[44px] min-w-[48px] ${
                        selectedModel === v
                          ? 'border-2 border-slate-950 dark:border-white bg-slate-50 dark:bg-slate-800 text-slate-950 dark:text-white'
                          : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-850 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {v}
                    </button>
                  ))}
                </div>

                {showSizeGuide && (
                  <div className="mt-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-[11px] space-y-1.5 animate-in fade-in duration-150">
                    <div className="font-black text-slate-900 dark:text-white flex items-center justify-between">
                      <span>{isBn ? 'স্ট্যান্ডার্ড সাইজ ও মেজারমেন্ট গাইড' : 'Standard Size & Fit Guide'}</span>
                      <button
                        type="button"
                        onClick={() => setShowSizeGuide(false)}
                        className="text-slate-500 hover:text-slate-900 cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                      {isBn
                        ? 'S (চেস্ট ৩৬"-৩৮") · M (৩৮"-৪০") · L (৪০"-৪২") · XL (৪২"-৪৪") · সাধারণ ফিট অনুযায়ী রেগুলার সাইজ অর্ডার করুন।'
                        : 'S (Chest 36-38") · M (38-40") · L (40-42") · XL (42-44") · Standard true-to-size fit.'}
                    </p>
                  </div>
                )}
              </div>

              {/* Quantity Stepper Row (Synced to Add to Cart & Buy Now) */}
              <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-3">
                  <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                    {isBn ? 'পরিমাণ (Qty):' : 'Qty:'}
                  </span>
                  <div className="inline-flex items-center border border-slate-300 dark:border-slate-700 rounded-xl overflow-hidden bg-slate-50 dark:bg-slate-800">
                    <button
                      type="button"
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      disabled={quantity <= 1}
                      aria-label="Decrease quantity"
                      className="w-10 h-10 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="w-10 text-center text-sm font-black tabular-nums">
                      {toBengaliNumber(quantity, language)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setQuantity((q) => Math.min(20, q + 1))}
                      aria-label="Increase quantity"
                      className="w-10 h-10 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="text-right text-xs font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                  {soldText}
                </div>
              </div>

              {/* Service / Benefits Row */}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <div className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                  {isBn ? 'সেবা ও নিশ্চয়তা' : 'Service / Benefits'}
                </div>
                <div className="flex flex-wrap gap-2 text-[11px] font-bold">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                    <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                    <span>{isBn ? '২-৫ কর্মদিবসে ডেলিভারি' : 'Delivery in 2-5 working days'}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                    <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                    <span>{t('freeDelivery', language)}</span>
                  </span>
                </div>
              </div>
            </div>

            {/* Delivery & Payment Security Strip */}
            <div className="border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 px-3.5 sm:px-5 text-xs">
              <div className="py-3 flex items-start gap-2.5">
                <Truck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-extrabold text-emerald-700 dark:text-emerald-400">
                    {t('deliveryGuarantee', language)}
                  </div>
                  <div className="text-slate-600 dark:text-slate-400 mt-0.5">
                    {t('cashOnDeliveryPromise', language)}
                  </div>
                </div>
              </div>

              <div className="py-3 flex items-center justify-between">
                <div className="flex items-center gap-2 font-bold text-slate-800 dark:text-slate-200">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{isBn ? 'নিরাপদ পেমেন্ট · তথ্য সুরক্ষা' : 'Safe payments · Secure privacy'}</span>
                </div>
                <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                  {t('refundForIssue', language)}
                </span>
              </div>
            </div>
          </div>

          {/* Product Details 2x2 Visual Showcase + Description + What's Included (Temu Screenshot 5 style) */}
          <div className="mt-2.5 bg-white dark:bg-slate-900 p-3.5 sm:p-5 space-y-4">
            <h3 className="text-sm sm:text-base font-black text-slate-950 dark:text-white">
              {isBn ? 'পণ্যের বিবরণ ও গ্যালারি' : 'Item details & gallery'}
            </h3>

            {!imageError && gallerySlides.length > 1 && (
              <div className="grid grid-cols-2 gap-1.5 rounded-2xl overflow-hidden">
                {gallerySlides.map((slide) => (
                  <div key={slide.id} className="relative aspect-square bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <img
                      src={slide.src}
                      alt={slide.labelEn}
                      referrerPolicy="no-referrer"
                      className={`w-full h-full ${slide.imgClass}`}
                    />
                  </div>
                ))}
              </div>
            )}

            <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed font-medium">
              {description}
            </p>

            {(getProductDetailField(product, 'quality', language) || getProductDetailField(product, 'whatsIncluded', language) || getProductDetailField(product, 'benefits', language)) && (
              <div className="space-y-2 text-xs sm:text-sm">
                {getProductDetailField(product, 'quality', language) && (
                  <p className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
                    <strong>⭐ {isBn ? 'মান' : 'Quality'}:</strong> {getProductDetailField(product, 'quality', language)}
                  </p>
                )}
                {getProductDetailField(product, 'whatsIncluded', language) && (
                  <p className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800">
                    <strong>📦 {isBn ? 'কি কি আছে' : "What's included"}:</strong> {getProductDetailField(product, 'whatsIncluded', language)}
                  </p>
                )}
                {getProductDetailField(product, 'benefits', language) && (
                  <p className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
                    <strong>✅ {isBn ? 'সুবিধা' : 'Benefits'}:</strong> {getProductDetailField(product, 'benefits', language)}
                  </p>
                )}
              </div>
            )}

            {getProductFeatures(product, language).length > 0 && (
              <ul className="space-y-1.5 text-xs text-slate-800 dark:text-slate-200 font-semibold pt-1">
                {getProductFeatures(product, language).map((feat, i) => (
                  <li key={i} className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            )}

            {/* What's included accordion row */}
            <div className="border-t border-slate-100 dark:border-slate-800 pt-3">
              <button
                type="button"
                onClick={() => setShowWhatsIncluded(!showWhatsIncluded)}
                className="w-full flex items-center justify-between text-xs sm:text-sm font-bold text-slate-900 dark:text-white cursor-pointer py-1"
              >
                <span>{isBn ? 'প্যাকেজে যা যা থাকছে' : "What's included"}</span>
                <span className="flex items-center gap-1 text-slate-500 text-xs">
                  <span>{isBn ? 'দেখুন' : 'View'}</span>
                  <ChevronDown
                    className={`w-4 h-4 transition-transform ${showWhatsIncluded ? 'rotate-180' : ''}`}
                  />
                </span>
              </button>
              {showWhatsIncluded && (
                <div className="mt-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-300 space-y-1">
                  {getProductDetailField(product, 'whatsIncluded', language) ? (
                    <div>• {getProductDetailField(product, 'whatsIncluded', language)}</div>
                  ) : (
                    <div>• {title} ({selectedColor}, {selectedModel}) × {toBengaliNumber(quantity, language)}</div>
                  )}
                  <div>• {isBn ? 'অফিশিয়াল প্যাকেজিং ও ইনভয়েস স্লিপ' : 'Official sealed packaging & invoice slip'}</div>
                  <div>• {isBn ? 'হাতে পেয়ে চেক করে পেমেন্ট সুবিধা' : 'Inspection-on-delivery warranty coverage'}</div>
                </div>
              )}
            </div>
          </div>

          {/* SECTION 2: INLINE REVIEWS TAB TARGET */}
          <div ref={reviewsRef} className="mt-2.5 bg-white dark:bg-slate-900 p-3.5 sm:p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm sm:text-base font-black text-slate-950 dark:text-white flex items-center gap-1.5">
                  <span>{isBn ? 'ক্রেতাদের রিভিউ' : 'Customer Reviews'}</span>
                  {stats.count > 0 && (
                  <span className="text-amber-500 flex items-center gap-0.5 text-sm tabular-nums">
                    ({toBengaliNumber(stats.average, language)} ★)
                  </span>)}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {stats.count > 0 ? `${toBengaliNumber(stats.count, language)} ${t('reviewsCount', language)}` : (isBn ? 'এখনও কোনো রিভিউ নেই' : 'No reviews yet')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenReviews(product)}
                className="text-xs font-bold text-[#fb7701] hover:underline flex items-center gap-0.5 cursor-pointer"
              >
                <span>{isBn ? 'সব দেখুন' : 'View all'}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Inline Quick Review Submission (login required) */}
            {!currentUser ? (
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                <span className="text-xs font-bold">{isBn ? 'রিভিউ দিতে লগইন করুন' : 'Log in to write a review'}</span>
                <button type="button" onClick={() => onRequireLogin?.()} className="px-4 py-2 rounded-full bg-[#fb7701] text-white text-xs font-black cursor-pointer shrink-0">{isBn ? 'লগইন' : 'Log in'}</button>
              </div>
            ) : (
            <form
              onSubmit={handleReviewSubmit}
              className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                  {isBn ? 'আপনার রিভিউ লিখুন' : 'Write a review'}
                </span>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setNewRating(star)}
                      className="p-1 cursor-pointer"
                      aria-label={`Rate ${star} stars`}
                    >
                      <Star
                        className={`w-4 h-4 ${
                          star <= newRating
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-slate-300 dark:text-slate-600'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  placeholder={isBn ? 'পণ্যের মান সম্পর্কে আপনার মতামত লিখুন...' : 'Share your experience with this product...'}
                  className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-white outline-none focus:border-[#fb7701]"
                />
                <button
                  type="submit"
                  disabled={!newComment.trim()}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-[#fb7701] text-white text-xs font-bold flex items-center gap-1 disabled:opacity-40 cursor-pointer shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isBn ? 'পোস্ট' : 'Post'}</span>
                </button>
              </div>

              {reviewSubmittedNotice && (
                <div className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                  ✓ {isBn ? 'আপনার রিভিউ যুক্ত হয়েছে!' : 'Your review has been posted!'}
                </div>
              )}
            </form>
            )}

            {/* Recent Reviews List */}
            {reviewsList.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-3">
                {isBn ? 'প্রথম রিভিউটি আপনিই দিন!' : 'Be the first to review this item.'}
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {reviewsList.slice(0, 3).map((rev) => (
                  <div key={rev.id} className="py-2.5 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-900 dark:text-white">{rev.userName}</span>
                      <span className="text-amber-500 font-bold">
                        {'★'.repeat(rev.rating)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {rev.comment}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* SECTION 3: RECOMMENDED PRODUCTS 2-COL GRID */}
          {recommendedProducts.length > 0 && (
            <div ref={recommendedRef} className="mt-2.5 bg-white dark:bg-slate-900 p-3.5 sm:p-5 space-y-3">
              <h3 className="text-sm sm:text-base font-black text-slate-950 dark:text-white">
                {isBn ? 'আপনার জন্য আরও সুপারিশকৃত পণ্য' : 'Recommended for you'}
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {recommendedProducts.map((rec) => (
                  <ProductGridCard
                    key={rec.id}
                    product={rec}
                    language={language}
                    onProductClick={(p) => {
                      if (onSelectProduct) onSelectProduct(p);
                    }}
                    onOrderClick={(p) => onOrderNow(p, undefined, 1)}
                    onAddToCart={(p) => onAddToCart(p, undefined, 1)}
                    onEditClick={() => {}}
                    onDeleteClick={() => {}}
                    onReviewClick={onOpenReviews}
                    isWishlisted={wishlistIds.includes(rec.id)}
                    onToggleWishlist={onToggleWishlist}
                    isAdmin={false}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Added Notice Toast */}
          {addedNotice && (
            <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-emerald-600 text-white text-xs font-bold px-4 py-2.5 rounded-full shadow-2xl flex items-center gap-2 pointer-events-none">
              <Check className="w-4 h-4 stroke-[3]" />
              <span>
                {isBn
                  ? 'পণ্যটি সফলভাবে শপিং কার্টে যোগ হয়েছে!'
                  : isAr
                  ? 'تمت إضافة المنتج إلى سلة التسوق!'
                  : 'Item added to your shopping cart!'}
              </span>
            </div>
          )}
        </div>

        {/* Sticky Bottom CTA Bar (Temu Style: Heart + Add to Cart + Prominent Buy Now) */}
        <div className="px-3 py-2.5 sm:px-4 sm:py-3 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 shrink-0 flex items-center gap-2">
          {onToggleWishlist && (
            <button
              type="button"
              onClick={() => onToggleWishlist(product)}
              className="w-11 h-11 rounded-full border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0 cursor-pointer active:scale-95"
              title={isBn ? 'উইশলিস্ট' : 'Wishlist'}
            >
              <Heart className={`w-5 h-5 ${isWishlisted ? 'fill-rose-500 text-rose-500' : ''}`} />
            </button>
          )}

          <button
            type="button"
            onClick={handleAddAndNotify}
            className="flex-1 min-h-[44px] py-2.5 px-3 bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-900 dark:text-white font-bold text-xs sm:text-sm rounded-full border border-slate-900 dark:border-slate-500 transition-all flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
          >
            <ShoppingCart className="w-4 h-4 shrink-0" />
            <span className="truncate">{t('addToCartBtn', language)}</span>
          </button>

          <button
            type="button"
            onClick={() => onOrderNow(product, currentVariant, quantity)}
            className="flex-[1.35] min-h-[44px] py-2 px-3 bg-gradient-to-r from-[#d9261c] to-[#fb7701] hover:brightness-105 active:scale-95 text-white font-black text-xs sm:text-sm rounded-full shadow-lg shadow-orange-500/20 transition-all flex flex-col items-center justify-center leading-tight cursor-pointer"
          >
            <span>{isBn ? 'এখনই কিনুন' : 'Buy now'}</span>
            {savingsAmount > 0 && (
              <span className="text-[10px] font-bold text-amber-100 tabular-nums">
                {formatTaka(savingsAmount, language)} {isBn ? 'সাশ্রয়' : 'OFF'}
              </span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
