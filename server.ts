import 'dotenv/config';
import express, { Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import nodemailer from 'nodemailer';
import { GoogleGenAI } from '@google/genai';
import { INITIAL_PRODUCTS } from './src/data/initialProducts';
import { detectReplyLang, langNameFor, localizedTemplates, honestFallback } from './supportLang';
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
  PaymentSplit,
  AuditEvent
} from './src/types';

const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';
const ADMIN_EMAIL = 'kingriday3@gmail.com';
const ADMIN_PASS_ENV = (process.env.ADMIN_DEFAULT_PASS || '').trim();
const SESSION_SECRET = (process.env.SESSION_SECRET || '').trim()
  || (ADMIN_PASS_ENV ? crypto.createHash('sha256').update(`mp-session:${ADMIN_PASS_ENV}`).digest('hex') : '')
  || 'mp-session-fallback-set-SESSION_SECRET-or-ADMIN_DEFAULT_PASS';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'store.json');

interface StoredUser extends User {
  passwordHash: string;
  verified?: boolean;
  email?: string;
  phone?: string;
  totpSecret?: string;
  totpPendingSecret?: string;
  totpEnabled?: boolean;
  recoveryCodeHashes?: string[];
  personalisedRecommendations?: boolean;
  referralCode?: string;
  referredByUserId?: string;
  referralJoinedAt?: string;
  referralDisabled?: boolean;
  passwordVersion?: number;
}

interface ReferralSettings { enabled: boolean; rewardAmount: number; minOrder: number; expiryDays: number; updatedAt: string }
interface ReferralRecord { id: string; inviterUserId: string; inviterName: string; inviteeUserId: string; inviteeName: string; source: 'signup' | 'existing'; rewardAmount: number; createdAt: string }
interface PersonalCoupon { id: string; code: string; userId: string; amount: number; minOrder: number; source: string; createdAt: string; expiresAt: string; usedAt?: string; usedOrderId?: string; deviceHash?: string; ipHash?: string; voided?: boolean }
type OfferType='gift_game'|'buy_free'|'spin'|'pick_gifts'|'energy'|'discount_card'|'deal_day'|'coupon_pack'|'credit_progress'|'invite_milestones';
interface OfferConfig { type:OfferType; enabled:boolean; threshold:number; rewardAmount:number; rewardValue:number; minOrder:number; expiryDays:number; cap:number; prizes?:number[]; prizeWeights?:number[]; guestEnabled?:boolean; guestFreeClaim?:boolean; perDeviceLimit?:number; periodDays?:number; energyPerReferral?:number; spendPerEnergy?:number; tokenDivisor?:number; targetSegment?:'all'|'new'|'returning'|'old'; coinTarget?:number; pickCount?:number; coinsPerReferral?:number; tkPerCoin?:number; flipPrizes?:number[]; bonusCoins?:number; rapidMultiplier?:number }
interface PromotionSettings { offers:OfferConfig[]; updatedAt:string; blockedDevices?:string[]; couponsEnabled?:boolean; couponsOffV1?:boolean }
const COUPON_OFFER_TYPES: OfferType[] = ['spin','energy','discount_card','deal_day','coupon_pack','credit_progress','invite_milestones'];
interface PromotionClaim { id:string; userId:string; userName:string; offerType:string; milestone?:number; status:'pending'|'approved'|'rejected'|'fulfilled'; rewardAmount?:number; couponCode?:string; giftProductIds?:string[]; giftTitles?:string[]; note?:string; createdAt:string; decidedAt?:string; guest?:boolean; deviceHash?:string; ipHash?:string; fingerprintHash?:string; phone?:string; disabled?:boolean; ip?:string; ipChain?:string[]; ipFlags?:string[]; segment?:string; orderCount?:number; deliveredCount?:number; giftAddress?:{name:string;phone:string;address:string;district:string}; coins?:number }
interface SupportTicket { id:string; userId:string; customerName:string; customerPhone?:string; orderId?:string; productTitle?:string; type:'damage'|'refund'|'cancel'|'late_delivery'|'not_received'|'other'; problem:string; status:'open'|'in_progress'|'resolved'|'rejected'; agentIds:string[]; refundAmount?:number; createdAt:string; updatedAt:string }
function defaultPromotionSettings():PromotionSettings{const o=(type:OfferType,threshold:number,rewardAmount:number,rewardValue=0,prizes?:number[]):OfferConfig=>({type,enabled:false,threshold,rewardAmount,rewardValue,minOrder:500,expiryDays:30,cap:1000,prizes,prizeWeights:prizes?prizes.map(()=>1):undefined,guestEnabled:true,guestFreeClaim:false,perDeviceLimit:1,periodDays:0,energyPerReferral:20,spendPerEnergy:10,tokenDivisor:10,targetSegment:'all'});return{updatedAt:new Date().toISOString(),blockedDevices:[],couponsEnabled:false,couponsOffV1:true,offers:[{...o('gift_game',1000,0,500),coinTarget:1000,pickCount:5,coinsPerReferral:200,tkPerCoin:1,flipPrizes:[50,100,150,200],bonusCoins:100,rapidMultiplier:2},o('buy_free',1000,0,500),o('spin',500,50,0,[20,50,50,100]),o('pick_gifts',100,0,500),o('energy',1000,100),o('discount_card',1000,150),o('deal_day',500,50),o('coupon_pack',500,50),o('credit_progress',2000,100),o('invite_milestones',3,100)]}}
interface UserNotification { id: string; userId: string; category: 'promotions' | 'orders' | 'credit'; titleBn: string; titleEn: string; bodyBn: string; bodyEn: string; refId?: string; createdAt: string; readAt?: string }
function defaultReferralSettings(): ReferralSettings { return { enabled: false, rewardAmount: 50, minOrder: 500, expiryDays: 30, updatedAt: new Date().toISOString() }; }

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
  auditLog: AuditEvent[];
  itemRequests: Array<{ id: string; userId: string; customerName: string; customerPhone?: string; productName: string; details: string; createdAt: string }>;
  safetyReports: Array<{ id: string; type: string; details: string; contact?: string; userId?: string; customerName?: string; createdAt: string }>;
  privacyRequests: Array<{ id: string; type: string; details: string; userId: string; customerName: string; createdAt: string }>;
  loginActivity: Array<{ id: string; userId: string; identifier: string; success: boolean; device: string; createdAt: string }>;
  articleFeedback: Record<string, { yes: number; no: number }>;
  referralSettings: ReferralSettings;
  referrals: ReferralRecord[];
  personalCoupons: PersonalCoupon[];
  userNotifications: UserNotification[];
  promotionSettings: PromotionSettings;
  promotionClaims: PromotionClaim[];
  supportTickets: SupportTicket[];
  giftPicks: Record<string,string[]>;
  giftGames: Record<string,any>;
  guestReferrals?: Record<string,{identityKey:string;deviceHash?:string;createdAt:string;joined:number}>;
}

