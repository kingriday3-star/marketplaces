import 'dotenv/config';
import express, { Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import nodemailer from 'nodemailer';
import { GoogleGenAI } from '@google/genai';
import { INITIAL_PRODUCTS } from './src/data/initialProducts';
import { detectReplyLang, langNameFor, localizedTemplates } from './supportLang';
import type {
  Product,
  Order,
  AgentApplication,
  User,
  WalletAccount,
  RefundClaim,
  SupportAgentConfig,
  AgentPermissions,
  SellerPaymentInfo,
  PaymentSplit
} from './src/types';

const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';
const ADMIN_EMAIL = 'kingriday3@gmail.com';
const ADMIN_PASS_ENV = (process.env.ADMIN_DEFAULT_PASS || '').trim();
const SESSION_SECRET = (process.env.SESSION_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'store.json');

interface StoredUser extends User {
  passwordHash: string;
  verified?: boolean;
}

interface OtpRecord {
  target: string; // normalized email or phone
  rawTarget: string;
  channel: 'gmail' | 'phone';
  codeHash: string;
  expiresAt: number;
  attempts: number;
  verified: boolean;
  permissionGranted: boolean;
  verificationToken?: string;
  createdAt: number;
}

interface StoreState {
  products: Product[];
  orders: Order[];
  agents: AgentApplication[];
  users: StoredUser[];
  wallets: Record<string, WalletAccount>;
  refunds: RefundClaim[];
  supportConfig: SupportAgentConfig;
}

function defaultSupportConfig(): SupportAgentConfig {
  return {
    enabled: true,
    agentName: 'Market places সহকারী',
    greetingBn:
      'আসসালামু আলাইকুম! 👋 আমি Market places-এর সহকারী। পণ্যের দাম ও বিস্তারিত, ডেলিভারি, ক্যাশ অন ডেলিভারি, বিকাশ/নগদ পেমেন্ট বা রিফান্ড — যেকোনো প্রশ্ন করুন, আমি সাহায্য করছি।',
    greetingEn:
      'Hello! I am the Market places AI Support Agent. Ask me about order tracking, delivery guarantee, guaranteed refunds, credit balance, or any product!',
    customInstructions:
      'You are the official customer support AI agent for Market places online shopping marketplace. Be polite, concise, trustworthy, and helpful. Delivery SLA: Inside Dhaka 24-48 hours, Nationwide 64 districts 2-4 business days, Cash on Delivery (pay after checking parcel). Buyer Protection: 30-day & 7-day guaranteed full refund or free replacement for any damaged, wrong, or undelivered issue. Customers can claim promotional bonuses into their Protected Wallet Credit Balance and apply credits at checkout. Always respond in the exact language the customer writes in or their selected app language.',
    supportPhone: '01700000000',
    supportWhatsapp: '8801700000000',
    bkashNumber: '01700000000',
    nagadNumber: '01700000000',
    publicSiteUrl: '',
    updatedAt: new Date().toISOString()
  };
}

function normalizeWalletKey(raw?: string): string {
  const cleaned = (raw || 'guest-default').trim().toLowerCase();
  return cleaned || 'guest-default';
}

function getOrCreateWallet(state: StoreState, rawKey?: string): WalletAccount {
  const key = normalizeWalletKey(rawKey);
  if (!state.wallets[key]) {
    state.wallets[key] = {
      walletKey: key,
      balance: 0,
      claimedPromos: [],
      transactions: [],
      updatedAt: new Date().toISOString()
    };
  }
  return state.wallets[key];
}

function normalizePhone(phone: string): string {
  let cleaned = phone.replace(/\D/g, '');
  if (cleaned.startsWith('880') && cleaned.length >= 13) {
    cleaned = cleaned.substring(2);
  }
  return cleaned;
}

function isEmailAddress(str: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str.trim());
}

function normalizeIdentifier(raw: string, channel?: 'gmail' | 'phone'): { key: string; type: 'email' | 'phone' } {
  const trimmed = raw.trim();
  if (channel === 'gmail' || isEmailAddress(trimmed)) {
    return { key: trimmed.toLowerCase(), type: 'email' };
  }
  return { key: normalizePhone(trimmed), type: 'phone' };
}

function hashSecret(val: string): string {
  return crypto.createHash('sha256').update(val).digest('hex');
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !password) return false;
  if (storedHash.startsWith('scrypt:')) {
    const parts = storedHash.split(':');
    if (parts.length !== 3) return false;
    const [, salt, originalHex] = parts;
    try {
      const derived = crypto.scryptSync(password, salt, 64);
      const original = Buffer.from(originalHex, 'hex');
      if (derived.length !== original.length) return false;
      return crypto.timingSafeEqual(derived, original);
    } catch {
      return false;
    }
  }
  return false;
}

interface AuthSessionPayload {
  sub: string;
  email: string;
  role: 'admin' | 'agent' | 'customer';
  exp: number;
}

function signAuthToken(user: { id: string; identifier: string; role: 'admin' | 'agent' | 'customer' }): string {
  const payload: AuthSessionPayload = {
    sub: user.id,
    email: user.identifier.trim().toLowerCase(),
    role: user.role,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function getAuthSession(req: Request): AuthSessionPayload | null {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  try {
    const sigBuf = Buffer.from(sig, 'utf-8');
    const expBuf = Buffer.from(expectedSig, 'utf-8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as AuthSessionPayload;
    if (!parsed || !parsed.email || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function requireAdmin(req: Request, res: Response): AuthSessionPayload | null {
  const session = getAuthSession(req);
  if (!session || session.role !== 'admin' || session.email.toLowerCase() !== ADMIN_EMAIL) {
    res.status(401).json({ error: 'এডমিন সেশন অনুমোদিত নয়। অনুগ্রহ করে এডমিন প্যানেলে পুনরায় লগইন করুন।' });
    return null;
  }
  return session;
}

function sanitizePermissions(raw: unknown): AgentPermissions {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    addEditProducts: r.addEditProducts !== false,
    deleteProducts: r.deleteProducts === true,
    changePrice: r.changePrice !== false,
    viewOrders: r.viewOrders !== false,
    manageOrders: r.manageOrders === true,
    viewCustomerInfo: r.viewCustomerInfo === true
  };
}

function clampPercent(raw: unknown): number {
  const n = Math.round(Number(raw) || 0);
  return Math.min(100, Math.max(0, n));
}

function sellerPaymentInfos(state: StoreState): SellerPaymentInfo[] {
  return state.users
    .filter((u) => u.role === 'agent')
    .map((u) => ({
      id: u.id,
      name: u.name,
      shopName: u.shopName,
      bkashNumber: u.bkashNumber,
      nagadNumber: u.nagadNumber,
      commissionPercent: clampPercent(u.commissionPercent)
    }));
}

function getSessionUser(req: Request): StoredUser | null {
  const session = getAuthSession(req);
  if (!session) return null;
  return store.users.find((u) => u.id === session.sub) || null;
}

function isValidBdPhone(phone: string): boolean {
  const digits = normalizePhone(phone || '');
  return /^01[3-9]\d{8}$/.test(digits);
}

function isSafeImageUrl(url?: string): boolean {
  if (!url) return false;
  return /^(https?:\/\/|\/|data:image\/)/i.test(url.trim());
}

function computeServerOrderPricing(
  subtotal: number,
  district: string,
  couponCode?: string
): { deliveryCharge: number; couponDiscount: number; normalizedCoupon?: string } {
  const cleanSubtotal = Math.max(0, Math.round(Number(subtotal || 0)));
  const cleanDistrict = (district || '').trim();
  const baseFee = cleanDistrict.includes('ঢাকার ভিতরে')
    ? 60
    : cleanDistrict.includes('গাজীপুর') || cleanDistrict.includes('নারায়ণগঞ্জ')
    ? 100
    : 120;

  const code = (couponCode || '').trim().toUpperCase();
  let couponDiscount = 0;
  let freeShipByCoupon = false;
  let normalizedCoupon: string | undefined;

  if (code === 'WELCOME10' && cleanSubtotal > 0) {
    couponDiscount = Math.min(300, Math.round(cleanSubtotal * 0.1));
    normalizedCoupon = code;
  } else if (code === 'MEGA100' && cleanSubtotal >= 1000) {
    couponDiscount = 100;
    normalizedCoupon = code;
  } else if (code === 'FREESHIP') {
    freeShipByCoupon = true;
    normalizedCoupon = code;
  }

  const deliveryCharge =
    cleanSubtotal <= 0 || cleanSubtotal >= 1500 || freeShipByCoupon ? 0 : baseFee;

  return { deliveryCharge, couponDiscount, normalizedCoupon };
}

function maskTarget(raw: string, type: 'email' | 'phone'): string {
  if (type === 'email') {
    const [local, domain] = raw.trim().split('@');
    if (!domain) return raw;
    const prefix = local.slice(0, 2);
    return `${prefix}***@${domain}`;
  }
  const clean = raw.replace(/\D/g, '');
  if (clean.length < 5) return raw;
  return `${clean.slice(0, 3)}****${clean.slice(-3)}`;
}

function defaultStore(): StoreState {
  return {
    products: INITIAL_PRODUCTS,
    orders: [],
    agents: [
      {
        id: 'agent-app-demo',
        userId: 'agent-101',
        userName: 'রফিকুল ইসলাম',
        userPhone: '01811223344',
        userEmail: 'rafiq@shop.com',
        shopName: 'রফিক গ্যাজেট জোন',
        shopCategory: 'গ্যাজেট ও ইলেকট্রনিক্স',
        address: 'দোকান ১২, মোতালেব প্লাজা, ঢাকা',
        status: 'approved',
        createdAt: new Date().toISOString()
      }
    ],
    users: [
      {
        id: 'user-admin-root',
        name: 'সুপার এডমিন',
        identifier: ADMIN_EMAIL,
        type: 'email',
        role: 'admin',
        verified: true,
        createdAt: new Date().toISOString(),
        passwordHash: ADMIN_PASS_ENV ? hashPassword(ADMIN_PASS_ENV) : ''
      }
    ],
    wallets: {},
    refunds: [],
    supportConfig: defaultSupportConfig()
  };
}

function loadStore(): StoreState {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<StoreState>;
      const fallback = defaultStore();
      const users = Array.isArray(parsed.users) && parsed.users.length > 0 ? parsed.users : fallback.users;
      // Guarantee strict admin privilege only on ADMIN_EMAIL and ensure scrypt-hashed admin credential
      const sanitizedUsers: StoredUser[] = users.map((u): StoredUser => {
        if (u.identifier.trim().toLowerCase() === ADMIN_EMAIL) {
          const nextHash = ADMIN_PASS_ENV
            ? hashPassword(ADMIN_PASS_ENV)
            : u.passwordHash && u.passwordHash.startsWith('scrypt:')
            ? u.passwordHash
            : '';
          return { ...u, role: 'admin', passwordHash: nextHash, verified: true };
        }
        const safePass = u.passwordHash && u.passwordHash.startsWith('scrypt:') ? u.passwordHash : u.passwordHash ? hashPassword(u.passwordHash) : '';
        return { ...u, role: u.role === 'admin' ? 'customer' : u.role, passwordHash: safePass };
      });
      if (!sanitizedUsers.some((u) => u.identifier.trim().toLowerCase() === ADMIN_EMAIL)) {
        sanitizedUsers.unshift(fallback.users[0]);
      }

      return {
        products: Array.isArray(parsed.products) && parsed.products.length > 0 ? parsed.products : fallback.products,
        orders: Array.isArray(parsed.orders) ? parsed.orders : [],
        agents: Array.isArray(parsed.agents) && parsed.agents.length > 0 ? parsed.agents : fallback.agents,
        users: sanitizedUsers,
        wallets: parsed.wallets && typeof parsed.wallets === 'object' ? parsed.wallets : {},
        refunds: Array.isArray(parsed.refunds) ? parsed.refunds : [],
        supportConfig:
          parsed.supportConfig && typeof parsed.supportConfig === 'object'
            ? { ...defaultSupportConfig(), ...parsed.supportConfig }
            : defaultSupportConfig()
      };
    }
  } catch (err) {
    console.warn('Could not read store.json, starting fresh:', err);
  }
  const initial = defaultStore();
  saveStore(initial);
  return initial;
}

function saveStore(state: StoreState) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DB_FILE, JSON.stringify(state, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist store.json:', err);
  }
}

let store: StoreState = loadStore();
const otpRecords = new Map<string, OtpRecord>();

// SSE Clients registry
const sseClients = new Set<Response>();

function broadcastSSE(eventName: string, payload: unknown) {
  const data = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(data);
    } catch {
      sseClients.delete(client);
    }
  }
}

