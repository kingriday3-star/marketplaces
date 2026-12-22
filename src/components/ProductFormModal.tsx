import React, { useState, useEffect } from 'react';
import { Product, SellerPaymentInfo } from '../types';
import { CATEGORIES } from '../data/initialProducts';
import { sanitizeSafeUrl } from '../utils/checkout';
import { X, ArrowLeft, Plus, Upload, Check, Image as ImageIcon, Zap } from 'lucide-react';

interface ProductFormModalProps {
  product?: Product | null;
  onClose: () => void;
  onSave: (product: Product) => void;
  sellers?: SellerPaymentInfo[];
}

const VALID_CATEGORIES = CATEGORIES.filter((c) => c !== 'সব পণ্য');
const DEFAULT_CATEGORY = VALID_CATEGORIES[0] || 'পুরুষ ফ্যাশন';

const PRESET_IMAGES = [
  { label: 'খাঁটি মধু', url: 'https://images.unsplash.com/photo-1587049352846-4a222e784d38?w=600&auto=format&fit=crop&q=80' },
  { label: 'স্মার্ট ওয়াচ', url: 'https://images.unsplash.com/photo-1546868871-7041f2a55e12?w=600&auto=format&fit=crop&q=80' },
  { label: 'লেদার ব্যাগ', url: 'https://images.unsplash.com/photo-1548036328-c9fa89d128fa?w=600&auto=format&fit=crop&q=80' },
  { label: 'সিল্ক পাঞ্জাবি', url: 'https://images.unsplash.com/photo-1596755094514-f87e34085b2c?w=600&auto=format&fit=crop&q=80' }
];

