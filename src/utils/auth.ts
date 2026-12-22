import { User } from '../types';

interface StoredUserAccount extends User {
  passwordHash: string;
}

const STORAGE_USERS = 'marketplaces_users_v2';
const STORAGE_CURRENT_SESSION = 'marketplaces_session_v2';

export const ADMIN_DEFAULT_EMAIL = 'kingriday3@gmail.com';

// Strict in-memory Bearer token (never persisted to localStorage or sessionStorage)
let inMemoryAuthToken: string | null = null;

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export function setAuthToken(token: string | null) {
  inMemoryAuthToken = token && token.trim() ? token.trim() : null;
}

export function hasAuthToken(): boolean {
  return Boolean(inMemoryAuthToken);
}

export function isAuthorizedAdminEmail(identifier?: string | null): boolean {
  if (!identifier) return false;
  return identifier.trim().toLowerCase() === ADMIN_DEFAULT_EMAIL.toLowerCase();
}

export function getStoredUsers(): StoredUserAccount[] {
  try {
    const raw = localStorage.getItem(STORAGE_USERS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        let modified = false;
        const sanitized = parsed.map((u: StoredUserAccount) => {
          if (!isAuthorizedAdminEmail(u.identifier) && u.role === 'admin') {
            modified = true;
            return { ...u, role: 'customer' as const };
          }
          return u;
        });
        if (modified) {
          saveStoredUsers(sanitized);
        }
        return sanitized;
      }
    }
  } catch {
    // fallback
  }
  return [];
}

export function saveStoredUsers(users: StoredUserAccount[]) {
  try {
    // Strip any raw passwordHash for admin before storing locally
    const safeList = users.map((u) =>
      isAuthorizedAdminEmail(u.identifier) ? { ...u, passwordHash: '' } : u
    );
    localStorage.setItem(STORAGE_USERS, JSON.stringify(safeList));
  } catch {
    // ignore
  }
}

export function getCurrentUser(): User | null {
  try {
    const raw = localStorage.getItem(STORAGE_CURRENT_SESSION);
    if (raw) {
      return JSON.parse(raw) as User;
    }
  } catch {
    // ignore
  }
  return null;
}

export function setCurrentUser(user: User | null) {
  try {
    if (user) {
      localStorage.setItem(STORAGE_CURRENT_SESSION, JSON.stringify(user));
    } else {
      localStorage.removeItem(STORAGE_CURRENT_SESSION);
      setAuthToken(null);
    }
  } catch {
    // ignore
  }
}

export function normalizePhoneNumber(phone: string): string {
  let cleaned = phone.replace(/\D/g, '');
  if (cleaned.startsWith('880') && cleaned.length >= 13) {
    cleaned = cleaned.substring(2);
  }
  return cleaned;
}

export function isEmailAddress(str: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str.trim());
}

export interface SendOtpResult {
  ok: boolean;
  channel?: 'gmail' | 'phone';
  deliveryChannel?: 'email_gateway' | 'sms_gateway';
  emailConfigured?: boolean;
  maskedTarget?: string;
  deliveredTo?: string;
  sentAt?: string;
  expiresInSeconds?: number;
  gatewayNotConfigured?: boolean;
  codeDeliveryFailed?: boolean;
  error?: string;
}

export async function fetchAdminAuthStatus(): Promise<{
  needsInitialSetup: boolean;
  envConfigured: boolean;
}> {
  try {
    const res = await fetch('/api/auth/admin-status', { cache: 'no-store' });
    if (!res.ok) return { needsInitialSetup: false, envConfigured: false };
    return await res.json();
  } catch {
    return { needsInitialSetup: false, envConfigured: false };
  }
}

