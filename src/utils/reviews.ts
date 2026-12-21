import { Review } from '../types';

const STORAGE_REVIEWS = 'marketplaces_reviews_v2';

const INITIAL_REVIEWS: Review[] = [];

export function getAllReviews(): Review[] {
  try {
    const raw = localStorage.getItem(STORAGE_REVIEWS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        // Drop old demo/seed reviews that were shipped with the app; keep only real customer reviews.
        const FAKE_IDS = new Set(['rev-earbuds-1','rev-jacket-1','rev-table-1','rev-watch-1','rev-honey-1','rev-bag-1','rev-kurti-1']);
        return parsed.filter((r: Review) => r && !FAKE_IDS.has(r.id));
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
