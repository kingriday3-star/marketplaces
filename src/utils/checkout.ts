import { Product } from '../types';

export const FREE_SHIPPING_THRESHOLD = 1500;

export interface CouponEvaluation {
  valid: boolean;
  code: string;
  discount: number;
  freeShipping: boolean;
  messageBn: string;
  messageEn: string;
}

// Coupon system is OFF (owner instruction 2026-12-26). No public coupons are shown or accepted.
export const COUPONS_ENABLED = false;
export const PUBLIC_COUPONS: { code: string; titleBn: string; titleEn: string }[] = [];

export function evaluateCoupon(rawCode: string | undefined, subtotal: number): CouponEvaluation {
  const code = (rawCode || '').trim().toUpperCase();
  if (!code) {
    return {
      valid: false,
      code: '',
      discount: 0,
      freeShipping: false,
      messageBn: '',
      messageEn: ''
    };
  }

  if (!COUPONS_ENABLED) {
    return { valid: false, code, discount: 0, freeShipping: false,
      messageBn: 'কুপন সিস্টেম এখন বন্ধ আছে।', messageEn: 'The coupon system is currently off.' };
  }
  if (code === 'WELCOME10') {
    if (subtotal <= 0) {
      return {
        valid: false,
        code,
        discount: 0,
        freeShipping: false,
        messageBn: 'প্রথমে কার্টে পণ্য যোগ করুন',
        messageEn: 'Add items to cart first'
      };
    }
    const discount = Math.min(300, Math.round(subtotal * 0.1));
    return {
      valid: true,
      code,
      discount,
      freeShipping: false,
      messageBn: `WELCOME10 প্রয়োগ হয়েছে (-৳${discount})`,
      messageEn: `WELCOME10 applied (-৳${discount})`
    };
  }

  if (code === 'MEGA100') {
    if (subtotal < 1000) {
      return {
        valid: false,
        code,
        discount: 0,
        freeShipping: false,
        messageBn: 'MEGA100 ব্যবহারের জন্য সর্বনিম্ন ৳১,০০০ অর্ডার প্রয়োজন',
        messageEn: 'Minimum ৳1,000 subtotal required for MEGA100'
      };
    }
    return {
      valid: true,
      code,
      discount: 100,
      freeShipping: false,
      messageBn: 'MEGA100 প্রয়োগ হয়েছে (-৳১০০)',
      messageEn: 'MEGA100 applied (-৳100)'
    };
  }

  if (code === 'FREESHIP') {
    return {
      valid: true,
      code,
      discount: 0,
      freeShipping: true,
      messageBn: 'FREESHIP প্রয়োগ হয়েছে — ডেলিভারি চার্জ ফ্রি!',
      messageEn: 'FREESHIP applied — Free delivery!'
    };
  }

  return {
    valid: false,
    code,
    discount: 0,
    freeShipping: false,
    messageBn: 'সঠিক কুপন কোড নয় (যেমন: WELCOME10, MEGA100, FREESHIP)',
    messageEn: 'Invalid coupon code (try WELCOME10, MEGA100, FREESHIP)'
  };
}

export function getBaseDeliveryFee(district: string): number {
  const d = (district || '').trim();
  if (d.includes('ঢাকার ভিতরে')) return 60;
  if (d.includes('গাজীপুর') || d.includes('নারায়ণগঞ্জ')) return 100;
  return 120;
}

export function calculateDeliveryCharge(
  district: string,
  subtotal: number,
  couponCode?: string
): number {
  if (subtotal <= 0) return 0;
  if (subtotal >= FREE_SHIPPING_THRESHOLD) return 0;
  const coupon = evaluateCoupon(couponCode, subtotal);
  if (coupon.valid && coupon.freeShipping) return 0;
  return getBaseDeliveryFee(district);
}

export function normalizeBangladeshPhone(raw: string): string {
  let digits = (raw || '').replace(/\D/g, '');
  if (digits.startsWith('880') && digits.length >= 13) {
    digits = digits.slice(2);
  }
  return digits;
}

export function isValidBangladeshPhone(raw: string): boolean {
  const digits = normalizeBangladeshPhone(raw);
  return /^01[3-9]\d{8}$/.test(digits);
}

export function sanitizeSafeUrl(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (/^(https?:\/\/|\/|data:image\/)/i.test(trimmed)) {
    return trimmed;
  }
  return '';
}

export function getCartItemKey(
  productId: string,
  selectedVariant?: { color?: string; model?: string }
): string {
  if (!selectedVariant || (!selectedVariant.color && !selectedVariant.model)) {
    return productId;
  }
  const color = (selectedVariant.color || '').trim();
  const model = (selectedVariant.model || '').trim();
  return `${productId}::${color}::${model}`;
}

