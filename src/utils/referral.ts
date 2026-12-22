import { getAuthToken } from './auth';

export interface ReferralSettings { enabled: boolean; rewardAmount: number; minOrder: number; expiryDays: number; updatedAt?: string }
export interface PersonalCoupon { id: string; code: string; userId: string; amount: number; minOrder: number; source: string; createdAt: string; expiresAt: string; usedAt?: string; usedOrderId?: string }
export interface ReferralRecord { id: string; inviterUserId: string; inviterName: string; inviteeUserId: string; inviteeName: string; source: string; rewardAmount: number; createdAt: string }
export interface UserNotification { id: string; userId: string; category: 'promotions' | 'orders' | 'credit'; titleBn: string; titleEn: string; bodyBn: string; bodyEn: string; refId?: string; createdAt: string; readAt?: string }

export async function referralFetch(path: string, init?: RequestInit): Promise<any> {
  const token = getAuthToken();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      signal: init?.signal || ctrl.signal,
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init?.headers || {}) }
    });
  } catch {
    return { status: 0, ok: false, error: 'ইন্টারনেট ধীর বা বন্ধ আছে। একটু পরে আবার চেষ্টা করুন। / Slow or offline connection, please retry.' };
  } finally { clearTimeout(timer); }
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ...data };
}
export const REF_STORAGE_KEY = 'mp_ref_code';
export function captureRefFromUrl() {
  try {
    const ref = new URLSearchParams(window.location.search).get('ref');
    if (ref && /^[A-Za-z0-9-]{3,30}$/.test(ref)) localStorage.setItem(REF_STORAGE_KEY, ref.toUpperCase());
  } catch { /* ignore */ }
}
export function getSavedRefCode(): string {
  try { return localStorage.getItem(REF_STORAGE_KEY) || ''; } catch { return ''; }
}