export const ProductFormModal: React.FC<ProductFormModalProps> = ({
  product,
  onClose,
  onSave,
  sellers = []
}) => {
  const [title, setTitle] = useState(product?.title || '');
  const [titleEn, setTitleEn] = useState(product?.titleEn || '');
  const [category, setCategory] = useState(
    product?.category && VALID_CATEGORIES.includes(product.category)
      ? product.category
      : DEFAULT_CATEGORY
  );
  const [price, setPrice] = useState<number | string>(product?.price || '');
  const [originalPrice, setOriginalPrice] = useState<number | string>(product?.originalPrice || '');
  const [stockLeft, setStockLeft] = useState<number | string>(
    typeof product?.stockLeft === 'number' ? product.stockLeft : ''
  );
  const [sellerPhone, setSellerPhone] = useState(product?.sellerPhone || '');
  const [whatsappNumber, setWhatsappNumber] = useState(product?.whatsappNumber || '');
  const [description, setDescription] = useState(product?.description || '');
  const [image, setImage] = useState(product?.image || PRESET_IMAGES[0].url);
  const [featuresText, setFeaturesText] = useState(
    product?.features?.join('\n') || 'ক্যাশ অন ডেলিভারি সুবিধা\nদ্রুততম হোম ডেলিভারি'
  );
  const [colorsText, setColorsText] = useState(product?.colors?.join(', ') || '');
  const [sizesText, setSizesText] = useState(product?.sizes?.join(', ') || '');
  const [lightningDeal, setLightningDeal] = useState<boolean>(Boolean(product?.lightningDeal));
  const [stockStatus, setStockStatus] = useState<Product['stockStatus']>(product?.stockStatus || 'in_stock');
  const [badge, setBadge] = useState(product?.badge || '');
  const [unit, setUnit] = useState(product?.unit || 'পিস');
  const [error, setError] = useState('');
  const [quality, setQuality] = useState(product?.quality || '');
  const [whatsIncluded, setWhatsIncluded] = useState(product?.whatsIncluded || '');
  const [benefits, setBenefits] = useState(product?.benefits || '');
  const [descriptionEn, setDescriptionEn] = useState(product?.descriptionEn || '');
  const [featuresEnText, setFeaturesEnText] = useState(product?.featuresEn?.join('\n') || '');
  const [qualityEn, setQualityEn] = useState(product?.qualityEn || '');
  const [whatsIncludedEn, setWhatsIncludedEn] = useState(product?.whatsIncludedEn || '');
  const [benefitsEn, setBenefitsEn] = useState(product?.benefitsEn || '');
  const [giftEligible, setGiftEligible] = useState<boolean>(Boolean(product?.giftEligible));
  const [giftPrice, setGiftPrice] = useState(product?.giftPrice ? String(product.giftPrice) : '');
  const [ownerId, setOwnerId] = useState(product?.sellerRole === 'agent' && product?.sellerId ? product.sellerId : 'admin');

  useEffect(() => {
    if (product) {
      setTitle(product.title);
      setTitleEn(product.titleEn || '');
      setCategory(VALID_CATEGORIES.includes(product.category) ? product.category : DEFAULT_CATEGORY);
      setPrice(product.price);
      setOriginalPrice(product.originalPrice || '');
      setStockLeft(typeof product.stockLeft === 'number' ? product.stockLeft : '');
      setSellerPhone(product.sellerPhone);
      setWhatsappNumber(product.whatsappNumber);
      setDescription(product.description);
      setDescriptionEn(product.descriptionEn || '');
      setFeaturesEnText(product.featuresEn?.join('\n') || '');
      setQuality(product.quality || '');
      setWhatsIncluded(product.whatsIncluded || '');
      setBenefits(product.benefits || '');
      setQualityEn(product.qualityEn || '');
      setWhatsIncludedEn(product.whatsIncludedEn || '');
      setBenefitsEn(product.benefitsEn || ''); setGiftEligible(Boolean(product.giftEligible)); setGiftPrice(product.giftPrice ? String(product.giftPrice) : '');
      setImage(product.image);
      setFeaturesText(product.features?.join('\n') || '');
      setColorsText(product.colors?.join(', ') || '');
      setSizesText(product.sizes?.join(', ') || '');
      setLightningDeal(Boolean(product.lightningDeal));
      setStockStatus(product.stockStatus);
      setBadge(product.badge || '');
      setUnit(product.unit || 'পিস');
    }
  }, [product]);

  const handleImageFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onload = () => {
        const MAX_DIM = 900;
        let { width, height } = img;
        if (width > MAX_DIM || height > MAX_DIM) {
          if (width > height) {
            height = Math.round((height * MAX_DIM) / width);
            width = MAX_DIM;
          } else {
            width = Math.round((width * MAX_DIM) / height);
            height = MAX_DIM;
          }
        }
        try {
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, width, height);
            setImage(canvas.toDataURL('image/jpeg', 0.82));
            return;
          }
        } catch {
          // fallback to raw dataUrl
        }
        setImage(dataUrl);
      };
      img.onerror = () => setImage(dataUrl);
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!title.trim()) {
      setError('পণ্যের নাম লিখুন');
      return;
    }
    const numPrice = Number(price);
    if (isNaN(numPrice) || numPrice <= 0) {
      setError('সঠিক পণ্যের মূল্য প্রদান করুন');
      return;
    }

    const safeImg = sanitizeSafeUrl(image.trim());
    if (!safeImg) {
      setError('সঠিক ছবির লিঙ্ক দিন (https://... অথবা আপলোড করুন)');
      return;
    }

    const parsedStock = stockLeft === '' || stockLeft === null || stockLeft === undefined ? undefined : Math.max(0, Math.floor(Number(stockLeft) || 0));
    const computedStockStatus: Product['stockStatus'] =
      parsedStock === 0 ? 'limited' : stockStatus;

    const features = featuresText
      .split('\n')
      .map((f) => f.trim())
      .filter((f) => f.length > 0);

    const featuresEn = featuresEnText
      .split('\n')
      .map((f) => f.trim())
      .filter((f) => f.length > 0);

    const colors = colorsText
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean);

    const sizes = sizesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const savedProduct: Product = {
      ...(product || {}),
      id: product?.id || `prod-${Date.now()}`,
      title: title.trim(),
      titleEn: titleEn.trim() || product?.titleEn,
      category: VALID_CATEGORIES.includes(category) ? category : DEFAULT_CATEGORY,
      price: numPrice,
      originalPrice: originalPrice ? Number(originalPrice) : undefined,
      sellerPhone: sellerPhone.trim(),
      whatsappNumber: whatsappNumber.trim() || sellerPhone.trim(),
      description: description.trim() || 'পণ্যের বিস্তারিত বিবরণ পরবর্তীতে আপডেট করা হবে।',
      descriptionEn: descriptionEn.trim() || product?.descriptionEn,
      image: safeImg || PRESET_IMAGES[0].url,
      features,
      featuresEn: featuresEn.length > 0 ? featuresEn : product?.featuresEn,
      colors: colors.length > 0 ? colors : undefined,
      sizes: sizes.length > 0 ? sizes : undefined,
      lightningDeal,
      stockLeft: parsedStock,
      stockStatus: computedStockStatus,
      badge: badge.trim() || undefined,
      sellerId: ownerId === 'admin' ? undefined : ownerId,
      sellerRole: ownerId === 'admin' ? 'admin' : 'agent',
      sellerName:
        ownerId === 'admin'
          ? 'Market places'
          : sellers.find((x) => x.id === ownerId)?.shopName || sellers.find((x) => x.id === ownerId)?.name,
      approvalStatus: product?.approvalStatus || 'approved',
      quality: quality.trim() || undefined,
      whatsIncluded: whatsIncluded.trim() || undefined,
      benefits: benefits.trim() || undefined,
      qualityEn: qualityEn.trim() || undefined,
      whatsIncludedEn: whatsIncludedEn.trim() || undefined,
      benefitsEn: benefitsEn.trim() || undefined,
      giftEligible,
      giftPrice: giftEligible ? (Math.round(Number(giftPrice) || 0) || Math.round(numPrice)) : undefined,
      unit: unit.trim() || 'পিস',
      updatedAt: new Date().toISOString()
    };

    onSave(savedProduct);
  };

  return (
    <div className="mp-modal-root fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-white dark:bg-slate-900 sm:bg-slate-900/60 sm:backdrop-blur-xs overflow-y-auto">
      <div className="relative w-full min-h-[100dvh] sm:min-h-0 sm:max-w-2xl bg-white dark:bg-slate-900 rounded-none sm:rounded-2xl shadow-none sm:shadow-2xl border-0 sm:border border-slate-200 dark:border-slate-800 overflow-hidden sm:my-6 text-slate-900 dark:text-slate-100">
        {/* Header with Back button */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-all cursor-pointer active:scale-95 shrink-0"
              title="পেছনে যান"
              aria-label="Back"
            >
              <ArrowLeft className="w-4 h-4 stroke-[2.5]" />
            </button>
            <h3 className="font-bold text-slate-900 dark:text-white text-base sm:text-lg">
              {product ? 'পণ্যের তথ্য পরিবর্তন করুন' : 'নতুন পণ্য প্রদর্শন তালিকায় যুক্ত করুন'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            title="বন্ধ করুন"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          {error && (
            <div className="p-3 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs rounded-lg font-medium">
              {error}
            </div>
          )}

          {/* Titles */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                পণ্যের নাম (বাংলা) <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                placeholder="যেমন: প্রিমিয়াম অর্গানিক মধু"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                ইংরেজি নাম (ঐচ্ছিক)
              </label>
              <input
                type="text"
                placeholder="e.g. Premium Organic Honey"
                value={titleEn}
                onChange={(e) => setTitleEn(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          {/* Category & Badge */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                ক্যাটাগরি
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                {VALID_CATEGORIES.map((cat, idx) => (
                  <option key={idx} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                স্পেশাল ব্যাজ / ট্যাগ (ঐচ্ছিক)
              </label>
              <input
                type="text"
                placeholder="যেমন: সেরা অফার, জনপ্রিয়, নতুন"
                value={badge}
                onChange={(e) => setBadge(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          {/* Pricing & Stock */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                বিক্রয় মূল্য (৳) <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                required
                min="1"
                placeholder="যেমন: ৫০০"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                আগের মূল্য (৳)
              </label>
              <input
                type="number"
                min="1"
                placeholder="যেমন: ৬৫০"
                value={originalPrice}
                onChange={(e) => setOriginalPrice(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                স্টক সংখ্যা
              </label>
              <input
                type="number"
                min="0"
                value={stockLeft}
                onChange={(e) => setStockLeft(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                একক (Unit)
              </label>
              <input
                type="text"
                placeholder="পিস, কেজি"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          {/* Colors, Sizes & Lightning Deal Toggle */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                রং / কালার (কমা দিয়ে লিখুন)
              </label>
              <input
                type="text"
                placeholder="কালো, সাদা, নীল"
                value={colorsText}
                onChange={(e) => setColorsText(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                সাইজ / মডেল (কমা দিয়ে লিখুন)
              </label>
              <input
                type="text"
                placeholder="M, L, XL বা Standard"
                value={sizesText}
                onChange={(e) => setSizesText(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <label className="flex items-center justify-between p-3 rounded-xl bg-orange-50/70 dark:bg-orange-950/25 border border-orange-200 dark:border-orange-900/50 cursor-pointer text-xs">
            <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <Zap className="w-4 h-4 text-[#fb7701]" />
              <span>হোমপেজ Lightning Deal / ফ্ল্যাশ সেলে দেখান</span>
            </span>
            <input
              type="checkbox"
              checked={lightningDeal}
              onChange={(e) => setLightningDeal(e.target.checked)}
              className="w-4 h-4 accent-[#fb7701] cursor-pointer"
            />
          </label>

          <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200 space-y-2">
            <label className="flex items-center justify-between gap-3 cursor-pointer"><span className="text-sm font-black">🎁 ফ্রি পণ্য (gift) হিসেবে রাখুন</span>
            <input type="checkbox" checked={giftEligible} onChange={(e)=>setGiftEligible(e.target.checked)} className="w-5 h-5 accent-rose-500 cursor-pointer"/></label>
            {giftEligible&&<div><label className="block text-xs font-bold mb-1">ফ্রি পণ্য হিসেবে দাম (৳) — আপনি ঠিক করবেন</label>
            <input type="number" value={giftPrice} onChange={(e)=>setGiftPrice(e.target.value)} placeholder="যেমন: 500" className="w-full px-3.5 py-2 text-sm border rounded-lg"/></div>}
            <p className="text-[11px] text-slate-500">অফারে শর্ত পূর্ণ হলে কাস্টমার এই তালিকা থেকে বেছে নিবে।</p>
          </div>
          {/* Rich product details: মান / কি কি আছে / সুবিধা */}
          <div className="space-y-3 p-3.5 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800">
            <p className="text-xs font-black text-emerald-800 dark:text-emerald-200">পণ্যের বিস্তারিত (কাস্টমার ও AI সহকারী এগুলো বলবে)</p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">⭐ মান (কোয়ালিটি কেমন)</label>
              <input type="text" value={quality} onChange={(e) => setQuality(e.target.value)}
                placeholder="যেমন: প্রিমিয়াম কোয়ালিটি, টেকসই, আসল পণ্য"
                className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">📦 কি কি আছে (প্যাকেজে যা থাকবে)</label>
              <input type="text" value={whatsIncluded} onChange={(e) => setWhatsIncluded(e.target.value)}
                placeholder="যেমন: পণ্য ১টি, চার্জার, কেবল, ওয়ারেন্টি কার্ড"
                className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">✅ কেমন সুবিধা (কেন কিনবে)</label>
              <input type="text" value={benefits} onChange={(e) => setBenefits(e.target.value)}
                placeholder="যেমন: ব্যাটারি ২ দিন চলে, পানিতে নষ্ট হয় না"
                className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <p className="text-[11px] font-bold text-emerald-800 dark:text-emerald-200 pt-1">English-এ দেখানোর জন্য (ঐচ্ছিক):</p>
            <input type="text" value={qualityEn} onChange={(e) => setQualityEn(e.target.value)}
              placeholder="⭐ Quality in English"
              className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            <input type="text" value={whatsIncludedEn} onChange={(e) => setWhatsIncludedEn(e.target.value)}
              placeholder="📦 What's included in English"
              className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            <input type="text" value={benefitsEn} onChange={(e) => setBenefitsEn(e.target.value)}
              placeholder="✅ Benefits in English"
              className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500" />
          </div>

          {/* Product owner: admin or agent (যার মাল, তার বিকাশ) */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              এই পণ্য কার? (টাকা তার বিকাশে যাবে)
            </label>
            <select
              value={ownerId}
              onChange={(e) => setOwnerId(e.target.value)}
              className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="admin">আমার নিজের (এডমিন)</option>
              {sellers.map((seller) => (
                <option key={seller.id} value={seller.id}>
                  এজেন্ট: {seller.shopName || seller.name}
                </option>
              ))}
            </select>
          </div>

          {/* Seller Phone & WhatsApp */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                কল করার নম্বর <span className="text-red-500">*</span>
              </label>
              <input
                type="tel"
                required
                placeholder="যেমন: 01700000000"
                value={sellerPhone}
                onChange={(e) => setSellerPhone(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                হোয়াটসঅ্যাপ নম্বর
              </label>
              <input
                type="tel"
                placeholder="যেমন: 8801700000000"
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          {/* Image Selection / Upload */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
              <ImageIcon className="w-3.5 h-3.5 text-slate-500" />
              পণ্যের ছবি
            </label>

            {/* Presets */}
            <div className="grid grid-cols-4 gap-2 mb-2">
              {PRESET_IMAGES.map((p, idx) => (
                <button
                  type="button"
                  key={idx}
                  onClick={() => setImage(p.url)}
                  className={`p-1 rounded-lg border text-left transition-all relative overflow-hidden cursor-pointer ${
                    image === p.url
                      ? 'border-emerald-600 ring-2 ring-emerald-500/30'
                      : 'border-slate-200 dark:border-slate-700 hover:border-slate-300'
                  }`}
                >
                  <img src={p.url} alt={p.label} className="w-full h-12 object-cover rounded" />
                  <div className="text-[10px] text-slate-700 dark:text-slate-300 font-medium truncate mt-1 text-center">
                    {p.label}
                  </div>
                  {image === p.url && (
                    <div className="absolute top-1 right-1 bg-emerald-600 text-white rounded-full p-0.5">
                      <Check className="w-2.5 h-2.5" />
                    </div>
                  )}
                </button>
              ))}
            </div>

            {/* Custom URL or upload file */}
            <div className="flex gap-2 items-center">
              <input
                type="text"
                placeholder="অথবা ছবির সরাসরি ওয়েব লিঙ্ক (URL) দিন"
                value={image}
                onChange={(e) => setImage(e.target.value)}
                className="flex-1 px-3 py-1.5 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <label className="cursor-pointer inline-flex items-center gap-1 px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 transition-colors">
                <Upload className="w-3.5 h-3.5" />
                <span>ফাইল আপলোড</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageFileUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              পণ্যের বিস্তারিত বিবরণ ও বৈশিষ্ট্য
            </label>
            <textarea
              rows={3}
              placeholder="এখানে আপনার পণ্যের বিস্তারিত বিবরণ ও বৈশিষ্ট্যগুলো সুন্দর করে লিখে দিন..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none"
            />
          </div>

          {/* Feature highlights */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              মূল বৈশিষ্ট্যসমূহ (প্রতি লাইনে একটি করে লিখুন)
            </label>
            <textarea
              rows={2}
              placeholder="১০০% খাঁটি ও প্রাকৃতিক&#10;ক্যাশ অন ডেলিভারি সুবিধা&#10;৭ দিনের রিপ্লেসমেন্ট গ্যারান্টি"
              value={featuresText}
              onChange={(e) => setFeaturesText(e.target.value)}
              className="w-full px-3.5 py-2 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none"
            />
          </div>

          {/* English description + features (shown when English is selected) */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Description in English (optional)
            </label>
            <textarea
              rows={2}
              placeholder="Product description in English..."
              value={descriptionEn}
              onChange={(e) => setDescriptionEn(e.target.value)}
              className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Features in English, one per line (optional)
            </label>
            <textarea
              rows={2}
              placeholder={'100% genuine product\nCash on delivery'}
              value={featuresEnText}
              onChange={(e) => setFeaturesEnText(e.target.value)}
              className="w-full px-3.5 py-2 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none"
            />
          </div>

          {/* Submit buttons */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              বাতিল
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold rounded-lg shadow-sm transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{product ? 'পরিবর্তন সংরক্ষণ করুন' : 'পণ্য যোগ করুন'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
