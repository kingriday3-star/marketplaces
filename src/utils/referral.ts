import { getAuthToken } from './auth';
export interface UserNotification { id: string; userId: string; category: 'promotions' | 'orders' | 'credit'; titleBn: string; titleEn: string; bodyBn: string; bodyEn: string; refId?: string; createdAt: string; readAt?: string }
export async function referralFetch(path: string, init?: RequestInit): Promise<any> {
  const token = getAuthToken();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  let res: Response;
  try {
    res = await fetch(path, { ...init, signal: init?.signal || ctrl.signal, credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init?.headers || {}) } });
  } catch { return { status: 0, ok: false, error: 'ইন্টারনেট ধীর বা বন্ধ আছে। একটু পরে আবার চেষ্টা করুন। / Slow or offline connection, please retry.' }; }
  finally { clearTimeout(timer); }
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ...data };
}