export async function setupInitialAdminPassword(
  email: string,
  password: string
): Promise<{ user?: User; token?: string; error?: string }> {
  try {
    const res = await fetch('/api/auth/admin-setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const data = await res.json();
    if (!res.ok || !data.user) {
      return { error: data.error || 'Could not configure admin password.' };
    }
    if (data.token) {
      setAuthToken(data.token);
    }
    const user = data.user as User;
    setCurrentUser(user);
    return { user, token: data.token };
  } catch {
    return { error: 'Network error during initial admin setup.' };
  }
}

export async function fetchAuthEmailStatus(): Promise<{
  emailConfigured: boolean;
  provider: 'brevo' | 'resend' | 'gmail_smtp' | 'smtp' | 'none';
  smsConfigured: boolean;
  smsProvider?: string;
  lastSmsSend?: { at: string; provider: string; ok: boolean; errorCategory?: string } | null;
  lastSend?: { at: string; provider: string; ok: boolean; errorCategory?: string } | null;
}> {
  try {
    const token = getAuthToken();
    const res = await fetch('/api/auth/email-status', {
      cache: 'no-store',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined
    });
    if (!res.ok) return { emailConfigured: false, provider: 'none', smsConfigured: false };
    return await res.json();
  } catch {
    return { emailConfigured: false, provider: 'none', smsConfigured: false };
  }
}

export async function sendSignupOtp(
  identifier: string,
  channel: 'gmail' | 'phone',
  otpEmail?: string
): Promise<SendOtpResult> {
  try {
    const res = await fetch('/api/auth/send-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, channel, otpEmail })
    });
    const data = await res.json();
    if (!res.ok) {
      return {
        ok: false,
        gatewayNotConfigured: Boolean(data.gatewayNotConfigured),
        codeDeliveryFailed: Boolean(data.codeDeliveryFailed),
        error: data.error || 'Could not send verification code'
      };
    }
    return data as SendOtpResult;
  } catch {
    return { ok: false, error: 'Network error while sending verification code' };
  }
}

export async function verifySignupOtp(
  identifier: string,
  channel: 'gmail' | 'phone',
  code: string
): Promise<{ ok: boolean; verificationToken?: string; error?: string }> {
  try {
    const res = await fetch('/api/auth/verify-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, channel, code })
    });
    const data = await res.json();
    if (!res.ok) {
      return { ok: false, error: data.error || 'Invalid verification code' };
    }
    return { ok: true, verificationToken: data.verificationToken };
  } catch {
    return { ok: false, error: 'Network error verifying code' };
  }
}

export async function registerWithOtpServer(
  name: string,
  identifier: string,
password: string,
  channel: 'gmail' | 'phone',
  verificationToken: string,
  referralCode?: string
): Promise<{ user?: User; error?: string; referral?: { ok: boolean; error?: string; coupon?: string } }> {
  try {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, identifier, password, channel, verificationToken, referralCode: referralCode?.trim().toUpperCase() || undefined })
    });
    const data = await res.json();
    if (!res.ok || !data.user) {
      return { error: data.error || 'Registration failed' };
    }

    if (data.token) {
      setAuthToken(data.token);
    }
    const user = data.user as User;
    const users = getStoredUsers();
    if (!users.some((u) => u.identifier.toLowerCase() === user.identifier.toLowerCase())) {
      users.push({ ...user, passwordHash: '' });
      saveStoredUsers(users);
    }
    setCurrentUser(user);
    return { user, referral: data.referral };
  } catch {
    return { error: 'Network error during registration' };
  }
}

export async function authenticateWithServer(
  identifier: string,
  password: string,
  totpCode?: string
): Promise<{ user?: User; token?: string; needsInitialSetup?: boolean; needs2fa?: boolean; error?: string }> {
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password, totpCode })
    });
    const data = await res.json();
    if (data.needs2fa) {
      return { needs2fa: true, error: data.error };
    }
    if (res.ok && data.user) {
      const user = data.user as User;
      if (data.token) {
        setAuthToken(data.token);
      }
      setCurrentUser(user);
      return { user, token: data.token };
    }
    if (data.needsInitialSetup) {
      return { needsInitialSetup: true, error: data.error };
    }
    return { error: data.error || 'Invalid login credentials' };
  } catch {
    return { error: 'সার্ভারের সাথে সংযোগ করা যাচ্ছে না। ইন্টারনেট সংযোগ পরীক্ষা করুন।' };
  }
}