function defaultSupportConfig(): SupportAgentConfig {
  return {
    enabled: true,
    agentName: 'Market places সহকারী',
    greetingBn:
      'আসসালামু আলাইকুম! 👋 আমি Market places-এর সহকারী। পণ্যের দাম ও বিস্তারিত, ডেলিভারি, ক্যাশ অন ডেলিভারি, বিকাশ/নগদ পেমেন্ট বা রিফান্ড — যেকোনো প্রশ্ন করুন, আমি সাহায্য করছি।',
    greetingEn:
      'Hello! I am the Market places assistant. Ask me about products, prices, delivery, orders or refunds.',
    customInstructions:
      'You are the customer support assistant for Market places online shop. Be polite, concise and honest; never invent offers, numbers or guarantees. Delivery nationwide in Bangladesh in 2-5 working days: inside Dhaka 60 BDT, Gazipur/Narayanganj 100 BDT, other districts 120 BDT; free on orders of 1500 BDT or more; charge shown at checkout. Reply fully in the language of the customer, naturally and professionally, without mixing languages (brand names bKash/Nagad/Cash on Delivery excepted). Cash on Delivery available. Refund: customer applies with order number and the problem; if approved, refund is product price minus 30% (70% back) to wallet. bKash/Nagad only to numbers shown at checkout; never ask for PIN/OTP. There is no coupon or gift system: no coupon codes, gift game, coins, spin or invite rewards exist; never promise them. Always respond in the exact language the customer writes in.',
    supportPhone: '',
    supportWhatsapp: '',
    bkashNumber: '',
    nagadNumber: '',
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

const PLACEHOLDER_NUMBERS = new Set(['01700000000','8801700000000','01711223344','8801711223344','01899887766','8801899887766','01922334455','8801922334455','01811223344']);
function isRealBdNumber(phone?: string | null): boolean {
  const d = (phone || '').replace(/\D/g, '');
  const local = d.startsWith('880') && d.length === 13 ? d.slice(2) : d;
  return /^01[3-9]\d{8}$/.test(local) && !PLACEHOLDER_NUMBERS.has(local) && !PLACEHOLDER_NUMBERS.has(d);
}
function cleanConfigNumber(v?: string | null): string {
  return isRealBdNumber(v) ? String(v).trim() : '';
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
  pv?: number;
}

function signAuthToken(user: { id: string; identifier: string; role: 'admin' | 'agent' | 'customer'; passwordVersion?: number }): string {
  const ttl = user.role === 'customer' ? 7 * 24 * 60 * 60 * 1000 : 12 * 60 * 60 * 1000;
  const payload: AuthSessionPayload = {
    sub: user.id,
    email: user.identifier.trim().toLowerCase(),
    role: user.role,
    exp: Date.now() + ttl,
    pv: user.passwordVersion || 0
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function setSessionCookie(req: Request, res: Response, token: string, role: string) {
  const maxAge = role === 'customer' ? 7 * 24 * 60 * 60 : 12 * 60 * 60;
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader('Set-Cookie',
    `mp_session=${encodeURIComponent(token)}; HttpOnly; Path=/; Max-Age=${maxAge}; SameSite=Lax${secure ? '; Secure' : ''}`);
}

function getAuthSession(req: Request): AuthSessionPayload | null {
  const authHeader = req.headers.authorization || '';
  let token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token && req.headers.cookie) {
    const m = req.headers.cookie.match(/(?:^|;\s*)mp_session=([^;]+)/);
    if (m) { try { token = decodeURIComponent(m[1]); } catch { token = ''; } }
  }
  if (!token) return null;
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
  const dbUser = session ? store.users.find((u) => u.id === session.sub) : undefined;
  if (!session || session.role !== 'admin' || session.email.toLowerCase() !== ADMIN_EMAIL ||
      !dbUser || dbUser.role !== 'admin' || dbUser.identifier.toLowerCase() !== ADMIN_EMAIL || dbUser.isDisabled ||
      (session.pv || 0) !== (dbUser.passwordVersion || 0)) {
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
  const u = store.users.find((x) => x.id === session.sub);
  if (!u || (session.pv || 0) !== (u.passwordVersion || 0)) return null;
  return u;
}

function isValidBdPhone(phone: string): boolean {
  const digits = normalizePhone(phone || '');
  return /^01[3-9]\d{8}$/.test(digits);
}

function isSafeImageUrl(url?: string): boolean {
  if (!url || typeof url !== 'string' || url.length > 2_800_000) return false;
  const u = url.trim();
  if (/^data:image\//i.test(u)) {
    return /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(u) && u.length <= 2_800_000;
  }
  return /^(https:\/\/|\/(?!\/))/i.test(u);
}

function cleanStr(v: unknown, max: number): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}
function cleanNum(v: unknown, min: number, max: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
}
function timingSafeStrEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a); const bb = Buffer.from(b);
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

// --- Rate limiting (in-memory; per IP + key) ---
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimited(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  if (rateBuckets.size > 20000) {
    for (const [k, v] of rateBuckets) if (v.resetAt <= now) rateBuckets.delete(k);
  }
  const b = rateBuckets.get(key);
  if (!b || b.resetAt <= now) { rateBuckets.set(key, { count: 1, resetAt: now + windowMs }); return false; }
  b.count += 1;
  return b.count > limit;
}
function cleanIp(v:unknown):string{let ip=String(v||'').trim().replace(/^::ffff:/i,'');if(ip.startsWith('['))ip=ip.slice(1,ip.indexOf(']'));const v4=ip.match(/^(\d{1,3}\.){3}\d{1,3}$/);if(v4)return ip.split('.').every(n=>Number(n)<=255)?ip:'';return /^[0-9a-fA-F:]{3,45}$/.test(ip)&&ip.includes(':')?ip.toLowerCase():''}
function clientIpInfo(req:Request){const xff=String(req.headers['x-forwarded-for']||'');const chain=xff.split(',').map(cleanIp).filter(Boolean);const real=cleanIp(req.ip)||chain[chain.length-1]||cleanIp(req.socket.remoteAddress)||'unknown';const flags:string[]=[];if(chain.length>1)flags.push('proxy_chain');if(chain.length>1&&chain[0]!==real)flags.push('spoof_suspect');if(req.headers['via']||req.headers['forwarded'])flags.push('proxy_headers');if(/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.)/.test(real)||real==='::1')flags.push('private_ip');return{ip:real,chain,flags}}
function clientIp(req: Request): string { return clientIpInfo(req).ip; }
function tooMany(res: Response) {
  res.status(429).json({ error: 'অনেক বেশি চেষ্টা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।' });
}

// --- Visibility filtering: never leak other people's orders/refunds ---
function sessionDbUser(req: Request): StoredUser | null {
  const session = getAuthSession(req);
  if (!session) return null;
  const u = store.users.find((x) => x.id === session.sub);
  if (!u || u.isDisabled || (session.pv || 0) !== (u.passwordVersion || 0)) return null;
  return u;
}
function isAdminUser(u: StoredUser | null): boolean {
  return Boolean(u && u.role === 'admin' && u.identifier.toLowerCase() === ADMIN_EMAIL);
}
function maskOrderForAgent(order: Order, agent: StoredUser): Order {
  if (agent.permissions?.viewCustomerInfo) return order;
  return {
    ...order,
    customerName: 'কাস্টমার',
    customerPhone: order.customerPhone ? `${order.customerPhone.slice(0, 3)}****${order.customerPhone.slice(-3)}` : '',
    deliveryAddress: '—',
    paymentSenderPhone: undefined,
    paymentTrxId: undefined,
    location: undefined,
    notes: undefined
  };
}
function visibleOrders(req: Request): Order[] {
  const u = sessionDbUser(req);
  if (!u) return [];
  if (isAdminUser(u)) return store.orders;
  if (u.role === 'agent') {
    if (!u.permissions?.viewOrders && !u.permissions?.manageOrders) return [];
    return store.orders
      .filter((o) => (o.items || []).some((it) => it.sellerId === u.id) || o.sellerId === u.id)
      .map((o) => maskOrderForAgent(o, u));
  }
  return store.orders.filter(
    (o) => o.customerId === u.id ||
      o.customerPhone.replace(/\D/g, '').slice(-10) === u.identifier.replace(/\D/g, '').slice(-10) && u.type === 'phone'
  );
}
function canSeeOrder(req: Request, order: Order): boolean {
  const u = sessionDbUser(req);
  if (!u) return false;
  if (isAdminUser(u)) return true;
  if (u.role === 'agent') return (order.items || []).some((it) => it.sellerId === u.id) || order.sellerId === u.id;
  return order.customerId === u.id;
}
function visibleRefunds(req: Request): RefundClaim[] {
  const u = sessionDbUser(req);
  if (!u) return [];
  if (isAdminUser(u)) return store.refunds;
  if (u.role === 'agent') {
    const myOrderIds = new Set(visibleOrders(req).map((o) => o.id));
    return store.refunds.filter((r) => myOrderIds.has(r.orderId));
  }
  const myOrderIds = new Set(visibleOrders(req).map((o) => o.id));
  return store.refunds.filter((r) => myOrderIds.has(r.orderId) ||
    r.customerPhone.replace(/\D/g, '').slice(-10) === u.identifier.replace(/\D/g, '').slice(-10) && u.type === 'phone');
}
function visibleProducts(req: Request): Product[] {
  const u = sessionDbUser(req);
  if (isAdminUser(u)) return store.products;
  return store.products.filter((p) =>
    !p.approvalStatus || p.approvalStatus === 'approved' || (u && p.sellerId === u.id));
}
function visibleAgents(req: Request): AgentApplication[] {
  const u = sessionDbUser(req);
  if (isAdminUser(u)) return store.agents;
  if (u) return store.agents.filter((a) => a.userId === u.id);
  return [];
}
function walletAccessOk(req: Request, walletKey: string): boolean {
  const key = normalizeWalletKey(walletKey);
  if (/^guest-[A-Za-z0-9_-]{20,}$/.test(key)) return true; // unguessable guest key = possession
  const u = sessionDbUser(req);
  if (!u) return false;
  if (isAdminUser(u)) return true;
  return key === u.identifier.trim().toLowerCase() || key === normalizePhone(u.identifier);
}

function computeServerOrderPricing(
  subtotal: number,
  district: string,
  couponCode?: string,
  couponUser?: StoredUser | null,
  deviceHash?: string
): { deliveryCharge: number; couponDiscount: number; normalizedCoupon?: string; personalCouponId?: string; personalCouponError?: string } {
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

  if (code && !(typeof store !== 'undefined' && store.promotionSettings?.couponsEnabled)) {
    return { deliveryCharge: cleanSubtotal <= 0 || cleanSubtotal >= 1500 ? 0 : baseFee, couponDiscount: 0,
      personalCouponError: 'কুপন সিস্টেম এখন বন্ধ আছে, এই কোডে ছাড় হবে না। / The coupon system is off; this code gives no discount.' };
  }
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
  let personalCouponId: string | undefined;
  let personalCouponError: string | undefined;
  if (code.startsWith('REF-')) {
    const pc = (store.personalCoupons || []).find((c) => c.code === code);
    if (!pc) personalCouponError = 'এই কুপনটি সঠিক নয়। / This coupon is not valid.';
    else if (pc.voided) personalCouponError = 'এই কুপনটি এডমিন বন্ধ করে দিয়েছেন। / This coupon was disabled by admin.';
    else if (!((couponUser && pc.userId === couponUser.id) || (pc.deviceHash && deviceHash && pc.deviceHash === deviceHash))) personalCouponError = 'এই কুপনটি এই ফোন/অ্যাকাউন্টের নয়। যেই ফোনে পেয়েছেন সেই ফোন থেকে অর্ডার করুন। / This coupon belongs to another phone/account.';
    else if (pc.usedAt) personalCouponError = 'এই কুপনটি আগেই ব্যবহার করা হয়েছে। / This coupon was already used.';
    else if (new Date(pc.expiresAt).getTime() < Date.now()) personalCouponError = 'এই কুপনের মেয়াদ শেষ হয়ে গেছে। / This coupon has expired.';
    else if (cleanSubtotal < pc.minOrder) personalCouponError = `এই কুপনের জন্য কমপক্ষে ${pc.minOrder}৳ অর্ডার লাগবে। / Minimum ${pc.minOrder}৳ order needed for this coupon.`;
    else { couponDiscount = Math.min(pc.amount, cleanSubtotal); normalizedCoupon = code; personalCouponId = pc.id; }
  }

  const deliveryCharge =
    cleanSubtotal <= 0 || cleanSubtotal >= 1500 || freeShipByCoupon ? 0 : baseFee;

  return { deliveryCharge, couponDiscount, normalizedCoupon, personalCouponId, personalCouponError };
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
    supportConfig: defaultSupportConfig(),
    auditLog: [],
    itemRequests: [],
    safetyReports: [],
    privacyRequests: [],
    loginActivity: [],
    articleFeedback: {},
    referralSettings: defaultReferralSettings(),
    referrals: [],
    personalCoupons: [],
    userNotifications: [],
    promotionSettings: defaultPromotionSettings(),
    promotionClaims: [],
    supportTickets: [],
    giftPicks: {},
    giftGames: {}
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
        products: (Array.isArray(parsed.products) && parsed.products.length > 0 ? parsed.products : fallback.products).map((prod: any) => {
          // One-time honest fixes for known seed products: replace only the
          // old mismatched stock photos / unsupported seller badges; never
          // overwrite an image or badge the admin changed themselves.
          // Real photos (owner instruction 2026-12-26): replace seed
          // illustrations / old mismatched or hotlinked seed photos with
          // repo-committed real photos. Admin-changed custom images stay.
          const FIX: Record<string, { olds: string[]; img: string }> = {
            'prod-acer-earbuds': { olds: ['photo-1590658268037'], img: '/products/earbuds.jpg' },
            'prod-tactical-jacket': { olds: ['photo-1591047139829','/products/tactical-jacket.svg'], img: '/products/tactical-jacket.jpg' },
            'prod-side-table': { olds: ['photo-1586023492125'], img: '/products/side-table.jpg' },
            'prod-smartwatch-touch': { olds: ['photo-1508685096489'], img: '/products/smartwatch.jpg' },
            'prod-safety-shoes': { olds: ['photo-1542291026','/products/safety-shoes.svg'], img: '/products/safety-shoes.jpg' },
            'prod-honey-raw': { olds: ['photo-1471943311424'], img: '/products/honey.jpg' },
            'prod-leather-bag-01': { olds: ['photo-1548036328','/products/leather-bag.svg'], img: '/products/leather-bag.jpg' },
            'prod-baggy-cargo': { olds: ['photo-1624378439575'], img: '/products/cargo-pants.jpg' },
            'prod-mens-tshirt-pack': { olds: ['photo-1521572163474'], img: '/products/tshirt.jpg' },
            'prod-women-kurti-set': { olds: ['photo-1610030469983'], img: '/products/kurti-set.jpg' },
            'prod-school-bagpack': { olds: ['photo-1553062407'], img: '/products/backpack.jpg' },
            'prod-bracelet-mens': { olds: ['photo-1602173574767'], img: '/products/bracelet.jpg' },
            'prod-kids-cotton-dress': { olds: ['photo-1622290291468','/products/kids-two-piece.svg'], img: '/products/kids-two-piece.jpg' },
          };
          const fix = FIX[prod.id];
          const image = fix && fix.olds.some((o) => String(prod.image || '').includes(o)) ? fix.img : prod.image;
          const badge = ['Best Seller', 'Hot Seller'].includes(prod.badge) ? 'New' : prod.badge;
          const images = prod.id === 'prod-acer-earbuds'
            ? [image, '/products/earbuds-case.jpg']
            : (Array.isArray(prod.images) ? prod.images.map((im: string) => fix && fix.olds.some((o) => String(im || '').includes(o)) ? fix.img : im) : prod.images);
          return { ...prod, image, badge, images,
            sellerPhone: cleanConfigNumber(prod.sellerPhone),
            whatsappNumber: cleanConfigNumber(prod.whatsappNumber) };
        }),
        orders: Array.isArray(parsed.orders) ? parsed.orders : [],
        agents: Array.isArray(parsed.agents) && parsed.agents.length > 0 ? parsed.agents : fallback.agents,
        users: sanitizedUsers,
        wallets: parsed.wallets && typeof parsed.wallets === 'object' ? parsed.wallets : {},
        refunds: Array.isArray(parsed.refunds) ? parsed.refunds : [],
        supportConfig: (() => {
          const cfg = parsed.supportConfig && typeof parsed.supportConfig === 'object'
            ? { ...defaultSupportConfig(), ...parsed.supportConfig }
            : defaultSupportConfig();
          cfg.supportPhone = cleanConfigNumber(cfg.supportPhone);
          cfg.supportWhatsapp = cleanConfigNumber(cfg.supportWhatsapp);
          cfg.bkashNumber = cleanConfigNumber(cfg.bkashNumber);
          cfg.nagadNumber = cleanConfigNumber(cfg.nagadNumber);
          return cfg;
        })(),
        auditLog: Array.isArray(parsed.auditLog) ? parsed.auditLog.slice(0, 5000) : [],
        itemRequests: Array.isArray((parsed as any).itemRequests) ? (parsed as any).itemRequests.slice(0, 1000) : [],
        safetyReports: Array.isArray((parsed as any).safetyReports) ? (parsed as any).safetyReports.slice(0, 1000) : [],
        privacyRequests: Array.isArray((parsed as any).privacyRequests) ? (parsed as any).privacyRequests.slice(0, 1000) : [],
        loginActivity: Array.isArray((parsed as any).loginActivity) ? (parsed as any).loginActivity.slice(0, 5000) : [],
        articleFeedback: (parsed as any).articleFeedback && typeof (parsed as any).articleFeedback === 'object' ? (parsed as any).articleFeedback : {},
        referralSettings: { ...defaultReferralSettings(), ...(((parsed as any).referralSettings && typeof (parsed as any).referralSettings === 'object') ? (parsed as any).referralSettings : {}) },
        referrals: Array.isArray((parsed as any).referrals) ? (parsed as any).referrals.slice(0, 10000) : [],
        personalCoupons: Array.isArray((parsed as any).personalCoupons) ? (parsed as any).personalCoupons.slice(0, 20000) : [],
        userNotifications: Array.isArray((parsed as any).userNotifications) ? (parsed as any).userNotifications.slice(0, 20000) : [],
        promotionSettings: (()=>{const d=defaultPromotionSettings();const raw=(parsed as any).promotionSettings;if(raw&&Array.isArray(raw.offers)){d.offers=d.offers.map(o=>{const m={...o,...(raw.offers.find((x:any)=>x.type===o.type)||{})};m.guestEnabled=true;if(m.type==='gift_game')m.pickCount=5;return m});d.blockedDevices=Array.isArray(raw.blockedDevices)?raw.blockedDevices:[];d.couponsEnabled=raw.couponsEnabled===true;d.couponsOffV1=raw.couponsOffV1===true}return d})(),
        promotionClaims: Array.isArray((parsed as any).promotionClaims)?(parsed as any).promotionClaims.slice(0,10000):[],
        supportTickets: Array.isArray((parsed as any).supportTickets)?(parsed as any).supportTickets.slice(0,10000):[],
        giftPicks: (parsed as any).giftPicks&&typeof (parsed as any).giftPicks==='object'?(parsed as any).giftPicks:{},
        giftGames: (parsed as any).giftGames&&typeof (parsed as any).giftGames==='object'?(parsed as any).giftGames:{},
        guestReferrals: (parsed as any).guestReferrals&&typeof (parsed as any).guestReferrals==='object'?(parsed as any).guestReferrals:{}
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
// Coupon system OFF (owner instruction 2026-12-26), one-time migration for
// existing data: disable coupon offers + referral coupon rewards. Historical
// coupon records are kept. Admin can re-enable later from the admin panel;
// the marker stops this migration from overriding that choice on restart.
// Coupon + gift removed completely (owner instruction 2026-12-26:
// "কোনো কুপন বা গিফ্ট থাকবে না"). Historical records are kept, but no
// coupon/gift/spin/coin/invite reward can be issued or claimed again.
store.promotionSettings.couponsEnabled = false;
store.promotionSettings.couponsOffV1 = true;
store.promotionSettings.offers = (store.promotionSettings.offers || []).map((o) => ({ ...o, enabled: false, guestFreeClaim: false }));
store.referralSettings.enabled = false;
saveStore(store);

// --- Referral / personal coupons / Messages notifications ---
function notifyUser(userId: string | undefined, category: UserNotification['category'], titleBn: string, titleEn: string, bodyBn: string, bodyEn: string, refId?: string) {
  if (!userId) return;
  store.userNotifications = [{ id: `NTF-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`, userId, category, titleBn, titleEn, bodyBn, bodyEn, refId, createdAt: new Date().toISOString() }, ...(store.userNotifications || [])].slice(0, 20000);
}
function ensureReferralCode(u: StoredUser): string {
  if (u.referralCode) return u.referralCode;
  let code = '';
  do { code = `MP${crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 6)}`; }
  while (store.users.some((x) => x.referralCode === code));
  u.referralCode = code;
  return code;
}
function issuePersonalCoupon(u: StoredUser, source: string): PersonalCoupon {
  const st = store.referralSettings;
  let code = '';
  do { code = `REF-${crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 8)}`; }
  while ((store.personalCoupons || []).some((c) => c.code === code));
  const pc: PersonalCoupon = { id: `PC-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`, code, userId: u.id, amount: st.rewardAmount, minOrder: st.minOrder, source, createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + st.expiryDays * 86400000).toISOString() };
  store.personalCoupons = [pc, ...(store.personalCoupons || [])];
  notifyUser(u.id, 'credit', 'কুপন ক্রেডিট পেয়েছেন', 'Coupon credit received',
    `আপনি ${pc.amount}৳ ছাড়ের কুপন পেয়েছেন: ${pc.code} (কমপক্ষে ${pc.minOrder}৳ অর্ডারে, মেয়াদ ${st.expiryDays} দিন)। চেকআউটে কোডটি বসান।`,
    `You received a ${pc.amount}৳ off coupon: ${pc.code} (min ${pc.minOrder}৳ order, valid ${st.expiryDays} days). Enter it at checkout.`, pc.code);
  return pc;
}
function applyReferral(inviter: StoredUser, invitee: StoredUser, source: 'signup' | 'existing'): { ok: boolean; error?: string; inviterCoupon?: PersonalCoupon; inviteeCoupon?: PersonalCoupon } {
  const st = store.referralSettings;
  const couponsOn = Boolean(store.promotionSettings?.couponsEnabled) && st.enabled;
  if (inviter.id === invitee.id) return { ok: false, error: 'নিজের কোড নিজে ব্যবহার করা যাবে না। / You cannot use your own code.' };
  if (inviter.referralDisabled || invitee.referralDisabled) return { ok: false, error: 'এই অ্যাকাউন্টে রেফারেল বন্ধ করা আছে। / Referral is disabled for this account.' };
  if (invitee.referredByUserId) return { ok: false, error: 'আপনি আগেই রেফারেল অফারে যোগ দিয়েছেন। একবারই যোগ দেওয়া যায়। / You already joined the referral offer once.' };
  if ((store.referrals || []).some((r) => r.inviterUserId === inviter.id && r.inviteeUserId === invitee.id)) return { ok: false, error: 'এই জুটির জন্য আগেই পুরস্কার দেওয়া হয়েছে। / Reward already given for this pair.' };
  if (inviter.identifier.trim().toLowerCase() === invitee.identifier.trim().toLowerCase()) return { ok: false, error: 'একই অ্যাকাউন্টে রেফারেল চলবে না। / Same account cannot refer itself.' };
  invitee.referredByUserId = inviter.id;
  invitee.referralJoinedAt = new Date().toISOString();
  ensureReferralCode(inviter); ensureReferralCode(invitee);
  const rec: ReferralRecord = { id: `REFREC-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`, inviterUserId: inviter.id, inviterName: inviter.name, inviteeUserId: invitee.id, inviteeName: invitee.name, source, rewardAmount: st.rewardAmount, createdAt: new Date().toISOString() };
  store.referrals = [rec, ...(store.referrals || [])];
  const inviterCoupon = couponsOn ? issuePersonalCoupon(inviter, 'referral_inviter') : undefined;
  const inviteeCoupon = couponsOn ? issuePersonalCoupon(invitee, 'referral_invitee') : undefined;
  notifyUser(inviter.id, 'promotions', 'বন্ধু যোগ দিয়েছে 🎉', 'Your friend joined 🎉',
    couponsOn ? `${invitee.name} আপনার invite দিয়ে যোগ দিয়েছে। আপনি ${st.rewardAmount}৳ ছাড়ের কুপন পেয়েছেন: ${inviterCoupon!.code}` : `${invitee.name} আপনার invite দিয়ে যোগ দিয়েছে। গিফট গেমে আপনার কয়েন বাড়বে।`,
    couponsOn ? `${invitee.name} joined with your invite. You got a ${st.rewardAmount}৳ off coupon: ${inviterCoupon!.code}` : `${invitee.name} joined with your invite. Your gift-game coins grow.`, rec.id);
  notifyUser(invitee.id, 'promotions', 'স্বাগতম 🎉', 'Welcome 🎉',
    couponsOn ? `আপনি ${inviter.name}-এর invite দিয়ে যোগ দিয়েছেন। আপনার কুপন: ${inviteeCoupon!.code} (${st.rewardAmount}৳ ছাড়)` : `আপনি ${inviter.name}-এর invite দিয়ে যোগ দিয়েছেন।`,
    couponsOn ? `You joined with ${inviter.name}'s invite. Your coupon: ${inviteeCoupon!.code} (${st.rewardAmount}৳ off)` : `You joined with ${inviter.name}'s invite.`, rec.id);
  audit('referral_joined', `user:${invitee.identifier}`, `রেফারেল: ${inviter.name} → ${invitee.name} (${source})${couponsOn ? `, দুজনেই ${st.rewardAmount}৳ কুপন` : ', কুপন বন্ধ — শুধু invite রেকর্ড'}`);
  return { ok: true, inviterCoupon, inviteeCoupon };
}
function restorePersonalCouponForOrder(order: Order) {
  if (!order.couponCode || !order.couponCode.startsWith('REF-')) return;
  const pc = (store.personalCoupons || []).find((c) => c.code === order.couponCode && c.usedOrderId === order.id);
  if (pc) { pc.usedAt = undefined; pc.usedOrderId = undefined; }
}

function issueCoupon(u:{id:string}|StoredUser,amount:number,minOrder:number,expiryDays:number,source:string,prefix='REF-',device?:{deviceHash?:string;ipHash?:string}):PersonalCoupon{
 let code=''; do{code=`${prefix}${crypto.randomBytes(4).toString('hex').toUpperCase().slice(0,8)}`}while((store.personalCoupons||[]).some(c=>c.code===code));
 const pc:PersonalCoupon={id:`PC-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,code,userId:u.id,deviceHash:device?.deviceHash||undefined,ipHash:device?.ipHash||undefined,amount:Math.max(0,Math.round(amount)),minOrder:Math.max(0,Math.round(minOrder)),source,createdAt:new Date().toISOString(),expiresAt:new Date(Date.now()+Math.max(1,expiryDays)*86400000).toISOString()};
 store.personalCoupons=[pc,...(store.personalCoupons||[])];
 if(!String(u.id).startsWith('guest:'))notifyUser(u.id,'credit','কুপন পেয়েছেন 🎟️','Coupon received 🎟️',`আপনি ${pc.amount}৳ ছাড়ের কুপন পেয়েছেন: ${pc.code} (কমপক্ষে ${pc.minOrder}৳ অর্ডারে)।`,`You received a ${pc.amount}৳ off coupon: ${pc.code} (min ${pc.minOrder}৳ order).`,pc.code);
 return pc;
}
function userOrders(u:StoredUser){return store.orders.filter(o=>o.customerId===u.id||(u.type==='phone'&&normalizePhone(o.customerPhone||'')===normalizePhone(u.identifier)))}
function qualifyingSpend(u:StoredUser){return userOrders(u).filter(o=>o.status==='delivered'||(o.status==='confirmed'&&o.paymentMethod!=='cod')).reduce((a,o)=>a+Math.max(0,(o.productPrice||o.totalAmount||0)),0)}
function offerProgress(u:StoredUser){
 const spend=qualifyingSpend(u); const referrals=(store.referrals||[]).filter(r=>r.inviterUserId===u.id).length;
 const cfg=(store.promotionSettings?.offers||[]).find(o=>o.type==='energy'); const energy=Math.min(600,referrals*(cfg?.energyPerReferral??20)+Math.floor(spend/Math.max(1,cfg?.spendPerEnergy||10)));
 return {spend,referrals,energy,tokens:Math.floor(energy/Math.max(1,cfg?.tokenDivisor||10)),delivered:userOrders(u).filter(o=>o.status==='delivered').length,...customerSegment(userOrders(u))};
}
function hashId(v:string){return crypto.createHash('sha256').update(String(v||'')).digest('hex').slice(0,32)}
function deviceIdentity(req:Request,body:any){const deviceId=cleanStr(body?.deviceId,100);const fp=cleanStr(body?.fingerprint,500);const ua=cleanStr(req.headers['user-agent'],300);const deviceHash=deviceId?hashId('dev:'+deviceId):'';const fingerprintHash=fp?hashId('fp:'+fp+'|'+ua):'';const info=clientIpInfo(req);const ipHash=hashId('ip:'+info.ip);return{deviceHash,fingerprintHash,ipHash,ip:info.ip,ipChain:info.chain,ipFlags:info.flags,identityKey:deviceHash||fingerprintHash}}
function customerSegment(orders:Order[]){const valid=orders.filter(o=>o.status!=='cancelled');const delivered=valid.filter(o=>o.status==='delivered').length;const segment=valid.length===0?'new':delivered>=3?'old':'returning';const labelBn=segment==='new'?'নতুন কাস্টমার':segment==='old'?'পুরনো কাস্টমার':'মাঝারি কাস্টমার (১-২ অর্ডার)';return{segment,segmentLabelBn:labelBn,orderCount:valid.length,deliveredCount:delivered}}
function guestProgress(phoneRaw?:string,referrals=0){const phone=normalizePhone(phoneRaw||'');const orders=phone?store.orders.filter(o=>normalizePhone(o.customerPhone||'')===phone):[];const spend=orders.filter(o=>o.status==='delivered'||(o.status==='confirmed'&&o.paymentMethod!=='cod')).reduce((a,o)=>a+Math.max(0,(o.productPrice||o.totalAmount||0)),0);const cfg=(store.promotionSettings.offers||[]).find(o=>o.type==='energy');const energy=Math.min(600,referrals*(cfg?.energyPerReferral??20)+Math.floor(spend/Math.max(1,cfg?.spendPerEnergy||10)));return{spend,referrals,energy,tokens:Math.floor(energy/Math.max(1,cfg?.tokenDivisor||10)),delivered:orders.filter(o=>o.status==='delivered').length,...customerSegment(orders)}}
function giftProducts(){const approved=store.products.filter(p=>!p.approvalStatus||p.approvalStatus==='approved');const marked=approved.filter(p=>(p as any).giftEligible);const list=marked.length?marked:[...approved].sort((a,b)=>a.price-b.price);return list.map(p=>({id:p.id,title:p.title,titleEn:p.titleEn,image:p.image,price:p.price,giftPrice:(p as any).giftPrice||(marked.length?p.price:Math.min(100,Math.max(20,Math.round(p.price*0.2)))),giftFallback:!marked.length,stockLeft:p.stockLeft,stockStatus:p.stockStatus}))}
function guestReferralCode(id:{identityKey:string;deviceHash?:string}){if(!id.identityKey)return'';store.guestReferrals=store.guestReferrals||{};let code=Object.keys(store.guestReferrals).find(c=>store.guestReferrals![c].identityKey===id.identityKey)||'';if(!code){do{code='MPG'+hashId('guestref:'+id.identityKey).slice(0,5).toUpperCase()}while(store.guestReferrals[code]||store.users.some(u=>(u.referralCode||'').toUpperCase()===code));store.guestReferrals[code]={identityKey:id.identityKey,deviceHash:id.deviceHash||undefined,createdAt:new Date().toISOString(),joined:0};saveStore(store)}return code}
function guestReferralCount(id:{identityKey:string}){const code=Object.keys(store.guestReferrals||{}).find(c=>store.guestReferrals![c].identityKey===id.identityKey);return code?(store.guestReferrals![code].joined||0):0}
function createSupportTicket(u:StoredUser,type:SupportTicket['type'],problem:string,order?:Order):SupportTicket{
 const agentIds=Array.from(new Set((order?.items||[]).map(i=>i.sellerId).filter((x):x is string=>Boolean(x&&x!=='admin'))));
 if(order?.sellerId&&order.sellerId!=='admin'&&!agentIds.includes(order.sellerId))agentIds.push(order.sellerId);
 const price=order?Math.max(0,Math.round(order.productPrice||order.totalAmount||0)):0;
 const t:SupportTicket={id:`TKT-${Date.now().toString().slice(-6)}${crypto.randomInt(10,99)}`,userId:u.id,customerName:u.name,customerPhone:order?.customerPhone||(u.type==='phone'?u.identifier:undefined),orderId:order?.id,productTitle:order?.productTitle,type,problem:cleanStr(problem,1000),status:'open',agentIds,refundAmount:type==='refund'&&price?price-Math.round(price*0.3):undefined,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};
 store.supportTickets=[t,...(store.supportTickets||[])];
 const admin=store.users.find(x=>isAdminUser(x));
 const titleBn=type==='damage'?'পণ্য ড্যামেজ রিপোর্ট ⚠️':type==='refund'?'রিফান্ড আবেদন ↩️':type==='cancel'?'অর্ডার বাতিলের আবেদন ❌':type==='late_delivery'?'ডেলিভারি দেরি হচ্ছে ⏰':type==='not_received'?'পণ্য পায়নি বলে জানিয়েছে 📦':'সাপোর্ট টিকেট';
 const bodyBn=`টিকেট ${t.id} · কাস্টমার: ${u.name}${order?` · অর্ডার #${order.id} · ${order.productTitle}`:''} · সমস্যা: ${t.problem}`;
 notifyUser(admin?.id,'orders',titleBn,'Support ticket',bodyBn,`Ticket ${t.id}: ${t.problem}`,t.id);
 agentIds.forEach(id=>notifyUser(id,'orders',titleBn,'Support ticket',bodyBn,`Ticket ${t.id}: ${t.problem}`,t.id));
 notifyUser(u.id,'orders','আপনার টিকেট তৈরি হয়েছে ✅','Your ticket was created ✅',`টিকেট নম্বর ${t.id}। এডমিন${agentIds.length?' ও সংশ্লিষ্ট এজেন্ট':''}কে জানানো হয়েছে। অবস্থা বদলালে এখানে জানাবো।`,`Ticket ${t.id}. Admin${agentIds.length?' and the relevant agent':''} have been notified.`,t.id);
 audit('support_ticket',`user:${u.identifier}`,`${titleBn} ${t.id} অর্ডার ${order?.id||'-'}: ${t.problem}`,order?.id,t.customerPhone);
 return t;
}

function audit(type: string, actor: string, summary: string, orderId?: string, customerPhone?: string) {
  store.auditLog = [
    {
      id: `AUD-${Date.now()}-${crypto.randomInt(100, 999)}`,
      at: new Date().toISOString(),
      type,
      actor: cleanStr(actor, 120) || 'system',
      orderId,
      customerPhone: customerPhone ? normalizePhone(customerPhone) : undefined,
      summary: cleanStr(summary, 500)
    },
    ...(store.auditLog || [])
  ].slice(0, 5000);
}
const otpRecords = new Map<string, OtpRecord>();

// SSE Clients registry
const sseClients = new Map<Response, Request>();

function ssePayloadFor(req: Request, eventName: string, payload: unknown): unknown | null {
  const u = sessionDbUser(req);
  if (eventName === 'products:updated') return visibleProducts(req);
  if (eventName === 'product:views') return isAdminUser(u) ? payload : null;
  if (eventName === 'sellers:updated' || eventName === 'support:config') return payload;
  if (eventName === 'agents:updated') return isAdminUser(u) ? payload : null;
  if (eventName === 'order:created' || eventName === 'order:updated') {
    const order = payload as Order;
    if (!canSeeOrder(req, order)) return null;
    return u && u.role === 'agent' ? maskOrderForAgent(order, u) : order;
  }
  if (eventName === 'order:deleted') return isAdminUser(u) ? payload : null;
  if (eventName === 'wallet:updated') {
    const w = payload as WalletAccount;
    return walletAccessOk(req, w.walletKey) ? payload : null;
  }
  if (eventName === 'refund:created' || eventName === 'refund:updated') {
    const claim = payload as RefundClaim;
    return visibleRefunds(req).some((r) => r.id === claim.id) || isAdminUser(u) ? payload : null;
  }
  return null;
}

function broadcastSSE(eventName: string, payload: unknown) {
  for (const [client, req] of sseClients) {
    try {
      const filtered = ssePayloadFor(req, eventName, payload);
      if (filtered === null) continue;
      client.write(`event: ${eventName}\ndata: ${JSON.stringify(filtered)}\n\n`);
    } catch {
      sseClients.delete(client);
    }
  }
}

type EmailProvider = 'emailjs' | 'apps_script' | 'mailjet' | 'brevo' | 'resend' | 'gmail_smtp' | 'smtp' | 'none';

// Last OTP email attempt (admin-only diagnostics; never contains secrets/codes).
let lastOtpEmailSend: {
  at: string;
  provider: EmailProvider;
  ok: boolean;
  errorCategory?: string;
  senderEmail?: string;
  attempts?: Array<{ provider: EmailProvider; ok: boolean; errorCategory?: string; senderEmail?: string }>;
} | null = null;

// Env values pasted into Render sometimes keep surrounding quotes/spaces
// (e.g. BREVO_API_KEY="xkeysib-..."), which makes the provider reject the
// key/sender. Strip one pair of surrounding quotes and trim.
function cleanEnv(name: string): string {
  let v = (process.env[name] || '').trim();
  if (v.length >= 2 && ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))) {
    v = v.slice(1, -1).trim();
  }
  return v;
}

// Mailjet keys/emails never contain spaces; pasted values sometimes do
// (line breaks from copying). Strip ALL whitespace for those.
function cleanEnvNoSpaces(name: string): string {
  let v = cleanEnv(name).replace(/\s+/g, '').replace(/;+$/, '');
  if (v.length >= 2 && ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))) {
    v = v.slice(1, -1).replace(/;+$/, '');
  }
  return v;
}

function categorizeEmailError(err: unknown): string {
  const e = err as { code?: string; responseCode?: number; message?: string };
  const code = String(e?.code || '');
  const msg = String(e?.message || err || '').toLowerCase();
  if (code === 'EAUTH' || e?.responseCode === 535 || msg.includes('invalid login') || msg.includes('authentication')) return 'auth_failed';
  if (code === 'ETIMEDOUT' || code === 'ECONNECTION' || code === 'ESOCKET' || msg.includes('timeout') || msg.includes('timed out')) return 'connection_timeout_smtp_may_be_blocked';
  if (code === 'ECONNREFUSED' || code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'connection_failed';
  if (msg.includes('rejected') || msg.includes('not verified') || msg.includes('sender')) return 'sender_rejected';
  return 'send_failed';
}

function getEmailGatewayStatus(): {
  configured: boolean;
  provider: EmailProvider;
} {
  // HTTPS providers first: Render free blocks outbound SMTP ports
  // 25/465/587, so Gmail SMTP cannot work there; HTTPS (443) can.
  // 1) EmailJS (free 200/month) sending through the owner's connected Gmail.
  if (cleanEnvNoSpaces('EMAILJS_SERVICE_ID') && cleanEnvNoSpaces('EMAILJS_TEMPLATE_ID') && cleanEnvNoSpaces('EMAILJS_PUBLIC_KEY')) {
    return { configured: true, provider: 'emailjs' };
  }
  // 2) Owner's own Gmail via Google Apps Script webhook (free, no domain).
  if (cleanEnvNoSpaces('OTP_EMAIL_WEBHOOK_URL')) {
    return { configured: true, provider: 'apps_script' };
  }
  // 3) Mailjet (free tier, single sender-email verification, no domain).
  if (cleanEnvNoSpaces('MAILJET_API_KEY') && cleanEnvNoSpaces('MAILJET_SECRET_KEY') && cleanEnvNoSpaces('MAILJET_SENDER_EMAIL')) {
    return { configured: true, provider: 'mailjet' };
  }
  if (cleanEnv('BREVO_API_KEY')) {
    return { configured: true, provider: 'brevo' };
  }
  if (cleanEnv('RESEND_API_KEY')) {
    return { configured: true, provider: 'resend' };
  }
  if (cleanEnv('GMAIL_APP_PASSWORD').replace(/\s+/g, '')) {
    return { configured: true, provider: 'gmail_smtp' };
  }
  if (cleanEnv('SMTP_HOST') && cleanEnv('SMTP_USER') && cleanEnv('SMTP_PASS')) {
    return { configured: true, provider: 'smtp' };
  }
  return { configured: false, provider: 'none' };
}

type SmsProvider = 'twilio' | 'msg91' | 'bulksmsbd' | 'greenweb' | 'generic' | 'none';

// Last SMS attempt (admin-only diagnostics; never contains secrets/codes/numbers).
let lastSmsSend: { at: string; provider: SmsProvider; ok: boolean; errorCategory?: string } | null = null;

function smsEnv(name: string): string { return (process.env[name] || '').trim(); }

// SMS is optional and only works when the admin sets a provider's keys in
// Render Environment. Supported (cheapest first for Bangladesh):
//  - BulkSMSBD:  SMS_PROVIDER=bulksmsbd + SMS_API_KEY + SMS_SENDER_ID
//  - Greenweb:   SMS_PROVIDER=greenweb  + SMS_API_KEY (token)
//  - MSG91:      MSG91_AUTH_KEY + MSG91_TEMPLATE_ID (+ MSG91_SENDER_ID)
//  - Twilio:     TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN + TWILIO_PHONE_NUMBER
//  - Generic BD gateway: SMS_API_URL (may contain {apiKey} {sender} {to}
//    {message} {code} placeholders) + SMS_API_KEY + SMS_SENDER_ID
function getSmsGatewayStatus(): { configured: boolean; provider: SmsProvider } {
  const wanted = smsEnv('SMS_PROVIDER').toLowerCase();
  const has = (...names: string[]) => names.every((n) => smsEnv(n));
  // An explicit SMS_API_URL means the admin chose a generic gateway, so it
  // wins over key-only presets unless SMS_PROVIDER names one explicitly.
  const checks: Array<[SmsProvider, boolean]> = [
    ['generic', has('SMS_API_URL')],
    ['bulksmsbd', has('SMS_API_KEY', 'SMS_SENDER_ID')],
    ['greenweb', has('SMS_API_KEY')],
    ['msg91', has('MSG91_AUTH_KEY', 'MSG91_TEMPLATE_ID')],
    ['twilio', has('TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN') && Boolean(smsEnv('TWILIO_PHONE_NUMBER') || smsEnv('TWILIO_FROM_NUMBER'))]
  ];
  if (wanted) {
    const hit = checks.find(([p]) => p === wanted);
    if (hit) return { configured: hit[1], provider: hit[1] ? hit[0] : 'none' };
  }
  const hit = checks.find(([, ok]) => ok);
  return hit ? { configured: true, provider: hit[0] } : { configured: false, provider: 'none' };
}

function toE164(raw: string): string {
  let d = raw.replace(/\D/g, '');
  if (d.startsWith('880') && d.length === 13) return `+${d}`;
  if (d.startsWith('01') && d.length === 11) return `+88${d}`;
  return d ? `+${d}` : '';
}

async function sendSmsOtp(rawPhone: string, code: string, purpose: 'register' | 'reset'): Promise<{ ok: boolean; provider: SmsProvider; errorCategory?: string }> {
  const { configured, provider } = getSmsGatewayStatus();
  const record = (ok: boolean, errorCategory?: string) => {
    lastSmsSend = { at: new Date().toISOString(), provider, ok, ...(errorCategory ? { errorCategory } : {}) };
    return { ok, provider, ...(errorCategory ? { errorCategory } : {}) };
  };
  if (!configured) return record(false, 'not_configured');
  const local = normalizePhone(rawPhone);
  const e164 = toE164(rawPhone);
  const message = purpose === 'reset'
    ? `Market places password reset code: ${code}. Valid 5 minutes. Never share it.`
    : `Market places verification code: ${code}. Valid 5 minutes. Never share it.`;
  try {
    let res: Awaited<ReturnType<typeof fetch>>;
    if (provider === 'twilio') {
      const auth = Buffer.from(`${smsEnv('TWILIO_ACCOUNT_SID')}:${smsEnv('TWILIO_AUTH_TOKEN')}`).toString('base64');
      res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(smsEnv('TWILIO_ACCOUNT_SID'))}/Messages.json`, {
        method: 'POST',
        headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ To: e164, From: smsEnv('TWILIO_PHONE_NUMBER') || smsEnv('TWILIO_FROM_NUMBER'), Body: message }),
        signal: AbortSignal.timeout(15000)
      });
    } else if (provider === 'msg91') {
      res = await fetch('https://control.msg91.com/api/v5/otp', {
        method: 'POST',
        headers: { authkey: smsEnv('MSG91_AUTH_KEY'), 'Content-Type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ template_id: smsEnv('MSG91_TEMPLATE_ID'), mobile: e164.replace('+', ''), otp: code, sender: smsEnv('MSG91_SENDER_ID') || undefined }),
        signal: AbortSignal.timeout(15000)
      });
    } else if (provider === 'bulksmsbd') {
      const q = new URLSearchParams({ api_key: smsEnv('SMS_API_KEY'), type: 'text', number: local, senderid: smsEnv('SMS_SENDER_ID'), message });
      res = await fetch(`https://bulksmsbd.net/api/smsapi?${q.toString()}`, { signal: AbortSignal.timeout(15000) });
    } else if (provider === 'greenweb') {
      const q = new URLSearchParams({ token: smsEnv('SMS_API_KEY'), to: local, message });
      res = await fetch(`https://api.greenweb.com.bd/api.php?${q.toString()}`, { signal: AbortSignal.timeout(15000) });
    } else {
      // Generic gateway: placeholder URL (GET) or JSON POST.
      const urlTpl = smsEnv('SMS_API_URL');
      if (/\{(apiKey|sender|to|message|code)\}/.test(urlTpl)) {
        const url = urlTpl
          .replaceAll('{apiKey}', encodeURIComponent(smsEnv('SMS_API_KEY')))
          .replaceAll('{sender}', encodeURIComponent(smsEnv('SMS_SENDER_ID')))
          .replaceAll('{to}', encodeURIComponent(local))
          .replaceAll('{message}', encodeURIComponent(message))
          .replaceAll('{code}', encodeURIComponent(code));
        res = await fetch(url, { signal: AbortSignal.timeout(15000) });
      } else {
        res = await fetch(urlTpl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(smsEnv('SMS_API_KEY') ? { Authorization: `Bearer ${smsEnv('SMS_API_KEY')}` } : {}) },
          body: JSON.stringify({ api_key: smsEnv('SMS_API_KEY'), apiKey: smsEnv('SMS_API_KEY'), senderid: smsEnv('SMS_SENDER_ID'), sender: smsEnv('SMS_SENDER_ID'), number: local, to: local, mobile: e164, message, code }),
          signal: AbortSignal.timeout(15000)
        });
      }
    }
    const bodyText = await res.text().catch(() => '');
    let gatewayError = '';
    try {
      const j = JSON.parse(bodyText) as Record<string, unknown>;
      const rc = Number(j.response_code ?? j.code ?? j.status_code ?? NaN);
      if (j.error || j.success === false || (Number.isFinite(rc) && rc >= 400)) gatewayError = String(j.error_message || j.message || j.error || `gateway_${rc}`);
      if (typeof j.type === 'string' && j.type.toLowerCase() === 'error') gatewayError = String(j.message || 'gateway_error');
    } catch { /* plain-text gateway reply; HTTP status decides */ }
    if (!res.ok || gatewayError) {
      console.error(`SMS OTP delivery rejected (${provider}):`, res.status, gatewayError.slice(0, 160));
      return record(false, res.status === 401 || res.status === 403 ? 'auth_failed' : 'gateway_rejected');
    }
    return record(true);
  } catch (err) {
    console.error(`SMS OTP delivery error (${provider}):`, err instanceof Error ? err.message : err);
    return record(false, categorizeEmailError(err));
  }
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

function buildOtpEmailHtml(code: string, purpose: 'register' | 'reset' = 'register'): string {
  // Plain, personal wording on purpose: heavy HTML, badges and the code
  // in the subject line made Gmail file these codes under Spam.
  const intro = purpose === 'reset'
    ? 'You asked to reset your Market places password. Your code is:'
    : 'Thanks for signing up for Market places. Your code is:';
  const ignore = purpose === 'reset'
    ? "If you did not ask for this, please ignore this email. Your password will not change."
    : "If you did not sign up, please ignore this email. No account will be created.";
  return `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.6;color:#222">`
    + `<p>Hello,</p><p>${intro}</p>`
    + `<p style="font-size:24px"><strong>${code}</strong></p>`
    + `<p>The code works for the next 5 minutes. Please do not share it with anyone.</p>`
    + `<p>${ignore}</p>`
    + `<p>Thanks,<br>Hridoy<br>Market places</p></div>`;
}