function getEmailGatewayStatus(): {
  configured: boolean;
  provider: 'gmail_smtp' | 'smtp' | 'resend' | 'none';
} {
  if (process.env.GMAIL_APP_PASSWORD && process.env.GMAIL_APP_PASSWORD.trim()) {
    return { configured: true, provider: 'gmail_smtp' };
  }
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    return { configured: true, provider: 'smtp' };
  }
  if (process.env.RESEND_API_KEY && process.env.RESEND_API_KEY.trim()) {
    return { configured: true, provider: 'resend' };
  }
  return { configured: false, provider: 'none' };
}

function formatSpacedOtp(code: string): string {
  const clean = code.replace(/\D/g, '').slice(0, 6);
  if (clean.length === 6) {
    return `${clean.slice(0, 3)} ${clean.slice(3)}`;
  }
  return clean;
}

function formatOtpTimestamp(): string {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

function buildOtpEmailHtml(code: string): string {
  const spacedCode = formatSpacedOtp(code);
  return `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;background:#0d0e11;padding:28px 16px;color:#ffffff">
    <div style="max-width:440px;margin:0 auto;background:#141519;border-radius:20px;padding:28px 22px;border:1px solid #262830">
      <div style="text-align:center;font-size:28px;font-weight:800;letter-spacing:-0.3px;color:#e5e7eb;margin-bottom:22px">verification code</div>
      <div style="background:#202229;border-radius:16px;padding:16px 18px;margin-bottom:24px;border:1px solid #2d3039">
        <table role="presentation" style="width:100%;border-collapse:collapse">
          <tr>
            <td style="padding-bottom:14px;border-bottom:1px solid #2f323c">
              <div style="font-size:12px;color:#9ca3af;margin-bottom:3px">Registering for</div>
              <div style="font-size:16px;font-weight:700;color:#ffffff">Market places ID</div>
            </td>
            <td style="padding-bottom:14px;border-bottom:1px solid #2f323c;text-align:right;vertical-align:middle">
              <div style="display:inline-block;width:40px;height:40px;line-height:40px;text-align:center;background:#fb7701;border-radius:10px;font-size:20px;font-weight:900;color:#ffffff">M</div>
            </td>
          </tr>
          <tr>
            <td style="padding-top:14px">
              <div style="font-size:12px;color:#9ca3af;margin-bottom:3px">From</div>
              <div style="font-size:15px;font-weight:700;color:#ffffff">Market places Store</div>
            </td>
            <td style="padding-top:14px;text-align:right;vertical-align:middle">
              <span style="display:inline-block;padding:5px 10px;background:#059669;border-radius:6px;font-size:11px;font-weight:700;color:#ffffff">VERIFIED</span>
            </td>
          </tr>
        </table>
      </div>
      <p style="text-align:center;color:#e5e7eb;font-size:16px;line-height:1.5;margin:0 0 8px">If you requested to register a Market places ID, use the code below.</p>
      <p style="text-align:center;color:#9ca3af;font-size:13px;line-height:1.5;margin:0 0 22px">নতুন Market places একাউন্ট ভেরিফাই করতে নিচের ৬-ডিজিটের কোডটি ব্যবহার করুন।</p>
      <div style="text-align:center;margin:0 0 22px">
        <span style="display:inline-block;background:#2979ff;color:#ffffff;font-size:32px;font-weight:800;letter-spacing:2px;padding:14px 36px;border-radius:14px">${spacedCode}</span>
      </div>
      <p style="text-align:center;color:#9ca3af;font-size:13px;line-height:1.6;margin:0 0 22px">If you didn't request to create a new Market places ID, you can safely ignore this email. Valid for 5 minutes.</p>
      <div style="border-top:1px solid #262830;padding-top:14px;font-size:12px;color:#9ca3af;text-align:center">
        Terms of Service &nbsp;·&nbsp; Privacy Policy
      </div>
    </div>
  </div>`;
}

async function dispatchExternalOtp(
  channel: 'gmail' | 'phone',
  rawTarget: string,
  code: string,
  fallbackEmail?: string
): Promise<{
  deliveryChannel: 'email_gateway' | 'sms_gateway' | 'not_configured' | 'failed';
  deliveredTo?: string;
  error?: string;
}> {
  const emailTarget =
    channel === 'gmail'
      ? rawTarget.trim()
      : fallbackEmail && isEmailAddress(fallbackEmail)
      ? fallbackEmail.trim()
      : '';

  if (emailTarget) {
    const html = buildOtpEmailHtml(code);
    const spaced = formatSpacedOtp(code);
    const text = `Market places Verification Code: ${spaced}\nThis code expires in 5 minutes. Never share it with anyone.`;
    const subject = `Market places Verification Code: ${spaced}`;

    // 2. Gmail SMTP (App Password) -> Works reliably for ANY customer Gmail inbox
    const gmailPass = (process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');
    const gmailUser = (process.env.GMAIL_USER || ADMIN_EMAIL).trim();
    if (gmailPass) {
      try {
        const transporter = nodemailer.createTransport({
          service: 'gmail',
          auth: {
            user: gmailUser,
            pass: gmailPass
          }
        });
        await transporter.sendMail({
          from: `Market places <${gmailUser}>`,
          to: emailTarget,
          subject,
          text,
          html
        });
        return { deliveryChannel: 'email_gateway', deliveredTo: emailTarget };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gmail SMTP authentication failed';
        console.error('Gmail SMTP OTP delivery failed:', msg);
        return {
          deliveryChannel: 'failed',
          error: `Gmail SMTP error: ${msg}. Please verify GMAIL_USER and GMAIL_APP_PASSWORD in Secrets.`
        };
      }
    }

    // 3. Generic Custom SMTP Server
    if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
      try {
        const port = Number(process.env.SMTP_PORT || 465);
        const transporter = nodemailer.createTransport({
          host: process.env.SMTP_HOST.trim(),
          port,
          secure: port === 465,
          auth: {
            user: process.env.SMTP_USER.trim(),
            pass: process.env.SMTP_PASS
          }
        });
        await transporter.sendMail({
          from: process.env.SMTP_FROM_EMAIL || `Market places <${process.env.SMTP_USER.trim()}>`,
          to: emailTarget,
          subject,
          text,
          html
        });
        return { deliveryChannel: 'email_gateway', deliveredTo: emailTarget };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'SMTP delivery failed';
        console.error('Custom SMTP OTP delivery failed:', msg);
        return { deliveryChannel: 'failed', error: `SMTP error: ${msg}` };
      }
    }

    // 4. Resend API
    if (process.env.RESEND_API_KEY && process.env.RESEND_API_KEY.trim()) {
      try {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${process.env.RESEND_API_KEY.trim()}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            from: process.env.RESEND_FROM_EMAIL || 'Market places <onboarding@resend.dev>',
            to: [emailTarget],
            subject,
            html
          })
        });
        if (res.ok) {
          return { deliveryChannel: 'email_gateway', deliveredTo: emailTarget };
        }
        const errBody = await res.json().catch(() => ({})) as { message?: string };
        const msg = errBody?.message || `Resend HTTP ${res.status}`;
        console.error('Resend OTP delivery rejected:', msg);
        return {
          deliveryChannel: 'failed',
          error: `Email service error: ${msg}`
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Resend network error';
        console.error('Resend OTP delivery error:', msg);
        return { deliveryChannel: 'failed', error: msg };
      }
    }
  }

  // 5. Twilio SMS for mobile phone verification
  if (
    channel === 'phone' &&
    process.env.TWILIO_ACCOUNT_SID &&
    process.env.TWILIO_AUTH_TOKEN &&
    process.env.TWILIO_PHONE_NUMBER
  ) {
    try {
      let e164 = rawTarget.replace(/\D/g, '');
      if (e164.startsWith('01') && e164.length === 11) {
        e164 = `+88${e164}`;
      } else if (!e164.startsWith('+')) {
        e164 = `+${e164}`;
      }
      const auth = Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64');
      const body = new URLSearchParams({
        To: e164,
        From: process.env.TWILIO_PHONE_NUMBER,
        Body: `OTP: ${code}\nUse this code to register your Market places account.\n${formatOtpTimestamp()}`
      });
      const res = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body
        }
      );
      if (res.ok) return { deliveryChannel: 'sms_gateway', deliveredTo: e164 };
    } catch (err) {
      console.warn('Twilio SMS OTP delivery failed:', err);
    }
  }

  return {
    deliveryChannel: 'not_configured',
    error:
      'লাইভ ইমেইল কোড পাঠানোর জন্য সার্ভারের Settings > Secrets এ GMAIL_USER এবং GMAIL_APP_PASSWORD (অথবা RESEND_API_KEY) যুক্ত করা প্রয়োজন।'
  };
}

