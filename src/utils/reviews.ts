import { Review } from '../types';

const STORAGE_REVIEWS = 'marketplaces_reviews_v2';

const INITIAL_REVIEWS: Review[] = [
  {
    id: 'rev-earbuds-1',
    productId: 'prod-acer-earbuds',
    userName: 'রাফিউল করিম',
    userIdentifier: 'rafiul@gmail.com',
    rating: 5,
    comment: 'সাউন্ড কোয়ালিটি এবং বেস অসাধারণ! এক চার্জে প্রায় পুরো সপ্তাহ চলে যায়। ডেলিভারি পেয়ে চেক করে টাকা দিয়েছি।',
    createdAt: new Date(Date.now() - 86400000 * 1).toISOString(),
    verifiedPurchase: true,
    likes: 24
  },
  {
    id: 'rev-jacket-1',
    productId: 'prod-tactical-jacket',
    userName: 'তানভীর আহমেদ',
    userIdentifier: '01719882233',
    rating: 5,
    comment: 'শীতের জন্য সেরা ট্যাকটিক্যাল জ্যাকেট! ভেতরের ফ্লিস অনেক উষ্ণ এবং ওয়াটারপ্রুফ সারফেস একদম পারফেক্ট।',
    createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
    verifiedPurchase: true,
    likes: 18
  },
  {
    id: 'rev-table-1',
    productId: 'prod-side-table',
    userName: 'সাদিয়া আফরিন',
    userIdentifier: 'sadia.home@gmail.com',
    rating: 5,
    comment: 'সোফার পাশে ল্যাপটপ রেখে কাজ করার জন্য দারুণ স্টাইলিশ টেবিল। ফিনিশিং খুব মজবুত।',
    createdAt: new Date(Date.now() - 86400000 * 3).toISOString(),
    verifiedPurchase: true,
    likes: 11
  },
  {
    id: 'rev-watch-1',
    productId: 'prod-smartwatch-touch',
    userName: 'সোহেল রানা',
    userIdentifier: '01822334455',
    rating: 5,
    comment: '১.৮৩ ইঞ্চি ডিসপ্লে অনেক ব্রাইট! ব্লুটুথ কলিং ও স্পোর্টস ট্র্যাকার চমৎকার কাজ করে। ফুল ভ্যালু ফর মানি।',
    createdAt: new Date(Date.now() - 86400000 * 1).toISOString(),
    verifiedPurchase: true,
    likes: 31
  },
  {
    id: 'rev-honey-1',
    productId: 'prod-honey-raw',
    userName: 'আব্দুল করিম',
    userIdentifier: 'karim@gmail.com',
    rating: 5,
    comment: 'আলহামদুলিল্লাহ, সুন্দরবনের মধুটা সত্যিই ১০০% খাঁটি! ঘ্রাণ ও স্বাদ অসাধারণ, কাচের বয়ামে নিরাপদ প্যাকিং ছিল।',
    createdAt: new Date(Date.now() - 86400000 * 4).toISOString(),
    verifiedPurchase: true,
    likes: 27
  },
  {
    id: 'rev-bag-1',
    productId: 'prod-leather-bag-01',
    userName: 'ইঞ্জিঃ রফিকুল ইসলাম',
    userIdentifier: '01911224466',
    rating: 5,
    comment: 'জেনুইন লেদারের গন্ধ ও প্রিমিয়াম ফিনিশিং। ১৫.৬ ইঞ্চি ল্যাপটপ অনায়াসে ফিট হয়েছে।',
    createdAt: new Date(Date.now() - 86400000 * 3).toISOString(),
    verifiedPurchase: true,
    likes: 15
  },
  {
    id: 'rev-kurti-1',
    productId: 'prod-women-kurti-set',
    userName: 'নুসরাত জাহান',
    userIdentifier: 'nusrat@gmail.com',
    rating: 5,
    comment: 'সিকোয়েন্স ও এমব্রয়ডারি কাজ বাস্তবে আরও সুন্দর! ফেব্রিক খুবই আরামদায়ক ও দ্রুত ডেলিভারি পেয়েছি।',
    createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
    verifiedPurchase: true,
    likes: 19
  }
];

export function getAllReviews(): Review[] {
  try {
    const raw = localStorage.getItem(STORAGE_REVIEWS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // fallback
  }
  return INITIAL_REVIEWS;
}

export function saveReviews(reviews: Review[]) {
  try {
    localStorage.setItem(STORAGE_REVIEWS, JSON.stringify(reviews));
  } catch {
    // ignore
  }
}

export function getProductReviews(productId: string): Review[] {
  const all = getAllReviews();
  return all
    .filter((r) => r.productId === productId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function getProductRatingStats(
  productId: string,
  baseRating?: number,
  baseCount?: number
): { average: number; count: number } {
  const localReviews = getProductReviews(productId);
  const seedIds = new Set(INITIAL_REVIEWS.map((r) => r.id));
  const userSubmitted = localReviews.filter((r) => !seedIds.has(r.id));

  const effectiveBaseCount = typeof baseCount === 'number' && baseCount > 0 ? baseCount : 0;
  const effectiveBaseRating = typeof baseRating === 'number' && baseRating > 0 ? baseRating : 4.9;

  if (effectiveBaseCount > 0) {
    const totalCount = effectiveBaseCount + userSubmitted.length;
    const weightedSum =
      effectiveBaseRating * effectiveBaseCount +
      userSubmitted.reduce((acc, r) => acc + r.rating, 0);
    return {
      average: Number((weightedSum / totalCount).toFixed(1)),
      count: totalCount
    };
  }

  if (localReviews.length === 0) {
    return { average: Number(effectiveBaseRating.toFixed(1)), count: 0 };
  }
  const sum = localReviews.reduce((acc, r) => acc + r.rating, 0);
  const avg = Number((sum / localReviews.length).toFixed(1));
  return { average: avg, count: localReviews.length };
}

export function addProductReview(
  productId: string,
  userName: string,
  rating: number,
  comment: string,
  userIdentifier?: string
): Review {
  const all = getAllReviews();
  const newRev: Review = {
    id: `rev-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    productId,
    userName: userName.trim() || 'সম্মানিত ক্রেতা',
    userIdentifier: userIdentifier?.trim(),
    rating: Math.max(1, Math.min(5, Math.round(rating))),
    comment: comment.trim(),
    createdAt: new Date().toISOString(),
    verifiedPurchase: true,
    likes: 0
  };

  const updated = [newRev, ...all];
  saveReviews(updated);
  return newRev;
}