async function dispatchExternalOtp(
  channel: 'gmail' | 'phone',
  rawTarget: string,
  code: string,
  fallbackEmail?: string,
  purpose: 'register' | 'reset' = 'register'
): Promise<{
  deliveryChannel: 'email_gateway' | 'sms_gateway' | 'not_configured' | 'failed';
  deliveredTo?: string;
  error?: string;
}> {
  const cleanEmail = (v: string) => v.replace(/\s+/g, '');
  const emailTarget =
    channel === 'gmail'
      ? cleanEmail(rawTarget)
      : fallbackEmail && isEmailAddress(cleanEmail(fallbackEmail))
      ? cleanEmail(fallbackEmail)
      : '';

  let anyEmailProviderTried = false;
  const friendlyError = 'code পাঠাতে সমস্যা হচ্ছে, একটু পরে আবার চেষ্টা করুন';
  if (emailTarget) {
    const html = buildOtpEmailHtml(code, purpose);
    const text = purpose === 'reset'
      ? `Hello,\n\nYou asked to reset your Market places password. Your code is:\n\n${code}\n\nThe code works for the next 5 minutes. Please do not share it with anyone.\n\nIf you did not ask for this, please ignore this email. Your password will not change.\n\nThanks,\nHridoy\nMarket places`
      : `Hello,\n\nThanks for signing up for Market places. Your code is:\n\n${code}\n\nThe code works for the next 5 minutes. Please do not share it with anyone.\n\nIf you did not sign up, please ignore this email. No account will be created.\n\nThanks,\nHridoy\nMarket places`;
    // No code in the subject: Gmail treated code-in-subject mail as Spam.
    const subject = purpose === 'reset' ? 'Your password reset code for Market places' : 'Your sign-up code for Market places';

    const attempts: Array<{ provider: EmailProvider; ok: boolean; errorCategory?: string; senderEmail?: string }> = [];
    const recordSend = (provider: EmailProvider, ok: boolean, errorCategory?: string, senderEmail?: string) => {
      attempts.push({ provider, ok, ...(errorCategory ? { errorCategory } : {}), ...(senderEmail ? { senderEmail } : {}) });
      lastOtpEmailSend = { at: new Date().toISOString(), provider, ok, ...(errorCategory ? { errorCategory } : {}), ...(senderEmail ? { senderEmail } : {}), attempts: [...attempts] };
    };

    // 0a. EmailJS HTTPS API (PRIMARY; free 200/month, sends through the
    //     owner's connected Gmail, no domain needed).
    //     Env: EMAILJS_SERVICE_ID + EMAILJS_TEMPLATE_ID +
    //     EMAILJS_PUBLIC_KEY + EMAILJS_PRIVATE_KEY (private key sent as
    //     accessToken; template uses {{to_email}} {{subject}} {{message}}).
    //     Setup notes: docs/OTP_SETUP.md
    if (cleanEnvNoSpaces('EMAILJS_SERVICE_ID') && cleanEnvNoSpaces('EMAILJS_TEMPLATE_ID') && cleanEnvNoSpaces('EMAILJS_PUBLIC_KEY')) {
      anyEmailProviderTried = true;
      try {
        const emailjsUrl = cleanEnv('EMAILJS_API_URL') || 'https://api.emailjs.com/api/v1.0/email/send';
        if (!/^https:\/\//i.test(emailjsUrl) && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(emailjsUrl)) throw new Error('emailjs url must be https');
        const privateKey = cleanEnvNoSpaces('EMAILJS_PRIVATE_KEY');
        const res = await fetch(emailjsUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            service_id: cleanEnvNoSpaces('EMAILJS_SERVICE_ID'),
            template_id: cleanEnvNoSpaces('EMAILJS_TEMPLATE_ID'),
            user_id: cleanEnvNoSpaces('EMAILJS_PUBLIC_KEY'),
            ...(privateKey ? { accessToken: privateKey } : {}),
            template_params: {
              to_email: emailTarget,
              subject,
              message: text,
              code,
              from_name: 'Hridoy from Market places'
            }
          }),
          signal: AbortSignal.timeout(15000)
        });
        // Drain the body without logging it (never log secrets/codes).
        await res.text().catch(() => '');
        // EmailJS answers HTTP 200 "OK" on success; anything else is a
        // failure and falls through instead of a false "Code Sent".
        if (res.status === 200) {
          recordSend('emailjs', true);
          return { deliveryChannel: 'email_gateway', deliveredTo: emailTarget };
        }
        const category = res.status === 401 || res.status === 403 ? 'auth_failed' : 'send_failed';
        console.error('EmailJS OTP delivery rejected:', res.status, 'category:', category);
        recordSend('emailjs', false, category);
      } catch (err) {
        console.error('EmailJS OTP delivery error:', err instanceof Error ? err.message : err);
        recordSend('emailjs', false, categorizeEmailError(err));
      }
      // Fall through to next provider.
    }

    // 0b. Owner's own Gmail via Google Apps Script webhook (free,
    //     no domain needed; Brevo rejects onrender.com sending domains).
    //     Env: OTP_EMAIL_WEBHOOK_URL (Apps Script /exec URL) +
    //     OTP_EMAIL_WEBHOOK_SECRET (same secret inside the script).
    //     Setup file: docs/otp-email-apps-script.gs
    const webhookUrl = cleanEnvNoSpaces('OTP_EMAIL_WEBHOOK_URL');
    if (webhookUrl) {
      anyEmailProviderTried = true;
      try {
        if (!/^https:\/\//i.test(webhookUrl) && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(webhookUrl)) throw new Error('webhook url must be https');
        const secret = cleanEnvNoSpaces('OTP_EMAIL_WEBHOOK_SECRET');
        const res = await fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(secret ? { 'x-otp-secret': secret } : {}) },
          body: JSON.stringify({ secret, to: emailTarget, subject, text, html, code }),
          signal: AbortSignal.timeout(20000),
          redirect: 'follow'
        });
        const bodyText = await res.text().catch(() => '');
        let parsed: any = null;
        try { parsed = JSON.parse(bodyText); } catch { parsed = null; }
        // Only an explicit JSON {ok:true} from the script counts as sent.
        // A 200 HTML page (Google sign-in / authorization / error page
        // after redirect) must NOT produce a false "Code Sent".
        if (res.ok && parsed && parsed.ok === true) {
          recordSend('apps_script', true);
          return { deliveryChannel: 'email_gateway', deliveredTo: emailTarget };
        }
        const finalUrl = String((res as any).url || '');
        const scriptError = String(parsed?.error || '').toLowerCase();
        const category =
          finalUrl.includes('accounts.google.com') ? 'webhook_auth_required' :
          scriptError.includes('bad secret') || scriptError.includes('secret') ? 'webhook_secret_mismatch' :
          !parsed ? 'webhook_bad_response' :
          res.status === 401 || res.status === 403 ? 'auth_failed' :
          'send_failed';
        console.error('Apps Script OTP webhook rejected:', res.status, 'category:', category);
        recordSend('apps_script', false, category);
      } catch (err) {
        console.error('Apps Script OTP webhook error:', err instanceof Error ? err.message : err);
        recordSend('apps_script', false, categorizeEmailError(err));
      }
      // Fall through to next provider.
    }

    // 0c. Mailjet HTTPS API (free tier; verify one sender email, no domain).
    //     Env: MAILJET_API_KEY + MAILJET_SECRET_KEY + MAILJET_SENDER_EMAIL.
    if (cleanEnvNoSpaces('MAILJET_API_KEY') && cleanEnvNoSpaces('MAILJET_SECRET_KEY') && cleanEnvNoSpaces('MAILJET_SENDER_EMAIL')) {
      anyEmailProviderTried = true;
      const senderEmail = cleanEnvNoSpaces('MAILJET_SENDER_EMAIL');
      try {
        const basic = Buffer.from(`${cleanEnvNoSpaces('MAILJET_API_KEY')}:${cleanEnvNoSpaces('MAILJET_SECRET_KEY')}`).toString('base64');
        const mailjetUrl = cleanEnv('MAILJET_API_URL') || 'https://api.mailjet.com/v3.1/send';
        if (!/^https:\/\//i.test(mailjetUrl) && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(mailjetUrl)) throw new Error('mailjet url must be https');
        const res = await fetch(mailjetUrl, {
          method: 'POST',
          headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            Messages: [{
              From: { Email: senderEmail, Name: 'Market places' },
              To: [{ Email: emailTarget }],
              Subject: subject,
              TextPart: text,
              HTMLPart: html
            }]
          }),
          signal: AbortSignal.timeout(15000)
        });
        // Mailjet can return HTTP 200 while the message itself failed
        // (e.g. sender not validated in Mailjet). Only a per-message
        // Status of "success" with no Errors counts as sent; anything
        // else falls through to the next provider and the customer is
        // told honestly instead of a false "Code Sent".
        const body = await res.json().catch(() => null) as any;
        const first = Array.isArray(body?.Messages) ? body.Messages[0] : null;
        const errors = Array.isArray(first?.Errors) ? first.Errors : [];
        if (res.ok && first && String(first.Status || '').toLowerCase() === 'success' && errors.length === 0) {
          recordSend('mailjet', true, undefined, senderEmail);
          return { deliveryChannel: 'email_gateway', deliveredTo: emailTarget };
        }
        const msg = JSON.stringify(body || {}).toLowerCase();
        const category =
          res.status === 401 || res.status === 403 || msg.includes('unauthorized') && msg.includes('api') ? 'auth_failed' :
          msg.includes('sender') || msg.includes('mj-0004') || msg.includes('not authorized') || msg.includes('not validated') || msg.includes('inactive') ? 'sender_rejected' :
          'send_failed';
        console.error('Mailjet OTP delivery rejected:', res.status, 'status:', first?.Status || 'none', 'category:', category);
        recordSend('mailjet', false, category, senderEmail);
      } catch (err) {
        console.error('Mailjet OTP delivery error:', err instanceof Error ? err.message : err);
        recordSend('mailjet', false, categorizeEmailError(err), senderEmail);
      }
      // Fall through to next provider.
    }

    // 1. Brevo HTTPS API (free tier; works on Render free where SMTP is blocked).
    //    Sender must be a verified sender in Brevo (BREVO_SENDER_EMAIL or GMAIL_USER).
    const brevoKey = cleanEnv('BREVO_API_KEY');
    if (brevoKey) {
      anyEmailProviderTried = true;
      // Try each sender candidate once: Brevo only accepts a sender that is
      // verified in Brevo (Settings -> Senders), so if BREVO_SENDER_EMAIL is
      // unverified but GMAIL_USER is verified (or vice versa) one will work.
      const senderCandidates = Array.from(new Set(
        [cleanEnv('BREVO_SENDER_EMAIL'), cleanEnv('GMAIL_USER'), ADMIN_EMAIL].filter(Boolean)
      ));
      for (const senderEmail of senderCandidates) {
        try {
          const res = await fetch('https://api.brevo.com/v3/smtp/email', {
            method: 'POST',
            headers: { 'api-key': brevoKey, 'Content-Type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({
              sender: { name: 'Market places', email: senderEmail },
              to: [{ email: emailTarget }],
              subject,
              htmlContent: html,
              textContent: text
            }),
            signal: AbortSignal.timeout(15000)
          });
          if (res.ok) {
            recordSend('brevo', true, undefined, senderEmail);
            return { deliveryChannel: 'email_gateway', deliveredTo: emailTarget };
          }
          const errBody = await res.json().catch(() => ({})) as { message?: string; code?: string };
          const msg = String(errBody?.message || '').toLowerCase();
          const category =
            res.status === 401 || msg.includes('key not found') || msg.includes('unauthorized') ? 'auth_failed' :
            msg.includes('not yet activated') || msg.includes('validate your account') || msg.includes('account') && msg.includes('valid') ? 'account_not_validated' :
            msg.includes('sender') || msg.includes('not valid') || msg.includes('invalid') ? 'sender_rejected' :
            'send_failed';
          console.error('Brevo OTP delivery rejected:', res.status, errBody?.code || '', errBody?.message || '', 'sender:', senderEmail);
          recordSend('brevo', false, category, senderEmail);
          // A bad key / unvalidated account will fail for every sender.
          if (category === 'auth_failed' || category === 'account_not_validated') break;
        } catch (err) {
          console.error('Brevo OTP delivery error:', err instanceof Error ? err.message : err);
          recordSend('brevo', false, categorizeEmailError(err), senderEmail);
          break;
        }
      }
      // Fall through to the next provider instead of failing outright.
    }

    // 2. Resend HTTPS API
    if (cleanEnv('RESEND_API_KEY')) {
      anyEmailProviderTried = true;
      try {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cleanEnv('RESEND_API_KEY')}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            from: cleanEnv('RESEND_FROM_EMAIL') || 'Market places <onboarding@resend.dev>',
            to: [emailTarget],
            subject,
            html,
            text
          }),
          signal: AbortSignal.timeout(15000)
        });
        if (res.ok) {
          recordSend('resend', true);
          return { deliveryChannel: 'email_gateway', deliveredTo: emailTarget };
        }
        const errBody = await res.json().catch(() => ({})) as { message?: string };
        console.error('Resend OTP delivery rejected:', res.status, errBody?.message || '');
        recordSend('resend', false, res.status === 401 || res.status === 403 ? 'auth_failed' : 'sender_rejected');
      } catch (err) {
        console.error('Resend OTP delivery error:', err instanceof Error ? err.message : err);
        recordSend('resend', false, categorizeEmailError(err));
      }
    }

    // 3. Gmail SMTP (App Password). NOTE: Render free blocks SMTP ports
    //    465/587, so this only works on paid instances / other hosts.
    //    Short timeouts so customers are not left waiting for minutes.
    const gmailPass = cleanEnv('GMAIL_APP_PASSWORD').replace(/\s+/g, '');
    const gmailUser = cleanEnv('GMAIL_USER') || ADMIN_EMAIL;
    if (gmailPass) {
      anyEmailProviderTried = true;
      let lastErr: unknown = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const transporter = nodemailer.createTransport({
            host: 'smtp.gmail.com',
            port: 465,
            secure: true,
            auth: { user: gmailUser, pass: gmailPass },
            connectionTimeout: 8000,
            greetingTimeout: 8000,
            socketTimeout: 15000
          });
          await transporter.sendMail({
            from: `Market places <${gmailUser}>`,
            to: emailTarget,
            subject,
            text,
            html
          });
          recordSend('gmail_smtp', true);
          return { deliveryChannel: 'email_gateway', deliveredTo: emailTarget };
        } catch (err) {
          lastErr = err;
          const cat = categorizeEmailError(err);
          console.error(`Gmail SMTP OTP delivery failed (attempt ${attempt + 1}, ${cat}):`, err instanceof Error ? err.message : err);
          // Auth failures will not fix themselves on retry.
          if (cat === 'auth_failed') break;
        }
      }
      recordSend('gmail_smtp', false, categorizeEmailError(lastErr), gmailUser);
    }

    // 4. Generic Custom SMTP Server
    if (cleanEnv('SMTP_HOST') && cleanEnv('SMTP_USER') && cleanEnv('SMTP_PASS')) {
      anyEmailProviderTried = true;
      try {
        const port = Number(process.env.SMTP_PORT || 465);
        const transporter = nodemailer.createTransport({
          host: cleanEnv('SMTP_HOST'),
          port,
          secure: port === 465,
          auth: {
            user: cleanEnv('SMTP_USER'),
            pass: cleanEnv('SMTP_PASS')
          },
          connectionTimeout: 8000,
          greetingTimeout: 8000,
          socketTimeout: 15000
        });
        await transporter.sendMail({
          from: cleanEnv('SMTP_FROM_EMAIL') || `Market places <${cleanEnv('SMTP_USER')}>`,
          to: emailTarget,
          subject,
          text,
          html
        });
        recordSend('smtp', true);
        return { deliveryChannel: 'email_gateway', deliveredTo: emailTarget };
      } catch (err) {
        console.error('Custom SMTP OTP delivery failed:', err instanceof Error ? err.message : err);
        recordSend('smtp', false, categorizeEmailError(err));
      }
    }
  }

  // 5. SMS gateway for mobile phone verification / password reset.
  //    If the code was already tried by email (phone account + Gmail) and
  //    no SMS gateway exists, report the email failure honestly.
  if (channel === 'phone' && emailTarget && anyEmailProviderTried && !getSmsGatewayStatus().configured) {
    return { deliveryChannel: 'failed', error: friendlyError };
  }
  if (channel === 'phone') {
    const sms = await sendSmsOtp(rawTarget, code, purpose);
    if (sms.ok) return { deliveryChannel: 'sms_gateway', deliveredTo: maskTarget(rawTarget, 'phone') };
    if (sms.errorCategory === 'not_configured') {
      return {
        deliveryChannel: 'not_configured',
        error: 'SMS এখনো সেট করা হয়নি — Gmail দিয়ে code নিন। / SMS is not set up yet — please use Gmail for the code.'
      };
    }
    return { deliveryChannel: 'failed', error: 'SMS code পাঠাতে সমস্যা হচ্ছে, একটু পরে আবার চেষ্টা করুন বা Gmail দিয়ে নিন।' };
  }

  if (emailTarget && anyEmailProviderTried) {
    return { deliveryChannel: 'failed', error: friendlyError };
  }
  console.error('OTP delivery not configured: set EMAILJS_* (EmailJS, free, no domain) or OTP_EMAIL_WEBHOOK_URL + OTP_EMAIL_WEBHOOK_SECRET (Apps Script) or MAILJET_* or BREVO_API_KEY in Render Environment.');
  lastOtpEmailSend = { at: new Date().toISOString(), provider: 'none', ok: false, errorCategory: 'not_configured' };
  return {
    deliveryChannel: 'not_configured',
    error: 'code পাঠাতে সমস্যা হচ্ছে, একটু পরে আবার চেষ্টা করুন'
  };
}

function toPublicUser(u: StoredUser): User {
  const { passwordHash: _p, totpSecret: _t, totpPendingSecret: _tp, recoveryCodeHashes: _r, ...rest } = u as any;
  return { ...rest, totpEnabled: Boolean(u.totpEnabled) };
}

