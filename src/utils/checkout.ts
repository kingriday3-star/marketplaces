import { Product } from '../types';

export const FREE_SHIPPING_THRESHOLD = 1500;

export function getBaseDeliveryFee(district: string): number {
  const d = (district || '').trim();
  if (d.includes('ঢাকার ভিতরে')) return 60;
  if (d.includes('গাজীপুর') || d.includes('নারায়ণগঞ্জ')) return 100;
  return 120;
}

export function calculateDeliveryCharge(district: string, subtotal: number): number {
  if (subtotal <= 0) return 0;
  if (subtotal >= FREE_SHIPPING_THRESHOLD) return 0;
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
      colors: product.colors?.length ? product.colors : ['খাঁটি প্রাকৃতিক (Natural Raw)', 'সাধারণ প্যাক বক্স'],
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
      models: product.sizes?.length ? product.sizes : ['Standard Edition', 'Pro Edition (Extra Cable)'],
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