export function updateUserProfile(updates: Partial<User>): User | null {
  const current = getCurrentUser();
  if (!current) return null;

  const updated: User = {
    ...current,
    ...updates,
    role: isAuthorizedAdminEmail(current.identifier) ? 'admin' : (updates.role || current.role)
  };

  setCurrentUser(updated);

  const users = getStoredUsers();
  const index = users.findIndex(
    (u) => u.id === current.id || u.identifier.toLowerCase() === current.identifier.toLowerCase()
  );
  if (index !== -1) {
    users[index] = {
      ...users[index],
      ...updates,
      role: isAuthorizedAdminEmail(current.identifier) ? 'admin' : (updates.role || users[index].role)
    };
    saveStoredUsers(users);
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = getAuthToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  fetch('/api/auth/profile', {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ id: current.id, identifier: current.identifier, updates })
  }).catch(() => {});

  return updated;
}

export async function deleteAccountOnServer(
  identifier: string,
  password: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch('/api/auth/account', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password })
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok) {
      return { ok: false, error: data.error || 'Could not delete account' };
    }
    const cleanId = identifier.trim().toLowerCase();
    const users = getStoredUsers().filter((u) => u.identifier.toLowerCase() !== cleanId);
    saveStoredUsers(users);
    setAuthToken(null);
    setCurrentUser(null);
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error while deleting account' };
  }
}

export async function changePasswordOnServer(
  currentPassword: string,
  newPassword: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const token = getAuthToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch('/api/auth/change-password', {
      method: 'POST',
      headers,
      credentials: 'same-origin',
      body: JSON.stringify({ currentPassword, newPassword })
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; token?: string };
    if (!res.ok || !data.ok) return { ok: false, error: data.error || 'পাসওয়ার্ড বদলানো যায়নি।' };
    if (data.token) setAuthToken(data.token);
    return { ok: true };
  } catch {
    return { ok: false, error: 'সার্ভারের সাথে সংযোগ করা যাচ্ছে না।' };
  }
}

export async function fetchResetOptions(): Promise<{ emailConfigured: boolean; smsConfigured: boolean; smsProvider?: string }> {
  try {
    const res = await fetch('/api/auth/reset-options', { cache: 'no-store' });
    if (!res.ok) return { emailConfigured: false, smsConfigured: false };
    const data = await res.json();
    return { emailConfigured: Boolean(data.emailConfigured), smsConfigured: Boolean(data.smsConfigured), smsProvider: data.smsProvider };
  } catch {
    return { emailConfigured: false, smsConfigured: false };
  }
}

export async function requestPasswordReset(
  identifier: string,
  channel: 'gmail' | 'phone'
): Promise<{ ok: boolean; maskedTarget?: string; smsNotConfigured?: boolean; error?: string }> {
  try {
    const res = await fetch('/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, channel })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      return { ok: false, smsNotConfigured: Boolean(data.smsNotConfigured), error: data.error || 'code পাঠানো যায়নি। আবার চেষ্টা করুন।' };
    }
    return { ok: true, maskedTarget: data.maskedTarget };
  } catch {
    return { ok: false, error: 'সার্ভারের সাথে সংযোগ করা যাচ্ছে না।' };
  }
}

export async function resetPasswordWithCode(
  identifier: string,
  channel: 'gmail' | 'phone',
  code: string,
  newPassword: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, channel, code, newPassword })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) return { ok: false, error: data.error || 'পাসওয়ার্ড বদলানো যায়নি।' };
    return { ok: true };
  } catch {
    return { ok: false, error: 'সার্ভারের সাথে সংযোগ করা যাচ্ছে না।' };
  }
}