// --- TOTP two-factor authentication (RFC 6238, authenticator apps) ---
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32Encode(buf: Buffer): string {
  let bits = 0, val = 0, out = '';
  for (const b of buf) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
function base32Decode(str: string): Buffer {
  let bits = 0, val = 0; const bytes: number[] = [];
  for (const ch of str.toUpperCase().replace(/[^A-Z2-7]/g, '')) {
    val = (val << 5) | B32.indexOf(ch); bits += 5;
    if (bits >= 8) { bytes.push((val >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(bytes);
}
function totpCode(secret: string, timeMs = Date.now()): string {
  const counter = Math.floor(timeMs / 30000);
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', base32Decode(secret)).update(msg).digest();
  const off = h[h.length - 1] & 15;
  const code = ((h[off] & 127) << 24) | ((h[off + 1] & 255) << 16) | ((h[off + 2] & 255) << 8) | (h[off + 3] & 255);
  return String(code % 1000000).padStart(6, '0');
}
function verifyTotp(secret: string | undefined, code: string): boolean {
  if (!secret || !/^\d{6}$/.test(code.trim())) return false;
  const now = Date.now();
  return [-30000, 0, 30000].some((d) => timingSafeStrEqual(totpCode(secret, now + d), code.trim()));
}
function recordLoginActivity(req: Request, user: StoredUser, success: boolean) {
  const ua = String(req.headers['user-agent'] || '').slice(0, 200);
  const device = /android/i.test(ua) ? 'Android' : /iphone|ipad/i.test(ua) ? 'iPhone/iPad' : /windows/i.test(ua) ? 'Windows' : /macintosh/i.test(ua) ? 'Mac' : 'Browser';
  const browser = /edg\//i.test(ua) ? 'Edge' : /chrome\//i.test(ua) ? 'Chrome' : /firefox\//i.test(ua) ? 'Firefox' : /safari\//i.test(ua) ? 'Safari' : 'Browser';
  store.loginActivity = [{ id: `LA-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`, userId: user.id, identifier: user.identifier, success, device: `${device} · ${browser}`, createdAt: new Date().toISOString() }, ...(store.loginActivity || [])].slice(0, 5000);
}


// ---- SEO: sitemap, robots, crawler snapshot, product meta (free, honest) ----
const SITE_URL = 'https://market-placesbd.onrender.com';
const escHtml = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
function seoProducts() {
  return (store.products || []).filter((pr: any) => pr && pr.id && pr.approvalStatus !== 'pending' && pr.approvalStatus !== 'rejected');
}
const DELIVERY_TEXT = 'সারা বাংলাদেশে ২–৫ কর্মদিবসে ডেলিভারি। ডেলিভারি চার্জ: ঢাকার ভিতরে ৳৬০, গাজীপুর/নারায়ণগঞ্জ ৳১০০, অন্য জেলা ৳১২০। ৳১,৫০০+ অর্ডারে ডেলিভারি ফ্রি।';
const REFUND_TEXT = 'পণ্যে সমস্যা হলে অর্ডার নম্বর ও সমস্যা জানিয়ে রিফান্ডের আবেদন করুন। অনুমোদিত রিফান্ড পণ্যের দামের ৭০% (৩০% কম)।';
function seoCategories(): string[] {
  return [...new Set(seoProducts().map((pr: any) => String(pr.category || '')).filter(Boolean))];
}
function productJsonLd(pr: any) {
  return {
    '@context': 'https://schema.org', '@type': 'Product',
    name: pr.titleEn || pr.title, alternateName: pr.title || undefined,
    description: pr.descriptionEn || pr.description || '',
    image: pr.image ? [pr.image] : undefined, category: pr.category || undefined,
    sku: String(pr.id),
    url: `${SITE_URL}/p/${encodeURIComponent(pr.id)}`,
    offers: { '@type': 'Offer', url: `${SITE_URL}/p/${encodeURIComponent(pr.id)}`, priceCurrency: 'BDT', price: Number(pr.price) || 0,
      itemCondition: 'https://schema.org/NewCondition',
      availability: pr.stockStatus === 'out_of_stock' ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock',
      shippingDetails: { '@type': 'OfferShippingDetails',
        shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'BD' },
        deliveryTime: { '@type': 'ShippingDeliveryTime',
          transitTime: { '@type': 'QuantitativeValue', minValue: 2, maxValue: 5, unitCode: 'DAY' } } } }
  };
}
function faqJsonLd() {
  const qa: Array<[string, string]> = [
    ['ডেলিভারি পেতে কত দিন লাগবে?', DELIVERY_TEXT],
    ['পেমেন্ট কিভাবে করবো?', 'ক্যাশ অন ডেলিভারি — পণ্য হাতে পেয়ে দেখে তারপর টাকা দিন।'],
    ['রিফান্ড কিভাবে পাবো?', REFUND_TEXT],
    ['কোন কোন এলাকায় ডেলিভারি হয়?', 'বাংলাদেশের সব ৬৪ জেলায় হোম ডেলিভারি হয়।']
  ];
  return { '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: qa.map(([q, a]) => ({ '@type': 'Question', name: q,
      acceptedAnswer: { '@type': 'Answer', text: a } })) };
}
function breadcrumbJsonLd(items: Array<[string, string]>) {
  return { '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, url], i) => ({ '@type': 'ListItem', position: i + 1, name, item: url })) };
}
function itemListJsonLd(list?: any[]) {
  const items = (list || seoProducts()).slice(0, 50).map((pr: any, i: number) => ({ '@type': 'ListItem', position: i + 1, item: productJsonLd(pr) }));
  return { '@context': 'https://schema.org', '@type': 'ItemList', name: 'Market places — অনলাইন দোকান বাংলাদেশ', itemListElement: items };
}
const BOT_RE = /(googlebot|bingbot|duckduckbot|yandex|baiduspider|facebookexternalhit|twitterbot|whatsapp|telegrambot|linkedinbot|slackbot|discordbot)/i;
function seoPage(reqPath: string) {
  const clean = reqPath.replace(/\/+$/, '') || '/';
  const pm = clean.match(/^\/p\/([^/]+)$/);
  const cm = clean.match(/^\/c\/([^/]+)$/);
  const product = pm ? seoProducts().find((x: any) => x.id === decodeURIComponent(pm[1])) : undefined;
  const category = cm ? seoCategories().find((c) => c === decodeURIComponent(cm[1])) : undefined;
  if (pm && !product) return { kind: 'missing' as const };
  if (cm && !category) return { kind: 'missing' as const };
  if (product) return { kind: 'product' as const, product };
  if (category) return { kind: 'category' as const, category };
  if (clean === '/offers') return { kind: 'missing' as const };
  if (clean === '/privacy-policy') return { kind: 'privacy' as const };
  if (clean === '/terms') return { kind: 'terms' as const };
  if (clean === '/') return { kind: 'home' as const };
  if (['/cart', '/checkout', '/orders', '/install'].includes(clean)) return { kind: 'app' as const };
  return { kind: 'missing' as const };
}
function seoSnapshotHtml(reqPath: string) {
  const page = seoPage(reqPath);
  const prods = page.kind === 'product' ? [page.product]
    : page.kind === 'category' ? seoProducts().filter((pr: any) => pr.category === page.category)
    : seoProducts();
  const heading = page.kind === 'product' ? page.product.title
    : page.kind === 'category' ? `${page.category} — Market places`
    : 'Market places — অনলাইন দোকান বাংলাদেশ';
  const nav = `<nav><a href="/">হোম</a> · ` +
    seoCategories().map((c) => `<a href="/c/${encodeURIComponent(c)}">${escHtml(c)}</a>`).join(' · ') +
    ` · <a href="/privacy-policy">গোপনীয়তা নীতি</a> · <a href="/terms">শর্তাবলী</a></nav>`;
  const list = prods.map((pr: any) =>
    `<article><h2><a href="/p/${encodeURIComponent(pr.id)}">${escHtml(pr.title)}</a></h2>` +
    (pr.image ? `<img src="${escHtml(pr.image)}" alt="${escHtml(pr.title)} — Market places" loading="lazy" />` : '') +
    `<p>${escHtml(pr.description || '')}</p><p>দাম: ৳${escHtml(pr.price)}` +
    (Number(pr.oldPrice) > Number(pr.price) ? ` (আগের দাম ৳${escHtml(pr.oldPrice)})` : '') +
    ` · ক্যাশ অন ডেলিভারি</p></article>`).join('\n');
  const offers = '';
  return `<main>${nav}<h1>${escHtml(heading)}</h1>` +
    `<p>ক্যাশ অন ডেলিভারিতে সারা দেশে হোম ডেলিভারি। Online shop in Bangladesh with cash on delivery.</p>` +
    `${offers}${list}<section><h2>ডেলিভারি ও রিফান্ড</h2><p>${DELIVERY_TEXT}</p><p>${REFUND_TEXT}</p></section></main>`;
}
function injectSeo(html: string, reqPath: string, isBot: boolean): { html: string; status: number } {
  const page = seoPage(reqPath);
  const clean = reqPath.replace(/\/+$/, '') || '/';
  const url = `${SITE_URL}${clean === '/' ? '/' : clean.split('/').map((seg) => { try { return encodeURIComponent(decodeURIComponent(seg)); } catch { return encodeURIComponent(seg); } }).join('/')}`;
  let title = 'Market places | Online Shop Bangladesh — Cash on Delivery';
  let desc = 'Market places — বাংলাদেশের অনলাইন দোকান। ক্যাশ অন ডেলিভারি, সারা দেশে হোম ডেলিভারি।';
  const lds: any[] = [];
  if (page.kind === 'product') {
    const pr = page.product;
    title = `${pr.title} — ৳${pr.price} | Market places`;
    desc = String(pr.description || pr.descriptionEn || desc).slice(0, 155);
    lds.push(productJsonLd(pr), breadcrumbJsonLd([['Market places', `${SITE_URL}/`],
      ...(pr.category ? [[String(pr.category), `${SITE_URL}/c/${encodeURIComponent(pr.category)}`] as [string, string]] : []),
      [String(pr.title), url]]));
  } else if (page.kind === 'category') {
    title = `${page.category} কিনুন অনলাইনে — ক্যাশ অন ডেলিভারি | Market places`;
    desc = `${page.category} — Market places অনলাইন দোকানে ক্যাশ অন ডেলিভারিতে সারা বাংলাদেশে হোম ডেলিভারি।`;
    lds.push(itemListJsonLd(seoProducts().filter((pr: any) => pr.category === page.category)),
      breadcrumbJsonLd([['Market places', `${SITE_URL}/`], [page.category, url]]));
  } else if (page.kind === 'privacy' || page.kind === 'terms') {
    title = page.kind === 'privacy' ? 'গোপনীয়তা নীতি — Market places' : 'শর্তাবলী — Market places';
    desc = page.kind === 'privacy' ? 'Market places গোপনীয়তা নীতি।' : `Market places শর্তাবলী। ${REFUND_TEXT}`;
  } else {
    lds.push(itemListJsonLd(), faqJsonLd(),
      { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Market places', url: `${SITE_URL}/`, inLanguage: ['bn', 'en'] });
  }
  let out = html
    .replace(/<title>[^<]*<\/title>/, `<title>${escHtml(title)}</title>`)
    .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${escHtml(desc)}" />`)
    .replace(/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${url}" />`)
    .replace(/<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${escHtml(title)}" />`)
    .replace(/<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${escHtml(desc)}" />`)
    .replace(/<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${url}" />`)
    .replace(/<meta name="twitter:title"[^>]*>/, `<meta name="twitter:title" content="${escHtml(title)}" />`)
    .replace(/<meta name="twitter:description"[^>]*>/, `<meta name="twitter:description" content="${escHtml(desc)}" />`);
  if (page.kind === 'product') {
    out = out.replace(/<meta property="og:type"[^>]*>/, '<meta property="og:type" content="product" />');
    if (page.product.image) out = out.replace(/<meta property="og:image"[^>]*>/,
      `<meta property="og:image" content="${escHtml(page.product.image)}" /><meta property="og:image:alt" content="${escHtml(page.product.title)}" />`);
  }
  if (page.kind === 'app' || page.kind === 'missing') {
    out = out.replace(/<meta name="robots"[^>]*>/, '<meta name="robots" content="noindex, follow" />');
  }
  out = out.replace('</head>', lds.map((ld) =>
    `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`).join('') + '</head>');
  if (isBot) out = out.replace('<div id="root"></div>', `<div id="root">${seoSnapshotHtml(reqPath)}</div>`);
  else out = out.replace('<div id="root"></div>', `<div id="root"></div><noscript>${seoSnapshotHtml(reqPath)}</noscript>`);
  return { html: out, status: page.kind === 'missing' ? 404 : 200 };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((req: Request, res: Response, next) => {
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol;
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(self), payment=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
    res.setHeader('Content-Security-Policy', [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob: https:",
      "media-src 'self' data: blob: https:",
      "connect-src 'self' https:",
      "worker-src 'self' blob:",
      "manifest-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'"
    ].join('; '));
    if (proto === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    // CORS: same-origin only. Cross-origin browsers get no ACAO header.
    const origin = req.headers.origin;
    if (origin) {
      try {
        if (new URL(origin).host === req.headers.host) {
          res.setHeader('Access-Control-Allow-Origin', origin);
          res.setHeader('Vary', 'Origin');
          res.setHeader('Access-Control-Allow-Credentials', 'true');
          res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
          res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
        }
      } catch { /* ignore malformed origin */ }
    }
    if (req.method === 'OPTIONS') { res.status(204).end(); return; }
    if (req.path.startsWith('/api/') && rateLimited(`api:${clientIp(req)}`, 600, 60_000)) {
      tooMany(res); return;
    }
    next();
  });
  app.use(express.json({ limit: '4mb' }));
  app.use((err: unknown, _req: Request, res: Response, next: (e?: unknown) => void) => {
    if (err && typeof err === 'object' && (err as { type?: string }).type === 'entity.too.large') {
      res.status(413).json({ error: 'পাঠানো তথ্য অনেক বড়।' }); return;
    }
    if (err instanceof SyntaxError) {
      res.status(400).json({ error: 'ভুল তথ্য পাঠানো হয়েছে।' }); return;
    }
    next(err);
  });


  // Coupon/gift system removed completely: old links/clients get a clear
  // refusal, nothing is issued or claimed. Historical data stays in store.
  app.use((req: Request, res: Response, next) => {
    if (/^\/api\/(promotions|referral|admin\/promotions|admin\/referral)(\/|$)/.test(req.path) || req.path === '/api/wallet/claim') {
      res.status(410).json({ ok: false, error: 'কুপন ও গিফ্ট সিস্টেম বন্ধ করে দেওয়া হয়েছে। / The coupon and gift system has been removed.' });
      return;
    }
    next();
  });

  // SEO endpoints (dynamic sitemap from real approved products)
  app.get('/robots.txt', (_req: Request, res: Response) => {
    res.type('text/plain').setHeader('Cache-Control', 'public, max-age=86400');
    res.send(`User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /cart\nDisallow: /checkout\nDisallow: /orders\n\nSitemap: ${SITE_URL}/sitemap.xml\n`);
  });
  app.get('/sitemap.xml', (_req: Request, res: Response) => {
    const urls = [
      { loc: `${SITE_URL}/`, freq: 'daily', pri: '1.0' },
      ...seoCategories().map((c) => ({ loc: `${SITE_URL}/c/${encodeURIComponent(c)}`, freq: 'weekly', pri: '0.7' })),
      ...seoProducts().map((pr: any) => ({ loc: `${SITE_URL}/p/${encodeURIComponent(pr.id)}`, freq: 'weekly', pri: '0.8' })),
      { loc: `${SITE_URL}/privacy-policy`, freq: 'monthly', pri: '0.3' },
      { loc: `${SITE_URL}/terms`, freq: 'monthly', pri: '0.3' }
    ];
    res.type('application/xml').setHeader('Cache-Control', 'public, max-age=3600');
    res.send('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      urls.map((u) => `  <url><loc>${escHtml(u.loc)}</loc><changefreq>${u.freq}</changefreq><priority>${u.pri}</priority></url>`).join('\n') + '\n</urlset>\n');
  });

  // Real product photos are committed as base64 text (GitHub connector
  // cannot push binary); serve them as JPEG at their /products/*.jpg URL.
  const photoCache = new Map<string, Buffer>();
  app.get('/products/:file', (req: Request, res: Response, next) => {
    const file = String(req.params.file || '');
    if (!/^[a-z0-9-]+\.jpg$/.test(file)) { next(); return; }
    let buf = photoCache.get(file);
    if (!buf) {
      for (const dir of ['public/products', 'dist/products']) {
        const fp = path.resolve(process.cwd(), dir, file + '.b64.txt');
        if (fs.existsSync(fp)) { buf = Buffer.from(fs.readFileSync(fp, 'utf8').trim(), 'base64'); break; }
      }
      if (!buf) { next(); return; }
      photoCache.set(file, buf);
    }
    res.type('image/jpeg').setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(buf);
  });

  // Health Check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, status: 'online', serverTime: new Date().toISOString() });
  });
  // Lightweight keep-awake / uptime probe: no DB, no heavy work.
  app.get('/healthz', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.type('text/plain').send('ok');
  });

  // Visitor country for branding ("Market places BD" / "SA"). Header first
  // (CDN/host), else free IP lookup with short timeout + in-memory cache.
  // Only the 2-letter code is returned/kept; no precise location stored.
  const geoCache = new Map<string, { code: string | null; exp: number }>();
  app.get('/api/geo-country', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const norm = (v: unknown): string | null => {
      const c = typeof v === 'string' ? v.trim().toUpperCase() : '';
      return /^[A-Z]{2}$/.test(c) && c !== 'XX' && c !== 'T1' ? c : null;
    };
    const fromHeader = norm(req.headers['cf-ipcountry']) ||
      norm(req.headers['x-vercel-ip-country']) ||
      norm(req.headers['cloudfront-viewer-country']) ||
      norm(req.headers['x-country-code']) ||
      norm(req.headers['x-geo-country']);
    if (fromHeader) { res.json({ country: fromHeader, source: 'header' }); return; }
    const ip = clientIp(req).replace(/^::ffff:/, '');
    const isPrivate = !ip || ip === 'unknown' || ip === '::1' ||
      /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
    if (isPrivate) { res.json({ country: null, source: 'unknown' }); return; }
    const hit = geoCache.get(ip);
    if (hit && hit.exp > Date.now()) { res.json({ country: hit.code, source: 'cache' }); return; }
    let code: string | null = null;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 1800);
      const r = await fetch(`https://ipapi.co/${encodeURIComponent(ip)}/country/`, {
        signal: ctrl.signal, headers: { 'User-Agent': 'market-placesbd' }
      });
      clearTimeout(timer);
      if (r.ok) code = norm(await r.text());
    } catch { /* lookup is best-effort; client falls back to timezone */ }
    if (geoCache.size > 5000) geoCache.clear();
    geoCache.set(ip, { code, exp: Date.now() + 6 * 60 * 60 * 1000 });
    res.json({ country: code, source: code ? 'ip' : 'unknown' });
  });

  // Bootstrap initial state for zero-lag sync across all phones/devices
  app.get('/api/bootstrap', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      products: visibleProducts(req),
      orders: visibleOrders(req),
      agents: visibleAgents(req),
      sellers: sellerPaymentInfos(store),
      refunds: visibleRefunds(req),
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

    if (rateLimited(`sse:${clientIp(req)}`, 30, 60_000)) { res.status(429).end(); return; }
    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, serverTime: new Date().toISOString() })}\n\n`);
    sseClients.set(res, req);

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
    // Browsing is open to guests; ordering requires an account.
    const orderUser = sessionDbUser(req);
    if (!orderUser || orderUser.isDisabled) {
      res.status(401).json({
        error: 'অর্ডার করতে আগে লগইন বা সাইন আপ করুন। / Please log in or sign up to place an order.',
        code: 'login_required'
      });
      return;
    }
    if (rateLimited(`order:${clientIp(req)}`, 30, 60 * 60_000)) { tooMany(res); return; }
    const incoming = (req.body || {}) as Order;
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

    if (!Array.isArray(lineItems) || lineItems.length === 0 || lineItems.length > 50) {
      res.status(400).json({ error: 'অর্ডারে পণ্য ঠিকভাবে দিন।' });
      return;
    }
    let authoritativeSubtotal = 0;
    let totalUnits = 0;
    const requestedPerProduct = new Map<string, number>();

    for (const item of lineItems) {
      const qty = Math.max(1, Math.min(99, Math.round(Number(item.quantity) || 1)));
      requestedPerProduct.set(item.productId, (requestedPerProduct.get(item.productId) || 0) + qty);
      const catalogProd = store.products.find((p) => p.id === item.productId);
      if (!catalogProd || (catalogProd.approvalStatus && catalogProd.approvalStatus !== 'approved')) {
        res.status(400).json({ error: 'অর্ডারের একটি পণ্য পাওয়া যায়নি। পেজটি রিফ্রেশ করে আবার চেষ্টা করুন।' });
        return;
      }
      const unitPrice = Math.max(0, Number(catalogProd.price) || 0);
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
    const orderSessionUser = sessionDbUser(req);
    const pricing = computeServerOrderPricing(subtotal, incoming.district, incoming.couponCode, orderSessionUser, deviceIdentity(req,incoming).deviceHash);
    if (pricing.personalCouponError) { res.status(400).json({ error: pricing.personalCouponError }); return; }
    const serverDelivery = pricing.deliveryCharge;
    const serverDiscount = pricing.couponDiscount;
    const rawTotalBeforeCredit = Math.max(0, subtotal - serverDiscount + serverDelivery);

    const enrichedItems = lineItems.map((item) => {
      const catalogProd = store.products.find((p) => p.id === item.productId)!;
      const qty = Math.max(1, Math.min(99, Math.round(Number(item.quantity) || 1)));
      const unitPrice = Math.max(0, Number(catalogProd.price) || 0);
      const owner =
        catalogProd?.sellerRole === 'agent' && catalogProd.sellerId
          ? store.users.find((u) => u.id === catalogProd.sellerId && u.role === 'agent')
          : undefined;
      const itemSubtotal = Math.round(unitPrice * qty);
      const percent = owner ? clampPercent(owner.commissionPercent) : 100;
      const adminAmount = owner ? Math.round((itemSubtotal * percent) / 100) : itemSubtotal;
      return {
        productId: catalogProd.id,
        productTitle: catalogProd.title,
        variantSummary: cleanStr(item.variantSummary, 200) || undefined,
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
        const ownerUser = key !== 'admin' ? store.users.find((u) => u.id === key) : undefined;
        splitMap.set(key, {
          ownerId: key,
          ownerName: it.sellerName || 'Market places (এডমিন)',
          subtotal: it.adminAmount + it.agentAmount,
          commissionPercent: it.commissionPercent,
          adminAmount: it.adminAmount,
          agentAmount: it.agentAmount,
          bkashNumber: ownerUser?.bkashNumber,
          nagadNumber: ownerUser?.nagadNumber,
          shopBkashNumber: store.supportConfig.bkashNumber,
          shopNagadNumber: store.supportConfig.nagadNumber
        });
      }
    }

    const sessionUser = sessionDbUser(req);
    const firstItem = enrichedItems[0];
    const order: Order = {
      id: `ORD-${Date.now().toString().slice(-6)}${crypto.randomInt(10, 99)}`,
      productId: firstItem.productId,
      productTitle: firstItem.productTitle,
      productPrice: subtotal,
      quantity: Math.max(1, totalUnits),
      items: enrichedItems,
      deliveryCharge: serverDelivery,
      totalAmount: rawTotalBeforeCredit,
      customerName: cleanStr(incoming.customerName, 100),
      customerPhone: normalizePhone(incoming.customerPhone),
      deliveryAddress: cleanStr(incoming.deliveryAddress, 500),
      district: cleanStr(incoming.district, 100),
      notes: cleanStr(incoming.notes, 500) || undefined,
      paymentMethod,
      paymentTrxId: paymentMethod !== 'cod' ? cleanStr(incoming.paymentTrxId, 40).toUpperCase() : undefined,
      paymentSenderPhone: paymentMethod !== 'cod' ? normalizePhone(incoming.paymentSenderPhone || '') : undefined,
      status: 'pending',
      trackingStep: 1,
      location:
        incoming.location &&
        Number.isFinite(Number(incoming.location.lat)) && Math.abs(Number(incoming.location.lat)) <= 90 &&
        Number.isFinite(Number(incoming.location.lng)) && Math.abs(Number(incoming.location.lng)) <= 180
          ? {
              lat: Number(incoming.location.lat),
              lng: Number(incoming.location.lng),
              address: cleanStr(incoming.location.address, 300) || undefined,
              accuracy: cleanNum(incoming.location.accuracy, 0, 100000) || undefined
            }
          : undefined,
      createdAt: new Date().toISOString(),
      customerId: sessionUser?.id,
      sellerId: firstItem.sellerId,
      creditUsed: cleanNum(incoming.creditUsed, 0, 1000000) || undefined,
      walletKey: incoming.walletKey ? normalizeWalletKey(incoming.walletKey) : undefined,
      variantSummary: cleanStr(incoming.variantSummary, 200) || undefined,
      couponCode: pricing.normalizedCoupon,
      couponDiscount: serverDiscount > 0 ? serverDiscount : undefined,
      paymentSplits: Array.from(splitMap.values())
    };

    if (paymentMethod === 'bkash' || paymentMethod === 'nagad') {
      const shopNum = paymentMethod === 'bkash' ? store.supportConfig.bkashNumber : store.supportConfig.nagadNumber;
      const missing = (order.paymentSplits || []).some((sp) => {
        if (sp.adminAmount > 0 && !isRealBdNumber(shopNum)) return true;
        if (sp.ownerId !== 'admin' && sp.agentAmount > 0 && !isRealBdNumber(paymentMethod === 'bkash' ? sp.bkashNumber : sp.nagadNumber)) return true;
        return false;
      });
      if (missing) {
        res.status(400).json({ error: 'বিকাশ/নগদ নম্বর এখনো সেট করা হয়নি। অনুগ্রহ করে ক্যাশ অন ডেলিভারিতে অর্ডার করুন।' });
        return;
      }
    }
    if (order.paymentTrxId && store.orders.some((o) => o.paymentTrxId === order.paymentTrxId && o.status !== 'cancelled')) {
      res.status(409).json({ error: 'এই Transaction ID দিয়ে আগেই অর্ডার করা হয়েছে।' });
      return;
    }
    {
      if (order.creditUsed && order.creditUsed > 0 && (!order.walletKey || !walletAccessOk(req, order.walletKey))) {
        order.creditUsed = 0;
      }
      if (order.creditUsed && order.creditUsed > 0 && order.walletKey && walletAccessOk(req, order.walletKey)) {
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

      if (pricing.personalCouponId) {
        const pc = (store.personalCoupons || []).find((c) => c.id === pricing.personalCouponId);
        if (pc && !pc.usedAt) { pc.usedAt = new Date().toISOString(); pc.usedOrderId = order.id; }
      }
      const stockChanged = adjustStockForOrder(order, 'decrement');
      store.orders = [order, ...store.orders];
      notifyUser(order.customerId, 'orders', 'অর্ডার পেয়েছি 📦', 'Order received 📦',
        `আপনার অর্ডার #${order.id} পেয়েছি। মোট ${order.totalAmount}৳, পেমেন্ট: ${order.paymentMethod === 'cod' ? 'ক্যাশ অন ডেলিভারি' : order.paymentMethod}। অবস্থা বদলালে এখানে জানাবো।`,
        `We received your order #${order.id}. Total ${order.totalAmount}৳, payment: ${order.paymentMethod === 'cod' ? 'Cash on Delivery' : order.paymentMethod}. Updates will appear here.`, order.id);
      if (order.creditUsed && order.creditUsed > 0) notifyUser(order.customerId, 'credit', 'ক্রেডিট ব্যবহার হয়েছে', 'Credit applied',
        `অর্ডার #${order.id}-এ ${order.creditUsed}৳ ক্রেডিট ব্যবহার হয়েছে।`,
        `${order.creditUsed}৳ credit was applied to order #${order.id}.`, order.id);
      audit('order_placed', sessionUser ? `${sessionUser.role}:${sessionUser.identifier}` : `customer:${order.customerPhone}`,
        `অর্ডার ${order.id} — ${order.productTitle} — মোট ${order.totalAmount}৳ — ${order.paymentMethod}`, order.id, order.customerPhone);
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
    const { customerPhone, cancelReason } = req.body as {
      customerPhone?: string;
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
    const sessUser = sessionDbUser(req);
    const userMatch = Boolean(sessUser && target.customerId && sessUser.id === target.customerId);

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
      cancelledAt: new Date().toISOString(),
      trackingStep: undefined,
      cancelReason: cleanStr(cancelReason, 300) || 'ক্রেতা নিজেই অর্ডারটি বাতিল করেছেন।'
    };

    store.orders = store.orders.map((o) => (o.id === id ? cancelledOrder : o));
    restorePersonalCouponForOrder(cancelledOrder);
    notifyUser(cancelledOrder.customerId, 'orders', 'অর্ডার বাতিল হয়েছে', 'Order cancelled',
      `আপনার অর্ডার #${id} বাতিল হয়েছে।${cancelledOrder.couponCode?.startsWith('REF-') ? ' আপনার রেফারেল কুপনটি আবার ব্যবহার করা যাবে।' : ''}`,
      `Your order #${id} was cancelled.${cancelledOrder.couponCode?.startsWith('REF-') ? ' Your referral coupon can be used again.' : ''}`, id);
    const stockRestored = adjustStockForOrder(cancelledOrder, 'restore');
    audit('order_cancelled', isAdminSession ? 'admin' : `customer:${target.customerPhone}`,
      `অর্ডার ${id} বাতিল — ${cancelledOrder.cancelReason || ''}`, id, target.customerPhone);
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
    const rawPatch = (req.body || {}) as Partial<Order>;
    const status = ['pending', 'confirmed', 'delivered', 'cancelled'].includes(rawPatch.status as string)
      ? rawPatch.status : undefined;
    const trackingStep = [1, 2, 3, 4].includes(rawPatch.trackingStep as number)
      ? rawPatch.trackingStep : undefined;
    const cancelReason = cleanStr(rawPatch.cancelReason, 300) || undefined;
    let updatedOrder: Order | null = null;
    let previousOrder: Order | null = null;

    store.orders = store.orders.map((o) => {
      if (o.id !== id) return o;
      previousOrder = o;
      const nextStatus = status || o.status;
      const newStep = trackingStep || (nextStatus === 'delivered' ? 4 : nextStatus === 'confirmed' ? 2 : 1);
      const nowIso = new Date().toISOString();
      updatedOrder = {
        ...o,
        status: nextStatus,
        trackingStep: nextStatus === 'cancelled' ? undefined : newStep,
        cancelReason: nextStatus === 'cancelled' ? cancelReason : o.cancelReason,
        confirmedAt: nextStatus === 'confirmed' && o.status !== 'confirmed' ? nowIso : o.confirmedAt,
        deliveredAt: nextStatus === 'delivered' && o.status !== 'delivered' ? nowIso : o.deliveredAt,
        cancelledAt: nextStatus === 'cancelled' && o.status !== 'cancelled' ? nowIso : o.cancelledAt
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

    if (prevRef.status !== nextRef.status) {
      if (nextRef.status === 'cancelled') restorePersonalCouponForOrder(nextRef);
      const stBn = ({ pending: 'অপেক্ষমাণ', confirmed: 'নিশ্চিত হয়েছে', delivered: 'ডেলিভারি হয়ে গেছে', cancelled: 'বাতিল হয়েছে' } as Record<string,string>)[nextRef.status] || nextRef.status;
      const stEn = ({ pending: 'Pending', confirmed: 'Confirmed', delivered: 'Delivered', cancelled: 'Cancelled' } as Record<string,string>)[nextRef.status] || nextRef.status;
      notifyUser(nextRef.customerId, 'orders', `অর্ডার আপডেট: ${stBn}`, `Order update: ${stEn}`,
        `আপনার অর্ডার #${nextRef.id} এখন: ${stBn}। মোট ${nextRef.totalAmount}৳।`,
        `Your order #${nextRef.id} is now: ${stEn}. Total ${nextRef.totalAmount}৳.`, nextRef.id);
    }
    audit('order_status', isAdminSession ? 'admin' : `agent:${getSessionUser(req)?.identifier || ''}`,
      `অর্ডার ${id}: ${prevRef.status} → ${nextRef.status}`, id, nextRef.customerPhone);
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
    const deletedOrder = store.orders.find((o) => o.id === id);
    store.orders = store.orders.filter((o) => o.id !== id);
    audit('order_deleted', 'admin', `অর্ডার ${id} মুছে ফেলা হয়েছে`, id, deletedOrder?.customerPhone);
    saveStore(store);
    broadcastSSE('order:deleted', { id });
    res.json({ ok: true, id });
  });

  const sanitizeProduct = (raw: Partial<Product>, base?: Product): Product => {
    const r = (raw || {}) as Record<string, unknown>;
    const strArr = (v: unknown, maxItems: number, maxLen: number) =>
      Array.isArray(v) ? v.slice(0, maxItems).map((x) => cleanStr(x, maxLen)).filter(Boolean) : undefined;
    const price = Math.round(cleanNum(r.price ?? base?.price, 0, 10_000_000));
    const originalPrice = r.originalPrice !== undefined || base?.originalPrice
      ? Math.round(cleanNum(r.originalPrice ?? base?.originalPrice, 0, 10_000_000)) || undefined
      : undefined;
    return {
      id: cleanStr(r.id ?? base?.id, 80) || `prod-${Date.now()}`,
      title: cleanStr(r.title ?? base?.title, 200),
      titleEn: cleanStr(r.titleEn ?? base?.titleEn, 200) || undefined,
      category: cleanStr(r.category ?? base?.category, 80) || 'সাধারণ',
      price,
      originalPrice: originalPrice && originalPrice > price ? originalPrice : undefined,
      sellerPhone: isValidBdPhone(String(r.sellerPhone ?? base?.sellerPhone ?? ''))
        ? normalizePhone(String(r.sellerPhone ?? base?.sellerPhone)) : (base?.sellerPhone || ''),
      whatsappNumber: isValidBdPhone(String(r.whatsappNumber ?? base?.whatsappNumber ?? ''))
        ? normalizePhone(String(r.whatsappNumber ?? base?.whatsappNumber)) : (base?.whatsappNumber || ''),
      description: cleanStr(r.description ?? base?.description, 3000),
      descriptionEn: cleanStr(r.descriptionEn ?? base?.descriptionEn, 3000) || undefined,
      image: isSafeImageUrl(String(r.image ?? '')) ? String(r.image).trim()
        : base?.image || 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=600&auto=format&fit=crop&q=80',
      images: (Array.isArray(r.images) ? r.images : base?.images || [])
        .filter((x: any) => isSafeImageUrl(String(x))).map((x: any) => String(x).trim()).slice(0, 8),
      features: strArr(r.features ?? base?.features, 20, 200),
      stockStatus: ['in_stock', 'limited', 'preorder'].includes(String(r.stockStatus ?? base?.stockStatus))
        ? (String(r.stockStatus ?? base?.stockStatus) as Product['stockStatus']) : 'in_stock',
      badge: cleanStr(r.badge ?? base?.badge, 40) || undefined,
      unit: cleanStr(r.unit ?? base?.unit, 40) || undefined,
      stockLeft: r.stockLeft !== undefined || base?.stockLeft !== undefined
        ? Math.round(cleanNum(r.stockLeft ?? base?.stockLeft, 0, 1_000_000)) : undefined,
      lightningDeal: (r.lightningDeal ?? base?.lightningDeal) === true || undefined,
      sellerId: cleanStr(r.sellerId ?? base?.sellerId, 80) || undefined,
      sellerName: cleanStr(r.sellerName ?? base?.sellerName, 120) || undefined,
      sellerRole: (r.sellerRole ?? base?.sellerRole) === 'agent' ? 'agent' : 'admin',
      approvalStatus: ['approved', 'pending', 'rejected'].includes(String(r.approvalStatus ?? base?.approvalStatus))
        ? (String(r.approvalStatus ?? base?.approvalStatus) as Product['approvalStatus']) : 'approved',
      updatedAt: new Date().toISOString(),
      colors: strArr(r.colors ?? base?.colors, 20, 40),
      sizes: strArr(r.sizes ?? base?.sizes, 20, 40),
      quality: cleanStr(r.quality ?? base?.quality, 500) || undefined,
      whatsIncluded: cleanStr(r.whatsIncluded ?? base?.whatsIncluded, 1000) || undefined,
      benefits: cleanStr(r.benefits ?? base?.benefits, 1000) || undefined,
      viewCount: Math.max(0, Math.round(Number((base as any)?.viewCount) || 0)) || undefined
    };
  };

  // Real product view counting for admin market section (once per call;
  // client sends once per product per session). Admin gets it live via SSE.
  app.post('/api/products/:id/view', (req: Request, res: Response) => {
    const prod = store.products.find((p) => p.id === req.params.id);
    if (!prod || (prod.approvalStatus && prod.approvalStatus !== 'approved')) { res.status(404).json({ error: 'পণ্য পাওয়া যায়নি।' }); return; }
    if (rateLimited(`pview:${clientIp(req)}:${prod.id}`, 20, 60_000)) { res.json({ ok: true, viewCount: prod.viewCount || 0 }); return; }
    prod.viewCount = (Number(prod.viewCount) || 0) + 1;
    saveStore(store);
    broadcastSSE('product:views', { id: prod.id, viewCount: prod.viewCount });
    res.json({ ok: true, viewCount: prod.viewCount });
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
    const isAgentPendingSubmission = Boolean(
      sessionUser && !sessionUser.isDisabled &&
      incoming.sellerRole === 'agent' && incoming.approvalStatus === 'pending'
    );
    if (isAgentPendingSubmission && !isAdminSession && !isPermittedAgent) {
      incoming.sellerId = sessionUser!.id;
      incoming.sellerName = sessionUser!.shopName || sessionUser!.name;
    }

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

    if (isAdminSession && incoming.sellerRole === 'agent' && incoming.sellerId &&
        !store.users.some((u) => u.id === incoming.sellerId && u.role === 'agent')) {
      res.status(400).json({ error: 'বেছে নেওয়া এজেন্ট পাওয়া যায়নি।' });
      return;
    }
    const product = sanitizeProduct({
      ...incoming,
      approvalStatus: isAdminSession || isPermittedAgent ? incoming.approvalStatus || 'approved' : 'pending'
    });
    if (!product.title || product.price <= 0) {
      res.status(400).json({ error: 'পণ্যের নাম ও সঠিক দাম দিন।' });
      return;
    }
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
    const existingProd = store.products.find((p) => p.id === id);
    if (!existingProd) { res.status(404).json({ error: 'পণ্য পাওয়া যায়নি।' }); return; }
    if (isAdminSession && updates.sellerRole === 'agent' && updates.sellerId &&
        !store.users.some((u) => u.id === updates.sellerId && u.role === 'agent')) {
      res.status(400).json({ error: 'বেছে নেওয়া এজেন্ট পাওয়া যায়নি।' });
      return;
    }
    const merged = sanitizeProduct({ ...updates, id }, existingProd);
    if (!merged.title || merged.price <= 0) {
      res.status(400).json({ error: 'পণ্যের নাম ও সঠিক দাম দিন।' });
      return;
    }
    store.products = store.products.map((p) => (p.id === id ? merged : p));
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
    if (rateLimited(`agentapp:${clientIp(req)}`, 10, 60 * 60_000)) { tooMany(res); return; }
    const sessionUser = sessionDbUser(req);
    if (!sessionUser) {
      res.status(401).json({ error: 'এজেন্ট আবেদনের জন্য আগে লগইন করুন।' });
      return;
    }
    const appData = (req.body || {}) as AgentApplication;
    if (!appData.userName?.trim() || !appData.shopName?.trim()) {
      res.status(400).json({ error: 'Name and shop name are required' });
      return;
    }
    if (store.agents.some((a) => a.userId === sessionUser.id && a.status === 'pending')) {
      res.status(409).json({ error: 'আপনার একটি আবেদন ইতিমধ্যে অপেক্ষমাণ আছে।' });
      return;
    }
    const sanitized: AgentApplication = {
      id: `agent-app-${Date.now()}`,
      userId: sessionUser.id,
      userName: cleanStr(appData.userName, 100),
      userPhone: isValidBdPhone(appData.userPhone || '') ? normalizePhone(appData.userPhone) : '',
      userEmail: isEmailAddress(appData.userEmail || '') ? cleanStr(appData.userEmail, 120).toLowerCase() : '',
      shopName: cleanStr(appData.shopName, 120),
      shopCategory: cleanStr(appData.shopCategory, 80),
      address: cleanStr(appData.address, 300),
      status: 'pending',
      createdAt: new Date().toISOString()
    };
    store.agents = [sanitized, ...store.agents];
    saveStore(store);
    broadcastSSE('agents:updated', store.agents);
    res.status(201).json({ ok: true, agents: visibleAgents(req) });
  });

  app.patch('/api/agents/:id', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    const { id } = req.params;
    const rawStatus = (req.body || {}).status as string;
    if (!['pending', 'approved', 'rejected'].includes(rawStatus)) {
      res.status(400).json({ error: 'ভুল স্ট্যাটাস।' }); return;
    }
    const status = rawStatus as AgentApplication['status'];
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
      if (!String(body.password || '') || String(body.password).length < 8)
        return 'পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।';
    } else if (body.password !== undefined && String(body.password) && String(body.password).length < 8) {
      return 'পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।';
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
    const smsStatus = getSmsGatewayStatus();
    const smsConfigured = smsStatus.configured;
    let smtpVerified: boolean | undefined;
    let verifyError: string | undefined;
    if (req.query.verify === '1' && emailStatus.provider === 'gmail_smtp' && requireAdmin(req, res)) {
      const gmailPass = (process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');
      const gmailUser = (process.env.GMAIL_USER || ADMIN_EMAIL).trim();
      try {
        const transporter = nodemailer.createTransport({
          host: 'smtp.gmail.com',
          port: 465,
          secure: true,
          auth: { user: gmailUser, pass: gmailPass },
          connectionTimeout: 8000,
          greetingTimeout: 8000,
          socketTimeout: 15000
        });
        await transporter.verify();
        smtpVerified = true;
      } catch (err) {
        smtpVerified = false;
        verifyError = categorizeEmailError(err);
      }
    }
    const session = getAuthSession(req);
    const dbUser = session ? store.users.find((u) => u.id === session.sub) : undefined;
    const isAdmin = Boolean(session && session.role === 'admin' &&
      session.email.toLowerCase() === ADMIN_EMAIL && dbUser && dbUser.role === 'admin' &&
      dbUser.identifier.toLowerCase() === ADMIN_EMAIL && !dbUser.isDisabled &&
      (session.pv || 0) === (dbUser.passwordVersion || 0));
    if (!isAdmin) {
      res.json({ ok: true });
      return;
    }
    res.json({
      ok: true,
      emailConfigured: emailStatus.configured,
      provider: emailStatus.provider,
      smsConfigured,
      smsProvider: smsStatus.provider,
      lastSmsSend,
      ...(typeof smtpVerified === 'boolean' ? { smtpVerified } : {}),
      ...(verifyError ? { verifyError } : {}),
      lastSend: lastOtpEmailSend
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

    const smsConfigured = getSmsGatewayStatus().configured;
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

    if (rateLimited(`otp:${clientIp(req)}`, 10, 60 * 60_000) ||
        rateLimited(`otp-target:${key}`, 5, 60 * 60_000)) { tooMany(res); return; }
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
      codeHash: crypto.createHmac('sha256', SESSION_SECRET).update(`${key}:${code}`).digest('hex'),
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
        codeDeliveryFailed: true,
        error: dispatch.error
      });
      return;
    }

    if (dispatch.deliveryChannel === 'failed') {
      otpRecords.delete(key);
      res.status(502).json({
        codeDeliveryFailed: true,
        error: dispatch.error || 'code পাঠাতে সমস্যা হচ্ছে, একটু পরে আবার চেষ্টা করুন'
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
      deliveredTo: undefined,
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
    if (record.attempts >= 5) {
      otpRecords.delete(key);
      res.status(429).json({ error: 'Too many invalid attempts. Please request a new code.' });
      return;
    }

    if (!timingSafeStrEqual(crypto.createHmac('sha256', SESSION_SECRET).update(`${key}:${code.trim()}`).digest('hex'), record.codeHash)) {
      res.status(400).json({ error: 'Invalid verification code. Please check and try again.' });
      return;
    }

    const token = crypto.randomBytes(24).toString('hex');
    record.verified = true;
    record.verificationToken = token;

    res.json({ ok: true, verificationToken: token });
  });


  // --- FORGOT PASSWORD (Gmail OTP or phone SMS OTP) ---
  interface ResetRecord { userId: string; channel: 'gmail' | 'phone'; codeHash: string; expiresAt: number; attempts: number; createdAt: number }
  const resetRecords = new Map<string, ResetRecord>();

  function findUserForReset(identifier: string, channel: 'gmail' | 'phone'): StoredUser | undefined {
    if (channel === 'gmail') {
      const email = identifier.trim().toLowerCase();
      return store.users.find((u) => u.identifier.toLowerCase() === email || (u.email || '').toLowerCase() === email);
    }
    const phone = normalizePhone(identifier);
    return store.users.find((u) => normalizePhone(u.identifier) === phone || (u.phone ? normalizePhone(u.phone) === phone : false));
  }

  // Public, harmless: tells the UI whether SMS reset is available at all.
  app.get('/api/auth/reset-options', (_req: Request, res: Response) => {
    const sms = getSmsGatewayStatus();
    res.json({ ok: true, emailConfigured: getEmailGatewayStatus().configured, smsConfigured: sms.configured, smsProvider: sms.provider });
  });

  app.post('/api/auth/forgot-password', async (req: Request, res: Response) => {
    const { identifier, channel } = (req.body || {}) as { identifier?: string; channel?: 'gmail' | 'phone' };
    const chosenChannel: 'gmail' | 'phone' = channel === 'phone' ? 'phone' : 'gmail';
    const rawId = cleanStr(identifier, 200);
    if (!rawId) { res.status(400).json({ error: 'Gmail বা মোবাইল নম্বর দিন। / Enter your Gmail or mobile number.' }); return; }
    if (chosenChannel === 'gmail' && !isEmailAddress(rawId)) { res.status(400).json({ error: 'সঠিক Gmail দিন। / Enter a valid Gmail address.' }); return; }
    if (chosenChannel === 'phone' && normalizePhone(rawId).length < 11) { res.status(400).json({ error: 'সঠিক মোবাইল নম্বর দিন। / Enter a valid mobile number.' }); return; }

    // Phone reset without an SMS gateway: the code goes to the Gmail saved
    // on the account (honest wording in UI; free SMS OTP is not possible).
    if (chosenChannel === 'gmail' && !getEmailGatewayStatus().configured) {
      res.status(503).json({ error: 'code পাঠাতে সমস্যা হচ্ছে, একটু পরে আবার চেষ্টা করুন' });
      return;
    }

    const { key } = normalizeIdentifier(rawId, chosenChannel);
    const recordKey = `${chosenChannel}:${key}`;
    if (rateLimited(`forgot:${clientIp(req)}`, 10, 60 * 60_000) ||
        rateLimited(`forgot-target:${recordKey}`, 5, 60 * 60_000)) { tooMany(res); return; }
    const prev = resetRecords.get(recordKey);
    if (prev && Date.now() - prev.createdAt < 60_000) {
      const waitSec = Math.ceil((60_000 - (Date.now() - prev.createdAt)) / 1000);
      res.status(429).json({ error: `আর ${waitSec} সেকেন্ড পরে আবার code চান। / Please wait ${waitSec}s before requesting a new code.` });
      return;
    }

    // Generic reply either way: never reveal whether the account exists.
    const generic = { ok: true, channel: chosenChannel, maskedTarget: maskTarget(rawId, chosenChannel === 'gmail' ? 'email' : 'phone'), expiresInSeconds: 300 };
    const user = findUserForReset(rawId, chosenChannel);
    if (!user || user.isDisabled) { res.json(generic); return; }
    const smsReady = getSmsGatewayStatus().configured;
    const resetEmail = isEmailAddress(user.identifier) ? user.identifier : (user.email || '');
    if (chosenChannel === 'phone' && !smsReady && !isEmailAddress(resetEmail)) {
      res.status(503).json({ smsNotConfigured: true, error: 'SMS এখনো সেট করা হয়নি, আর এই অ্যাকাউন্টে Gmail সেভ নেই — Gmail দিয়ে code নিন। / SMS is not set up and no Gmail is saved on this account — please use Gmail.' });
      return;
    }

    const code = String(crypto.randomInt(100000, 999999));
    resetRecords.set(recordKey, {
      userId: user.id,
      channel: chosenChannel,
      codeHash: crypto.createHmac('sha256', SESSION_SECRET).update(`reset:${recordKey}:${code}`).digest('hex'),
      expiresAt: Date.now() + 5 * 60 * 1000,
      attempts: 0,
      createdAt: Date.now()
    });
    const target = chosenChannel === 'gmail'
      ? (isEmailAddress(user.identifier) ? user.identifier : (user.email || rawId))
      : (normalizePhone(user.identifier).length >= 11 && !isEmailAddress(user.identifier) ? user.identifier : (user.phone || rawId));
    const dispatch = await dispatchExternalOtp(
      chosenChannel, target, code,
      chosenChannel === 'phone' && !smsReady ? resetEmail : undefined,
      'reset'
    );
    if (dispatch.deliveryChannel === 'not_configured' || dispatch.deliveryChannel === 'failed') {
      resetRecords.delete(recordKey);
      res.status(dispatch.deliveryChannel === 'not_configured' ? 503 : 502).json({
        smsNotConfigured: chosenChannel === 'phone' && dispatch.deliveryChannel === 'not_configured',
        codeDeliveryFailed: true,
        error: dispatch.error || 'code পাঠাতে সমস্যা হচ্ছে, একটু পরে আবার চেষ্টা করুন'
      });
      return;
    }
    audit('password_reset_requested', `user:${user.identifier}`, `পাসওয়ার্ড reset code পাঠানো হয়েছে (${chosenChannel === 'gmail' ? 'Gmail' : 'SMS'})`);
    saveStore(store);
    res.json({ ...generic, deliveryChannel: dispatch.deliveryChannel });
  });

  app.post('/api/auth/reset-password', (req: Request, res: Response) => {
    const { identifier, channel, code, newPassword } = (req.body || {}) as { identifier?: string; channel?: 'gmail' | 'phone'; code?: string; newPassword?: string };
    const chosenChannel: 'gmail' | 'phone' = channel === 'phone' ? 'phone' : 'gmail';
    const rawId = cleanStr(identifier, 200);
    const cleanCode = cleanStr(code, 10).replace(/\D/g, '');
    if (!rawId || cleanCode.length !== 6) { res.status(400).json({ error: '৬-ডিজিটের code দিন। / Enter the 6-digit code.' }); return; }
    if (!newPassword || newPassword.length < 8 || newPassword.length > 200) {
      res.status(400).json({ error: 'নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে। / New password must be at least 8 characters.' });
      return;
    }
    const { key } = normalizeIdentifier(rawId, chosenChannel);
    const recordKey = `${chosenChannel}:${key}`;
    if (rateLimited(`reset:${clientIp(req)}:${recordKey}`, 10, 60 * 60_000)) { tooMany(res); return; }
    const record = resetRecords.get(recordKey);
    if (!record) { res.status(404).json({ error: 'code পাওয়া যায়নি। আবার code চান। / No active code. Please request a new code.' }); return; }
    if (Date.now() > record.expiresAt) {
      resetRecords.delete(recordKey);
      res.status(410).json({ error: 'code-এর মেয়াদ শেষ। আবার code চান। / Code expired. Please request a new code.' });
      return;
    }
    record.attempts += 1;
    if (record.attempts >= 5) {
      resetRecords.delete(recordKey);
      res.status(429).json({ error: 'অনেকবার ভুল code দেওয়া হয়েছে। আবার code চান। / Too many wrong codes. Please request a new code.' });
      return;
    }
    const expected = crypto.createHmac('sha256', SESSION_SECRET).update(`reset:${recordKey}:${cleanCode}`).digest('hex');
    if (!timingSafeStrEqual(expected, record.codeHash)) {
      res.status(400).json({ error: 'code মেলেনি। আবার দেখে দিন। / Wrong code. Please check and try again.' });
      return;
    }
    const idx = store.users.findIndex((u) => u.id === record.userId);
    if (idx === -1 || store.users[idx].isDisabled) { resetRecords.delete(recordKey); res.status(404).json({ error: 'একাউন্ট পাওয়া যায়নি। / Account not found.' }); return; }
    // New password + invalidate every old session (passwordVersion bump).
    store.users[idx] = { ...store.users[idx], passwordHash: hashPassword(newPassword.trim()), passwordVersion: (store.users[idx].passwordVersion || 0) + 1 };
    resetRecords.delete(recordKey);
    audit('password_reset_done', `user:${store.users[idx].identifier}`, `পাসওয়ার্ড reset হয়েছে (${chosenChannel === 'gmail' ? 'Gmail' : 'SMS'} code দিয়ে); পুরনো login বন্ধ`);
    saveStore(store);
    res.json({ ok: true });
  });

  app.post('/api/auth/register', (req: Request, res: Response) => {
    const { name, identifier, password, channel, verificationToken, referralCode, email, phone } = req.body as {
      name?: string;
      identifier?: string;
      password?: string;
      channel?: 'gmail' | 'phone';
      verificationToken?: string;
      referralCode?: string;
      email?: string;
      phone?: string;
    };

    if (!name || !name.trim() || !identifier || !password || password.length < 8) {
      res.status(400).json({ error: 'Valid name, contact, and 8+ character password are required' });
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
    // Phone accounts keep the Gmail the code went to (for password reset);
    // Gmail accounts may keep their mobile number (phone login later).
    const extraEmail = type === 'phone' && email && isEmailAddress(email) ? email.trim().toLowerCase() : undefined;
    const extraPhone = type === 'email' && phone && isValidBdPhone(phone) ? normalizePhone(phone) : undefined;
    if (extraEmail && store.users.some((u) => u.identifier.toLowerCase() === extraEmail || (u.email || '').toLowerCase() === extraEmail)) {
      res.status(409).json({ error: 'This Gmail already has an account. Please sign in.' });
      return;
    }
    if (extraPhone && store.users.some((u) => normalizePhone(u.identifier) === extraPhone || (u.phone ? normalizePhone(u.phone) === extraPhone : false))) {
      res.status(409).json({ error: 'This mobile number already has an account. Please sign in.' });
      return;
    }

    const isAdmin = cleanIdentifier.toLowerCase() === ADMIN_EMAIL;
    const newUser: StoredUser = {
      id: `user-${Date.now()}`,
      name: cleanStr(name, 100),
      identifier: cleanIdentifier,
      type,
      role: isAdmin ? 'admin' : 'customer',
      verified: true,
      createdAt: new Date().toISOString(),
      passwordHash: hashPassword(password.trim()),
      ...(extraEmail ? { email: extraEmail } : {}),
      ...(extraPhone ? { phone: extraPhone } : {})
    };

    ensureReferralCode(newUser);
    store.users.push(newUser);
    let referralResult: ReturnType<typeof applyReferral> | undefined;
    const refCode = cleanStr(referralCode, 30).toUpperCase();
    if (refCode) {
      const inviter = store.users.find((u) => (u.referralCode || '').toUpperCase() === refCode);
const guestRef=(store.guestReferrals||{})[refCode];
      if(inviter) referralResult=applyReferral(inviter,newUser,'signup');
      else if(guestRef&&!newUser.referredByUserId){newUser.referredByUserId='guest:'+guestRef.identityKey;newUser.referralJoinedAt=new Date().toISOString();guestRef.joined=(guestRef.joined||0)+1;const couponsOn=Boolean(store.promotionSettings?.couponsEnabled)&&store.referralSettings.enabled;const st=store.referralSettings;const inviteeCoupon=couponsOn?issueCoupon(newUser,st.rewardAmount,st.minOrder,st.expiryDays,'referral_invitee'):undefined;if(couponsOn)issueCoupon({id:'guest:'+guestRef.identityKey},st.rewardAmount,st.minOrder,st.expiryDays,'referral_inviter','REF-',{deviceHash:guestRef.deviceHash});audit('referral_joined',`user:${newUser.identifier}`,`Guest invite ${refCode} → ${newUser.name}${couponsOn?', দুজনেই কুপন':', কুপন বন্ধ'}`);referralResult={ok:true,inviteeCoupon};}
      else referralResult={ ok: false, error: 'রেফারেল কোডটি সঠিক নয়। / Referral code not found.' };
    }
    saveStore(store);
    otpRecords.delete(key);

    const token = signAuthToken(newUser);
    setSessionCookie(req, res, token, newUser.role);
    res.status(201).json({ ok: true, user: toPublicUser(newUser), token, referral: referralResult ? { ok: referralResult.ok, error: referralResult.error, coupon: referralResult.inviteeCoupon?.code } : undefined });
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
    if (rateLimited(`adminsetup:${clientIp(req)}`, 5, 60 * 60_000)) { tooMany(res); return; }
    const { email, password, setupToken } = req.body as { email?: string; password?: string; setupToken?: string };
    const expectedSetupToken = (process.env.ADMIN_SETUP_TOKEN || '').trim();
    if (!expectedSetupToken || !setupToken || !timingSafeStrEqual(setupToken.trim(), expectedSetupToken)) {
      res.status(403).json({ error: 'এডমিন সেটআপের জন্য সার্ভারে ADMIN_SETUP_TOKEN সেট করে সেই টোকেন দিতে হবে।' });
      return;
    }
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

    if (cleanPass.length < 8) {
      res.status(400).json({ error: 'পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।' });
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
    setSessionCookie(req, res, token, updatedAdmin.role);
    res.status(201).json({ ok: true, user: toPublicUser(updatedAdmin), token });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const { identifier, password, totpCode: loginTotp } = (req.body || {}) as { identifier?: string; password?: string; totpCode?: string };
    if (!identifier || !password || identifier.length > 200 || password.length > 200) {
      res.status(400).json({ error: 'Identifier and password are required' });
      return;
    }
    const loginKey = `login:${clientIp(req)}:${identifier.trim().toLowerCase()}`;
    if (rateLimited(loginKey, 10, 15 * 60_000)) { tooMany(res); return; }

    const cleanId = identifier.trim().toLowerCase();
    const cleanPass = password.trim();
    const isEmail = isEmailAddress(cleanId);
    const normalizedPhone = !isEmail ? normalizePhone(cleanId) : '';

    const found = store.users.find((u) => {
      if (isEmail) {
        return u.identifier.toLowerCase() === cleanId || (u.email || '').toLowerCase() === cleanId;
      }
      const candidates = [u.identifier, u.phone || ''].filter((v) => v && !isEmailAddress(v));
      return candidates.some((v) => {
        const storedPhone = normalizePhone(v);
        return storedPhone === normalizedPhone || storedPhone.endsWith(normalizedPhone) || normalizedPhone.endsWith(storedPhone);
      });
    });

    if (!found) {
      verifyPassword(cleanPass, hashPassword('dummy-password-for-timing'));
      res.status(401).json({ error: 'ইমেইল/নম্বর বা পাসওয়ার্ড ভুল হয়েছে।' });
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
      const envMatches = hasEnvPass && timingSafeStrEqual(cleanPass, ADMIN_PASS_ENV);
      const hashMatches = hasStoredHash && verifyPassword(cleanPass, found.passwordHash);
      if (!envMatches && !hashMatches) {
        recordLoginActivity(req, found, false); saveStore(store);
        res.status(401).json({ error: 'ইমেইল/নম্বর বা পাসওয়ার্ড ভুল হয়েছে।' });
        return;
      }
    } else if (!verifyPassword(cleanPass, found.passwordHash)) {
      recordLoginActivity(req, found, false); saveStore(store);
      res.status(401).json({ error: 'ইমেইল/নম্বর বা পাসওয়ার্ড ভুল হয়েছে।' });
      return;
    }
    if (found.totpEnabled) {
      const code = cleanStr(loginTotp, 20).replace(/[\s-]/g, '');
      if (!code) {
        res.status(401).json({ error: 'Authenticator app-এর 6-digit code দিন। / Enter the 6-digit code from your authenticator app.', needs2fa: true });
        return;
      }
      const recoveryIdx = (found.recoveryCodeHashes || []).findIndex((h) => timingSafeStrEqual(h, hashSecret(code.toUpperCase())));
      if (verifyTotp(found.totpSecret, code)) {
        // ok
      } else if (recoveryIdx >= 0) {
        found.recoveryCodeHashes = (found.recoveryCodeHashes || []).filter((_, i) => i !== recoveryIdx);
      } else {
        recordLoginActivity(req, found, false); saveStore(store);
        res.status(401).json({ error: '2FA code ভুল হয়েছে। / Wrong 2FA code.', needs2fa: true });
        return;
      }
    }
    rateBuckets.delete(loginKey);

    if (found.isDisabled) {
      res.status(403).json({ error: 'আপনার একাউন্ট বন্ধ করা হয়েছে। এডমিনের সাথে যোগাযোগ করুন।' });
      return;
    }

    recordLoginActivity(req, found, true); saveStore(store);
    const token = signAuthToken(found);
    setSessionCookie(req, res, token, found.role);
    res.json({ ok: true, user: toPublicUser(found), token });
  });

  app.delete('/api/auth/account', (req: Request, res: Response) => {
    if (rateLimited(`delacct:${clientIp(req)}`, 5, 60 * 60_000)) { tooMany(res); return; }
    const { identifier, password } = (req.body || {}) as { identifier?: string; password?: string };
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
    const sessionUser = sessionDbUser(req);
    if (!sessionUser) {
      res.status(401).json({ error: 'প্রোফাইল বদলাতে আগে লগইন করুন।' });
      return;
    }
    const { id, updates } = (req.body || {}) as { id?: string; updates?: Partial<User> };
    if (!updates || typeof updates !== 'object') {
      res.status(400).json({ error: 'Missing profile updates' });
      return;
    }
    const targetId = id || sessionUser.id;
    const admin = isAdminUser(sessionUser);
    if (!admin && targetId !== sessionUser.id) {
      res.status(403).json({ error: 'শুধু নিজের প্রোফাইল বদলানো যাবে।' });
      return;
    }
    const idx = store.users.findIndex((u) => u.id === targetId);
    if (idx === -1) { res.status(404).json({ error: 'একাউন্ট পাওয়া যায়নি।' }); return; }
    const cur = store.users[idx];
    const next: StoredUser = { ...cur };
    if (updates.name !== undefined) next.name = cleanStr(updates.name, 100) || cur.name;
    if (updates.address !== undefined) next.address = cleanStr(updates.address, 300) || undefined;
    if (updates.district !== undefined) next.district = cleanStr(updates.district, 80) || undefined;
    if (updates.alternatePhone !== undefined) {
      next.alternatePhone = isValidBdPhone(updates.alternatePhone || '')
        ? normalizePhone(updates.alternatePhone || '') : undefined;
    }
    if (updates.avatar !== undefined) {
      next.avatar = isSafeImageUrl(updates.avatar) ? updates.avatar.trim() : undefined;
    }
    if (updates.shopName !== undefined && (admin || cur.role === 'agent')) {
      next.shopName = cleanStr(updates.shopName, 120) || undefined;
    }
    if (admin) {
      if (updates.bkashNumber !== undefined) {
        next.bkashNumber = isValidBdPhone(updates.bkashNumber || '') ? normalizePhone(updates.bkashNumber || '') : undefined;
      }
      if (updates.nagadNumber !== undefined) {
        next.nagadNumber = isValidBdPhone(updates.nagadNumber || '') ? normalizePhone(updates.nagadNumber || '') : undefined;
      }
      if (updates.commissionPercent !== undefined) next.commissionPercent = clampPercent(updates.commissionPercent);
      if (updates.permissions !== undefined) next.permissions = sanitizePermissions(updates.permissions);
      if (updates.isDisabled !== undefined && cur.identifier.toLowerCase() !== ADMIN_EMAIL) {
        next.isDisabled = updates.isDisabled === true;
      }
    }
    // identifier, role, passwordHash, type, id, createdAt are never client-editable here.
    store.users[idx] = next;
    saveStore(store);
    res.json({ ok: true, user: toPublicUser(next) });
  });

  app.post('/api/auth/change-password', (req: Request, res: Response) => {
    const sessionUser = sessionDbUser(req);
    if (!sessionUser) { res.status(401).json({ error: 'আগে লগইন করুন।' }); return; }
    if (rateLimited(`chpw:${clientIp(req)}:${sessionUser.id}`, 5, 60 * 60_000)) { tooMany(res); return; }
    const { currentPassword, newPassword } = (req.body || {}) as { currentPassword?: string; newPassword?: string };
    if (!currentPassword || !newPassword || newPassword.length < 8 || newPassword.length > 200) {
      res.status(400).json({ error: 'নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।' }); return;
    }
    const idx = store.users.findIndex((u) => u.id === sessionUser.id);
    const cur = store.users[idx];
    const envOk = cur.identifier.toLowerCase() === ADMIN_EMAIL && ADMIN_PASS_ENV &&
      timingSafeStrEqual(currentPassword.trim(), ADMIN_PASS_ENV);
    if (!envOk && !verifyPassword(currentPassword.trim(), cur.passwordHash)) {
      res.status(401).json({ error: 'বর্তমান পাসওয়ার্ড ভুল হয়েছে।' }); return;
    }
    if (cur.identifier.toLowerCase() === ADMIN_EMAIL && ADMIN_PASS_ENV) {
      res.status(409).json({ error: 'এডমিন পাসওয়ার্ড Render-এর ADMIN_DEFAULT_PASS থেকে বদলাতে হবে।' }); return;
    }
    store.users[idx] = { ...cur, passwordHash: hashPassword(newPassword.trim()), passwordVersion: (cur.passwordVersion || 0) + 1 };
    saveStore(store);
    const token = signAuthToken(store.users[idx]);
    setSessionCookie(req, res, token, store.users[idx].role);
    res.json({ ok: true, token });
  });


  // --- Account security / privacy / safety center ---
  function ownPasswordOk(user: StoredUser, password: string): boolean {
    if (user.identifier.toLowerCase() === ADMIN_EMAIL && ADMIN_PASS_ENV && timingSafeStrEqual(password.trim(), ADMIN_PASS_ENV)) return true;
    return verifyPassword(password.trim(), user.passwordHash);
  }

  app.get('/api/account/security', (req: Request, res: Response) => {
    const u = sessionDbUser(req);
    if (!u) { res.status(401).json({ error: 'আগে লগইন করুন।' }); return; }
    res.json({ ok: true, email: u.email || (u.type === 'email' ? u.identifier : ''), phone: u.phone || (u.type === 'phone' ? u.identifier : ''),
      totpEnabled: Boolean(u.totpEnabled), personalisedRecommendations: u.personalisedRecommendations !== false,
      loginActivity: (store.loginActivity || []).filter((a) => a.userId === u.id).slice(0, 20) });
  });

  app.post('/api/account/contact', (req: Request, res: Response) => {
    const u = sessionDbUser(req);
    if (!u) { res.status(401).json({ error: 'আগে লগইন করুন।' }); return; }
    if (rateLimited(`contact:${clientIp(req)}:${u.id}`, 10, 60 * 60_000)) { tooMany(res); return; }
    const { field, value, currentPassword } = (req.body || {}) as { field?: string; value?: string; currentPassword?: string };
    if (!currentPassword || !ownPasswordOk(u, currentPassword)) { res.status(401).json({ error: 'বর্তমান পাসওয়ার্ড ভুল হয়েছে।' }); return; }
    const idx = store.users.findIndex((x) => x.id === u.id);
    if (field === 'email') {
      const email = cleanStr(value, 200).toLowerCase();
      if (!isEmailAddress(email)) { res.status(400).json({ error: 'সঠিক ইমেইল দিন। / Enter a valid email.' }); return; }
      if (store.users.some((x) => x.id !== u.id && (x.identifier.toLowerCase() === email || (x.email || '').toLowerCase() === email))) {
        res.status(409).json({ error: 'এই ইমেইল অন্য অ্যাকাউন্টে আছে।' }); return;
      }
      store.users[idx] = { ...store.users[idx], email };
    } else if (field === 'phone') {
      if (!isValidBdPhone(value || '')) { res.status(400).json({ error: 'সঠিক বাংলাদেশি মোবাইল নম্বর দিন (01XXXXXXXXX)।' }); return; }
      const phone = normalizePhone(value || '');
      if (store.users.some((x) => x.id !== u.id && (normalizePhone(x.identifier) === phone || normalizePhone(x.phone || '') === phone))) {
        res.status(409).json({ error: 'এই নম্বর অন্য অ্যাকাউন্টে আছে।' }); return;
      }
      store.users[idx] = { ...store.users[idx], phone };
    } else { res.status(400).json({ error: 'Invalid field' }); return; }
    audit('account_contact_changed', `${u.role}:${u.identifier}`, `Changed ${field}`);
    saveStore(store);
    res.json({ ok: true, user: toPublicUser(store.users[idx]) });
  });

  app.post('/api/account/2fa/setup', (req: Request, res: Response) => {
    const u = sessionDbUser(req);
    if (!u) { res.status(401).json({ error: 'আগে লগইন করুন।' }); return; }
    const { currentPassword } = (req.body || {}) as { currentPassword?: string };
    if (!currentPassword || !ownPasswordOk(u, currentPassword)) { res.status(401).json({ error: 'বর্তমান পাসওয়ার্ড ভুল হয়েছে।' }); return; }
    if (u.totpEnabled) { res.status(409).json({ error: '2FA ইতিমধ্যে চালু আছে।' }); return; }
    const secret = base32Encode(crypto.randomBytes(20));
    const idx = store.users.findIndex((x) => x.id === u.id);
    store.users[idx] = { ...store.users[idx], totpPendingSecret: secret };
    saveStore(store);
    const label = encodeURIComponent(`Market places:${u.identifier}`);
    res.json({ ok: true, secret, otpauthUrl: `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent('Market places')}&digits=6&period=30` });
  });

  app.post('/api/account/2fa/enable', (req: Request, res: Response) => {
    const u = sessionDbUser(req);
    if (!u) { res.status(401).json({ error: 'আগে লগইন করুন।' }); return; }
    if (rateLimited(`2fa:${clientIp(req)}:${u.id}`, 10, 15 * 60_000)) { tooMany(res); return; }
    const { code } = (req.body || {}) as { code?: string };
    if (!u.totpPendingSecret || !verifyTotp(u.totpPendingSecret, cleanStr(code, 10))) {
      res.status(400).json({ error: 'Code ভুল হয়েছে। Authenticator app-এর 6-digit code আবার দিন।' }); return;
    }
    const recoveryCodes = Array.from({ length: 8 }, () => crypto.randomBytes(5).toString('hex').toUpperCase());
    const idx = store.users.findIndex((x) => x.id === u.id);
    store.users[idx] = { ...store.users[idx], totpSecret: u.totpPendingSecret, totpPendingSecret: undefined, totpEnabled: true,
      recoveryCodeHashes: recoveryCodes.map((c) => hashSecret(c)) };
    audit('2fa_enabled', `${u.role}:${u.identifier}`, 'Two-factor authentication enabled');
    saveStore(store);
    res.json({ ok: true, recoveryCodes });
  });

  app.post('/api/account/2fa/disable', (req: Request, res: Response) => {
    const u = sessionDbUser(req);
    if (!u) { res.status(401).json({ error: 'আগে লগইন করুন।' }); return; }
    const { currentPassword, code } = (req.body || {}) as { currentPassword?: string; code?: string };
    if (!currentPassword || !ownPasswordOk(u, currentPassword)) { res.status(401).json({ error: 'বর্তমান পাসওয়ার্ড ভুল হয়েছে।' }); return; }
    const c = cleanStr(code, 20).replace(/[\s-]/g, '');
    const recoveryOk = (u.recoveryCodeHashes || []).some((h) => timingSafeStrEqual(h, hashSecret(c.toUpperCase())));
    if (!verifyTotp(u.totpSecret, c) && !recoveryOk) { res.status(400).json({ error: '2FA code ভুল হয়েছে।' }); return; }
    const idx = store.users.findIndex((x) => x.id === u.id);
    store.users[idx] = { ...store.users[idx], totpSecret: undefined, totpPendingSecret: undefined, totpEnabled: false, recoveryCodeHashes: [] };
    audit('2fa_disabled', `${u.role}:${u.identifier}`, 'Two-factor authentication disabled');
    saveStore(store);
    res.json({ ok: true });
  });

  app.post('/api/account/privacy-preference', (req: Request, res: Response) => {
    const u = sessionDbUser(req);
    if (!u) { res.status(401).json({ error: 'আগে লগইন করুন।' }); return; }
    const idx = store.users.findIndex((x) => x.id === u.id);
    store.users[idx] = { ...store.users[idx], personalisedRecommendations: (req.body || {}).personalisedRecommendations === true };
    saveStore(store);
    res.json({ ok: true, personalisedRecommendations: store.users[idx].personalisedRecommendations });
  });

  app.post('/api/privacy-requests', (req: Request, res: Response) => {
    const u = sessionDbUser(req);
    if (!u) { res.status(401).json({ error: 'আগে লগইন করুন।', code: 'login_required' }); return; }
    if (rateLimited(`privreq:${clientIp(req)}:${u.id}`, 5, 60 * 60_000)) { tooMany(res); return; }
    const type = cleanStr((req.body || {}).type, 40);
    const details = cleanStr((req.body || {}).details, 1000);
    if (!['access', 'deletion', 'correction', 'other'].includes(type)) { res.status(400).json({ error: 'Invalid request type' }); return; }
    const entry = { id: `PRIV-${Date.now()}`, type, details, userId: u.id, customerName: u.name, createdAt: new Date().toISOString() };
    store.privacyRequests = [entry, ...(store.privacyRequests || [])].slice(0, 1000);
    audit('privacy_request', `customer:${u.identifier}`, `Privacy request (${type})${details ? `: ${details}` : ''}`);
    saveStore(store);
    res.status(201).json({ ok: true, request: entry });
  });

  app.post('/api/safety-reports', (req: Request, res: Response) => {
    if (rateLimited(`safetyrep:${clientIp(req)}`, 10, 60 * 60_000)) { tooMany(res); return; }
    const u = sessionDbUser(req);
    const type = cleanStr((req.body || {}).type, 40);
    const details = cleanStr((req.body || {}).details, 1500);
    const contact = cleanStr((req.body || {}).contact, 120) || undefined;
    if (!['suspicious_message', 'fake_site', 'fake_promo'].includes(type)) { res.status(400).json({ error: 'Invalid report type' }); return; }
    if (details.length < 5) { res.status(400).json({ error: 'বিস্তারিত লিখুন। / Please write some details.' }); return; }
    const entry = { id: `SAFE-${Date.now()}`, type, details, contact, userId: u?.id, customerName: u?.name, createdAt: new Date().toISOString() };
    store.safetyReports = [entry, ...(store.safetyReports || [])].slice(0, 1000);
    audit('safety_report', u ? `customer:${u.identifier}` : 'guest', `Safety report (${type}): ${details.slice(0, 200)}`);
    saveStore(store);
    res.status(201).json({ ok: true, report: { id: entry.id, type: entry.type, createdAt: entry.createdAt } });
  });

  app.get('/api/safety-reports', (req: Request, res: Response) => {
    const u = sessionDbUser(req);
    if (!u) { res.status(401).json({ error: 'আগে লগইন করুন।' }); return; }
    const reports = isAdminUser(u) ? (store.safetyReports || []) : (store.safetyReports || []).filter((r) => r.userId === u.id);
    const privacyRequests = isAdminUser(u) ? (store.privacyRequests || []) : [];
    res.json({ ok: true, reports, privacyRequests });
  });

  app.post('/api/article-feedback', (req: Request, res: Response) => {
    if (rateLimited(`artfb:${clientIp(req)}`, 60, 60 * 60_000)) { tooMany(res); return; }
    const articleId = cleanStr((req.body || {}).articleId, 60).replace(/[^a-z0-9-]/gi, '');
    const helpful = (req.body || {}).helpful === true;
    if (!articleId) { res.status(400).json({ error: 'Missing article' }); return; }
    store.articleFeedback = store.articleFeedback || {};
    const cur = store.articleFeedback[articleId] || { yes: 0, no: 0 };
    if (helpful) cur.yes += 1; else cur.no += 1;
    store.articleFeedback[articleId] = cur;
    saveStore(store);
    res.json({ ok: true, feedback: cur });
  });

  // --- CREDIT BALANCE / WALLET API ---
  app.get('/api/wallet', (req: Request, res: Response) => {
    const walletKey = typeof req.query.walletKey === 'string' ? req.query.walletKey : '';
    if (!walletKey || !walletAccessOk(req, walletKey)) {
      res.status(403).json({ error: 'এই ওয়ালেট দেখার অনুমতি নেই।' }); return;
    }
    const wallet = getOrCreateWallet(store, walletKey);
    res.json({ ok: true, wallet });
  });

  app.post('/api/wallet/claim', (req: Request, res: Response) => {
    // Free bonus credits are not offered; wallet credit only comes from approved refunds/admin.
    res.status(410).json({ error: 'ফ্রি বোনাস ক্রেডিট দেওয়া হয় না। কুপন সিস্টেমও এখন বন্ধ আছে।' });
    return;
  });

  app.post('/api/wallet/adjust', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    const { walletKey, amount, reason } = req.body as {
      walletKey?: string;
      amount?: number;
      reason?: string;
    };
    const numericAmount = Math.max(-100000, Math.min(100000, Number(amount || 0)));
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
    const walletUser = store.users.find((u) => u.identifier.trim().toLowerCase() === normalizeWalletKey(walletKey));
    if (walletUser) notifyUser(walletUser.id, 'credit', numericAmount >= 0 ? 'ক্রেডিট যোগ হয়েছে' : 'ক্রেডিট কাটা হয়েছে', numericAmount >= 0 ? 'Credit added' : 'Credit deducted',
      `আপনার ক্রেডিট ব্যালেন্সে ${Math.abs(numericAmount)}৳ ${numericAmount >= 0 ? 'যোগ' : 'কাটা'} হয়েছে। এখন ব্যালেন্স ${wallet.balance}৳।`,
      `${Math.abs(numericAmount)}৳ was ${numericAmount >= 0 ? 'added to' : 'deducted from'} your credit balance. Balance now ${wallet.balance}৳.`);
    saveStore(store);
    broadcastSSE('wallet:updated', wallet);
    res.json({ ok: true, wallet });
  });

  // --- GUARANTEED REFUND CLAIMS API ---
  app.get('/api/refunds', (req: Request, res: Response) => {
    res.json({ ok: true, refunds: visibleRefunds(req) });
  });

  app.post('/api/refunds', (req: Request, res: Response) => {
    const refundUser = sessionDbUser(req);
    if (!refundUser || refundUser.isDisabled) {
      res.status(401).json({
        error: 'রিফান্ডের আবেদন করতে আগে লগইন বা সাইন আপ করুন। / Please log in or sign up to request a refund.',
        code: 'login_required'
      });
      return;
    }
    if (rateLimited(`refund:${clientIp(req)}`, 10, 60 * 60_000)) { tooMany(res); return; }
    const incoming = (req.body || {}) as Partial<RefundClaim>;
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
    const ownsOrder = isAdminUser(refundUser) || refundOrder.customerId === refundUser.id ||
      [refundUser.identifier, refundUser.phone || ''].some((v) => v && normalizePhone(v).slice(-10) === normalizePhone(refundOrder.customerPhone).slice(-10));
    if (!ownsOrder) {
      res.status(403).json({ error: 'এই অর্ডারটি আপনার অ্যাকাউন্টের নয়। / This order does not belong to your account.' });
      return;
    }
    if (!isValidBdPhone(incoming.customerPhone) ||
        normalizePhone(incoming.customerPhone).slice(-10) !== normalizePhone(refundOrder.customerPhone).slice(-10)) {
      res.status(403).json({ error: 'অর্ডারের মোবাইল নম্বরটি মিলছে না। অর্ডারে দেওয়া নম্বরটি দিন।' });
      return;
    }
    if (store.refunds.some((r) => r.orderId.toLowerCase() === refundOrder.id.toLowerCase() &&
        (r.status === 'pending' || r.status === 'approved'))) {
      res.status(409).json({ error: 'এই অর্ডারের জন্য আগেই রিফান্ড আবেদন করা হয়েছে।' });
      return;
    }
    // Refund rule: customer receives product price minus 30% (70%)
    const refundProductPrice = Math.max(0, Math.round(refundOrder.productPrice || refundOrder.totalAmount || 0));
    const refundDeduction = Math.round(refundProductPrice * 0.3);
    const refundPayable = refundProductPrice - refundDeduction;

    const claim: RefundClaim = {
      id: `RFD-${Date.now().toString().slice(-6)}`,
      orderId: incoming.orderId.trim(),
      customerName: refundOrder.customerName,
      customerPhone: normalizePhone(incoming.customerPhone),
      walletKey: normalizeWalletKey(refundOrder.customerPhone),
      issueType: ['damaged', 'wrong_item', 'not_delivered', 'quality_issue', 'other'].includes(incoming.issueType || '')
        ? incoming.issueType! : 'other',
      description: cleanStr(incoming.description, 1000),
      requestedAmount: refundPayable,
      productPrice: refundProductPrice,
      deductionAmount: refundDeduction,
      refundAmount: refundPayable,
      status: 'pending',
      createdAt: new Date().toISOString()
    };

    store.refunds = [claim, ...store.refunds];
    { const ru=store.users.find(x=>x.id===refundOrder.customerId)||store.users.find(x=>normalizePhone(x.identifier)===normalizePhone(claim.customerPhone)); if(ru) createSupportTicket(ru,'refund',claim.description,refundOrder); }
    audit('refund_requested', `customer:${claim.customerPhone}`,
      `রিফান্ড আবেদন ${claim.id} অর্ডার ${claim.orderId} — ${claim.description} — ফেরত ${claim.refundAmount}৳`,
      claim.orderId, claim.customerPhone);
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

    if (status && !['pending', 'approved', 'rejected', 'resolved'].includes(status)) {
      res.status(400).json({ error: 'ভুল স্ট্যাটাস।' }); return;
    }
    let updatedClaim: RefundClaim | null = null;
    let previousStatus: RefundClaim['status'] | null = null;
    store.refunds = store.refunds.map((c) => {
      if (c.id !== id) return c;
      previousStatus = c.status;
      const cap = Math.max(0, c.refundAmount ?? c.requestedAmount ?? 0);
      updatedClaim = {
        ...c,
        status: status || c.status,
        adminNote: adminNote !== undefined ? cleanStr(adminNote, 500) : c.adminNote,
        refundCreditAmount: refundCreditAmount !== undefined
          ? Math.max(0, Math.min(cap, Math.round(Number(refundCreditAmount) || 0)))
          : c.refundCreditAmount,
        decidedAt: status && status !== c.status ? new Date().toISOString() : c.decidedAt
      };
      return updatedClaim;
    });

    if (!updatedClaim) {
      res.status(404).json({ error: 'Refund claim not found.' });
      return;
    }

    // If approved with credit refund amount, immediately credit customer wallet
    const claimRef = updatedClaim as RefundClaim;
    const creditNow = claimRef.refundCreditAmount || 0;
    if (claimRef.status === 'approved' && previousStatus !== 'approved' && previousStatus !== 'resolved' && creditNow > 0) {
      const wallet = getOrCreateWallet(store, claimRef.walletKey);
      wallet.balance += creditNow;
      wallet.transactions.unshift({
        id: `TXN-${Date.now()}`,
        type: 'credit',
        amount: creditNow,
        reason: `Guaranteed Refund Payout (#${claimRef.orderId})`,
        orderId: claimRef.orderId,
        createdAt: new Date().toISOString()
      });
      wallet.updatedAt = new Date().toISOString();
      const refundUser = store.users.find((u) => u.identifier.trim().toLowerCase() === normalizeWalletKey(claimRef.walletKey)) || store.users.find((u) => normalizePhone(u.identifier) === normalizePhone(claimRef.customerPhone || ''));
      if (refundUser) notifyUser(refundUser.id, 'credit', 'রিফান্ড ক্রেডিট পেয়েছেন', 'Refund credit received',
        `অর্ডার #${claimRef.orderId}-এর রিফান্ড ${creditNow}৳ আপনার ক্রেডিট ব্যালেন্সে যোগ হয়েছে।`,
        `Refund of ${creditNow}৳ for order #${claimRef.orderId} was added to your credit balance.`, claimRef.orderId);
      broadcastSSE('wallet:updated', wallet);
    }

    audit('refund_decision', 'admin',
      `রিফান্ড ${claimRef.id} অর্ডার ${claimRef.orderId}: ${previousStatus} → ${claimRef.status}` +
      (creditNow > 0 ? ` — ওয়ালেটে ${creditNow}৳` : '') + (claimRef.adminNote ? ` — ${claimRef.adminNote}` : ''),
      claimRef.orderId, claimRef.customerPhone);
    saveStore(store);
    broadcastSSE('refund:updated', updatedClaim);
    res.json({ ok: true, claim: updatedClaim });
  });

  // --- ADMIN CUSTOMER HISTORY + CSV EXPORT (admin only) ---
  const csvCell = (v: unknown) => {
    let str = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`; // CSV formula-injection guard
    return `"${str.replace(/"/g, '""')}"`;
  };
  const dhakaTime = (iso?: string) => iso
    ? new Date(iso).toLocaleString('bn-BD', { timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true })
    : '';
  const ordersCsv = (list: Order[]): string => {
    const headers = ['অর্ডার নম্বর','অর্ডারের তারিখ ও সময় (ঢাকা)','কনফার্মের সময় (ঢাকা)','ডেলিভারি পাওয়ার সময় (ঢাকা)','বাতিলের সময় (ঢাকা)','কাস্টমারের নাম','মোবাইল নম্বর','সম্পূর্ণ ঠিকানা','জেলা','লোকেশন (GPS)','Google Maps লিংক','পণ্য (নাম x পরিমাণ, দাম)','মোট পরিমাণ','পণ্যের দাম (৳)','ডেলিভারি চার্জ (৳)','কুপন ছাড় (৳)','ক্রেডিট ব্যবহার (৳)','মোট টাকা (৳)','পেমেন্ট পদ্ধতি','কোন নম্বরে টাকা পাঠানো হয়েছে','যে নম্বর থেকে পাঠিয়েছেন','Transaction ID','টাকার ভাগ (এডমিন/এজেন্ট)','পণ্যের মালিক/এজেন্ট','অবস্থা','বাতিলের কারণ','নোট','রিফান্ড হিস্ট্রি'];
    const rows = list.map((o) => {
      const paidTo = o.paymentMethod === 'cod' ? 'ক্যাশ অন ডেলিভারি (ডেলিভারির সময় নগদ)' :
        (o.paymentSplits || []).map((sp) => {
          const shopNum = o.paymentMethod === 'bkash' ? sp.shopBkashNumber : sp.shopNagadNumber;
          const agentNum = o.paymentMethod === 'bkash' ? sp.bkashNumber : sp.nagadNumber;
          const parts: string[] = [];
          if (sp.adminAmount > 0) parts.push(`এডমিন ${sp.adminAmount}৳ → ${shopNum || 'নম্বর দেওয়া হয়নি'}`);
          if (sp.agentAmount > 0) parts.push(`এজেন্ট (${sp.ownerName}) ${sp.agentAmount}৳ → ${agentNum || 'নম্বর দেওয়া হয়নি'}`);
          return parts.join('; ');
        }).join(' | ');
      const refundHist = store.refunds.filter((r) => r.orderId === o.id)
        .map((r) => `${r.id}: ${r.description} — ফেরত ${r.refundAmount || 0}৳ — ${r.status} — আবেদন ${dhakaTime(r.createdAt)}${r.decidedAt ? ` — সিদ্ধান্ত ${dhakaTime(r.decidedAt)}` : ''}`)
        .join(' | ');
      return [
        o.id, dhakaTime(o.createdAt), dhakaTime(o.confirmedAt), dhakaTime(o.deliveredAt), dhakaTime(o.cancelledAt),
        o.customerName, `'${o.customerPhone}`, o.deliveryAddress, o.district,
        o.location ? `${o.location.lat}, ${o.location.lng}` : '',
        o.location ? `https://www.google.com/maps?q=${o.location.lat},${o.location.lng}` : '',
        (o.items && o.items.length ? o.items.map((it) => `${it.productTitle} x${it.quantity} (${it.unitPrice}৳)`).join('; ') : o.productTitle),
        o.quantity, o.productPrice, o.deliveryCharge, o.couponDiscount || 0, o.creditUsed || 0, o.totalAmount,
        o.paymentMethod === 'cod' ? 'ক্যাশ অন ডেলিভারি' : o.paymentMethod === 'bkash' ? 'বিকাশ' : 'নগদ',
        paidTo, o.paymentSenderPhone ? `'${o.paymentSenderPhone}` : '', o.paymentTrxId || '',
        (o.paymentSplits || []).map((sp) => `${sp.ownerName}: এডমিন ${sp.adminAmount}৳ (${sp.commissionPercent}%) / এজেন্ট ${sp.agentAmount}৳`).join('; '),
        (o.paymentSplits || []).map((sp) => sp.ownerName).join('; '),
        o.status, o.cancelReason || '', o.notes || '', refundHist
      ].map(csvCell).join(',');
    });
    return '\uFEFF' + [headers.map(csvCell).join(','), ...rows].join('\r\n');
  };

  app.get('/api/admin/history', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    const byPhone = new Map<string, { phone: string; name: string; orderCount: number; totalSpent: number; lastOrderAt: string; deliveredCount:number; segment:string; segmentLabelBn:string }>();
    for (const o of store.orders) {
      const phone = normalizePhone(o.customerPhone);
      const cur = byPhone.get(phone) || { phone, name: o.customerName, orderCount: 0, totalSpent: 0, lastOrderAt: o.createdAt, deliveredCount:0, segment:'new', segmentLabelBn:'নতুন কাস্টমার' };
      if(o.status!=='cancelled')cur.orderCount += 1; if(o.status==='delivered')cur.deliveredCount+=1; const seg=customerSegment(store.orders.filter(x=>normalizePhone(x.customerPhone)===phone)); cur.segment=seg.segment; cur.segmentLabelBn=seg.segmentLabelBn;
      if (o.status !== 'cancelled') cur.totalSpent += o.totalAmount || 0;
      if (o.createdAt > cur.lastOrderAt) { cur.lastOrderAt = o.createdAt; cur.name = o.customerName; }
      byPhone.set(phone, cur);
    }
    res.json({
      ok: true,
      customers: Array.from(byPhone.values()).sort((a, b) => b.lastOrderAt.localeCompare(a.lastOrderAt)),
      orders: store.orders,
      refunds: store.refunds,
      auditLog: (store.auditLog || []).slice(0, 1000)
    });
  });

  app.get('/api/admin/export/orders.csv', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    const phone = typeof req.query.phone === 'string' ? normalizePhone(req.query.phone) : '';
    const list = phone ? store.orders.filter((o) => normalizePhone(o.customerPhone) === phone) : store.orders;
    audit('history_export', 'admin', phone ? `কাস্টমার ${phone} এর হিস্ট্রি CSV ডাউনলোড` : 'সব অর্ডারের CSV ডাউনলোড');
    saveStore(store);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="marketplaces-${phone ? 'customer-' + phone : 'all-orders'}-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send(ordersCsv(list));
  });

  app.get('/api/admin/export/audit.csv', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    const headers = ['সময় (ঢাকা)','ধরন','কে করেছে','অর্ডার নম্বর','কাস্টমার মোবাইল','বিবরণ'];
    const rows = (store.auditLog || []).map((e) =>
      [dhakaTime(e.at), e.type, e.actor, e.orderId || '', e.customerPhone ? `'${e.customerPhone}` : '', e.summary].map(csvCell).join(','));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="marketplaces-audit-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send('\uFEFF' + [headers.map(csvCell).join(','), ...rows].join('\r\n'));
  });

  // --- SUPPORT CENTER AI AGENT API (Server-side @google/genai) ---

  // --- REFERRAL / INVITE + MESSAGES NOTIFICATIONS ---
  app.get('/api/notifications/me', (req: Request, res: Response) => {
    const u = sessionDbUser(req);
    if (!u) { res.status(401).json({ error: 'login_required' }); return; }
    const list = (store.userNotifications || []).filter((n) => n.userId === u.id).slice(0, 200);
    res.json({ ok: true, notifications: list, unread: list.filter((n) => !n.readAt).length });
  });
  app.post('/api/notifications/read', (req: Request, res: Response) => {
    const u = sessionDbUser(req);
    if (!u) { res.status(401).json({ error: 'login_required' }); return; }
    const now = new Date().toISOString();
    (store.userNotifications || []).forEach((n) => { if (n.userId === u.id && !n.readAt) n.readAt = now; });
    saveStore(store);
    res.json({ ok: true });
  });
  app.get('/api/referral/me', (req: Request, res: Response) => {
    const u = sessionDbUser(req);
    if (!u) { res.status(401).json({ error: 'login_required' }); return; }
    const code = ensureReferralCode(u);
    saveStore(store);
    const invited = (store.referrals || []).filter((r) => r.inviterUserId === u.id);
    const myCoupons = (store.personalCoupons || []).filter((c) => c.userId === u.id);
    res.json({ ok: true, code, settings: store.referralSettings, invitedCount: invited.length,
      rewardsEarned: myCoupons.filter((c) => c.source.startsWith('referral')).reduce((s2, c) => s2 + c.amount, 0),
      joined: Boolean(u.referredByUserId), referralDisabled: Boolean(u.referralDisabled),
      history: (store.referrals || []).filter((r) => r.inviterUserId === u.id || r.inviteeUserId === u.id).slice(0, 100),
      coupons: myCoupons.slice(0, 100),
      notifications: (store.userNotifications || []).filter((n) => n.userId === u.id).slice(0, 100) });
  });
  app.post('/api/referral/apply', (req: Request, res: Response) => {
    const u = sessionDbUser(req);
    if (!u) { res.status(401).json({ error: 'login_required' }); return; }
    if (rateLimited(`referral:${u.id}:${clientIp(req)}`, 10, 60 * 60_000)) { tooMany(res); return; }
    const code = cleanStr((req.body || {}).code, 30).toUpperCase();
    if (!code) { res.status(400).json({ error: 'রেফারেল কোড লিখুন। / Enter a referral code.' }); return; }
    const inviter = store.users.find((x) => (x.referralCode || '').toUpperCase() === code);
    if (!inviter) { res.status(404).json({ error: 'রেফারেল কোডটি সঠিক নয়। / Referral code not found.' }); return; }
    const result = applyReferral(inviter, u, 'existing');
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    saveStore(store);
    res.json({ ok: true, coupon: result.inviteeCoupon });
  });
  app.post('/api/referral/coupon/validate', (req: Request, res: Response) => {
    const u = sessionDbUser(req);
    const code = cleanStr((req.body || {}).code, 40).toUpperCase();
    const subtotal = Math.max(0, Math.round(Number((req.body || {}).subtotal) || 0));
    const pricing = computeServerOrderPricing(subtotal, cleanStr((req.body || {}).district, 100), code, u, deviceIdentity(req,req.body||{}).deviceHash);
    if (pricing.personalCouponError) { res.json({ ok: false, valid: false, error: pricing.personalCouponError }); return; }
    res.json({ ok: true, valid: Boolean(pricing.personalCouponId), discount: pricing.couponDiscount, code: pricing.normalizedCoupon });
  });
  app.get('/api/admin/referral', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    const coupons = store.personalCoupons || [];
    res.json({ ok: true, settings: store.referralSettings, referrals: (store.referrals || []).slice(0, 500),
      stats: { totalReferrals: (store.referrals || []).length, couponsGiven: coupons.length, couponsUsed: coupons.filter((c) => c.usedAt).length,
        totalDiscountGiven: coupons.reduce((s2, c) => s2 + c.amount, 0), totalDiscountUsed: coupons.filter((c) => c.usedAt).reduce((s2, c) => s2 + c.amount, 0) },
      users: store.users.filter((u) => u.role !== 'admin').map((u) => ({ id: u.id, name: u.name, identifier: u.identifier, referralCode: u.referralCode, referralDisabled: Boolean(u.referralDisabled),
        invited: (store.referrals || []).filter((r) => r.inviterUserId === u.id).length })).slice(0, 500) });
  });
  app.put('/api/admin/referral/settings', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    const b = req.body || {};
    store.referralSettings = { enabled: b.enabled !== false,
      rewardAmount: Math.round(cleanNum(b.rewardAmount, 0, 10000)) || 50,
      minOrder: Math.round(cleanNum(b.minOrder, 0, 100000)),
      expiryDays: Math.round(cleanNum(b.expiryDays, 1, 365)) || 30,
      updatedAt: new Date().toISOString() };
    audit('referral_settings', 'admin', `রেফারেল সেটিংস: ${store.referralSettings.enabled ? 'চালু' : 'বন্ধ'}, পুরস্কার ${store.referralSettings.rewardAmount}৳, কমপক্ষে ${store.referralSettings.minOrder}৳, মেয়াদ ${store.referralSettings.expiryDays} দিন`);
    saveStore(store);
    res.json({ ok: true, settings: store.referralSettings });
  });
  app.post('/api/admin/referral/users/:id/disable', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    const target = store.users.find((u) => u.id === req.params.id);
    if (!target) { res.status(404).json({ error: 'User not found' }); return; }
    target.referralDisabled = Boolean((req.body || {}).disabled);
    audit('referral_disable', 'admin', `রেফারেল ${target.referralDisabled ? 'বন্ধ' : 'চালু'}: ${target.name} (${target.identifier})`);
    saveStore(store);
    res.json({ ok: true, userId: target.id, referralDisabled: target.referralDisabled });
  });

  // --- PROMOTIONS HUB + SUPPORT TICKETS ---
  app.get('/api/promotions/public',(req:Request,res:Response)=>{res.setHeader('Cache-Control','public, max-age=60, stale-while-revalidate=300');res.json({ok:true,settings:store.promotionSettings,referralSettings:store.referralSettings,giftProducts:giftProducts()})});
  app.post('/api/promotions/guest-state',(req:Request,res:Response)=>{
    const id=deviceIdentity(req,req.body||{}); const phone=cleanStr((req.body||{}).phone,30);
    const mine=(store.promotionClaims||[]).filter(c=>(id.deviceHash&&c.deviceHash===id.deviceHash)||(id.fingerprintHash&&c.fingerprintHash===id.fingerprintHash&&c.ipHash===id.ipHash));
    res.json({ok:true,settings:store.promotionSettings,referralSettings:store.referralSettings,referralCode:guestReferralCode(id),progress:guestProgress(phone,guestReferralCount(id)),giftProducts:giftProducts(),giftPicks:(store.giftPicks||{})['guest:'+id.identityKey]||[],claims:mine.slice(0,100).map(c=>({...c,deviceHash:undefined,ipHash:undefined,fingerprintHash:undefined,ip:undefined,ipChain:undefined})),coupons:(store.personalCoupons||[]).filter(c=>id.deviceHash&&c.deviceHash===id.deviceHash).slice(0,100).map(c=>({...c,deviceHash:undefined,ipHash:undefined}))});
  });
  app.get('/api/promotions/me',(req:Request,res:Response)=>{
    const u=sessionDbUser(req); if(!u){res.status(401).json({error:'login_required'});return}
    const code=ensureReferralCode(u); saveStore(store);
    res.json({ok:true,settings:store.promotionSettings,referralSettings:store.referralSettings,referralCode:code,progress:offerProgress(u),giftProducts:giftProducts(),giftPicks:(store.giftPicks||{})[u.id]||[],claims:(store.promotionClaims||[]).filter(c=>c.userId===u.id).slice(0,100),coupons:(store.personalCoupons||[]).filter(c=>c.userId===u.id).slice(0,100)});
  });
  app.post('/api/promotions/gift-picks',(req:Request,res:Response)=>{
    const u=sessionDbUser(req); const id=deviceIdentity(req,req.body||{});
    if(!u&&!id.identityKey){res.status(400).json({error:'ফোনটি চেনা যাচ্ছে না, আবার চেষ্টা করুন।'});return}
    const ids=Array.isArray((req.body||{}).productIds)?(req.body.productIds as any[]).map(x=>cleanStr(x,80)).filter(Boolean).slice(0,5):[];
    const valid=new Set(giftProducts().map(p=>p.id)); const picks=ids.filter(x=>valid.has(x));
    const key=u?u.id:'guest:'+id.identityKey;
    store.giftPicks={...(store.giftPicks||{}),[key]:picks}; saveStore(store); res.json({ok:true,giftPicks:picks});
  });

  // --- GIFT GAME: pick gifts, collect coins, pack, admin approval (original design) ---
  const giftCfg=()=> (store.promotionSettings.offers||[]).find(o=>o.type==='gift_game');
  const giftGameOf=(key:string)=>{ store.giftGames=store.giftGames||{}; if(!store.giftGames[key]) store.giftGames[key]={picks:[],address:null,flipCoins:0,flips:0,doubled:false,bonus:false,rapid:false,claimId:'',createdAt:new Date().toISOString()}; return store.giftGames[key]; };
  const giftCoins=(g:any,pr:any,cfg:any)=>{ const spendCoins=Math.floor((pr.spend||0)/Math.max(1,cfg.tkPerCoin||1)); const refCoins=(pr.referrals||0)*(cfg.coinsPerReferral??200); const gameCoins=(g.flipCoins||0)+(g.bonus?(cfg.bonusCoins||0):0); return {spendCoins,refCoins,gameCoins,total:spendCoins+refCoins+gameCoins,target:cfg.coinTarget||1000}; };
  const giftState=(req:Request,body:any)=>{ const u=sessionDbUser(req); const id=deviceIdentity(req,body||{}); const phone=cleanStr((body||{}).phone,30); const key=u?u.id:'guest:'+id.identityKey; const cfg=giftCfg(); const pr=u?offerProgress(u):guestProgress(phone||undefined,guestReferralCount(id)); const g=giftGameOf(key); if(!(g.picks||[]).length && (store.giftPicks||{})[key]?.length) g.picks=(store.giftPicks[key]||[]).slice(0,cfg?.pickCount||5); return {u,id,phone,key,cfg,pr,g}; };
  const giftView=(st:any)=>{ const coins=giftCoins(st.g,st.pr,st.cfg); const picks=(st.g.picks||[]); const packPct=Math.min(100,Math.round((Math.min(1,picks.length/Math.max(1,st.cfg.pickCount||5))*40)+(Math.min(1,coins.total/Math.max(1,coins.target))*50)+(st.g.address?10:0))); return {ok:true,enabled:!!st.cfg?.enabled,config:{coinTarget:coins.target,pickCount:st.cfg.pickCount||5,rewardValue:st.cfg.rewardValue,coinsPerReferral:st.cfg.coinsPerReferral??200,tkPerCoin:st.cfg.tkPerCoin||1,flipPrizes:st.cfg.flipPrizes||[50,100,150,200],bonusCoins:st.cfg.bonusCoins||0,rapidMultiplier:st.cfg.rapidMultiplier||2},game:{picks,address:st.g.address||null,flips:st.g.flips||0,flipCoins:st.g.flipCoins||0,doubled:!!st.g.doubled,bonus:!!st.g.bonus,rapid:!!st.g.rapid,claimId:st.g.claimId||''},coins,progress:st.pr,packPct,giftProducts:giftProducts()}; };
  app.post('/api/promotions/gift-game/state',(req:Request,res:Response)=>{ const st=giftState(req,req.body||{}); if(!st.cfg){res.status(400).json({error:'Gift game is off.'});return} if(!st.u&&!st.id.identityKey){res.status(400).json({error:'ফোনটি চেনা যাচ্ছে না। / Device not recognised.'});return} res.json(giftView(st)); });
  app.post('/api/promotions/gift-game/pick',(req:Request,res:Response)=>{ const st=giftState(req,req.body||{}); if(!st.cfg?.enabled){res.status(400).json({error:'এই অফার এখন বন্ধ আছে।'});return} if(st.g.claimId){res.status(409).json({error:'আবেদন পাঠানো হয়ে গেছে, এখন পণ্য বদলানো যাবে না।'});return} const valid=new Set(giftProducts().map(p=>p.id)); const ids=Array.isArray((req.body||{}).productIds)?req.body.productIds.map((x:any)=>cleanStr(x,80)).filter((x:string)=>valid.has(x)):[]; st.g.picks=[...new Set(ids)].slice(0,st.cfg.pickCount||5); store.giftPicks={...(store.giftPicks||{}),[st.key]:st.g.picks}; saveStore(store); res.json(giftView(st)); });
  app.post('/api/promotions/gift-game/address',(req:Request,res:Response)=>{ const st=giftState(req,req.body||{}); const b=req.body||{}; const name=cleanStr(b.name,80),phone=cleanStr(b.phone,30),address=cleanStr(b.address,300),district=cleanStr(b.district,60); if(name.length<2||normalizePhone(phone).length<11||address.length<8||!district){res.status(400).json({error:'নাম, সঠিক মোবাইল নম্বর, ঠিকানা আর জেলা দিন। / Enter name, valid mobile, address and district.'});return} st.g.address={name,phone,address,district}; saveStore(store); res.json(giftView(st)); });
  app.post('/api/promotions/gift-game/flip',(req:Request,res:Response)=>{ const st=giftState(req,req.body||{}); if(!st.cfg?.enabled){res.status(400).json({error:'এই অফার এখন বন্ধ আছে।'});return} if((st.g.flips||0)>=1){res.status(409).json({error:'কার্ড একবারই উল্টানো যাবে এই গেমে।'});return} const prizes=(st.cfg.flipPrizes&&st.cfg.flipPrizes.length?st.cfg.flipPrizes:[50,100,150,200]); let won=prizes[crypto.randomInt(0,prizes.length)]; if(st.g.rapid) won*=Math.max(1,st.cfg.rapidMultiplier||2); st.g.flips=(st.g.flips||0)+1; st.g.flipCoins=(st.g.flipCoins||0)+won; saveStore(store); res.json({...giftView(st),won}); });
  app.post('/api/promotions/gift-game/double',(req:Request,res:Response)=>{ const st=giftState(req,req.body||{}); if(!(st.g.flipCoins>0)){res.status(400).json({error:'আগে কার্ড উল্টে কয়েন জিতুন, তারপর দ্বিগুণ করা যাবে।'});return} if(st.g.doubled){res.status(409).json({error:'দ্বিগুণ একবারই করা যাবে।'});return} const extra=st.g.flipCoins; st.g.flipCoins+=extra; st.g.doubled=true; saveStore(store); res.json({...giftView(st),won:extra}); });
  app.post('/api/promotions/gift-game/bonus',(req:Request,res:Response)=>{ const st=giftState(req,req.body||{}); if(st.g.bonus){res.status(409).json({error:'বোনাস একবারই নেওয়া যাবে।'});return} st.g.bonus=true; saveStore(store); res.json({...giftView(st),won:st.cfg?.bonusCoins||0}); });
  app.post('/api/promotions/gift-game/rapid',(req:Request,res:Response)=>{ const st=giftState(req,req.body||{}); st.g.rapid=Boolean((req.body||{}).on); saveStore(store); res.json(giftView(st)); });
  app.post('/api/promotions/gift-game/claim',(req:Request,res:Response)=>{
    const st=giftState(req,req.body||{}); const {u,id,cfg,pr,g}=st;
    if(!cfg?.enabled){res.status(400).json({error:'এই অফার এখন বন্ধ আছে। / This offer is currently off.'});return}
    if(!u&&cfg.guestEnabled===false){res.status(400).json({error:'এই অফারটি লগইন করা কাস্টমারের জন্য।'});return}
    if((store.promotionSettings.blockedDevices||[]).includes(id.deviceHash)||(store.promotionSettings.blockedDevices||[]).includes(id.fingerprintHash)){res.status(403).json({error:'এই ফোন থেকে অফার নেওয়া বন্ধ করা হয়েছে।'});return}
    if(rateLimited(`giftgame:${st.key}:${clientIp(req)}`,10,60*60_000)){tooMany(res);return}
    if(g.claimId){res.status(409).json({error:'এই ফোন থেকে আবেদন আগেই পাঠানো হয়েছে। এক ফোনে একবারই।',claimId:g.claimId});return}
    const needPicks=cfg.pickCount||5;
    if(needPicks<1){res.status(400).json({error:'এডমিন এখনো ফ্রি পণ্য যোগ করেননি। ফ্রি পণ্য যোগ হলে এখানে দেখা যাবে।'});return}
    if((g.picks||[]).length<needPicks){res.status(400).json({error:`আগে ${needPicks}টা ফ্রি পণ্য বেছে নিন (বেছে নিয়েছেন ${(g.picks||[]).length}টা)।`});return}
    if(!g.address){res.status(400).json({error:'আগে ডেলিভারির ঠিকানা নিশ্চিত করুন।'});return}
    const coins=giftCoins(g,pr,cfg);
    if(coins.total<coins.target){res.status(400).json({error:`আর ${coins.target-coins.total} কয়েন হলেই গিফট READY হবে। কেনাকাটা, বন্ধু invite, কার্ড আর বোনাসে কয়েন বাড়বে। কোনো তাড়া নেই।`,coins});return}
    const gifts=giftProducts().filter(x=>(g.picks||[]).includes(x.id));
    const value=gifts.reduce((a,x)=>a+(x.giftPrice||x.price),0);
    if(cfg.rewardValue>0&&value>cfg.rewardValue){res.status(400).json({error:`বেছে নেওয়া ফ্রি পণ্যের দাম ${value}৳, এই অফারে সর্বোচ্চ ${cfg.rewardValue}৳ পর্যন্ত নেওয়া যাবে। কম দামের পণ্য বেছে নিন।`});return}
    if(gifts.some(x=>typeof x.stockLeft==='number'&&x.stockLeft<=0)){res.status(409).json({error:'বেছে নেওয়া একটি পণ্যের স্টক শেষ। অন্য পণ্য বেছে নিন।'});return}
    const totalClaims=(store.promotionClaims||[]).filter(c=>c.offerType==='gift_game'&&c.status!=='rejected').length;
    if(cfg.cap>0&&totalClaims>=cfg.cap){res.status(400).json({error:'এই অফারের সীমা শেষ হয়ে গেছে।'});return}
    const ownerId=u?u.id:'guest:'+id.identityKey;
    const claim:PromotionClaim={id:`PRM-${Date.now().toString().slice(-6)}${crypto.randomInt(10,99)}`,userId:ownerId,userName:u?u.name:g.address.name,offerType:'gift_game',status:'pending',giftProductIds:gifts.map(x=>x.id),giftTitles:gifts.map(x=>x.title),giftAddress:g.address,coins:coins.total,createdAt:new Date().toISOString(),guest:!u,deviceHash:id.deviceHash||undefined,ipHash:id.ipHash,fingerprintHash:id.fingerprintHash||undefined,phone:g.address.phone,ip:id.ip,ipChain:id.ipChain,segment:pr.segment,orderCount:pr.orderCount,deliveredCount:pr.deliveredCount,ipFlags:id.ipFlags};
    store.promotionClaims=[claim,...(store.promotionClaims||[])]; g.claimId=claim.id;
    const admin=store.users.find(x=>isAdminUser(x)); notifyUser(admin?.id,'promotions','গিফট গেমের আবেদন 🎁','Gift game claim',`${claim.userName} · ${claim.id} · ${(claim.giftTitles||[]).join(', ')} · ${g.address.phone}, ${g.address.district}`,`Gift claim ${claim.id}`,claim.id);
    if(u)notifyUser(u.id,'promotions','গিফটের আবেদন পাঠানো হয়েছে 🎁','Gift claim sent 🎁',`আবেদন ${claim.id} এডমিনের অনুমোদনের অপেক্ষায়। অনুমোদন হলে পরের অর্ডারের সাথে ফ্রি পণ্য পাঠানো হবে।`,`Claim ${claim.id} awaits admin approval.`,claim.id);
    audit('promotion_claim',u?`user:${u.identifier}`:'guest-device',`গিফট গেম দাবি ${claim.id} coins:${coins.total} device:${(id.deviceHash||id.fingerprintHash).slice(0,8)} ip:${id.ip}`);
    saveStore(store); res.status(201).json({...giftView(st),claim:{id:claim.id,status:claim.status,giftTitles:claim.giftTitles}});
  });
  app.post('/api/promotions/claim',(req:Request,res:Response)=>{
    const u=sessionDbUser(req); const id=deviceIdentity(req,req.body||{}); const phone=cleanStr((req.body||{}).phone,30);
    if(!u&&!id.identityKey){res.status(400).json({error:'ফোনটি চেনা যাচ্ছে না, আবার চেষ্টা করুন। / Device not recognised.'});return}
    if((store.promotionSettings.blockedDevices||[]).includes(id.deviceHash)||(store.promotionSettings.blockedDevices||[]).includes(id.fingerprintHash)){res.status(403).json({error:'এই ফোন থেকে অফার নেওয়া বন্ধ করা হয়েছে। / Offers are blocked for this phone.'});return}
    if(rateLimited(`promo:${u?u.id:id.identityKey}:${clientIp(req)}`,20,60*60_000)){tooMany(res);return}
    const type=cleanStr((req.body||{}).offerType,40) as OfferType; const milestone=Math.round(Number((req.body||{}).milestone)||0)||undefined;
    const cfg=(store.promotionSettings.offers||[]).find(o=>o.type===type);
    if(COUPON_OFFER_TYPES.includes(type)&&!store.promotionSettings.couponsEnabled){res.status(400).json({error:'কুপন সিস্টেম এখন বন্ধ আছে। গিফট/ফ্রি পণ্যের অফার চলছে। / The coupon system is off. Gift/free-product offers are still on.'});return}
    if(!cfg||!cfg.enabled){res.status(400).json({error:'এই অফার এখন বন্ধ আছে। / This offer is currently off.'});return}
    if(!u&&cfg.guestEnabled===false){res.status(400).json({error:'এই অফারটি লগইন করা কাস্টমারের জন্য। / This offer needs an account.'});return}
    const totalClaims=(store.promotionClaims||[]).filter(c=>c.offerType===type&&c.status!=='rejected').length;
    if(cfg.cap>0&&totalClaims>=cfg.cap){res.status(400).json({error:'এই অফারের সীমা শেষ হয়ে গেছে। / Offer limit reached.'});return}
    const since=(cfg.periodDays&&cfg.periodDays>0)?Date.now()-cfg.periodDays*86400000:0;
    const mine=(store.promotionClaims||[]).filter(c=>c.offerType===type&&(c.milestone||0)===(milestone||0)&&c.status!=='rejected'&&new Date(c.createdAt).getTime()>=since&&((u&&c.userId===u.id)||(id.deviceHash&&c.deviceHash===id.deviceHash)||(id.fingerprintHash&&c.fingerprintHash===id.fingerprintHash&&c.ipHash===id.ipHash)));
    if(mine.length>=(cfg.perDeviceLimit||1)){res.status(409).json({error:'এই ফোন থেকে এই অফার আগেই নেওয়া হয়েছে। এক ফোনে একবারই পাওয়া যাবে। / Already claimed on this phone.'});return}
    const pr=u?offerProgress(u):guestProgress(phone,guestReferralCount(id));
    if(cfg.targetSegment&&cfg.targetSegment!=='all'&&pr.segment!==cfg.targetSegment){const lbl=cfg.targetSegment==='new'?'নতুন কাস্টমারের':cfg.targetSegment==='old'?'পুরনো কাস্টমারের (৩+ ডেলিভারি অর্ডার)':'১-২ অর্ডার করা কাস্টমারের';res.status(400).json({error:`এই অফার শুধু ${lbl} জন্য। আপনি এখন ${pr.segmentLabelBn}।`,progress:pr});return}
    let eligible=false; let need='';
    if(!u&&cfg.guestFreeClaim) eligible=true;
    else if(type==='invite_milestones'){const m=milestone||cfg.threshold; eligible=pr.referrals>=m; need=`${m} জন বন্ধু যোগ দিলে পাবেন (এখন ${pr.referrals} জন)।`}
    else if(type==='pick_gifts'){eligible=pr.energy>=cfg.threshold; need=`${cfg.threshold} পাওয়ার লাগবে (এখন ${pr.energy})। ডেলিভারি হওয়া অর্ডারে পাওয়ার বাড়বে।${!u?' অর্ডারের মোবাইল নম্বর দিলে আপনার কেনাকাটা গোনা হবে।':''}`}
    else {eligible=pr.spend>=cfg.threshold; need=`ডেলিভারি/পেমেন্ট নিশ্চিত অর্ডারে মোট ${cfg.threshold}৳ লাগবে (এখন ${pr.spend}৳)। আর ${Math.max(0,cfg.threshold-pr.spend)}৳ হলেই পাবেন।${!u?' অর্ডারের মোবাইল নম্বর দিলে আপনার কেনাকাটা গোনা হবে, লগইন লাগবে না।':''}`}
    if(!eligible){res.status(400).json({error:need,progress:pr});return}
    let amount=cfg.rewardAmount;
    if(type==='spin'){const prizes=(cfg.prizes&&cfg.prizes.length?cfg.prizes:[20,50,100]);const weights=prizes.map((_,i)=>Math.max(0,Number((cfg.prizeWeights||[])[i])||0));const totalW=weights.reduce((a,b)=>a+b,0);if(totalW>0){let r=crypto.randomInt(0,totalW);amount=prizes[prizes.length-1];for(let i=0;i<prizes.length;i++){if(r<weights[i]){amount=prizes[i];break}r-=weights[i]}}else amount=prizes[crypto.randomInt(0,prizes.length)];}
    const pickKey=u?u.id:'guest:'+id.identityKey;
    const picks=((store.giftPicks||{})[pickKey]||[]).slice(0,5);
    const gifts=giftProducts().filter(g=>picks.includes(g.id));
    if((type==='buy_free'||type==='pick_gifts')){
      if(!gifts.length){res.status(400).json({error:'আগে ফ্রি পণ্যের তালিকা থেকে পণ্য বেছে নিন। এডমিন ফ্রি পণ্য যোগ করলে এখানে দেখা যাবে।'});return}
      const value=gifts.reduce((a,g)=>a+(g.giftPrice||g.price),0);
      if(cfg.rewardValue>0&&value>cfg.rewardValue){res.status(400).json({error:`বেছে নেওয়া ফ্রি পণ্যের দাম ${value}৳, এই অফারে সর্বোচ্চ ${cfg.rewardValue}৳ পর্যন্ত নেওয়া যাবে।`});return}
      if(gifts.some(g=>typeof g.stockLeft==='number'&&g.stockLeft<=0)){res.status(409).json({error:'বেছে নেওয়া একটি পণ্যের স্টক শেষ। অন্য পণ্য বেছে নিন।'});return}
    }
    const ownerId=u?u.id:'guest:'+id.identityKey;
    const claim:PromotionClaim={id:`PRM-${Date.now().toString().slice(-6)}${crypto.randomInt(10,99)}`,userId:ownerId,userName:u?u.name:(phone?`Guest ${phone}`:'Guest'),offerType:type,milestone,status:(type==='buy_free'||type==='pick_gifts')?'pending':'approved',rewardAmount:amount||undefined,giftProductIds:(type==='buy_free'||type==='pick_gifts')?gifts.map(g=>g.id):undefined,giftTitles:(type==='buy_free'||type==='pick_gifts')?gifts.map(g=>g.title):undefined,createdAt:new Date().toISOString(),guest:!u,deviceHash:id.deviceHash||undefined,ipHash:id.ipHash,fingerprintHash:id.fingerprintHash||undefined,phone:phone||undefined,ip:id.ip,ipChain:id.ipChain,segment:pr.segment,orderCount:pr.orderCount,deliveredCount:pr.deliveredCount,ipFlags:[...id.ipFlags,...(((store.promotionClaims||[]).filter(c=>c.ipHash===id.ipHash&&c.deviceHash&&id.deviceHash&&c.deviceHash!==id.deviceHash).length>=3)?['many_devices_same_ip']:[]),...(((store.promotionClaims||[]).filter(c=>c.fingerprintHash&&c.fingerprintHash===id.fingerprintHash&&c.ipHash!==id.ipHash).length>=2)?['same_device_many_ips']:[])]};
    if(amount>0&&store.promotionSettings.couponsEnabled){const pc=issueCoupon({id:ownerId},amount,cfg.minOrder,cfg.expiryDays,`offer_${type}`,'REF-',id); claim.couponCode=pc.code;}
    store.promotionClaims=[claim,...(store.promotionClaims||[])];
    if(u)notifyUser(u.id,'promotions','অফারের পুরস্কার 🎉','Offer reward 🎉',claim.couponCode?`আপনার কুপন: ${claim.couponCode} (${amount}৳ ছাড়)।`:`আপনার ফ্রি পণ্যের আবেদন ${claim.id} এডমিনের অনুমোদনের অপেক্ষায়।`,claim.couponCode?`Your coupon: ${claim.couponCode}`:`Gift claim ${claim.id} is awaiting admin approval.`,claim.id);
    const admin=store.users.find(x=>isAdminUser(x)); if(claim.status==='pending')notifyUser(admin?.id,'promotions','ফ্রি পণ্যের আবেদন 🎁','Free gift claim',`${claim.userName} · ${claim.id} · ${(claim.giftTitles||[]).join(', ')}`,`${claim.userName} · ${claim.id}`,claim.id);
    audit('promotion_claim',u?`user:${u.identifier}`:'guest-device',`অফার ${type} দাবি ${claim.id} ${claim.couponCode||''} device:${(id.deviceHash||id.fingerprintHash).slice(0,8)} ip:${id.ip} flags:${id.ipFlags.join(',')||'-'} segment:${pr.segment}`);
    saveStore(store); res.status(201).json({ok:true,claim:{...claim,deviceHash:undefined,ipHash:undefined,fingerprintHash:undefined,ip:undefined,ipChain:undefined,ipFlags:undefined},progress:pr});
  });
  app.get('/api/admin/promotions',(req:Request,res:Response)=>{if(!requireAdmin(req,res))return;const claims=(store.promotionClaims||[]).slice(0,500);res.json({ok:true,settings:store.promotionSettings,claims,tickets:(store.supportTickets||[]).slice(0,500),giftProducts:giftProducts(),stats:{totalClaims:claims.length,guestClaims:claims.filter(c=>c.guest).length,couponsGiven:claims.filter(c=>c.couponCode).length,pending:claims.filter(c=>c.status==='pending').length,blockedDevices:(store.promotionSettings.blockedDevices||[]).length}})});
  app.put('/api/admin/promotions/settings',(req:Request,res:Response)=>{
    if(!requireAdmin(req,res))return; const incoming=Array.isArray((req.body||{}).offers)?req.body.offers:[];
    const d=defaultPromotionSettings();
    store.promotionSettings={updatedAt:new Date().toISOString(),couponsEnabled:typeof (req.body||{}).couponsEnabled==='boolean'?req.body.couponsEnabled:Boolean(store.promotionSettings.couponsEnabled),couponsOffV1:true,blockedDevices:Array.isArray((req.body||{}).blockedDevices)?req.body.blockedDevices.map((x:any)=>cleanStr(x,64)).filter(Boolean).slice(0,1000):(store.promotionSettings.blockedDevices||[]),offers:d.offers.map(base=>{const x=incoming.find((o:any)=>o.type===base.type)||{};return{...base,enabled:x.enabled!==false,guestEnabled:x.guestEnabled!==false,guestFreeClaim:Boolean(x.guestFreeClaim),perDeviceLimit:Math.max(1,Math.round(cleanNum(x.perDeviceLimit,1,100))||1),periodDays:Math.round(cleanNum(x.periodDays,0,3650)),threshold:Math.round(cleanNum(x.threshold,0,1000000))||base.threshold,rewardAmount:Math.round(cleanNum(x.rewardAmount,0,100000)),rewardValue:Math.round(cleanNum(x.rewardValue,0,1000000)),minOrder:Math.round(cleanNum(x.minOrder,0,1000000)),expiryDays:Math.round(cleanNum(x.expiryDays,1,365))||30,cap:Math.round(cleanNum(x.cap,0,100000)),energyPerReferral:Math.round(cleanNum(x.energyPerReferral,0,1000)),spendPerEnergy:Math.max(1,Math.round(cleanNum(x.spendPerEnergy,1,100000))||10),tokenDivisor:Math.max(1,Math.round(cleanNum(x.tokenDivisor,1,1000))||10),targetSegment:['all','new','returning','old'].includes(x.targetSegment)?x.targetSegment:'all',prizes:Array.isArray(x.prizes)?x.prizes.map((n:any)=>Math.round(cleanNum(n,0,100000))).filter((n:number)=>n>0).slice(0,12):base.prizes,prizeWeights:Array.isArray(x.prizeWeights)?x.prizeWeights.map((n:any)=>Math.round(cleanNum(n,0,100000))).slice(0,12):base.prizeWeights,coinTarget:Math.max(1,Math.round(cleanNum(x.coinTarget,1,10000000))||base.coinTarget||1000),pickCount:base.type==='gift_game'?5:Math.min(10,Math.max(1,Math.round(cleanNum(x.pickCount,1,10))||base.pickCount||5)),coinsPerReferral:Math.round(cleanNum(x.coinsPerReferral,0,100000)),tkPerCoin:Math.max(1,Math.round(cleanNum(x.tkPerCoin,1,100000))||1),flipPrizes:Array.isArray(x.flipPrizes)?x.flipPrizes.map((n:any)=>Math.round(cleanNum(n,0,100000))).filter((n:number)=>n>0).slice(0,12):base.flipPrizes,bonusCoins:Math.round(cleanNum(x.bonusCoins,0,100000)),rapidMultiplier:Math.min(10,Math.max(1,Math.round(cleanNum(x.rapidMultiplier,1,10))||1))}})};
    audit('promotion_settings','admin','অফার সেটিংস বদলানো হয়েছে'); saveStore(store); res.json({ok:true,settings:store.promotionSettings});
  });
  app.post('/api/admin/promotions/block-device',(req:Request,res:Response)=>{
    if(!requireAdmin(req,res))return; const hash=cleanStr((req.body||{}).hash,64); if(!hash){res.status(400).json({error:'hash required'});return}
    const list=new Set(store.promotionSettings.blockedDevices||[]); const block=(req.body||{}).blocked!==false;
    if(block)list.add(hash);else list.delete(hash);
    store.promotionSettings.blockedDevices=[...list]; audit('promotion_block_device','admin',`Device ${hash.slice(0,8)} ${block?'বন্ধ':'চালু'} করা হয়েছে`); saveStore(store); res.json({ok:true,blockedDevices:store.promotionSettings.blockedDevices});
  });
  app.patch('/api/admin/promotions/claims/:id',(req:Request,res:Response)=>{
    if(!requireAdmin(req,res))return; const c=(store.promotionClaims||[]).find(x=>x.id===req.params.id); if(!c){res.status(404).json({error:'Claim not found'});return}
    const st=cleanStr((req.body||{}).status,30); if(!['pending','approved','rejected','fulfilled','disabled','enabled'].includes(st)){res.status(400).json({error:'ভুল স্ট্যাটাস'});return}
    if(st==='disabled'||st==='enabled'){c.disabled=st==='disabled'; const pc=(store.personalCoupons||[]).find(x=>x.code===c.couponCode); if(pc)pc.voided=c.disabled; audit('promotion_claim_disable','admin',`অফার দাবি ${c.id}: ${st}`); saveStore(store); res.json({ok:true,claim:c}); return}
    if((st==='approved'||st==='fulfilled')&&c.status==='pending'){for(const gid of c.giftProductIds||[]){const prod=store.products.find(p=>p.id===gid); if(prod&&typeof prod.stockLeft==='number'){if(prod.stockLeft<=0){res.status(409).json({error:`${prod.title} স্টক শেষ`});return} prod.stockLeft-=1;}}}
    c.status=st as PromotionClaim['status']; c.decidedAt=new Date().toISOString(); c.note=cleanStr((req.body||{}).note,500)||c.note;
    if(!c.guest)notifyUser(c.userId,'promotions','অফারের অবস্থা বদলেছে','Offer update',`আপনার আবেদন ${c.id}: ${st==='approved'?'অনুমোদন হয়েছে ✅ পরের অর্ডারের সাথে ফ্রি পণ্য পাঠানো হবে।':st==='fulfilled'?'ফ্রি পণ্য পাঠানো হয়েছে 🎁':st==='rejected'?'দুঃখিত, আবেদনটি অনুমোদন হয়নি।':'অপেক্ষমাণ'}`,`Claim ${c.id}: ${st}`,c.id);
    audit('promotion_claim_decision','admin',`অফার দাবি ${c.id}: ${st}`); saveStore(store); broadcastSSE('products:updated',store.products); res.json({ok:true,claim:c});
  });
  app.post('/api/support/tickets',(req:Request,res:Response)=>{
    const u=sessionDbUser(req); if(!u){res.status(401).json({error:'login_required'});return}
    if(rateLimited(`ticket:${u.id}:${clientIp(req)}`,10,60*60_000)){tooMany(res);return}
    const problem=cleanStr((req.body||{}).problem,1000); if(!problem){res.status(400).json({error:'সমস্যাটা লিখুন।'});return}
    const orderId=cleanStr((req.body||{}).orderId,60); const order=orderId?userOrders(u).find(o=>o.id.toLowerCase()===orderId.toLowerCase())||(isAdminUser(u)?store.orders.find(o=>o.id.toLowerCase()===orderId.toLowerCase()):undefined):undefined;
    if(orderId&&!order){res.status(404).json({error:'এই অর্ডার নম্বর আপনার অ্যাকাউন্টে পাওয়া যায়নি।'});return}
    const type=['damage','refund','cancel','late_delivery','not_received','other'].includes((req.body||{}).type)?(req.body.type):'other';
    const t=createSupportTicket(u,type,problem,order); saveStore(store); res.status(201).json({ok:true,ticket:t});
  });
  app.get('/api/support/tickets',(req:Request,res:Response)=>{
    const u=sessionDbUser(req); if(!u){res.status(401).json({error:'login_required'});return}
    const list=isAdminUser(u)?store.supportTickets:u.role==='agent'?(store.supportTickets||[]).filter(t=>t.agentIds.includes(u.id)||t.userId===u.id):(store.supportTickets||[]).filter(t=>t.userId===u.id);
    res.json({ok:true,tickets:(list||[]).slice(0,500)});
  });
  app.patch('/api/support/tickets/:id',(req:Request,res:Response)=>{
    const u=sessionDbUser(req); if(!u){res.status(401).json({error:'login_required'});return}
    const t=(store.supportTickets||[]).find(x=>x.id===req.params.id); if(!t){res.status(404).json({error:'Ticket not found'});return}
    if(!isAdminUser(u)&&!(u.role==='agent'&&t.agentIds.includes(u.id))){res.status(403).json({error:'Forbidden'});return}
    const st=cleanStr((req.body||{}).status,30); if(!['open','in_progress','resolved','rejected'].includes(st)){res.status(400).json({error:'ভুল স্ট্যাটাস'});return}
    t.status=st as SupportTicket['status']; t.updatedAt=new Date().toISOString();
    notifyUser(t.userId,'orders','টিকেটের অবস্থা বদলেছে','Ticket update',`টিকেট ${t.id}: ${st==='resolved'?'সমাধান হয়েছে ✅':st==='in_progress'?'কাজ চলছে ⏳':st==='rejected'?'দুঃখিত, আবেদনটি গ্রহণ হয়নি।':'খোলা আছে'}`,`Ticket ${t.id}: ${st}`,t.id);
    audit('support_ticket_update',`${u.role}:${u.identifier}`,`টিকেট ${t.id}: ${st}`,t.orderId,t.customerPhone); saveStore(store); res.json({ok:true,ticket:t});
  });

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
      enabled: config.enabled !== undefined ? config.enabled === true : store.supportConfig.enabled,
      agentName: cleanStr(config.agentName, 80) || store.supportConfig.agentName,
      greetingBn: config.greetingBn !== undefined ? cleanStr(config.greetingBn, 500) : store.supportConfig.greetingBn,
      greetingEn: config.greetingEn !== undefined ? cleanStr(config.greetingEn, 500) : store.supportConfig.greetingEn,
      customInstructions: config.customInstructions !== undefined
        ? cleanStr(config.customInstructions, 2000) : store.supportConfig.customInstructions,
      supportPhone: config.supportPhone !== undefined
        ? (isValidBdPhone(config.supportPhone) ? normalizePhone(config.supportPhone) : store.supportConfig.supportPhone)
        : store.supportConfig.supportPhone,
      supportWhatsapp: config.supportWhatsapp !== undefined
        ? cleanStr(config.supportWhatsapp, 20).replace(/\D/g, '') : store.supportConfig.supportWhatsapp,
      bkashNumber: config.bkashNumber !== undefined
        ? (isValidBdPhone(config.bkashNumber || '') ? normalizePhone(config.bkashNumber || '') : undefined)
        : store.supportConfig.bkashNumber,
      nagadNumber: config.nagadNumber !== undefined
        ? (isValidBdPhone(config.nagadNumber || '') ? normalizePhone(config.nagadNumber || '') : undefined)
        : store.supportConfig.nagadNumber,
      publicSiteUrl: sanitizedPublicUrl,
      updatedAt: new Date().toISOString()
    };
    saveStore(store);
    broadcastSSE('support:config', store.supportConfig);
    res.json({ ok: true, supportConfig: store.supportConfig });
  });

  // Customer item requests ("Request an item") — login required, admin can review.
  app.post('/api/item-requests', (req: Request, res: Response) => {
    const u = getSessionUser(req);
    if (!u || u.isDisabled) {
      res.status(401).json({ error: 'Please log in or sign up first. / আগে লগইন বা সাইন আপ করুন।', code: 'login_required' });
      return;
    }
    if (rateLimited(`itemreq:${clientIp(req)}:${u.id}`, 10, 60 * 60_000)) { tooMany(res); return; }
    const productName = cleanStr((req.body || {}).productName, 200);
    const details = cleanStr((req.body || {}).details, 1000);
    if (!productName) { res.status(400).json({ error: 'Product name is required. / পণ্যের নাম লিখুন।' }); return; }
    const entry = {
      id: `REQ-${Date.now()}`,
      userId: u.id,
      customerName: u.name,
      customerPhone: u.type === 'phone' ? u.identifier : undefined,
      productName,
      details,
      createdAt: new Date().toISOString()
    };
    store.itemRequests = [entry, ...(store.itemRequests || [])].slice(0, 1000);
    audit('item_request', `customer:${u.identifier}`, `Item requested: ${productName}${details ? ` — ${details}` : ''}`);
    saveStore(store);
    res.status(201).json({ ok: true, request: entry });
  });

  app.get('/api/item-requests', (req: Request, res: Response) => {
    const u = getSessionUser(req);
    if (!u || u.isDisabled) { res.status(401).json({ error: 'Please log in first.' }); return; }
    const list = isAdminUser(u) ? (store.itemRequests || []) : (store.itemRequests || []).filter((r) => r.userId === u.id);
    res.json({ ok: true, requests: list });
  });

  app.post('/api/support/chat', async (req: Request, res: Response) => {
    // AI assistant is for signed-in customers only (admin/agents included).
    const chatUser = getSessionUser(req);
    if (!chatUser || chatUser.isDisabled) {
      res.status(401).json({
        error: 'Please log in or sign up to use the AI assistant. / AI সহকারী ব্যবহার করতে আগে লগইন বা সাইন আপ করুন।',
        code: 'login_required'
      });
      return;
    }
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

    if (!message || !message.trim() || message.length > 1000) {
      res.status(400).json({ error: 'Message text is required (max 1000 characters).' });
      return;
    }
    if (rateLimited(`chat:${clientIp(req)}`, 60, 10 * 60_000)) { tooMany(res); return; }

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

    const replyLang = detectReplyLang(rawMsg, language);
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
      const q = replyLang === 'bn' ? prod.quality : (prod.qualityEn || prod.quality);
      const wi = replyLang === 'bn' ? prod.whatsIncluded : (prod.whatsIncludedEn || prod.whatsIncluded);
      const bf = replyLang === 'bn' ? prod.benefits : (prod.benefitsEn || prod.benefits);
      if (q) lines.push(`⭐ ${pl[1]}: ${q}`);
      if (wi) lines.push(`📦 ${pl[2]}: ${wi}`);
      if (bf) lines.push(`✅ ${pl[3]}: ${bf}`);
      lines.push(replyLang === 'bn' ? (prod.stockStatus === 'in_stock' ? '📦 স্টকে আছে' : prod.stockStatus === 'limited' ? `📦 স্টক সীমিত${prod.stockLeft ? `: ${prod.stockLeft}টি বাকি` : ''}` : '📦 প্রি-অর্ডার') : (prod.stockStatus === 'in_stock' ? '📦 In stock' : prod.stockStatus === 'limited' ? `📦 Limited stock${prod.stockLeft ? `: ${prod.stockLeft} left` : ''}` : '📦 Pre-order'));
      if (!q && !wi && !bf) {
        const desc = replyLang === 'bn' ? prod.description : (prod.descriptionEn || prod.description);
        const feats = replyLang === 'bn' ? prod.features : (prod.featuresEn?.length ? prod.featuresEn : prod.features);
        if (desc) lines.push(desc);
        if (feats?.length) lines.push(feats.map((f) => `• ${f}`).join('\n'));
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
      // --- Own orders / history (server-side, privacy: only this user's orders; admin all, agent own sales) ---
      const myOrders = store.orders.filter((o) => {
        if (isAdminUser(chatUser)) return true;
        if (o.customerId && o.customerId === chatUser.id) return true;
        const ident = chatUser.identifier.trim().toLowerCase();
        if (o.walletKey && o.walletKey.toLowerCase() === ident) return true;
        if (chatUser.type === 'phone' && normalizePhone(o.customerPhone || '') === normalizePhone(chatUser.identifier)) return true;
        if (chatUser.role === 'agent' && (o.sellerId === chatUser.id || (o.items || []).some((it) => it.sellerId === chatUser.id))) return true;
        return false;
      }).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      const statusLabel = (st: string) => replyLang === 'bn'
        ? ({ pending: 'অপেক্ষমাণ (নিশ্চিত করা হয়নি)', confirmed: 'নিশ্চিত হয়েছে, ডেলিভারির পথে/প্রস্তুত হচ্ছে', delivered: 'ডেলিভারি হয়ে গেছে', cancelled: 'বাতিল হয়েছে' } as Record<string,string>)[st] || st
        : ({ pending: 'Pending (not confirmed yet)', confirmed: 'Confirmed, being prepared/on the way', delivered: 'Delivered', cancelled: 'Cancelled' } as Record<string,string>)[st] || st;
      const orderLine = (o: Order) => {
        const items = (o.items && o.items.length ? o.items.map((it) => `${it.productTitle} ×${it.quantity}`).join(', ') : `${o.productTitle} ×${o.quantity}`);
        const date = o.createdAt ? new Date(o.createdAt).toLocaleDateString(replyLang === 'bn' ? 'bn-BD' : 'en-GB', { timeZone: 'Asia/Dhaka' }) : '';
        return replyLang === 'bn'
          ? `📦 অর্ডার #${o.id}\n• পণ্য: ${items}\n• অবস্থা: ${statusLabel(o.status)}\n• মোট: ${taka(o.totalAmount)} (ডেলিভারি চার্জ ${taka(o.deliveryCharge)})\n• পেমেন্ট: ${o.paymentMethod === 'cod' ? 'ক্যাশ অন ডেলিভারি' : o.paymentMethod === 'bkash' ? 'বিকাশ' : o.paymentMethod === 'nagad' ? 'নগদ' : o.paymentMethod}${o.paymentTrxId ? ` · লেনদেন নম্বর: ${o.paymentTrxId}` : ''}\n• তারিখ: ${date} · জেলা: ${o.district}`
          : `📦 Order #${o.id}\n• Items: ${items}\n• Status: ${statusLabel(o.status)}\n• Total: ${taka(o.totalAmount)} (delivery ${taka(o.deliveryCharge)})\n• Payment: ${o.paymentMethod === 'cod' ? 'Cash on Delivery' : o.paymentMethod}${o.paymentTrxId ? ` · TrxID: ${o.paymentTrxId}` : ''}\n• Date: ${date} · District: ${o.district}`;
      };
      const isGreeting=/^(হেলো|হ্যালো|hello|hi|hey|আসসালামু আলাইকুম|assalamu alaikum|সালাম)[\s!।.]*$/i.test(rawMsg.trim());
      if(isGreeting){
        return replyLang==='bn'?'জি স্যার, আপনাকে কীভাবে সাহায্য করতে পারি?'
        :replyLang==='bn-latn'?'Ji sir, apnake kivabe sahajjo korte pari?'
        :'Yes sir, how may I help you?';
      }
      const damageIntent=has('ড্যামেজ','damage','damaged','ভাঙা','ভেঙে','নষ্ট','ছেঁড়া','broken');
      const refundIntent=has('রিফান্ড চাই','refund chai','refund want','টাকা ফেরত চাই','refund korun','রিফান্ড করুন');
      const cancelIntent=has('অর্ডার বাতিল','বাতিল করতে চাই','বাতিল করুন','cancel order','order cancel','cancel korte chai');
      const lateIntent=has('ডেলিভারি দেরি','দেরি হচ্ছে','দেরি হয়ে','এখনো আসেনি','এখনো আসে নাই','কবে আসবে','late delivery','delivery late','ekhono aseni','ekhono ase nai');
      const notReceivedIntent=has('পণ্য পাইনি','পাইনি','পাই নাই','পৌঁছায়নি','পৌঁছায় নাই','not received','did not receive','pai nai','paini');
      if(damageIntent||refundIntent||cancelIntent||lateIntent||notReceivedIntent){
        const oid=(rawMsg.toUpperCase().match(/ORD[-_]?\d+/i)||[])[0];
        const ord=oid?myOrders.find(o=>o.id.toUpperCase().replace(/[-_]/g,'')===oid.toUpperCase().replace(/[-_]/g,'')):myOrders[0];
        if(!ord) return replyLang==='bn'?'জি স্যার, দুঃখিত। টিকেট তৈরি করতে আপনার অর্ডার নম্বরটা লিখুন, আর কি সমস্যা হয়েছে বলুন। আমি সাথে সাথে এডমিনকে জানিয়ে দিবো।':'Yes sir, sorry about that. Please write your order number and the problem, and I will notify the admin right away.';
        const ticketType=damageIntent?'damage':refundIntent?'refund':cancelIntent?'cancel':notReceivedIntent?'not_received':'late_delivery'; const t=createSupportTicket(chatUser,ticketType,rawMsg,ord); saveStore(store);
        return replyLang==='bn'
          ?`জি স্যার, দুঃখিত। আপনার ${damageIntent?'ড্যামেজ রিপোর্ট':refundIntent?'রিফান্ড আবেদন':cancelIntent?'অর্ডার বাতিলের আবেদন':notReceivedIntent?'পণ্য না পাওয়ার অভিযোগ':'ডেলিভারি দেরির অভিযোগ'} নেওয়া হয়েছে।\n• টিকেট নম্বর: ${t.id}\n• অর্ডার: #${ord.id} — ${ord.productTitle}\nএডমিন${t.agentIds.length?' ও সংশ্লিষ্ট এজেন্ট':''}কে মেসেজ দিয়ে জানানো হয়েছে।${t.refundAmount?`\nরিফান্ড অনুমোদন হলে পাবেন ${t.refundAmount}৳ (দামের ৩০% বাদ দিয়ে)।`:''}\nঅবস্থা বদলালে Messages-এ জানিয়ে দেওয়া হবে।`
          :`Yes sir, sorry about that. Your ${damageIntent?'damage report':refundIntent?'refund request':cancelIntent?'cancellation request':notReceivedIntent?'not-received report':'late delivery report'} is received.\n• Ticket: ${t.id}\n• Order: #${ord.id} — ${ord.productTitle}\nAdmin${t.agentIds.length?' and the relevant agent':''} have been notified.${t.refundAmount?`\nIf approved, refund is ${t.refundAmount}৳ (price minus 30%).`:''}`;
      }
      if(has('বিকাশ','bkash','নগদ','nagad')&&has('পেমেন্ট','payment','করা যাবে','যাবে','pay','চলে','আছে','করবো','করতে')){
        const num=has('নগদ','nagad')&&!has('বিকাশ','bkash')?cfg.nagadNumber:cfg.bkashNumber;
        const name=has('নগদ','nagad')&&!has('বিকাশ','bkash')?'নগদ':'বিকাশ';
        return replyLang==='bn'
          ?`হ্যাঁ স্যার, ${name}ে পেমেন্ট করা যাবে।${isRealBdNumber(num)?`\nদোকানের ${name} নম্বর: ${num}`:''}\nঅর্ডারের সময় চেকআউটে ${name} বেছে নিলে কোন নম্বরে কত টাকা পাঠাতে হবে দেখানো হবে। টাকা পাঠিয়ে আপনার নম্বর ও TrxID দিলেই হবে। PIN বা OTP কাউকে দিবেন না। ক্যাশ অন ডেলিভারিও আছে — পণ্য হাতে পেয়ে টাকা দিতে পারবেন।`
          :`Yes sir, you can pay with ${name==='নগদ'?'Nagad':'bKash'}.${isRealBdNumber(num)?`\nShop number: ${num}`:''}\nAt checkout, choose ${name==='নগদ'?'Nagad':'bKash'} and you will see which number to send how much to. Then enter your sender number and TrxID. Never share PIN or OTP. Cash on Delivery is also available.`;
      }
      if(has('অফার','offer','স্পিন','spin','ফ্রি পণ্য','free product','টোকেন','token','পাওয়ার','energy','গিফট','gift','কুপন','coupon','promo','প্রোমো','রেফারেল','referral','invite','ইনভাইট')){
        return replyLang==='bn'
          ?'জি স্যার, আমাদের দোকানে কুপন বা গিফ্টের কোনো সিস্টেম নেই। পণ্যের দাম যেটা দেখানো আছে সেটাই, আর ১৫০০৳ বা তার বেশি অর্ডারে ডেলিভারি ফ্রি।'
          :'Sir, our shop has no coupon or gift system. Product prices are as shown, and delivery is free on orders of 1500৳ or more.';
      }
      // Specific order number lookup
      const idTokens = rawMsg.toUpperCase().match(/[A-Z]{2,}[-_]?\d{3,}|\b\d{5,}\b/g) || [];
      if (idTokens.length) {
        const norm = (x: string) => x.toUpperCase().replace(/[-_\s]/g, '');
        const foundOrder = myOrders.find((o) => idTokens.some((t) => norm(o.id) === norm(t) || norm(o.id).includes(norm(t))));
        if (foundOrder) return orderLine(foundOrder);
        if (has('অর্ডার','order','ট্র্যাক','track','status','অবস্থা')) {
          return replyLang === 'bn'
            ? `দুঃখিত, এই অর্ডার নম্বরটা আপনার অ্যাকাউন্টে খুঁজে পাইনি। 🙏 নম্বরটা ঠিক করে আবার লিখুন, অথবা "আমার অর্ডার" লিখলে আপনার সব অর্ডার দেখিয়ে দিচ্ছি।`
            : `Sorry, I could not find that order number in your account. 🙏 Check the number and try again, or write "my orders" and I will list your orders.`;
        }
      }
      // History / my orders
      if (has('আমার অর্ডার','my order','history','হিস্ট্রি','হিস্টোরি','আগের অর্ডার','সব অর্ডার','order list','অর্ডার দেখ','অর্ডারগুলো')) {
        if (!myOrders.length) return replyLang === 'bn'
          ? '📦 আপনার অ্যাকাউন্টে এখনো কোনো অর্ডার নেই। পণ্য বেছে অর্ডার করলে আপনার অর্ডারের তথ্য এখানে দেখতে পাবেন।'
          : '📦 You have no orders in your account yet. After you order, your history will show here.';
        const list = myOrders.slice(0, 5).map((o) => `• #${o.id} — ${o.productTitle} — ${statusLabel(o.status)} — ${taka(o.totalAmount)}`).join('\n');
        return replyLang === 'bn'
          ? `📦 আপনার সাম্প্রতিক অর্ডার (${myOrders.length}টি):\n${list}\nকোনো অর্ডারের বিস্তারিত জানতে অর্ডার নম্বর লিখুন।`
          : `📦 Your recent orders (${myOrders.length}):\n${list}\nWrite an order number for full details.`;
      }
      // Account / settings help
      if (has('পাসওয়ার্ড','password','সেটিং','settings','ভাষা বদল','language change','প্রোফাইল','profile','অ্যাকাউন্ট','account','লগইন','login','সাইন আপ','sign up')) {
        return replyLang === 'bn'
          ? '⚙️ সাহায্য:\n• ভাষা: প্রোফাইলে ভাষার বাটনে চাপ দিলে ১০৯টি ভাষা পাবেন, পছন্দেরটি বেছে নিন।\n• পাসওয়ার্ড ও নিরাপত্তা: প্রোফাইল → সেটিংস → অ্যাকাউন্ট নিরাপত্তা।\n• ঠিকানা ও অর্ডার: প্রোফাইলের ঠিকানা ও আমার অর্ডার অংশে পাবেন।\nকোনটি করতে চান লিখুন, ধাপে ধাপে বলে দিচ্ছি।'
          : '⚙️ Help:\n• Language: tap the language button in Profile — 109 languages to choose from.\n• Password/security: Profile → Settings (gear) → Account security.\n• Addresses/orders: Addresses and My Orders in Profile.\nTell me which one and I will guide you step by step.';
      }
      // Cash on Delivery (before delivery, so 'Cash on Delivery' is not
      // mistaken for a delivery-time question; mixed questions understood)
      if (has('ক্যাশ অন','cash on','cod','হাতে পেয়ে','পরে টাকা','টাকা কখন','আগে টাকা','pay after','payment after','টাকা দিবো না','টাকা দেবো না')) {
        if (loc && replyLang !== 'bn' && replyLang !== 'en') return loc.cod;
        return replyLang === 'bn'
          ? '✅ হ্যাঁ, ক্যাশ অন ডেলিভারি আছে। আগে টাকা দিতে হবে না — পণ্য হাতে পেয়ে দেখে তারপর টাকা দিলেই হবে।'
          : replyLang === 'bn-latn'
          ? '✅ Ha, Cash on Delivery ache. Age taka dite hobe na — product hate peye dekhe tarpor taka dilei hobe.'
          : '✅ Yes, Cash on Delivery is available. You do not pay in advance — pay only after receiving and checking your parcel.';
      }
      // Delivery area / time / charge (understands mixed questions like
      // 'ঢাকার বাহিরে দেওয়া will go')
      if (has('ডেলিভারি','delivery','ঢাকার বাহির','ঢাকার বাইরে','ঢাকার ভিতর','ঢাকার ভেতর','সারাদেশ','সারা দেশ','সারা বাংলাদেশ','জেলায়','এলাকায়','বাহিরে দেও','বাইরে দেও','কতদিন','কত দিন','পৌঁছ','ডেলিভারি চার্জ','delivery charge','outside dhaka','inside dhaka','nationwide','kotodine','dhakar baire','dhakar vitore','kobe asbe','kobe pabo')) {
        if (loc && replyLang !== 'bn' && replyLang !== 'en') return loc.delivery;
        return replyLang === 'bn'
          ? '🚚 হ্যাঁ, সারা বাংলাদেশে ডেলিভারি দেওয়া হয়। সাধারণত ২–৫ কর্মদিবস লাগে।\n• ঢাকার ভিতরে ডেলিভারি চার্জ ৬০৳\n• গাজীপুর ও নারায়ণগঞ্জে ১০০৳\n• অন্য সব জেলায় ১২০৳\n১৫০০৳ বা তার বেশি অর্ডারে ডেলিভারি সম্পূর্ণ ফ্রি। অর্ডারের সময় আপনার এলাকা অনুযায়ী চার্জটি দেখানো হবে।'
          : replyLang === 'bn-latn'
          ? '🚚 Ha, saradesh e delivery deya hoy. Sadharonoto 2-5 kormodibos lage.\n• Dhakar vitore delivery charge 60 taka\n• Gazipur o Narayanganj e 100 taka\n• Onno sob jelay 120 taka\n1500 taka ba tar beshi ordere delivery sompurno free. Order er somoy apnar elaka onujayi charge ta dekhano hobe.'
          : '🚚 Yes, we deliver all over Bangladesh, usually within 2–5 working days.\n• Inside Dhaka: 60৳\n• Gazipur and Narayanganj: 100৳\n• All other districts: 120৳\nDelivery is free on orders of 1500৳ or more. The charge for your area is shown when you order.';
      }
      if (loc) {
        if (has('রিফান্ড','refund','ফেরত','return','রিটার্ন','استرداد','إرجاع','रिफंड','रिटर्न','رقم واپسی','واپسی','reembolso','remboursement','rückerstattung','возврат','退款','返金','환불')) return loc.refund;
        if (has('ক্যাশ অন','cash on','cod','الدفع عند الاستلام','कैश ऑन','کیش آن')) return loc.cod;
        if (has('ডেলিভারি','delivery','التوصيل','डिलीवरी','ڈیلیوری','kotodine','kobe asbe','entrega','livraison','lieferung','доставка','配送','配達','배송')) return loc.delivery;
        if (has('বিকাশ','নগদ','bkash','nagad','পেমেন্ট','payment','الدفع','पेमेंट','ادائیگی')) return loc.payment;
        if (has('অফার','offer','promotion','العروض','ऑफ़र','آفر')) return loc.offers;
        if (has('হ্যালো','hello','hi','আসসালামু','مرحب','नमस्ते','السلام','assalamu','hola','bonjour','hallo','здравствуйте','您好','こんにちは','안녕하세요')) return loc.greeting;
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
          ? '🏷️ কুপন বা গিফ্টের কোনো সিস্টেম নেই। পণ্যের ছাড়ের দাম পণ্যের উপরেই দেখানো আছে, আর ১৫০০৳ বা তার বেশি অর্ডারে ডেলিভারি ফ্রি।'
          : '🏷️ There is no coupon or gift system. Discounted prices are shown on the products, and delivery is free on orders of 1500৳ or more.';
      }
      // COD
      if (has('ক্যাশ অন','cash on','cod','হাতে পেয়ে','পরে টাকা')) {
        return isBn
          ? '✅ হ্যাঁ, ক্যাশ অন ডেলিভারি আছে। আগে টাকা দিতে হবে না — পণ্য হাতে পেয়ে দেখে তারপর টাকা দিলেই হবে।'
          : '✅ Yes, Cash on Delivery is available. Pay after receiving and checking your parcel.';
      }
      // Delivery
      if (has('ডেলিভারি','delivery','কতদিন','কত দিন','পৌঁছ')) {
        return isBn
          ? '🚚 হ্যাঁ, সারা বাংলাদেশে ডেলিভারি দেওয়া হয়। সাধারণত ২–৫ কর্মদিবস লাগে। ঢাকার ভিতরে ৬০৳, গাজীপুর ও নারায়ণগঞ্জে ১০০৳, অন্য জেলায় ১২০৳। ১৫০০৳ বা তার বেশি অর্ডারে ডেলিভারি ফ্রি।'
          : '🚚 Yes, we deliver all over Bangladesh within 2–5 working days. Inside Dhaka 60৳, Gazipur/Narayanganj 100৳, other districts 120৳; free on orders of 1500৳ or more.';
      }
      // Payment bKash/Nagad
      if (has('বিকাশ','নগদ','bkash','nagad','পেমেন্ট','payment','টাকা পাঠা','send money')) {
        return isBn
          ? (isRealBdNumber(cfg.bkashNumber) || isRealBdNumber(cfg.nagadNumber)
              ? `💳 বিকাশ ও নগদে পেমেন্ট করা যাবে। চেকআউটে বিকাশ/নগদ বেছে নিলে কোন নম্বরে কত টাকা পাঠাতে হবে তা স্পষ্ট দেখানো হবে — যার পণ্য, টাকা তারই বিকাশে যাবে, আর এডমিনের পার্সেন্টেজ থাকলে সেটাও আলাদা করে দেখানো হবে। টাকা পাঠিয়ে আপনার নম্বর ও TrxID দিন।\nদোকানের বিকাশ: ${cfg.bkashNumber || '-'} · নগদ: ${cfg.nagadNumber || '-'}`
              : '💳 হ্যাঁ স্যার, বিকাশ/নগদে পেমেন্ট করা যাবে। চেকআউটে বিকাশ/নগদ বেছে নিলে কোন নম্বরে কত টাকা পাঠাতে হবে দেখানো হবে। ক্যাশ অন ডেলিভারিও আছে।')
          : (isRealBdNumber(cfg.bkashNumber) || isRealBdNumber(cfg.nagadNumber)
              ? `💳 bKash and Nagad are accepted. At checkout you will see exactly which number to send how much to — payment goes to the product owner's own bKash, with any admin percentage shown separately. Then enter your sender number and TrxID.\nShop bKash: ${cfg.bkashNumber || '-'} · Nagad: ${cfg.nagadNumber || '-'}`
              : '💳 Yes sir, bKash/Nagad payment is available. At checkout you will see which number to send how much to. Cash on Delivery is also available.');
      }
      // Order status
      if (has('অর্ডার','order','ট্র্যাক','track','status','অবস্থা')) {
        if (myOrders.length > 0) return orderLine(myOrders[0]) + (replyLang === 'bn' ? '\nসব অর্ডার দেখতে "আমার অর্ডার" লিখুন।' : '\nWrite "my orders" to see all.');
        return replyLang === 'bn'
          ? '📦 আপনার অ্যাকাউন্টে এখনো অর্ডার নেই। অর্ডার নম্বর থাকলে লিখুন, খুঁজে দেখছি।'
          : '📦 No orders in your account yet. If you have an order number, write it and I will look it up.';
      }
      // Wallet / credit
      if (has('ওয়ালেট','wallet','ক্রেডিট','credit','ব্যালেন্স','balance')) {
        const bal = store.wallets[chatUser.identifier.trim().toLowerCase()]?.balance ?? customerContext?.creditBalance ?? 0;
        return isBn
          ? `👛 আপনার ওয়ালেট ক্রেডিট ব্যালেন্স: ${taka(bal)}। চেকআউটের সময় ক্রেডিট ব্যবহারের অপশন চালু করলে মোট দাম থেকে বাদ যাবে।`
          : `👛 Your wallet credit balance is ${taka(bal)}. Enable credit at checkout to deduct it from your total.`;
      }
      // Greeting
      if (has('হ্যালো','আসসালামু','সালাম') || /\b(hello|hi|hey|assalamu alaikum)\b/.test(msg)) {
        return isBn
          ? 'জি স্যার, আপনাকে কীভাবে সাহায্য করতে পারি?'
          : 'Hello! 👋 Welcome to Market places. Tell me which product you are looking for, or ask about delivery, payment or refunds.';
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
        return honestFallback(replyLang, cfg);
      }
      const contactLine = cfg.supportPhone || cfg.supportWhatsapp
        ? (isBn ? `\nসরাসরি কথা বলতে হেল্পলাইন: ${cfg.supportPhone || '-'} · WhatsApp: ${cfg.supportWhatsapp || '-'}` : `\nFor a human, helpline: ${cfg.supportPhone || '-'} · WhatsApp: ${cfg.supportWhatsapp || '-'}`)
        : '';
      return isBn
        ? `দুঃখিত, এই বিষয়ে আমার কাছে সঠিক তথ্য নেই। 🙏 অনুমান করে ভুল তথ্য দিতে চাই না।\nআপনি পণ্যের নাম লিখে দাম ও বিস্তারিত জানতে পারেন। অথবা ডেলিভারি, ক্যাশ অন ডেলিভারি, বিকাশ/নগদ পেমেন্ট ও রিফান্ড সম্পর্কে জিজ্ঞেস করতে পারেন।${contactLine}`
        : `Sorry, I don't have accurate information about that. 🙏 I don't want to guess and mislead you.\nYou can ask for a product by name, or about delivery, Cash on Delivery, bKash/Nagad payment and refunds.${contactLine}`;
    };

    const cleanReply = (text: string): string => text
      .split('\n')
      .filter((line) => !/(হেল্পলাইন|helpline|whatsapp)/i.test(line) || /\d{5,}/.test(line))
      .join('\n')
      .trim();
    if(/^(হেলো|হ্যালো|hello|hi|hey|আসসালামু আলাইকুম|assalamu alaikum|সালাম)[\s!।.]*$/i.test(rawMsg.trim())||/(ড্যামেজ|damage|ভাঙা|নষ্ট|রিফান্ড চাই|refund chai|অর্ডার বাতিল|বাতিল করতে|cancel order|ডেলিভারি দেরি|দেরি হচ্ছে|এখনো আসেনি|পণ্য পাইনি|পাইনি|not received|বিকাশ|bkash|নগদ|nagad)/i.test(rawMsg)){res.json({ok:true,reply:cleanReply(ruleReply()),agentName:cfg.agentName});return;}
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.json({ ok: true, reply: cleanReply(ruleReply()), agentName: cfg.agentName });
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
Reply ONLY in ${langName} — the language the customer just wrote in — fully and naturally, like a professional customer-service person. Never mix languages or insert random words from another language (only brand names bKash, Nagad, Cash on Delivery and product names may stay as they are). If the customer mixes languages, still reply in one clean language: Bengali script means pure Bengali, English means pure English, Roman Bengali means Roman Bengali. Be polite, concise, with short bullet points when listing steps.
Shop facts you must use exactly:
- Cash on Delivery is available; pay after receiving the parcel.
- bKash and Nagad are accepted; at checkout the customer sees exactly which number to send how much to (payment goes to the product owner's own bKash/Nagad, any admin percentage is shown separately), then enters sender number and TrxID.
- Delivery: all over Bangladesh in 2-5 working days. Inside Dhaka 60 BDT, Gazipur/Narayanganj 100 BDT, all other districts 120 BDT; free delivery on orders of 1500 BDT or more; the charge is shown at checkout.
- Refund policy: customer must give the order number and describe the problem. Refund amount is the product price minus 30% (customer receives 70%; e.g. 1000 BDT product -> 700 BDT refund). Admin approves, then it is credited to the wallet balance.
- When asked about a product, answer with its price, quality (মান), what is included (কি কি আছে) and benefits (সুবিধা) from the catalog below.
- Never invent prices, stock, order IDs or promises. If you do not know or cannot do something, say naturally in the customer's language that you don't have accurate information about that and don't want to guess (e.g. Bengali: দুঃখিত, এই বিষয়ে আমার কাছে সঠিক তথ্য নেই। অনুমান করে ভুল তথ্য দিতে চাই না।), and offer the helpline/WhatsApp only if a number is given above.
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
        reply: cleanReply(replyText || ruleReply()),
        agentName: cfg.agentName
      });
    } catch (err: unknown) {
      console.error('Gemini Support AI error, using built-in replies:', err instanceof Error ? err.message : err);
      res.json({ ok: true, reply: cleanReply(ruleReply()), agentName: cfg.agentName });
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
      <li>Processing Cash-on-Delivery (COD) orders.</li>
      <li>Order status, refund applications with order number, and customer support.</li>
      <li>Preventing fraud and unauthorized access. We never sell personal data to third-party ad brokers.</li>
      <li>Order records (order number, items, amount, payment method, delivery name/phone/address, status and refund history) are kept for order service, dispute handling and legal purposes. Only the shop admin can view/export the full customer history; agents see only their own orders, with customer details masked unless the admin grants permission.</li>
    </ul>
    <h2>3. Data Retention &amp; Deletion</h2>
    <p>You can permanently delete your Market places account inside the app under <strong>Settings → Delete Account</strong> or via our web portal at <a href="/delete-account">/delete-account</a>.</p>
    <h2 id="cookies">4. Cookie Policy</h2>
    <p>We use only required cookies and browser storage: a secure httpOnly session cookie (<strong>mp_session</strong>) keeps you logged in, and local storage remembers your language, country and preferences (for example personalised recommendations on/off). We do not use advertising or cross-site tracking cookies. Required cookies cannot be turned off in the shop because login would not work; you can clear them anytime in your browser settings, which will log you out.</p>
    <h2>5. Contact Developer</h2>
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
      <li>Orders typically arrive within 2–5 working days nationwide. Delivery fee: inside Dhaka ৳60; Gazipur/Narayanganj ৳100; other districts ৳120. Orders of ৳1,500+ qualify for free delivery.</li>
      <li>Customers may inspect package integrity upon delivery under Cash on Delivery rules.</li>
    </ul>
    <h2>2. Wallet Credits &amp; Returns</h2>
    <ul>
      <li>There is no coupon or gift system in this shop.</li>
      <li>If there is a problem with an order, apply for a refund with the order number and the issue. If approved, the refund is the product price minus 30% (70% back), credited to the wallet.</li>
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
    app.use('/api', (_req: Request, res: Response) => {
      res.status(404).json({ ok: false, error: 'Not found' });
    });
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    app.use('/api', (_req: Request, res: Response) => {
      res.status(404).json({ ok: false, error: 'Not found' });
    });
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, {
      dotfiles: 'deny', index: false,
      setHeaders: (res, filePath) => {
        if (filePath.includes(`${path.sep}assets${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        else if (/\.(png|jpg|jpeg|webp|svg|ico)$/i.test(filePath)) res.setHeader('Cache-Control', 'public, max-age=604800');
        else if (filePath.endsWith('index.html')) res.setHeader('Cache-Control', 'no-cache');
      }
    }));
    let indexCache = '';
    app.get('*', (req, res) => {
      try {
        if (!indexCache) indexCache = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
        const isBot = BOT_RE.test(String(req.headers['user-agent'] || ''));
        res.setHeader('Cache-Control', 'no-cache');
        const seo = injectSeo(indexCache, req.path, isBot); res.status(seo.status).type('html').send(seo.html);
      } catch {
        res.sendFile(path.join(distDir, 'index.html'));
      }
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: (e?: unknown) => void) => {
    console.error('Unhandled error:', err instanceof Error ? err.message : 'unknown');
    if (!res.headersSent) res.status(500).json({ error: 'সার্ভারে সমস্যা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।' });
  });

  const httpServer = app.listen(PORT, HOST, () => {
    console.log(`Market places server running on http://${HOST}:${PORT}`);
  });
  httpServer.headersTimeout = 30000;
  httpServer.requestTimeout = 60000;
  httpServer.keepAliveTimeout = 5000;
}

startServer().catch((err) => {
  console.error('Server startup error:', err);
  process.exit(1);
});