export interface ProductVariantOptions {
  colors: string[];
  models: string[];
  colorLabelBn: string;
  colorLabelEn: string;
  variantLabelBn: string;
  variantLabelEn: string;
}

export function getVariantOptionsForProduct(product?: Product | null): ProductVariantOptions {
  if (!product) {
    return {
      colors: ['Classic Black', 'Warm Silver'],
      models: ['Standard'],
      colorLabelBn: 'কালার / স্টাইল',
      colorLabelEn: 'Color / Style',
      variantLabelBn: 'সাইজ / অপশন',
      variantLabelEn: 'Size / Option'
    };
  }

  if (product.colors?.length && product.sizes?.length) {
    return {
      colors: product.colors,
      models: product.sizes,
      colorLabelBn: 'কালার / স্টাইল',
      colorLabelEn: 'Color / Style',
      variantLabelBn: 'সাইজ / অপশন',
      variantLabelEn: 'Size / Option'
    };
  }

  const cat = (product.category || '').toLowerCase();
  const title = (product.title + ' ' + (product.titleEn || '')).toLowerCase();

  if (cat.includes('অর্গানিক') || cat.includes('খাদ্য') || title.includes('honey') || title.includes('মধু')) {
    return {
      colors: product.colors?.length ? product.colors : ['খাঁটি প্রাকৃতিক (Natural Raw)', 'গিফট প্যাক বক্স'],
      models: product.sizes?.length ? product.sizes : ['৫০০ গ্রাম বয়াম (Standard)', '১ কেজি ফ্যামিলি প্যাক'],
      colorLabelBn: 'প্যাকের ধরন',
      colorLabelEn: 'Pack Type',
      variantLabelBn: 'ওজন / পরিমাণ',
      variantLabelEn: 'Weight / Size'
    };
  }

  if (cat.includes('জুতা') || title.includes('shoe') || title.includes('জুতা')) {
    return {
      colors: product.colors?.length ? product.colors : ['Classic Black', 'Steel Gray', 'Midnight Navy'],
      models: product.sizes?.length ? product.sizes : ['EU 39', 'EU 40', 'EU 41', 'EU 42', 'EU 43', 'EU 44'],
      colorLabelBn: 'কালার নির্বাচন',
      colorLabelEn: 'Color',
      variantLabelBn: 'জুতার সাইজ',
      variantLabelEn: 'Shoe Size'
    };
  }

  if (cat.includes('বাচ্চাদের') || title.includes('kids') || title.includes('বাচ্চা')) {
    return {
      colors: product.colors?.length ? product.colors : ['Sky Blue', 'Sunny Yellow', 'Rose Pink', 'Mint Green'],
      models: product.sizes?.length ? product.sizes : ['2-3 Years', '4-5 Years', '6-7 Years', '8-10 Years'],
      colorLabelBn: 'কালার নির্বাচন',
      colorLabelEn: 'Color',
      variantLabelBn: 'বয়স / সাইজ',
      variantLabelEn: 'Age / Size'
    };
  }

  if (cat.includes('পুরুষ') || cat.includes('নারী') || cat.includes('পোশাক') || title.includes('kurti') || title.includes('shirt') || title.includes('jacket') || title.includes('cargo')) {
    return {
      colors: product.colors?.length ? product.colors : ['Classic Black', 'Charcoal Gray', 'Olive Green', 'Navy Blue'],
      models: product.sizes?.length ? product.sizes : ['S', 'M', 'L', 'XL', 'XXL'],
      colorLabelBn: 'কালার নির্বাচন',
      colorLabelEn: 'Color',
      variantLabelBn: 'পোশাকের সাইজ',
      variantLabelEn: 'Size'
    };
  }

  if (cat.includes('গ্যাজেট') || cat.includes('ইলেকট্রনিক্স')) {
    return {
      colors: product.colors?.length ? product.colors : ['Midnight Black', 'Titanium Silver', 'Deep Blue'],
      models: product.sizes?.length ? product.sizes : ['Standard Edition', 'Pro Gift Edition (Extra Cable)'],
      colorLabelBn: 'কালার / ফিনিশ',
      colorLabelEn: 'Color / Finish',
      variantLabelBn: 'প্যাকেজ / এডিশন',
      variantLabelEn: 'Edition'
    };
  }

  return {
    colors: product.colors?.length ? product.colors : ['Standard Finish', 'Classic Black', 'Warm Walnut'],
    models: product.sizes?.length ? product.sizes : ['Standard Pack', 'Combo Pack (2 pcs)'],
    colorLabelBn: 'কালার / ভ্যারিয়েন্ট',
    colorLabelEn: 'Color / Finish',
    variantLabelBn: 'প্যাক / সাইজ',
    variantLabelEn: 'Pack / Size'
  };
}