function toPublicUser(u: StoredUser): User {
  const { passwordHash: _, ...rest } = u;
  return rest;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  // Health Check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, status: 'online', serverTime: new Date().toISOString() });
  });

  // Bootstrap initial state for zero-lag sync across all phones/devices
  app.get('/api/bootstrap', (_req: Request, res: Response) => {
    res.json({
      products: store.products,
      orders: store.orders,
      agents: store.agents,
      sellers: sellerPaymentInfos(store),
      refunds: store.refunds,
      supportConfig: store.supportConfig,
      serverTime: new Date().toISOString()
    });
  });

  // Real-time Server-Sent Events stream (instant order notification to admin & customer)
  app.get('/api/events', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, serverTime: new Date().toISOString() })}\n\n`);
    sseClients.add(res);

    const heartbeat = setInterval(() => {
      try {
        res.write(': keep-alive\n\n');
      } catch {
        clearInterval(heartbeat);
        sseClients.delete(res);
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    });
  });

  // --- ORDERS API (Authoritative catalog pricing, BD validation, stock tracking, coupons & wallet) ---
  const adjustStockForOrder = (order: Order, direction: 'decrement' | 'restore'): boolean => {
    const lineItems =
      Array.isArray(order.items) && order.items.length > 0
        ? order.items.map((it) => ({ productId: it.productId, quantity: Math.max(1, Math.round(Number(it.quantity) || 1)) }))
        : order.productId
        ? [{ productId: order.productId, quantity: Math.max(1, Math.round(Number(order.quantity) || 1)) }]
        : [];

    if (lineItems.length === 0) return false;
    let changed = false;

    store.products = store.products.map((prod) => {
      const totalQtyForProd = lineItems
        .filter((li) => li.productId === prod.id)
        .reduce((s, li) => s + li.quantity, 0);
      if (totalQtyForProd <= 0 || typeof prod.stockLeft !== 'number') return prod;

      changed = true;
      const nextStock =
        direction === 'decrement'
          ? Math.max(0, prod.stockLeft - totalQtyForProd)
          : prod.stockLeft + totalQtyForProd;

      return {
        ...prod,
        stockLeft: nextStock,
        stockStatus: nextStock <= 5 ? 'limited' : prod.stockStatus === 'preorder' ? 'preorder' : 'in_stock',
        updatedAt: new Date().toISOString()
      };
    });

    return changed;
  };

  app.post('/api/orders', (req: Request, res: Response) => {
    const incoming = req.body as Order;
    if (!incoming || !incoming.customerName?.trim() || !incoming.customerPhone?.trim() || !incoming.deliveryAddress?.trim()) {
      res.status(400).json({ error: 'নাম, মোবাইল নম্বর এবং ডেলিভারি ঠিকানা সঠিকভাবে দিন।' });
      return;
    }

    if (!isValidBdPhone(incoming.customerPhone)) {
      res.status(400).json({ error: 'সঠিক বাংলাদেশি মোবাইল নম্বর দিন (যেমন: 017xxxxxxxx)।' });
      return;
    }

    const paymentMethod: Order['paymentMethod'] =
      incoming.paymentMethod === 'bkash' || incoming.paymentMethod === 'nagad' ? incoming.paymentMethod : 'cod';

    if (paymentMethod === 'bkash' || paymentMethod === 'nagad') {
      if (!incoming.paymentTrxId || incoming.paymentTrxId.trim().length < 4) {
        res.status(400).json({ error: `${paymentMethod === 'bkash' ? 'বিকাশ' : 'নগদ'} Transaction ID (TrxID) প্রদান করুন।` });
        return;
      }
      if (!incoming.paymentSenderPhone || !isValidBdPhone(incoming.paymentSenderPhone)) {
        res.status(400).json({ error: 'যে নম্বর থেকে টাকা পাঠিয়েছেন সেই সঠিক মোবাইল নম্বর দিন।' });
        return;
      }
    }

    // Validate stock and compute authoritative subtotal from catalog
    const lineItems =
      Array.isArray(incoming.items) && incoming.items.length > 0
        ? incoming.items
        : [
            {
              productId: incoming.productId,
              productTitle: incoming.productTitle,
              unitPrice: Number(incoming.productPrice || 0),
              quantity: Math.max(1, Math.round(Number(incoming.quantity) || 1)),
              variantSummary: incoming.variantSummary
            }
          ];

    let authoritativeSubtotal = 0;
    let totalUnits = 0;
    const requestedPerProduct = new Map<string, number>();

    for (const item of lineItems) {
      const qty = Math.max(1, Math.min(99, Math.round(Number(item.quantity) || 1)));
      requestedPerProduct.set(item.productId, (requestedPerProduct.get(item.productId) || 0) + qty);
      const catalogProd = store.products.find((p) => p.id === item.productId);
      const unitPrice = catalogProd ? Number(catalogProd.price) : Math.max(0, Number(item.unitPrice || 0));
      authoritativeSubtotal += unitPrice * qty;
      totalUnits += qty;
    }

    for (const [prodId, reqQty] of requestedPerProduct.entries()) {
      const catalogProd = store.products.find((p) => p.id === prodId);
      if (catalogProd && typeof catalogProd.stockLeft === 'number' && catalogProd.stockLeft < reqQty) {
        res.status(409).json({
          error:
            catalogProd.stockLeft <= 0
              ? `দুঃখিত, "${catalogProd.title}" এর স্টক বর্তমানে শেষ হয়ে গেছে।`
              : `দুঃখিত, "${catalogProd.title}" এর স্টক অবশিষ্ট আছে মাত্র ${catalogProd.stockLeft} টি।`
        });
        return;
      }
    }

    const subtotal = Math.max(0, Math.round(authoritativeSubtotal));
    const pricing = computeServerOrderPricing(subtotal, incoming.district, incoming.couponCode);
    const serverDelivery =
      subtotal > 0 ? pricing.deliveryCharge : Math.max(0, Number(incoming.deliveryCharge || 0));
    const serverDiscount = pricing.couponDiscount;
    const rawTotalBeforeCredit = Math.max(0, subtotal - serverDiscount + serverDelivery);

    const enrichedItems = lineItems.map((item) => {
      const catalogProd = store.products.find((p) => p.id === item.productId);
      const qty = Math.max(1, Math.min(99, Math.round(Number(item.quantity) || 1)));
      const unitPrice = catalogProd ? Number(catalogProd.price) : Math.max(0, Number(item.unitPrice || 0));
      const owner =
        catalogProd?.sellerRole === 'agent' && catalogProd.sellerId
          ? store.users.find((u) => u.id === catalogProd.sellerId && u.role === 'agent')
          : undefined;
      const itemSubtotal = Math.round(unitPrice * qty);
      const percent = owner ? clampPercent(owner.commissionPercent) : 100;
      const adminAmount = owner ? Math.round((itemSubtotal * percent) / 100) : itemSubtotal;
      return {
        ...item,
        unitPrice,
        quantity: qty,
        sellerId: owner ? owner.id : 'admin',
        sellerName: owner ? owner.shopName || owner.name : 'Market places (এডমিন)',
        commissionPercent: percent,
        adminAmount,
        agentAmount: itemSubtotal - adminAmount
      };
    });
    const splitMap = new Map<string, PaymentSplit>();
    for (const it of enrichedItems) {
      const key = it.sellerId || 'admin';
      const cur = splitMap.get(key);
      if (cur) {
        cur.subtotal += it.adminAmount + it.agentAmount;
        cur.adminAmount += it.adminAmount;
        cur.agentAmount += it.agentAmount;
      } else {
        splitMap.set(key, {
          ownerId: key,
          ownerName: it.sellerName || 'Market places (এডমিন)',
          subtotal: it.adminAmount + it.agentAmount,
          commissionPercent: it.commissionPercent,
          adminAmount: it.adminAmount,
          agentAmount: it.agentAmount
        });
      }
    }

    const order: Order = {
      ...incoming,
      paymentSplits: Array.from(splitMap.values()),
      id: incoming.id || `ORD-${Date.now().toString().slice(-6)}`,
      productPrice: subtotal,
      quantity: Math.max(1, totalUnits),
      items: enrichedItems,
      paymentMethod,
      paymentTrxId: paymentMethod !== 'cod' ? incoming.paymentTrxId?.trim().toUpperCase() : undefined,
      paymentSenderPhone: paymentMethod !== 'cod' ? incoming.paymentSenderPhone?.trim() : undefined,
      deliveryCharge: serverDelivery,
      couponCode: pricing.normalizedCoupon,
      couponDiscount: serverDiscount > 0 ? serverDiscount : undefined,
      totalAmount: subtotal > 0 ? rawTotalBeforeCredit : Math.max(0, Number(incoming.totalAmount || 0)),
      status: 'pending',
      trackingStep: 1,
      createdAt: incoming.createdAt || new Date().toISOString()
    };

    if (!store.orders.some((o) => o.id === order.id)) {
      if (order.creditUsed && order.creditUsed > 0 && order.walletKey) {
        const wallet = getOrCreateWallet(store, order.walletKey);
        const applied = Math.min(wallet.balance, Math.max(0, Math.round(order.creditUsed)), order.totalAmount);
        if (applied > 0) {
          wallet.balance = Math.max(0, wallet.balance - applied);
          wallet.transactions.unshift({
            id: `TXN-${Date.now()}`,
            type: 'debit',
            amount: applied,
            reason: `Order credit discount (#${order.id})`,
            orderId: order.id,
            createdAt: new Date().toISOString()
          });
          wallet.updatedAt = new Date().toISOString();
          order.creditUsed = applied;
          order.totalAmount = Math.max(0, order.totalAmount - applied);
          broadcastSSE('wallet:updated', wallet);
        } else {
          order.creditUsed = 0;
        }
      }

      const stockChanged = adjustStockForOrder(order, 'decrement');
      store.orders = [order, ...store.orders];
      saveStore(store);
      broadcastSSE('order:created', order);
      if (stockChanged) {
        broadcastSSE('products:updated', store.products);
      }
    }

    res.status(201).json({ ok: true, order });
  });

  // Customer self-cancel for pending orders only
  app.post('/api/orders/:id/cancel', (req: Request, res: Response) => {
    const { id } = req.params;
    const { customerPhone, customerId, cancelReason } = req.body as {
      customerPhone?: string;
      customerId?: string;
      cancelReason?: string;
    };

    const target = store.orders.find((o) => o.id === id);
    if (!target) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    const session = getAuthSession(req);
    const isAdminSession = session?.role === 'admin' && session.email === ADMIN_EMAIL;
    const phoneMatch =
      customerPhone &&
      normalizePhone(customerPhone).slice(-10) === normalizePhone(target.customerPhone).slice(-10);
    const userMatch = customerId && target.customerId && customerId === target.customerId;

    if (!isAdminSession && !phoneMatch && !userMatch) {
      res.status(403).json({ error: 'অর্ডারটি বাতিল করার অনুমতি নেই।' });
      return;
    }

    if (target.status !== 'pending') {
      res.status(409).json({ error: 'প্যাকিং বা শিপমেন্ট শুরু হওয়ায় এই অর্ডারটি এখন সরাসরি বাতিল করা যাবে না।' });
      return;
    }

    const cancelledOrder: Order = {
      ...target,
      status: 'cancelled',
      trackingStep: undefined,
      cancelReason: (cancelReason || 'ক্রেতা নিজেই অর্ডারটি বাতিল করেছেন।').trim()
    };

    store.orders = store.orders.map((o) => (o.id === id ? cancelledOrder : o));
    const stockRestored = adjustStockForOrder(cancelledOrder, 'restore');
    saveStore(store);
    broadcastSSE('order:updated', cancelledOrder);
    if (stockRestored) {
      broadcastSSE('products:updated', store.products);
    }
    res.json({ ok: true, order: cancelledOrder });
  });

  app.patch('/api/orders/:id', (req: Request, res: Response) => {
    const session = getAuthSession(req);
    const isAdminSession = session?.role === 'admin' && session.email === ADMIN_EMAIL;
    const { id } = req.params;
    if (!isAdminSession) {
      const agentUser = getSessionUser(req);
      const targetOrder = store.orders.find((o) => o.id === id);
      const ownsItem = Boolean(
        targetOrder &&
          ((targetOrder.items || []).some((it) => it.sellerId === agentUser?.id) ||
            targetOrder.sellerId === agentUser?.id)
      );
      if (
        !agentUser ||
        agentUser.role !== 'agent' ||
        agentUser.isDisabled ||
        !agentUser.permissions?.manageOrders ||
        !ownsItem
      ) {
        res.status(401).json({ error: 'এই অর্ডার পরিবর্তনের অনুমতি নেই।' });
        return;
      }
    }
    const { status, trackingStep, cancelReason } = req.body as Partial<Order>;
    let updatedOrder: Order | null = null;
    let previousOrder: Order | null = null;

    store.orders = store.orders.map((o) => {
      if (o.id !== id) return o;
      previousOrder = o;
      const nextStatus = status || o.status;
      const newStep = trackingStep || (nextStatus === 'delivered' ? 4 : nextStatus === 'confirmed' ? 2 : 1);
      updatedOrder = {
        ...o,
        status: nextStatus,
        trackingStep: nextStatus === 'cancelled' ? undefined : newStep,
        cancelReason: nextStatus === 'cancelled' ? cancelReason : o.cancelReason
      };
      return updatedOrder;
    });

    if (!updatedOrder || !previousOrder) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    let stockChanged = false;
    const prevRef = previousOrder as Order;
    const nextRef = updatedOrder as Order;
    if (prevRef.status !== 'cancelled' && nextRef.status === 'cancelled') {
      stockChanged = adjustStockForOrder(nextRef, 'restore');
    } else if (prevRef.status === 'cancelled' && nextRef.status !== 'cancelled') {
      stockChanged = adjustStockForOrder(nextRef, 'decrement');
    }

    saveStore(store);
    broadcastSSE('order:updated', updatedOrder);
    if (stockChanged) {
      broadcastSSE('products:updated', store.products);
    }
    res.json({ ok: true, order: updatedOrder });
  });

  app.delete('/api/orders/:id', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    const { id } = req.params;
    store.orders = store.orders.filter((o) => o.id !== id);
    saveStore(store);
    broadcastSSE('order:deleted', { id });
    res.json({ ok: true, id });
  });

  // --- PRODUCTS API ---
  app.post('/api/products', (req: Request, res: Response) => {
    const incoming = req.body as Product;
    if (!incoming || !incoming.title?.trim()) {
      res.status(400).json({ error: 'Invalid product payload' });
      return;
    }

    const session = getAuthSession(req);
    const isAdminSession = session?.role === 'admin' && session.email === ADMIN_EMAIL;
    const sessionUser = getSessionUser(req);
    const isPermittedAgent = Boolean(
      sessionUser &&
        sessionUser.role === 'agent' &&
        !sessionUser.isDisabled &&
        sessionUser.permissions?.addEditProducts
    );
    const isAgentPendingSubmission =
      incoming.sellerRole === 'agent' && incoming.approvalStatus === 'pending' && Boolean(incoming.sellerId);

    if (!isAdminSession && !isPermittedAgent && !isAgentPendingSubmission) {
      res.status(401).json({ error: 'পণ্য যোগ করার অনুমতি নেই।' });
      return;
    }
    if (isPermittedAgent && !isAdminSession) {
      incoming.sellerId = sessionUser!.id;
      incoming.sellerRole = 'agent';
      incoming.sellerName = sessionUser!.shopName || sessionUser!.name;
      if (!sessionUser!.permissions?.changePrice) {
        const existingProd = store.products.find((p) => p.id === incoming.id);
        if (existingProd) {
          incoming.price = existingProd.price;
          incoming.originalPrice = existingProd.originalPrice;
        }
      }
    }

    const safeImage = isSafeImageUrl(incoming.image)
      ? incoming.image.trim()
      : 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=600&auto=format&fit=crop&q=80';

    const product: Product = {
      ...incoming,
      title: incoming.title.trim(),
      image: safeImage,
      approvalStatus: isAdminSession || isPermittedAgent ? incoming.approvalStatus || 'approved' : 'pending',
      updatedAt: incoming.updatedAt || new Date().toISOString()
    };
    const idx = store.products.findIndex((p) => p.id === product.id);
    if (idx >= 0) {
      if (!isAdminSession && !(isPermittedAgent && store.products[idx].sellerId === sessionUser!.id)) {
        res.status(403).json({ error: 'শুধু নিজের পণ্য সম্পাদনা করা যাবে।' });
        return;
      }
      store.products[idx] = product;
    } else {
      store.products = [product, ...store.products];
    }
    saveStore(store);
    broadcastSSE('products:updated', store.products);
    res.json({ ok: true, products: store.products });
  });

  app.put('/api/products/:id', (req: Request, res: Response) => {
    const { id } = req.params;
    const updates = req.body as Partial<Product>;
    const session = getAuthSession(req);
    const isAdminSession = session?.role === 'admin' && session.email === ADMIN_EMAIL;
    if (!isAdminSession) {
      const agentUser = getSessionUser(req);
      const existing = store.products.find((p) => p.id === id);
      if (
        !agentUser || agentUser.role !== 'agent' || agentUser.isDisabled ||
        !agentUser.permissions?.addEditProducts || !existing || existing.sellerId !== agentUser.id
      ) {
        res.status(401).json({ error: 'এই পণ্য সম্পাদনার অনুমতি নেই।' });
        return;
      }
      if (!agentUser.permissions?.changePrice) {
        delete updates.price;
        delete updates.originalPrice;
      }
      delete updates.sellerId;
      delete updates.sellerRole;
      delete updates.approvalStatus;
    }
    if (updates.image && !isSafeImageUrl(updates.image)) {
      delete updates.image;
    }
    store.products = store.products.map((p) =>
      p.id === id ? { ...p, ...updates, updatedAt: updates.updatedAt || new Date().toISOString() } : p
    );
    saveStore(store);
    broadcastSSE('products:updated', store.products);
    res.json({ ok: true, products: store.products });
  });

  app.delete('/api/products/:id', (req: Request, res: Response) => {
    const { id } = req.params;
    const session = getAuthSession(req);
    const isAdminSession = session?.role === 'admin' && session.email === ADMIN_EMAIL;
    if (!isAdminSession) {
      const agentUser = getSessionUser(req);
      const existing = store.products.find((p) => p.id === id);
      if (
        !agentUser || agentUser.role !== 'agent' || agentUser.isDisabled ||
        !agentUser.permissions?.deleteProducts || !existing || existing.sellerId !== agentUser.id
      ) {
        res.status(401).json({ error: 'এই পণ্য মোছার অনুমতি নেই।' });
        return;
      }
    }
    store.products = store.products.filter((p) => p.id !== id);
    saveStore(store);
    broadcastSSE('products:updated', store.products);
    res.json({ ok: true, products: store.products });
  });

  // --- AGENTS API ---
  app.post('/api/agents', (req: Request, res: Response) => {
    const appData = req.body as AgentApplication;
    if (!appData || !appData.userName?.trim() || !appData.shopName?.trim()) {
      res.status(400).json({ error: 'Name and shop name are required' });
      return;
    }
    const sanitized: AgentApplication = {
      ...appData,
      status: 'pending',
      createdAt: appData.createdAt || new Date().toISOString()
    };
    store.agents = [sanitized, ...store.agents];
    saveStore(store);
    broadcastSSE('agents:updated', store.agents);
    res.status(201).json({ ok: true, agents: store.agents });
  });

  app.patch('/api/agents/:id', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    const { id } = req.params;
    const { status } = req.body as { status: AgentApplication['status'] };
    store.agents = store.agents.map((a) => (a.id === id ? { ...a, status } : a));
    saveStore(store);
    broadcastSSE('agents:updated', store.agents);
    res.json({ ok: true, agents: store.agents });
  });

  // --- ADMIN-MANAGED AGENT ACCOUNTS (permissions + bKash/Nagad + commission) ---
  const validateAgentPayload = (body: Record<string, unknown>, isCreate: boolean): string | null => {
    if (isCreate) {
      if (!String(body.name || '').trim()) return 'এজেন্টের নাম দিন।';
      if (!String(body.identifier || '').trim()) return 'এজেন্টের ইমেইল বা মোবাইল নম্বর দিন।';
      if (!String(body.password || '') || String(body.password).length < 6)
        return 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।';
    } else if (body.password !== undefined && String(body.password) && String(body.password).length < 6) {
      return 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।';
    }
    for (const [field, label] of [['bkashNumber', 'বিকাশ'], ['nagadNumber', 'নগদ']] as const) {
      const val = body[field];
      if (val !== undefined && String(val).trim() && !isValidBdPhone(String(val))) {
        return `সঠিক ১১ সংখ্যার ${label} নম্বর দিন (যেমন: 017xxxxxxxx)।`;
      }
    }
    if (body.commissionPercent !== undefined) {
      const n = Number(body.commissionPercent);
      if (Number.isNaN(n) || n < 0 || n > 100) return 'পার্সেন্টেজ ০ থেকে ১০০-এর মধ্যে হতে হবে।';
    }
    return null;
  };

  app.get('/api/admin/agents', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    res.json({ ok: true, agents: store.users.filter((u) => u.role === 'agent').map(toPublicUser) });
  });

  app.post('/api/admin/agents', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    const body = req.body as Record<string, unknown>;
    const err = validateAgentPayload(body, true);
    if (err) { res.status(400).json({ error: err }); return; }
    const rawId = String(body.identifier).trim();
    const { key, type } = normalizeIdentifier(rawId);
    const cleanIdentifier = type === 'email' ? key : normalizePhone(rawId);
    if (cleanIdentifier.toLowerCase() === ADMIN_EMAIL) {
      res.status(400).json({ error: 'এডমিনের ইমেইল দিয়ে এজেন্ট বানানো যাবে না।' });
      return;
    }
    if (store.users.some((u) => u.identifier.toLowerCase() === cleanIdentifier.toLowerCase())) {
      res.status(409).json({ error: 'এই ইমেইল/নম্বরে আগেই একাউন্ট আছে।' });
      return;
    }
    const agent: StoredUser = {
      id: `agent-${Date.now()}`,
      name: String(body.name).trim(),
      identifier: cleanIdentifier,
      type,
      role: 'agent',
      shopName: String(body.shopName || '').trim() || undefined,
      isApprovedAgent: true,
      bkashNumber: String(body.bkashNumber || '').trim() ? normalizePhone(String(body.bkashNumber)) : undefined,
      nagadNumber: String(body.nagadNumber || '').trim() ? normalizePhone(String(body.nagadNumber)) : undefined,
      commissionPercent: clampPercent(body.commissionPercent),
      permissions: sanitizePermissions(body.permissions),
      isDisabled: body.isDisabled === true,
      verified: true,
      createdAt: new Date().toISOString(),
      passwordHash: hashPassword(String(body.password).trim())
    };
    store.users.push(agent);
    saveStore(store);
    broadcastSSE('sellers:updated', sellerPaymentInfos(store));
    res.status(201).json({ ok: true, agent: toPublicUser(agent) });
  });

  app.patch('/api/admin/agents/:id', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    const body = req.body as Record<string, unknown>;
    const err = validateAgentPayload(body, false);
    if (err) { res.status(400).json({ error: err }); return; }
    const idx = store.users.findIndex((u) => u.id === req.params.id && u.role === 'agent');
    if (idx === -1) { res.status(404).json({ error: 'এজেন্ট পাওয়া যায়নি।' }); return; }
    const cur = store.users[idx];
    store.users[idx] = {
      ...cur,
      name: body.name !== undefined ? String(body.name).trim() || cur.name : cur.name,
      shopName: body.shopName !== undefined ? String(body.shopName).trim() || undefined : cur.shopName,
      bkashNumber: body.bkashNumber !== undefined
        ? (String(body.bkashNumber).trim() ? normalizePhone(String(body.bkashNumber)) : undefined)
        : cur.bkashNumber,
      nagadNumber: body.nagadNumber !== undefined
        ? (String(body.nagadNumber).trim() ? normalizePhone(String(body.nagadNumber)) : undefined)
        : cur.nagadNumber,
      commissionPercent: body.commissionPercent !== undefined ? clampPercent(body.commissionPercent) : cur.commissionPercent,
      permissions: body.permissions !== undefined ? sanitizePermissions(body.permissions) : cur.permissions,
      isDisabled: body.isDisabled !== undefined ? body.isDisabled === true : cur.isDisabled,
      passwordHash: body.password ? hashPassword(String(body.password).trim()) : cur.passwordHash
    };
    saveStore(store);
    broadcastSSE('sellers:updated', sellerPaymentInfos(store));
    res.json({ ok: true, agent: toPublicUser(store.users[idx]) });
  });

  app.delete('/api/admin/agents/:id', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    const before = store.users.length;
    store.users = store.users.filter((u) => !(u.id === req.params.id && u.role === 'agent'));
    if (store.users.length === before) { res.status(404).json({ error: 'এজেন্ট পাওয়া যায়নি।' }); return; }
    saveStore(store);
    broadcastSSE('sellers:updated', sellerPaymentInfos(store));
    res.json({ ok: true, id: req.params.id });
  });

  // --- OTP & VERIFIED AUTH API ---
  app.get('/api/auth/email-status', async (req: Request, res: Response) => {
    const emailStatus = getEmailGatewayStatus();
    const smsConfigured = Boolean(
      process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_PHONE_NUMBER
    );
    let smtpVerified: boolean | undefined;
    let verifyError: string | undefined;
    if (req.query.verify === '1' && emailStatus.provider === 'gmail_smtp') {
      const gmailPass = (process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');
      const gmailUser = (process.env.GMAIL_USER || ADMIN_EMAIL).trim();
      try {
        const transporter = nodemailer.createTransport({
          service: 'gmail',
          auth: { user: gmailUser, pass: gmailPass }
        });
        await transporter.verify();
        smtpVerified = true;
      } catch (err) {
        smtpVerified = false;
        verifyError = err instanceof Error ? err.message : 'SMTP verification failed';
      }
    }
    res.json({
      ok: true,
      emailConfigured: emailStatus.configured,
      provider: emailStatus.provider,
      smsConfigured,
      ...(typeof smtpVerified === 'boolean' ? { smtpVerified } : {}),
      ...(verifyError ? { verifyError } : {})
    });
  });

  app.post('/api/auth/send-otp', async (req: Request, res: Response) => {
    const { identifier, channel, otpEmail } = req.body as {
      identifier?: string;
      channel?: 'gmail' | 'phone';
      otpEmail?: string;
    };
    if (!identifier || !identifier.trim()) {
      res.status(400).json({ error: 'Identifier is required' });
      return;
    }

    const chosenChannel: 'gmail' | 'phone' = channel === 'phone' ? 'phone' : 'gmail';
    const { key, type } = normalizeIdentifier(identifier, chosenChannel);

    if (chosenChannel === 'gmail' && !isEmailAddress(identifier)) {
      res.status(400).json({ error: 'Invalid Gmail address' });
      return;
    }
    if (chosenChannel === 'phone' && key.length < 11) {
      res.status(400).json({ error: 'Invalid phone number (minimum 11 digits)' });
      return;
    }
    if (otpEmail && otpEmail.trim() && !isEmailAddress(otpEmail)) {
      res.status(400).json({ error: 'Invalid Gmail address for OTP delivery' });
      return;
    }

    const smsConfigured = Boolean(
      process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_PHONE_NUMBER
    );
    if (chosenChannel === 'phone' && !smsConfigured && (!otpEmail || !otpEmail.trim())) {
      res.status(400).json({
        error: 'মোবাইল নম্বর ভেরিফিকেশনের ৬-ডিজিটের কোড পেতে আপনার সচল Gmail এড্রেসটি দিন।'
      });
      return;
    }

    // Check duplicate existing user
    const existing = store.users.find((u) => {
      if (u.type === 'email' && type === 'email') return u.identifier.toLowerCase() === key;
      if (u.type === 'phone' && type === 'phone') return normalizePhone(u.identifier) === key;
      return u.identifier.toLowerCase() === key;
    });
    if (existing) {
      res.status(409).json({ error: 'Account already exists for this Gmail or phone number. Please log in.' });
      return;
    }

    // Rate-limit resend to 20s
    const prev = otpRecords.get(key);
    if (prev && Date.now() - prev.createdAt < 20000) {
      const waitSec = Math.ceil((20000 - (Date.now() - prev.createdAt)) / 1000);
      res.status(429).json({ error: `Please wait ${waitSec}s before requesting a new code.` });
      return;
    }

    const code = String(crypto.randomInt(100000, 999999));
    const record: OtpRecord = {
      target: key,
      rawTarget: identifier.trim(),
      channel: chosenChannel,
      codeHash: hashSecret(code),
      expiresAt: Date.now() + 5 * 60 * 1000,
      attempts: 0,
      verified: false,
      permissionGranted: true,
      createdAt: Date.now()
    };
    otpRecords.set(key, record);

    const dispatch = await dispatchExternalOtp(
      chosenChannel,
      identifier.trim(),
      code,
      otpEmail?.trim()
    );

    if (dispatch.deliveryChannel === 'not_configured') {
      otpRecords.delete(key);
      res.status(503).json({
        gatewayNotConfigured: true,
        error: dispatch.error
      });
      return;
    }

    if (dispatch.deliveryChannel === 'failed') {
      otpRecords.delete(key);
      res.status(502).json({
        error: dispatch.error || 'Could not deliver verification code to your Gmail inbox. Please try again.'
      });
      return;
    }

    const displayTarget =
      dispatch.deliveredTo && dispatch.deliveryChannel === 'email_gateway'
        ? maskTarget(dispatch.deliveredTo, 'email')
        : maskTarget(identifier.trim(), type);

    res.json({
      ok: true,
      channel: chosenChannel,
      deliveryChannel: dispatch.deliveryChannel,
      emailConfigured: getEmailGatewayStatus().configured,
      maskedTarget: displayTarget,
      deliveredTo: dispatch.deliveredTo || (otpEmail?.trim() || undefined),
      sentAt: formatOtpTimestamp(),
      expiresInSeconds: 300
    });
  });

  app.post('/api/auth/verify-otp', (req: Request, res: Response) => {
    const { identifier, channel, code } = req.body as {
      identifier?: string;
      channel?: 'gmail' | 'phone';
      code?: string;
    };
    if (!identifier || !code) {
      res.status(400).json({ error: 'Verification code is required' });
      return;
    }

    const chosenChannel: 'gmail' | 'phone' = channel === 'phone' ? 'phone' : 'gmail';
    const { key } = normalizeIdentifier(identifier, chosenChannel);
    const record = otpRecords.get(key);

    if (!record) {
      res.status(404).json({ error: 'No active verification code found. Please request a new code.' });
      return;
    }

    if (Date.now() > record.expiresAt) {
      otpRecords.delete(key);
      res.status(410).json({ error: 'Verification code expired. Please resend a new code.' });
      return;
    }

    record.attempts += 1;
    if (record.attempts > 5) {
      otpRecords.delete(key);
      res.status(429).json({ error: 'Too many invalid attempts. Please request a new code.' });
      return;
    }

    if (hashSecret(code.trim()) !== record.codeHash) {
      res.status(400).json({ error: 'Invalid verification code. Please check and try again.' });
      return;
    }

    const token = crypto.randomBytes(24).toString('hex');
    record.verified = true;
    record.verificationToken = token;

    res.json({ ok: true, verificationToken: token });
  });

  app.post('/api/auth/register', (req: Request, res: Response) => {
    const { name, identifier, password, channel, verificationToken } = req.body as {
      name?: string;
      identifier?: string;
      password?: string;
      channel?: 'gmail' | 'phone';
      verificationToken?: string;
    };

    if (!name || !name.trim() || !identifier || !password || password.length < 6) {
      res.status(400).json({ error: 'Valid name, contact, and 6+ character password are required' });
      return;
    }

    const chosenChannel: 'gmail' | 'phone' = channel === 'phone' ? 'phone' : 'gmail';
    const { key, type } = normalizeIdentifier(identifier, chosenChannel);
    const record = otpRecords.get(key);

    if (
      !record ||
      !record.verified ||
      !verificationToken ||
      record.verificationToken !== verificationToken
    ) {
      res.status(403).json({
        error: 'Please verify your 6-digit code from your inbox before creating an account.'
      });
      return;
    }

    const cleanIdentifier = type === 'email' ? identifier.trim().toLowerCase() : normalizePhone(identifier.trim());

    if (store.users.some((u) => u.identifier.toLowerCase() === cleanIdentifier)) {
      res.status(409).json({ error: 'Account already exists. Please sign in.' });
      return;
    }

    const isAdmin = cleanIdentifier.toLowerCase() === ADMIN_EMAIL;
    const newUser: StoredUser = {
      id: `user-${Date.now()}`,
      name: name.trim(),
      identifier: cleanIdentifier,
      type,
      role: isAdmin ? 'admin' : 'customer',
      verified: true,
      createdAt: new Date().toISOString(),
      passwordHash: hashPassword(password.trim())
    };

    store.users.push(newUser);
    saveStore(store);
    otpRecords.delete(key);

    const token = signAuthToken(newUser);
    res.status(201).json({ ok: true, user: toPublicUser(newUser), token });
  });

  app.get('/api/auth/admin-status', (_req: Request, res: Response) => {
    const adminUser = store.users.find((u) => u.identifier.toLowerCase() === ADMIN_EMAIL);
    const hasHash = Boolean(adminUser?.passwordHash && adminUser.passwordHash.startsWith('scrypt:'));
    res.json({
      ok: true,
      envConfigured: Boolean(ADMIN_PASS_ENV),
      needsInitialSetup: !ADMIN_PASS_ENV && !hasHash
    });
  });

  app.post('/api/auth/admin-setup', (req: Request, res: Response) => {
    const { email, password } = req.body as { email?: string; password?: string };
    const cleanEmail = (email || '').trim().toLowerCase();
    const cleanPass = (password || '').trim();

    if (cleanEmail !== ADMIN_EMAIL) {
      res.status(403).json({ error: 'অনুমোদিত সুপার এডমিন জিমেইল নয়।' });
      return;
    }

    if (ADMIN_PASS_ENV) {
      res.status(409).json({ error: 'সার্ভারে ইতিমধ্যে ADMIN_DEFAULT_PASS সেট করা আছে।' });
      return;
    }

    const existingAdmin = store.users.find((u) => u.identifier.toLowerCase() === ADMIN_EMAIL);
    if (existingAdmin?.passwordHash && existingAdmin.passwordHash.startsWith('scrypt:')) {
      res.status(409).json({ error: 'এডমিন পাসওয়ার্ড ইতিমধ্যে সেট করা আছে। পাসওয়ার্ড দিয়ে লগইন করুন।' });
      return;
    }

    if (cleanPass.length < 6) {
      res.status(400).json({ error: 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' });
      return;
    }

    const newHash = hashPassword(cleanPass);
    let updatedAdmin: StoredUser;
    if (existingAdmin) {
      existingAdmin.passwordHash = newHash;
      existingAdmin.role = 'admin';
      existingAdmin.verified = true;
      updatedAdmin = existingAdmin;
    } else {
      updatedAdmin = {
        id: 'user-admin-root',
        name: 'সুপার এডমিন',
        identifier: ADMIN_EMAIL,
        type: 'email',
        role: 'admin',
        verified: true,
        createdAt: new Date().toISOString(),
        passwordHash: newHash
      };
      store.users.unshift(updatedAdmin);
    }

    saveStore(store);
    const token = signAuthToken(updatedAdmin);
    res.status(201).json({ ok: true, user: toPublicUser(updatedAdmin), token });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const { identifier, password } = req.body as { identifier?: string; password?: string };
    if (!identifier || !password) {
      res.status(400).json({ error: 'Identifier and password are required' });
      return;
    }

    const cleanId = identifier.trim().toLowerCase();
    const cleanPass = password.trim();
    const isEmail = isEmailAddress(cleanId);
    const normalizedPhone = !isEmail ? normalizePhone(cleanId) : '';

    const found = store.users.find((u) => {
      if (isEmail && u.type === 'email') return u.identifier.toLowerCase() === cleanId;
      if (!isEmail && u.type === 'phone') {
        const storedPhone = normalizePhone(u.identifier);
        return storedPhone === normalizedPhone || storedPhone.endsWith(normalizedPhone) || normalizedPhone.endsWith(storedPhone);
      }
      return u.identifier.toLowerCase() === cleanId;
    });

    if (!found) {
      res.status(401).json({ error: 'এই জিমেইল বা মোবাইল নম্বরে কোনো একাউন্ট পাওয়া যায়নি।' });
      return;
    }

    if (found.identifier.toLowerCase() === ADMIN_EMAIL) {
      const hasEnvPass = Boolean(ADMIN_PASS_ENV);
      const hasStoredHash = Boolean(found.passwordHash && found.passwordHash.startsWith('scrypt:'));
      if (!hasEnvPass && !hasStoredHash) {
        res.status(403).json({
          needsInitialSetup: true,
          error: 'প্রথমবার এডমিন পাসওয়ার্ড সেটআপ করুন।'
        });
        return;
      }
      const envMatches = hasEnvPass && cleanPass === ADMIN_PASS_ENV;
      const hashMatches = hasStoredHash && verifyPassword(cleanPass, found.passwordHash);
      if (!envMatches && !hashMatches) {
        res.status(401).json({ error: 'ভুল এডমিন পাসওয়ার্ড! সঠিক পাসওয়ার্ড দিন।' });
        return;
      }
    } else if (!verifyPassword(cleanPass, found.passwordHash)) {
      res.status(401).json({ error: 'পাসওয়ার্ডটি ভুল হয়েছে।' });
      return;
    }

    if (found.isDisabled) {
      res.status(403).json({ error: 'আপনার একাউন্ট বন্ধ করা হয়েছে। এডমিনের সাথে যোগাযোগ করুন।' });
      return;
    }

    const token = signAuthToken(found);
    res.json({ ok: true, user: toPublicUser(found), token });
  });

  app.delete('/api/auth/account', (req: Request, res: Response) => {
    const { identifier, password } = req.body as { identifier?: string; password?: string };
    if (!identifier || !password) {
      res.status(400).json({ error: 'Gmail/Phone and password are required to confirm account deletion.' });
      return;
    }

    const cleanId = identifier.trim().toLowerCase();
    if (cleanId === ADMIN_EMAIL) {
      res.status(403).json({ error: 'Super Admin account cannot be self-deleted.' });
      return;
    }

    const isEmail = isEmailAddress(cleanId);
    const normalizedPhone = !isEmail ? normalizePhone(cleanId) : '';
    const idx = store.users.findIndex((u) => {
      if (isEmail && u.type === 'email') return u.identifier.toLowerCase() === cleanId;
      if (!isEmail && u.type === 'phone') {
        const storedPhone = normalizePhone(u.identifier);
        return storedPhone === normalizedPhone || storedPhone.endsWith(normalizedPhone) || normalizedPhone.endsWith(storedPhone);
      }
      return u.identifier.toLowerCase() === cleanId;
    });

    if (idx === -1) {
      res.status(404).json({ error: 'No matching account found.' });
      return;
    }

    if (!verifyPassword(password.trim(), store.users[idx].passwordHash)) {
      res.status(401).json({ error: 'Incorrect password. Account deletion canceled.' });
      return;
    }

    store.users.splice(idx, 1);
    saveStore(store);
    res.json({ ok: true, deleted: cleanId });
  });

  app.patch('/api/auth/profile', (req: Request, res: Response) => {
    const { id, identifier, updates } = req.body as { id?: string; identifier?: string; updates?: Partial<User> };
    if (!updates) {
      res.status(400).json({ error: 'Missing profile updates' });
      return;
    }

    const session = getAuthSession(req);
    const isAdminSession = session?.role === 'admin' && session.email === ADMIN_EMAIL;
    const safeUpdates: Partial<User> = { ...updates };
    if (!isAdminSession) {
      delete safeUpdates.role;
      delete safeUpdates.permissions;
      delete safeUpdates.commissionPercent;
      delete safeUpdates.isDisabled;
      delete safeUpdates.isApprovedAgent;
    }
    let updatedUser: StoredUser | null = null;
    store.users = store.users.map((u) => {
      if ((id && u.id === id) || (identifier && u.identifier.toLowerCase() === identifier.toLowerCase())) {
        const isOwner = u.identifier.toLowerCase() === ADMIN_EMAIL;
        updatedUser = {
          ...u,
          ...safeUpdates,
          role: isOwner ? 'admin' : u.role
        };
        return updatedUser;
      }
      return u;
    });

    if (updatedUser) {
      saveStore(store);
      res.json({ ok: true, user: toPublicUser(updatedUser) });
    } else {
      res.json({ ok: true });
    }
  });

  // --- CREDIT BALANCE / WALLET API ---
  const PROMO_BONUS_CATALOG: Record<string, { amount: number; label: string }> = {
    PROMO_250: { amount: 250, label: 'Special Promotional Bonus Credit' },
    FREE_GIFT_50: { amount: 50, label: "Today's Free Gift Bonus Credit" },
    WELCOME_100: { amount: 100, label: 'Welcome Shopping Credit Bonus' }
  };

  app.get('/api/wallet', (req: Request, res: Response) => {
    const walletKey = typeof req.query.walletKey === 'string' ? req.query.walletKey : 'guest-default';
    const wallet = getOrCreateWallet(store, walletKey);
    res.json({ ok: true, wallet });
  });

  app.post('/api/wallet/claim', (req: Request, res: Response) => {
    const { walletKey, promoId } = req.body as { walletKey?: string; promoId?: string };
    const promo = promoId ? PROMO_BONUS_CATALOG[promoId] : undefined;
    if (!promo || !promoId) {
      res.status(400).json({ error: 'Invalid promotional bonus code.' });
      return;
    }

    const wallet = getOrCreateWallet(store, walletKey);
    if (wallet.claimedPromos.includes(promoId)) {
      res.status(409).json({ error: 'This promotional credit has already been claimed.', wallet });
      return;
    }

    wallet.balance += promo.amount;
    wallet.claimedPromos.push(promoId);
    wallet.transactions.unshift({
      id: `TXN-${Date.now()}`,
      type: 'credit',
      amount: promo.amount,
      reason: promo.label,
      promoId,
      createdAt: new Date().toISOString()
    });
    wallet.updatedAt = new Date().toISOString();

    saveStore(store);
    broadcastSSE('wallet:updated', wallet);
    res.json({ ok: true, wallet, creditedAmount: promo.amount });
  });

  app.post('/api/wallet/adjust', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    const { walletKey, amount, reason } = req.body as {
      walletKey?: string;
      amount?: number;
      reason?: string;
    };
    const numericAmount = Number(amount || 0);
    if (!walletKey || !numericAmount) {
      res.status(400).json({ error: 'Wallet key and valid amount required.' });
      return;
    }

    const wallet = getOrCreateWallet(store, walletKey);
    wallet.balance = Math.max(0, wallet.balance + numericAmount);
    wallet.transactions.unshift({
      id: `TXN-${Date.now()}`,
      type: numericAmount >= 0 ? 'credit' : 'debit',
      amount: Math.abs(numericAmount),
      reason: reason?.trim() || 'Admin Credit Adjustment',
      createdAt: new Date().toISOString()
    });
    wallet.updatedAt = new Date().toISOString();

    saveStore(store);
    broadcastSSE('wallet:updated', wallet);
    res.json({ ok: true, wallet });
  });

  // --- GUARANTEED REFUND CLAIMS API ---
  app.get('/api/refunds', (_req: Request, res: Response) => {
    res.json({ ok: true, refunds: store.refunds });
  });

  app.post('/api/refunds', (req: Request, res: Response) => {
    const incoming = req.body as Partial<RefundClaim>;
    if (!incoming.orderId?.trim()) {
      res.status(400).json({ error: 'অর্ডার নম্বর দিন। রিফান্ডের জন্য অর্ডার নম্বর লাগবে।' });
      return;
    }
    if (!incoming.description?.trim()) {
      res.status(400).json({ error: 'রিফান্ড কেনো চান, কি সমস্যা হয়েছে তা লিখুন।' });
      return;
    }
    if (!incoming.customerPhone?.trim()) {
      res.status(400).json({ error: 'মোবাইল নম্বর দিন।' });
      return;
    }
    const refundOrder = store.orders.find(
      (o) => o.id.toLowerCase() === incoming.orderId!.trim().toLowerCase()
    );
    if (!refundOrder) {
      res.status(404).json({
        error: 'এই অর্ডার নম্বরটি পাওয়া যায়নি। অর্ডার নম্বর ঠিক করে আবার দিন (যেমন: ORD-123456)।'
      });
      return;
    }
    // Refund rule: customer receives product price minus 30% (70%)
    const refundProductPrice = Math.max(0, Math.round(refundOrder.productPrice || refundOrder.totalAmount || 0));
    const refundDeduction = Math.round(refundProductPrice * 0.3);
    const refundPayable = refundProductPrice - refundDeduction;

    const claim: RefundClaim = {
      id: `RFD-${Date.now().toString().slice(-6)}`,
      orderId: incoming.orderId.trim(),
      customerName: incoming.customerName?.trim() || 'Customer',
      customerPhone: incoming.customerPhone.trim(),
      walletKey: normalizeWalletKey(incoming.walletKey || incoming.customerPhone),
      issueType: incoming.issueType || 'damaged',
      description: incoming.description.trim(),
      requestedAmount: refundPayable,
      productPrice: refundProductPrice,
      deductionAmount: refundDeduction,
      refundAmount: refundPayable,
      status: 'pending',
      createdAt: new Date().toISOString()
    };

    store.refunds = [claim, ...store.refunds];
    saveStore(store);
    broadcastSSE('refund:created', claim);
    res.status(201).json({ ok: true, claim });
  });

  app.patch('/api/refunds/:id', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    const { id } = req.params;
    const { status, adminNote, refundCreditAmount } = req.body as {
      status?: RefundClaim['status'];
      adminNote?: string;
      refundCreditAmount?: number;
    };

    let updatedClaim: RefundClaim | null = null;
    store.refunds = store.refunds.map((c) => {
      if (c.id !== id) return c;
      updatedClaim = {
        ...c,
        status: status || c.status,
        adminNote: adminNote !== undefined ? adminNote : c.adminNote,
        refundCreditAmount: refundCreditAmount !== undefined ? refundCreditAmount : c.refundCreditAmount
      };
      return updatedClaim;
    });

    if (!updatedClaim) {
      res.status(404).json({ error: 'Refund claim not found.' });
      return;
    }

    // If approved with credit refund amount, immediately credit customer wallet
    const claimRef = updatedClaim as RefundClaim;
    if (claimRef.status === 'approved' && refundCreditAmount && refundCreditAmount > 0) {
      const wallet = getOrCreateWallet(store, claimRef.walletKey);
      wallet.balance += Number(refundCreditAmount);
      wallet.transactions.unshift({
        id: `TXN-${Date.now()}`,
        type: 'credit',
        amount: Number(refundCreditAmount),
        reason: `Guaranteed Refund Payout (#${claimRef.orderId})`,
        orderId: claimRef.orderId,
        createdAt: new Date().toISOString()
      });
      wallet.updatedAt = new Date().toISOString();
      broadcastSSE('wallet:updated', wallet);
    }

    saveStore(store);
    broadcastSSE('refund:updated', updatedClaim);
    res.json({ ok: true, claim: updatedClaim });
  });

  // --- SUPPORT CENTER AI AGENT API (Server-side @google/genai) ---
  app.get('/api/support/config', (_req: Request, res: Response) => {
    res.json({ ok: true, supportConfig: store.supportConfig });
  });

  app.put('/api/support/config', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    const { config } = req.body as {
      config?: Partial<SupportAgentConfig>;
    };
    if (!config) {
      res.status(400).json({ error: 'Support agent config payload required.' });
      return;
    }

    let sanitizedPublicUrl = store.supportConfig.publicSiteUrl || '';
    if (typeof config.publicSiteUrl === 'string') {
      const trimmedUrl = config.publicSiteUrl.trim();
      if (!trimmedUrl) {
        sanitizedPublicUrl = '';
      } else if (!/^(javascript|data|vbscript|file):/i.test(trimmedUrl)) {
        try {
          const withProto = /^https?:\/\//i.test(trimmedUrl) ? trimmedUrl : `https://${trimmedUrl}`;
          const parsed = new URL(withProto);
          if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && parsed.hostname) {
            sanitizedPublicUrl = parsed.origin;
          }
        } catch {
          // ignore malformed domain
        }
      }
    }

    store.supportConfig = {
      ...store.supportConfig,
      ...config,
      publicSiteUrl: sanitizedPublicUrl,
      updatedAt: new Date().toISOString()
    };
    saveStore(store);
    broadcastSSE('support:config', store.supportConfig);
    res.json({ ok: true, supportConfig: store.supportConfig });
  });

  app.post('/api/support/chat', async (req: Request, res: Response) => {
    const { message, history, language, customerContext } = req.body as {
      message?: string;
      history?: Array<{ role: 'user' | 'assistant'; text: string }>;
      language?: string;
      customerContext?: {
        name?: string;
        creditBalance?: number;
        recentOrders?: Array<{ id: string; productTitle: string; status: string; totalAmount: number }>;
      };
    };

    if (!message || !message.trim()) {
      res.status(400).json({ error: 'Message text is required.' });
      return;
    }

    const cfg = store.supportConfig;
    if (!cfg.enabled) {
      res.status(503).json({
        error: 'The AI Support Agent is currently paused by store administration. Please contact the helpline directly.'
      });
      return;
    }

    // Professional free rule-based assistant (works with no API key).
    // If GEMINI_API_KEY is configured, Gemini answers with the same shop
    // facts; any failure falls back to these product-aware replies.
    const rawMsg = message.trim();
    const msg = rawMsg.toLowerCase();
    const isBn = /[\u0980-\u09FF]/.test(rawMsg);

    const replyLang = detectReplyLang(rawMsg);
    const langName = langNameFor(replyLang);
    const taka = (n: number) => `${Math.round(n)}৳`;
    const approved = store.products.filter((p) => p.approvalStatus !== 'pending' && p.approvalStatus !== 'rejected');

    const productReply = (prod: Product): string => {
      const lines: string[] = [];
      lines.push(isBn ? `🛍️ ${prod.title}` : `🛍️ ${prod.titleEn || prod.title}`);
      const PL: Record<string, [string, string, string, string]> = {
        bn: ['দাম', 'মান', 'কি কি আছে', 'সুবিধা'],
        'bn-latn': ['Dam', 'Man (quality)', 'Ki ki ache', 'Subidha'],
        ar: ['السعر', 'الجودة', 'ما الذي يشمله', 'المزايا'],
        hi: ['कीमत', 'गुणवत्ता', 'क्या-क्या शामिल है', 'फ़ायदे'],
        ur: ['قیمت', 'معیار', 'کیا کیا شامل ہے', 'فوائد']
      };
      const pl = PL[replyLang] || ['Price', 'Quality', "What's included", 'Benefits'];
      lines.push(`💰 ${pl[0]}: ${taka(prod.price)}${prod.originalPrice && prod.originalPrice > prod.price ? ` (${taka(prod.originalPrice)})` : ''}`);
      if (prod.quality) lines.push(`⭐ ${pl[1]}: ${prod.quality}`);
      if (prod.whatsIncluded) lines.push(`📦 ${pl[2]}: ${prod.whatsIncluded}`);
      if (prod.benefits) lines.push(`✅ ${pl[3]}: ${prod.benefits}`);
      if (!prod.quality && !prod.whatsIncluded && !prod.benefits) {
        if (prod.description) lines.push(prod.description);
        if (prod.features?.length) lines.push(prod.features.map((f) => `• ${f}`).join('\n'));
      }
      lines.push(
        replyLang === 'bn' ? 'ক্যাশ অন ডেলিভারি, বিকাশ ও নগদে অর্ডার করা যাবে। অর্ডার করতে পণ্যটিতে চাপ দিয়ে "অর্ডার করুন" বেছে নিন।'
        : replyLang === 'bn-latn' ? 'Cash on Delivery, bKash o Nagad e order kora jabe. Product e chap diye Order beche nin.'
        : replyLang === 'ar' ? 'يمكنك الطلب بالدفع عند الاستلام أو bKash أو Nagad. اضغط على المنتج واختر الطلب.'
        : replyLang === 'hi' ? 'कैश ऑन डिलीवरी, bKash या Nagad से ऑर्डर कर सकते हैं। प्रोडक्ट पर टैप करके ऑर्डर चुनें।'
        : replyLang === 'ur' ? 'کیش آن ڈیلیوری، bKash یا Nagad سے آرڈر کر سکتے ہیں۔ پروڈکٹ پر دبا کر آرڈر منتخب کریں۔'
        : 'You can order with Cash on Delivery, bKash or Nagad. Tap the product and choose Order.'
      );
      return lines.join('\n');
    };

    const findProducts = (): Product[] => {
      const stop = new Set(['আমি','চাই','দাম','কত','কি','কী','আছে','পণ্য','প্রোডাক্ট','বিবরণ','জানতে','বলো','দাও','the','price','product','want','show','me','about','details','কেমন','সুবিধা','মান']);
      const tokens = msg.replace(/[?।!,]/g, ' ').split(/\s+/).filter((t) => t.length > 1 && !stop.has(t));
      const scored = approved.map((prod) => {
        const hay = `${prod.title} ${prod.titleEn || ''} ${prod.category} ${prod.description} ${prod.quality || ''} ${prod.whatsIncluded || ''} ${prod.benefits || ''}`.toLowerCase();
        let score = 0;
        for (const t of tokens) if (hay.includes(t)) score += t.length;
        if (msg.includes(prod.title.toLowerCase())) score += 50;
        return { prod, score };
      }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
      return scored.slice(0, 3).map((x) => x.prod);
    };

    const ruleReply = (): string => {
      const has = (...words: string[]) => words.some((w) => msg.includes(w));
      const L = localizedTemplates(cfg);
      const loc = L[replyLang];
      if (loc) {
        if (has('রিফান্ড','refund','ফেরত','return','রিটার্ন','استرداد','إرجاع','रिफंड','रिटर्न','رقم واپسی','واپسی')) return loc.refund;
        if (has('ক্যাশ অন','cash on','cod','الدفع عند الاستلام','कैश ऑन','کیش آن')) return loc.cod;
        if (has('ডেলিভারি','delivery','التوصيل','डिलीवरी','ڈیلیوری','kotodine','kobe asbe')) return loc.delivery;
        if (has('বিকাশ','নগদ','bkash','nagad','পেমেন্ট','payment','الدفع','पेमेंट','ادائیگی')) return loc.payment;
        if (has('অফার','offer','promotion','العروض','ऑफ़र','آفر')) return loc.offers;
        if (has('হ্যালো','hello','hi','আসসালামু','مرحب','नमस्ते','السلام','assalamu')) return loc.greeting;
      }

      // Refund policy
      if (has('রিফান্ড','refund','ফেরত','return','রিটার্ন')) {
        return isBn
          ? `↩️ রিফান্ডের নিয়ম:\n• রিফান্ড চাইতে অর্ডার নম্বর আর কি সমস্যা হয়েছে তা লিখতে হবে।\n• রিফান্ড পাবেন পণ্যের দামের ৩০% কম, মানে দামের ৭০%।\n• যেমন: পণ্যের দাম ১০০০৳ হলে ৩০% (৩০০৳) বাদ দিয়ে রিফান্ড পাবেন ৭০০৳।\n• মেনু থেকে "রিফান্ড" অংশে গিয়ে অর্ডার নম্বর ও সমস্যা লিখে আবেদন করুন। এডমিন অনুমোদন করলে টাকা আপনার ওয়ালেট ব্যালেন্সে যোগ হবে।`
          : `↩️ Refund policy:\n• You need your order number and a description of the problem.\n• Refund = product price minus 30% (you receive 70%).\n• Example: a 1000৳ product refunds 700৳.\n• Apply from the Refund section with your order number and the problem.`;
      }
      // Offers
      if (has('অফার','offer','promotion','discount','ছাড়')) {
        return isBn
          ? '🏷️ অফারগুলো হোমপেজ ও পণ্যের উপরে দেখানো আছে। ১৫০০৳ বা তার বেশি অর্ডারে ডেলিভারি ফ্রি। কি লাগবে বলুন, ভালো দাম খুঁজে দিচ্ছি।'
          : '🏷️ Current offers are shown on the homepage and on products. Delivery is free on orders of 1500৳ or more. Tell me what you need and I will find the best price.';
      }
      // COD
      if (has('ক্যাশ অন','cash on','cod','হাতে পেয়ে','পরে টাকা')) {
        return isBn
          ? '✅ হ্যাঁ, ক্যাশ অন ডেলিভারি আছে। পণ্য হাতে পেয়ে দেখে তারপর টাকা দিলেই হবে।'
          : '✅ Yes, Cash on Delivery is available. Pay after receiving and checking your parcel.';
      }
      // Delivery
      if (has('ডেলিভারি','delivery','কতদিন','কত দিন','পৌঁছ')) {
        return isBn
          ? '🚚 ডেলিভারি: ঢাকার ভিতরে সাধারণত ২৪–৪৮ ঘণ্টা, সারাদেশে ২–৪ কর্মদিবস। ডেলিভারি চার্জ এলাকা অনুযায়ী অর্ডারের সময় দেখানো হয়, ১৫০০৳ বা তার বেশি অর্ডারে ডেলিভারি ফ্রি।'
          : '🚚 Delivery: inside Dhaka usually 24–48 hours, nationwide 2–4 working days. Delivery charge is shown at checkout; free on orders of 1500৳ or more.';
      }
      // Payment bKash/Nagad
      if (has('বিকাশ','নগদ','bkash','nagad','পেমেন্ট','payment','টাকা পাঠা','send money')) {
        return isBn
          ? `💳 বিকাশ ও নগদে পেমেন্ট করা যাবে। চেকআউটে বিকাশ/নগদ বেছে নিলে কোন নম্বরে কত টাকা পাঠাতে হবে তা স্পষ্ট দেখানো হবে — যার পণ্য, টাকা তারই বিকাশে যাবে, আর এডমিনের পার্সেন্টেজ থাকলে সেটাও আলাদা করে দেখানো হবে। টাকা পাঠিয়ে আপনার নম্বর ও TrxID দিন।\nদোকানের বিকাশ: ${cfg.bkashNumber || '-'} · নগদ: ${cfg.nagadNumber || '-'}`
          : `💳 bKash and Nagad are accepted. At checkout you will see exactly which number to send how much to — payment goes to the product owner's own bKash, with any admin percentage shown separately. Then enter your sender number and TrxID.\nShop bKash: ${cfg.bkashNumber || '-'} · Nagad: ${cfg.nagadNumber || '-'}`;
      }
      // Order status
      if (has('অর্ডার','order','ট্র্যাক','track')) {
        const recent = customerContext?.recentOrders || [];
        if (recent.length > 0) {
          const list = recent.slice(0, 3).map((o) => `• #${o.id} — ${o.productTitle} — ${o.status} — ${taka(o.totalAmount)}`).join('\n');
          return isBn ? `📦 আপনার সাম্প্রতিক অর্ডার:\n${list}\nবিস্তারিত দেখতে মেনু থেকে "আমার অর্ডার" খুলুন।` : `📦 Your recent orders:\n${list}\nOpen "My Orders" from the menu for details.`;
        }
        return isBn
          ? '📦 অর্ডারের অবস্থা দেখতে লগইন করে মেনু থেকে "আমার অর্ডার" খুলুন। অর্ডার নম্বর থাকলে আমাকে লিখুন, সাহায্য করছি।'
          : '📦 Log in and open "My Orders" from the menu to see your order status.';
      }
      // Wallet / credit
      if (has('ওয়ালেট','wallet','ক্রেডিট','credit','ব্যালেন্স','balance')) {
        const bal = customerContext?.creditBalance ?? 0;
        return isBn
          ? `👛 আপনার ওয়ালেট ক্রেডিট ব্যালেন্স: ${taka(bal)}। চেকআউটের সময় ক্রেডিট ব্যবহারের অপশন চালু করলে মোট দাম থেকে বাদ যাবে।`
          : `👛 Your wallet credit balance is ${taka(bal)}. Enable credit at checkout to deduct it from your total.`;
      }
      // Greeting
      if (has('হ্যালো','hello','hi','আসসালামু','সালাম')) {
        return isBn
          ? 'আসসালামু আলাইকুম! 👋 Market places-এ স্বাগতম। কোন পণ্য খুঁজছেন, নাকি ডেলিভারি/পেমেন্ট/রিফান্ড নিয়ে জানতে চান? লিখুন, আমি সাহায্য করছি।'
          : 'Hello! 👋 Welcome to Market places. Tell me which product you are looking for, or ask about delivery, payment or refunds.';
      }
      // Other languages without templates: polite note instead of guessing
      if (!['bn', 'en', 'ar', 'hi', 'ur', 'bn-latn'].includes(replyLang)) {
        return `Sorry, I could not fully answer in your language yet. 🙏 Please write in English or Bengali, or contact our helpline: ${cfg.supportPhone} · WhatsApp: ${cfg.supportWhatsapp}`;
      }
      // Product search / details
      const found = findProducts();
      if (found.length === 1) return productReply(found[0]);
      if (found.length > 1) {
        const list = found.map((p) => `• ${p.title} — ${taka(p.price)}`).join('\n');
        return isBn
          ? `আপনার জন্য এই পণ্যগুলো পেয়েছি:\n${list}\nকোনটির বিস্তারিত (দাম, মান, কি কি আছে, সুবিধা) জানতে চান, নাম লিখুন।`
          : `I found these products for you:\n${list}\nTell me the name for full details (price, quality, what's included, benefits).`;
      }
      if (has('পণ্য','প্রোডাক্ট','product','কিনতে','খুঁজ')) {
        const top = approved.slice(0, 5).map((p) => `• ${p.title} — ${taka(p.price)}`).join('\n');
        return isBn
          ? `🛍️ আমাদের কিছু পণ্য:\n${top}\nকোন ধরনের পণ্য চান লিখুন (যেমন: মধু, ঘড়ি, ব্যাগ), আমি খুঁজে দিচ্ছি।`
          : `🛍️ Some of our products:\n${top}\nTell me what kind of product you want and I will find it.`;
      }
      // Fallback — offer human contact, never guess
      if (loc) return loc.fallback;
      if (!['bn', 'en'].includes(replyLang)) {
        return `Sorry, I could not fully answer in your language yet. 🙏 Please write in English or Bengali, or contact our helpline: ${cfg.supportPhone} · WhatsApp: ${cfg.supportWhatsapp}`;
      }
      return isBn
        ? `দুঃখিত, এটা আমি ঠিক বুঝতে পারিনি। 🙏\nআপনি পণ্যের নাম লিখে দাম ও বিস্তারিত জানতে পারেন, অথবা ডেলিভারি, ক্যাশ অন ডেলিভারি, বিকাশ/নগদ পেমেন্ট ও রিফান্ড নিয়ে জিজ্ঞেস করতে পারেন।\nসরাসরি কথা বলতে হেল্পলাইন: ${cfg.supportPhone} · WhatsApp: ${cfg.supportWhatsapp}`
        : `Sorry, I did not quite understand that. 🙏\nYou can ask for a product by name, or about delivery, Cash on Delivery, bKash/Nagad payment and refunds.\nFor a human, helpline: ${cfg.supportPhone} · WhatsApp: ${cfg.supportWhatsapp}`;
    };

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.json({ ok: true, reply: ruleReply(), agentName: cfg.agentName });
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          timeout: 15000,
          headers: {
            'User-Agent': 'aistudio-build'
          }
        }
      });

      const catalogDigest = approved
        .slice(0, 20)
        .map((p) => `- ${p.title} | দাম ${p.price} BDT${p.originalPrice ? ` (আগের দাম ${p.originalPrice})` : ''} | ক্যাটাগরি: ${p.category}${p.quality ? ` | মান: ${p.quality}` : ''}${p.whatsIncluded ? ` | কি কি আছে: ${p.whatsIncluded}` : ''}${p.benefits ? ` | সুবিধা: ${p.benefits}` : ''} | ${p.description}`)
        .join('\n');

      const ordersDigest =
        customerContext?.recentOrders && customerContext.recentOrders.length > 0
          ? customerContext.recentOrders
              .slice(0, 5)
              .map((o) => `Order #${o.id}: ${o.productTitle} | Status: ${o.status} | Total: ${o.totalAmount} BDT`)
              .join('\n')
          : 'No recent orders on this session.';

      const conversationContext = (history || [])
        .slice(-6)
        .map((m) => `${m.role === 'user' ? 'Customer' : cfg.agentName}: ${m.text}`)
        .join('\n');

      const systemInstruction = `You are "${cfg.agentName}", the professional Bengali-first sales and support assistant for the "Market places" online shop in Bangladesh. You are an AI assistant, not a human.
Store Owner Instructions: ${cfg.customInstructions}
Helpline Phone: ${cfg.supportPhone} | WhatsApp: ${cfg.supportWhatsapp} | Shop bKash: ${cfg.bkashNumber || ''} | Shop Nagad: ${cfg.nagadNumber || ''}
Reply ONLY in ${langName} — the language the customer just wrote in — polite and professional, concise, with short bullet points when listing steps.
Shop facts you must use exactly:
- Cash on Delivery is available; pay after receiving the parcel.
- bKash and Nagad are accepted; at checkout the customer sees exactly which number to send how much to (payment goes to the product owner's own bKash/Nagad, any admin percentage is shown separately), then enters sender number and TrxID.
- Delivery: inside Dhaka 24-48 hours, nationwide 2-4 working days; free delivery on orders of 1500 BDT or more.
- Refund policy: customer must give the order number and describe the problem. Refund amount is the product price minus 30% (customer receives 70%; e.g. 1000 BDT product -> 700 BDT refund). Admin approves, then it is credited to the wallet balance.
- When asked about a product, answer with its price, quality (মান), what is included (কি কি আছে) and benefits (সুবিধা) from the catalog below.
- Never invent prices, stock, order IDs or promises. If you do not know, say so and offer the helpline/WhatsApp.
Customer Name: ${customerContext?.name || 'Valued Customer'}
Customer Wallet Credit Balance: ${customerContext?.creditBalance ?? 0} BDT
Customer Recent Orders:
${ordersDigest}

Product Catalog (only source of product facts):
${catalogDigest}`;

      const prompt = conversationContext
        ? `${conversationContext}\nCustomer: ${message.trim()}`
        : message.trim();

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction
        }
      });

      const replyText = (response.text ?? '').trim();
      res.json({
        ok: true,
        reply: replyText || ruleReply(),
        agentName: cfg.agentName
      });
    } catch (err: unknown) {
      console.error('Gemini Support AI error, using built-in replies:', err instanceof Error ? err.message : err);
      res.json({ ok: true, reply: ruleReply(), agentName: cfg.agentName });
    }
  });

  // --- GOOGLE PLAY STORE & TWA PUBLIC COMPLIANCE ENDPOINTS ---
  app.get('/.well-known/assetlinks.json', (_req: Request, res: Response) => {
    const assetLinksPath = path.resolve(process.cwd(), 'public', '.well-known', 'assetlinks.json');
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'public, max-age=300');
    if (fs.existsSync(assetLinksPath)) {
      res.sendFile(assetLinksPath);
      return;
    }
    res.json([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: 'com.marketplaces.shop',
          sha256_cert_fingerprints: []
        }
      }
    ]);
  });

  app.get('/privacy-policy', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Privacy Policy — Market places (com.marketplaces.shop)</title>
  <style>
    body{font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;color:#0f172a;margin:0;padding:24px;line-height:1.65}
    .card{max-width:760px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:20px;padding:28px 32px;box-shadow:0 4px 20px rgba(15,23,42,.04)}
    h1{color:#fb7701;margin:0 0 8px;font-size:24px}
    h2{margin:24px 0 8px;font-size:17px;color:#0f172a}
    p,li{color:#334155;font-size:14px}
    .nav{margin-bottom:20px;font-size:13px}
    .nav a{color:#fb7701;font-weight:700;text-decoration:none;margin-right:16px}
  </style>
</head>
<body>
  <div class="card">
    <div class="nav">
      <a href="/">← Back to Market places Store</a>
      <a href="/terms">Terms of Service</a>
      <a href="/delete-account">Delete Account</a>
    </div>
    <h1>Privacy Policy — Market places</h1>
    <p><strong>Package ID:</strong> com.marketplaces.shop &nbsp;|&nbsp; <strong>Effective:</strong> 2026</p>
    <p>Market places respects your privacy and handles personal data transparently in compliance with Google Play Store User Data Policy.</p>
    <h2>1. Information We Collect</h2>
    <ul>
      <li><strong>Account Information:</strong> Name, Gmail address or mobile phone number for account verification (6-digit live OTP) and order management.</li>
      <li><strong>Order &amp; Delivery Data:</strong> Recipient name, phone number, district, street address, and optional GPS coordinates only when you tap "Detect Location" to help delivery couriers find your address.</li>
    </ul>
    <h2>2. How We Use Data</h2>
    <ul>
      <li>Processing Cash-on-Delivery (COD) and promotional coupon orders.</li>
      <li>Real-time order tracking notifications, buyer protection refund claims, and customer support.</li>
      <li>Preventing fraud and unauthorized access. We never sell personal data to third-party ad brokers.</li>
    </ul>
    <h2>3. Data Retention &amp; Deletion</h2>
    <p>You can permanently delete your Market places account inside the app under <strong>Settings → Delete Account</strong> or via our web portal at <a href="/delete-account">/delete-account</a>.</p>
    <h2>4. Contact Developer</h2>
    <p>Data Protection Officer / Store Support: <strong>kingriday3@gmail.com</strong></p>
  </div>
</body>
</html>`);
  });

  app.get('/terms', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Terms of Service — Market places</title>
  <style>
    body{font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;color:#0f172a;margin:0;padding:24px;line-height:1.65}
    .card{max-width:760px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:20px;padding:28px 32px;box-shadow:0 4px 20px rgba(15,23,42,.04)}
    h1{color:#fb7701;margin:0 0 8px;font-size:24px}
    h2{margin:24px 0 8px;font-size:17px}
    p,li{color:#334155;font-size:14px}
    .nav{margin-bottom:20px;font-size:13px}
    .nav a{color:#fb7701;font-weight:700;text-decoration:none;margin-right:16px}
  </style>
</head>
<body>
  <div class="card">
    <div class="nav">
      <a href="/">← Back to Market places Store</a>
      <a href="/privacy-policy">Privacy Policy</a>
      <a href="/delete-account">Delete Account</a>
    </div>
    <h1>Terms of Service — Market places</h1>
    <p>Welcome to <strong>Market places</strong> (com.marketplaces.shop). By browsing or placing an order, you agree to these terms:</p>
    <h2>1. Orders &amp; Cash on Delivery</h2>
    <ul>
      <li>Orders inside Dhaka typically arrive within 24–48 hours (৳60 delivery fee); Gazipur/Narayanganj within 48 hours (৳100); nationwide districts within 2–4 business days (৳120). Orders of ৳1,500+ qualify for free delivery.</li>
      <li>Customers may inspect package integrity upon delivery under Cash on Delivery rules.</li>
    </ul>
    <h2>2. Coupons, Wallet Credits &amp; Returns</h2>
    <ul>
      <li>Promotional coupons (WELCOME10, MEGA100, FREESHIP) apply according to minimum order rules.</li>
      <li>Eligible damaged, wrong, or undelivered orders qualify for 50-day free returns and buyer protection wallet credits.</li>
    </ul>
    <h2>3. Seller Portal</h2>
    <p>Multi-vendor seller listings require administrator verification and compliance with local commerce laws.</p>
    <h2>4. Support Contact</h2>
    <p>Official Support Email: <strong>kingriday3@gmail.com</strong></p>
  </div>
</body>
</html>`);
  });

  app.get('/delete-account', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Delete Account — Market places</title>
  <style>
    body{font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;color:#0f172a;margin:0;padding:24px;line-height:1.6}
    .card{max-width:520px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:20px;padding:28px;box-shadow:0 4px 20px rgba(15,23,42,.05)}
    h1{color:#dc2626;margin:0 0 8px;font-size:22px}
    label{display:block;font-size:13px;font-weight:700;margin:14px 0 6px}
    input{width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #cbd5e1;border-radius:10px;font-size:14px}
    button{width:100%;margin-top:18px;padding:12px;border:0;border-radius:12px;background:#dc2626;color:#fff;font-weight:800;font-size:14px;cursor:pointer}
    .msg{margin-top:14px;font-size:13px;font-weight:700;padding:10px 12px;border-radius:10px;display:none}
    .ok{display:block;background:#ecfdf5;color:#047857;border:1px solid #a7f3d0}
    .err{display:block;background:#fef2f2;color:#b91c1c;border:1px solid #fecaca}
    .nav{margin-bottom:16px;font-size:13px}
    .nav a{color:#fb7701;font-weight:700;text-decoration:none}
  </style>
</head>
<body>
  <div class="card">
    <div class="nav"><a href="/">← Back to Market places</a></div>
    <h1>Request Account Deletion</h1>
    <p style="font-size:13px;color:#475569">Enter your registered Market places Gmail/phone and password to permanently delete your account credentials from our servers.</p>
    <form id="delForm">
      <label for="identifier">Gmail or Mobile Number</label>
      <input id="identifier" name="identifier" type="text" required placeholder="name@gmail.com or 017xxxxxxxx" />
      <label for="password">Account Password</label>
      <input id="password" name="password" type="password" required placeholder="••••••••" />
      <button type="submit">Permanently Delete My Account</button>
    </form>
    <div id="statusMsg" class="msg"></div>
  </div>
  <script>
    document.getElementById('delForm').addEventListener('submit', async function (e) {
      e.preventDefault();
      var el = document.getElementById('statusMsg');
      el.className = 'msg';
      el.textContent = '';
      try {
        var res = await fetch('/api/auth/account', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: document.getElementById('identifier').value,
            password: document.getElementById('password').value
          })
        });
        var data = await res.json();
        if (res.ok && data.ok) {
          el.className = 'msg ok';
          el.textContent = 'Your account has been permanently deleted.';
        } else {
          el.className = 'msg err';
          el.textContent = data.error || 'Could not delete account.';
        }
      } catch (err) {
        el.className = 'msg err';
        el.textContent = 'Network error. Please try again.';
      }
    });
  </script>
</body>
</html>`);
  });

  // Static / Vite dev setup
  if (process.env.NODE_ENV !== 'production') {
    process.env.DISABLE_HMR = process.env.DISABLE_HMR || 'true';
    app.get('/@vite/client', (_req: Request, res: Response) => {
      res.type('application/javascript');
      res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {}
  };
}
export function injectQuery(url) { return url; }
export class ErrorOverlay {}
`);
    });
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Market places server running on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup error:', err);
  process.exit(1);
});
