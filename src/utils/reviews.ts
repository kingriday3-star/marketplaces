import { Review } from '../types';

const STORAGE_REVIEWS = 'marketplaces_reviews_v2';

const INITIAL_REVIEWS: Review[] = [];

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

export function getProductRatingStats(productId: string): { average: number; count: number } {
  const reviews = getProductReviews(productId);
  if (reviews.length === 0) {
    return { average: 0, count: 0 };
  }
  const sum = reviews.reduce((acc, r) => acc + r.rating, 0);
  const avg = Number((sum / reviews.length).toFixed(1));
  return { average: avg, count: reviews.length };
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
