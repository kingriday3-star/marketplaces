import React, { useState } from 'react';
import { Product, Order, User, AgentApplication, RefundClaim } from '../types';
import { formatTaka } from '../utils/bengali';
import {
  X,
  Package,
  ShoppingBag,
  TrendingUp,
  Plus,
  Edit3,
  Trash2,
  Phone,
  MapPin,
  CheckCircle,
  Clock,
  ExternalLink,
  ShieldCheck,
  Store,
  Check,
  AlertCircle,
  ArrowLeft,
  Lock,
  KeyRound,
  Mail,
  Truck,
  CheckCircle2,
  FileSpreadsheet,
  Download,
  Bot,
  RefreshCw,
  Wallet,
  Search,
  Users,
  AlertTriangle,
  TrendingDown,
  LayoutDashboard,
} from 'lucide-react';
import {
  isAuthorizedAdminEmail,
  ADMIN_DEFAULT_EMAIL,
  setCurrentUser,
  authenticateWithServer,
  fetchAdminAuthStatus,
  setupInitialAdminPassword,
  hasAuthToken,
  fetchAuthEmailStatus
} from '../utils/auth';
import { playOrderAlertSound } from '../utils/orderAlert';
import { exportOrdersToCSV } from '../utils/csvExport';
import { AdminAnalyticsDashboard } from './AdminAnalyticsDashboard';
import { AgentManagement } from './AgentManagement';
const CustomerHistory = React.lazy(() => import('./CustomerHistory').then(m => ({ default: m.CustomerHistory })));
import { SupportTicketsList } from './SupportTicketsList';
import { getProductTitle, getCategoryName, getLocalizedStoredProductTitle } from '../utils/i18n';
import { useSavedLanguage } from '../hooks/useSavedLanguage';
import { submitRefundClaim } from '../utils/realtimeClient';

interface AdminPanelModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  products: Product[];
  orders: Order[];
  agentApplications: AgentApplication[];
  onApproveAgent: (applicationId: string) => void;
  onRejectAgent: (applicationId: string) => void;
  onApproveProduct: (productId: string) => void;
  onRejectProduct: (productId: string) => void;
  onAddProduct: () => void;
  onEditProduct: (product: Product) => void;
  onDeleteProduct: (productId: string) => void;
  onUpdateOrderStatus: (orderId: string, status: Order['status'], trackingStep?: 1 | 2 | 3 | 4, cancelReason?: string) => void;
  onDeleteOrder: (orderId: string) => void;
  onAdminLoginSuccess?: (user: User) => void;
  initialTab?: 'analytics' | 'products' | 'orders' | 'agents' | 'approvals' | 'refunds' | 'history';
  refundClaims?: RefundClaim[];
  onUpdateRefundClaim?: (
    claimId: string,
    status: RefundClaim['status'],
    refundCreditAmount?: number,
    adminNote?: string
  ) => void;
  onOpenSupportAiSetup?: () => void;
}

export const AdminPanelModal: React.FC<AdminPanelModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  products,
  orders,
  agentApplications,
  onApproveAgent,
  onRejectAgent,
  onApproveProduct,
  onRejectProduct,
  onAddProduct,
  onEditProduct,
  onDeleteProduct,
  onUpdateOrderStatus,
  onDeleteOrder,
  onAdminLoginSuccess,
  initialTab = 'analytics',
  refundClaims = [],
  onUpdateRefundClaim,
  onOpenSupportAiSetup
}) => {
  const [activeTab, setActiveTab] = useState<'analytics' | 'products' | 'orders' | 'agents' | 'approvals' | 'refunds' | 'history' | 'damage'>(initialTab as any);
  const [navKey, setNavKey] = useState('Dashboard');
  const language = useSavedLanguage();
  const [orderFilter, setOrderFilter] = useState<'all' | 'pending' | 'confirmed' | 'delivered' | 'cancelled'>('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [ownerFilter, setOwnerFilter] = useState('all');
  const [refundNotice, setRefundNotice] = useState('');
  const [deletingOrderId, setDeletingOrderId] = useState<string | null>(null);
  const [deletingProductId, setDeletingProductId] = useState<string | null>(null);
  const [cancellingOrder, setCancellingOrder] = useState<Order | null>(null);
  const [cancelReasonText, setCancelReasonText] = useState('This product is currently out of stock.');
  const [cancelError, setCancelError] = useState('');
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [refundNotes, setRefundNotes] = useState<Record<string, string>>({});
  const [refundAmounts, setRefundAmounts] = useState<Record<string, string>>({});

  const handleExportCSV = (targetOrders: Order[] = orders, filterName = 'all') => {
    if (!targetOrders || targetOrders.length === 0) {
      setExportNotice('No order data available to download.');
      setTimeout(() => setExportNotice(null), 3500);
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const fileName = `marketplaces_customer_orders_${filterName}_${today}.csv`;
    const success = exportOrdersToCSV(targetOrders, fileName);
    if (success) {
      setExportNotice(`Bookkeeping CSV for ${targetOrders.length} orders downloaded successfully!`);
      setTimeout(() => setExportNotice(null), 4000);
    }
  };

  // Sync initialTab when changed
  React.useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  // Security Gate State (Server-verified Bearer session + first-run setup support)
  const [authEmail, setAuthEmail] = useState(currentUser?.identifier || ADMIN_DEFAULT_EMAIL);
  const [authPassword, setAuthPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [needsInitialSetup, setNeedsInitialSetup] = useState(false);
  const [emailOtpStatus, setEmailOtpStatus] = useState<{ emailConfigured: boolean; provider: string; smsConfigured?: boolean; smsProvider?: string; lastSmsSend?: { at: string; provider: string; ok: boolean; errorCategory?: string } | null; lastSend?: { at: string; provider: string; ok: boolean; errorCategory?: string } | null } | null>(null);

  const isVerifiedOwner = Boolean(
    currentUser && isAuthorizedAdminEmail(currentUser.identifier) && hasAuthToken()
  );

  React.useEffect(() => {
    if (!isOpen || isVerifiedOwner) return;
    let mounted = true;
    fetchAdminAuthStatus().then((status) => {
      if (mounted) {
        setNeedsInitialSetup(status.needsInitialSetup);
      }
    });
    return () => {
      mounted = false;
    };
  }, [isOpen, isVerifiedOwner]);

  React.useEffect(() => {
    if (!isOpen || !isVerifiedOwner) return;
    let mounted = true;
    fetchAuthEmailStatus().then((status) => {
      if (mounted) setEmailOtpStatus(status);
    });
    return () => { mounted = false; };
  }, [isOpen, isVerifiedOwner]);

  if (!isOpen) return null;

  const handleAdminAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');

    const cleanEmail = authEmail.trim().toLowerCase();
    const cleanPass = authPassword;

    if (!isAuthorizedAdminEmail(cleanEmail)) {
      setAuthError('Not allowed! This Gmail is not an authorized admin.');
      return;
    }

    if (cleanPass.length < 6) {
      setAuthError('Password must be at least 6 characters.');
      return;
    }

    if (needsInitialSetup) {
      if (cleanPass !== confirmPassword) {
        setAuthError('Passwords do not match. Please enter the same password.');
        return;
      }
      setIsVerifying(true);
      const setupRes = await setupInitialAdminPassword(cleanEmail, cleanPass);
      setIsVerifying(false);
      if (setupRes.error || !setupRes.user) {
        setAuthError(setupRes.error || 'Could not set up the admin password.');
        return;
      }
      setCurrentUser(setupRes.user);
      setAuthPassword('');
      setConfirmPassword('');
      setNeedsInitialSetup(false);
      onAdminLoginSuccess?.(setupRes.user);
      return;
    }

    setIsVerifying(true);
    const res = await authenticateWithServer(cleanEmail, cleanPass);
    setIsVerifying(false);

    if (res.needsInitialSetup) {
      setNeedsInitialSetup(true);
      setAuthError('Set the admin password for the first time.');
      return;
    }

    if (res.error || !res.user) {
      setAuthError(res.error || 'Wrong admin password! Please try again.');
      return;
    }

    setCurrentUser(res.user);
    setAuthPassword('');
    onAdminLoginSuccess?.(res.user);
  };

  // Show strict server-backed Owner Verification Gate whenever Bearer session is missing
  if (!isVerifiedOwner) {
    return (
      <div className="mp-modal-root fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-white dark:bg-slate-900 sm:bg-slate-950/80 sm:backdrop-blur-xs overflow-y-auto">
        <div className="relative w-full min-h-[100dvh] sm:min-h-0 sm:max-w-md bg-white dark:bg-slate-900 rounded-none sm:rounded-3xl shadow-none sm:shadow-2xl border-0 sm:border border-slate-200 dark:border-slate-800 overflow-hidden sm:my-4 p-6 sm:p-8 animate-in fade-in duration-200">
          {/* Header with Back button */}
          <div className="flex items-center justify-between mb-4">
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 active:scale-95 flex items-center justify-center transition-all cursor-pointer"
              title="Go back"
              aria-label="Back"
            >
              <ArrowLeft className="w-4 h-4 stroke-[2.5]" />
            </button>
            <button
              onClick={onClose}
              className="p-1 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="text-center space-y-3 mb-6">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center mx-auto shadow-lg shadow-emerald-500/20">
              <ShieldCheck className="w-9 h-9" />
            </div>
            <h3 className="text-lg font-black text-slate-900 dark:text-white">
              {needsInitialSetup ? 'Admin Password Setup (First Time)' : 'Super Admin Verification'}
            </h3>
            <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 rounded-2xl text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed text-center">
              {needsInitialSetup ? (
                <>
                  <strong>First setup:</strong> Set a strong password for your authorized admin account.
                </>
              ) : (
                <>
                  <strong>Security policy:</strong> This admin control panel is only for the authorized owner or manager.
                </>
              )}
            </div>
          </div>

          {authError && (
            <div className="p-3 mb-4 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded-xl text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{authError}</span>
            </div>
          )}

          <form onSubmit={handleAdminAuthSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Admin Gmail
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="email"
                  required
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="admin@gmail.com"
                  className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-base sm:text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 shadow-xs caret-emerald-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                {needsInitialSetup ? 'New Admin Password (at least 6 characters)' : 'Admin Security Password'}
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder="Enter your secret admin password"
                  className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-base sm:text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 shadow-xs caret-emerald-600"
                />
              </div>
            </div>

            {needsInitialSetup && (
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Confirm Password
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Enter the same password again"
                    className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-base sm:text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 shadow-xs caret-emerald-600"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={isVerifying}
              className="w-full py-3 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95 disabled:opacity-50"
            >
              <Lock className="w-4 h-4" />
              <span>
                {isVerifying
                  ? 'Verifying...'
                  : needsInitialSetup
                  ? 'Set Password and Enter'
                  : 'Verify and Enter Admin Panel'}
              </span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Counts for tab badges
  const pendingAgentCount = agentApplications.filter((a) => a.status === 'pending').length;
  const pendingProductCount = products.filter((p) => p.approvalStatus === 'pending').length;
  const pendingRefundCount = refundClaims.filter((r) => r.status === 'pending').length;

  const filteredOrders = orders.filter((o) => {
    if (orderFilter !== 'all' && o.status !== orderFilter) return false;
    if (orderSearch.trim()) {
      const q = orderSearch.trim().toLowerCase();
      return (
        o.id.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerPhone.toLowerCase().includes(q) ||
        o.productTitle.toLowerCase().includes(q) ||
        (o.paymentTrxId && o.paymentTrxId.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const productOwners = Array.from(
    new Map(
      products
        .filter((p) => p.sellerRole === 'agent' && p.sellerId)
        .map((p) => [p.sellerId as string, p.sellerName || 'Agent'])
    ).entries()
  );
  const filteredProducts = products.filter((p) => {
    if (ownerFilter === 'admin' && p.sellerRole === 'agent') return false;
    if (ownerFilter !== 'all' && ownerFilter !== 'admin' && p.sellerId !== ownerFilter) return false;
    if (!productSearch.trim()) return true;
    const q = productSearch.trim().toLowerCase();
    return (
      p.title.toLowerCase().includes(q) ||
      (p.titleEn && p.titleEn.toLowerCase().includes(q)) ||
      p.category.toLowerCase().includes(q) ||
      (p.sellerName && p.sellerName.toLowerCase().includes(q))
    );
  });

  return (
    <div data-no-translate className="mp-modal-root mp-admin-dark fixed inset-0 z-50 flex items-center justify-center p-0 bg-[#0b0b12] overflow-hidden text-slate-100">
      <div className="relative w-full h-[100dvh] max-w-[1440px] bg-[#0b0b12] overflow-hidden flex animate-in fade-in duration-200">
        
        <div className="relative flex flex-row flex-1 min-h-0 w-full">
        {/* One page: sidebar + dashboard always together, phone too */}
        <aside className="static w-[122px] sm:w-[220px] lg:w-[264px] shrink-0 bg-[#0e0e17] border-r border-white/10 flex flex-col min-h-0">
          <div className="px-2 sm:px-4 pt-3 sm:pt-4 pb-2.5 sm:pb-3 flex items-center justify-start gap-1.5 sm:gap-2">
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-gradient-to-br from-violet-500 to-blue-500 flex items-center justify-center shrink-0"><ShieldCheck className="w-4 h-4 text-white" /></span>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] sm:text-sm font-black leading-tight truncate">Market places</div>
              <div className="text-[9px] tracking-[0.14em] sm:tracking-[0.22em] text-slate-500 font-bold">ADMIN PANEL</div>
            </div>
          </div>
          <nav className="flex-1 overflow-y-auto overflow-x-hidden px-1.5 sm:px-3 pb-3 scrollbar-none">
            {([
              ['OVERVIEW', [['analytics','Dashboard','Dashboard',LayoutDashboard,0]]],
              ['SHOP', [
                ['products','Products','Products',Package,products.length],
                ['orders','Pending','Pending',Clock,orders.filter(o=>o.status==='pending').length],
                ['orders','Delivery','Delivery',Truck,orders.filter(o=>o.status==='confirmed'||o.status==='delivered').length],
                ['refunds','Refund','Refund',RefreshCw,pendingRefundCount],
                ['agents','Agents','Agents',Users,pendingAgentCount],
                ['damage','Damage Report','⚠️ Report',AlertTriangle,0],
                ['products','Product Edit','Edit',Edit3,0],
                ['analytics','Market / Down','Market',TrendingDown,0],
              ]],
              ['OTHER', [
                ['approvals','Product Approval','Approval',CheckCircle,pendingProductCount],
                ['history','Customer History','History',FileSpreadsheet,0],
              ]],
            ] as const).map(([group,items])=>(
              <div key={group} className="mt-4 first:mt-1">
                <div className="px-2 pb-1.5 text-[8px] sm:text-[10px] font-bold tracking-[0.14em] text-slate-500">{group}</div>
                <div className="space-y-0.5">
                {items.map(([tab,label,shortLabel,Icon,count])=>(
                  <button key={label} onClick={()=>{setActiveTab(tab as any); setNavKey(label);}}
                    className={`relative w-full pl-2 pr-1.5 sm:pl-3 sm:pr-2.5 py-1.5 sm:py-2 rounded-lg text-[11px] leading-none sm:text-[13px] sm:leading-normal font-semibold flex flex-row items-center justify-start gap-1.5 sm:gap-2.5 whitespace-nowrap cursor-pointer ${navKey===label ? 'bg-white/10 text-violet-300' : 'text-slate-400 hover:bg-white/5 hover:text-white'}`}>
                    {navKey===label && <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-full bg-violet-500" />}
                    <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                    <span className="flex-1 text-left truncate"><span className="sm:hidden">{shortLabel}</span><span className="hidden sm:inline">{label}</span></span>
                    {count>0 && <span className="static shrink-0 min-w-4 h-4 sm:min-w-5 sm:h-5 px-0.5 sm:px-1 rounded-full bg-blue-600 text-white text-[9px] sm:text-[10px] font-black flex items-center justify-center">{String(count)}</span>}
                  </button>
                ))}
                </div>
              </div>
            ))}
          </nav>
          <div className="p-2 sm:p-3 border-t border-white/10 flex flex-row items-center gap-1.5 sm:gap-2">
            <span className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-500 to-cyan-400 text-white text-xs font-black flex items-center justify-center shrink-0">A</span>
            <div className="flex-1 min-w-0">
              <div className="text-[11px] sm:text-xs font-bold truncate">Admin</div>
              <div className="text-[10px] text-slate-500">Verified Owner</div>
            </div>
            <button onClick={onClose} aria-label="Go back" title="Go back" className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 flex items-center justify-center cursor-pointer"><ArrowLeft className="w-4 h-4" /></button>
          </div>
        </aside>

        <div className="flex-1 min-w-0 flex flex-col min-h-0 bg-[#0b0b12]">
          {/* Top bar */}
          <div className="flex items-center gap-1.5 sm:gap-3 px-2 sm:px-6 py-2.5 sm:py-3 border-b border-white/5">
            <label className="flex-1 min-w-0 max-w-md flex items-center gap-1.5 bg-[#151522] border border-white/10 rounded-full px-2.5 sm:px-3.5 py-2">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input value={productSearch} onChange={e=>{setProductSearch(e.target.value); if(e.target.value) setActiveTab('products');}} placeholder="Search products…" className="w-full min-w-0 bg-transparent outline-none text-xs sm:text-sm text-white placeholder:text-slate-500" />
            </label>
            <button onClick={onAddProduct} className="shrink-0 px-3 sm:px-4 py-2 rounded-full bg-gradient-to-r from-violet-600 to-blue-600 text-white text-xs sm:text-sm font-black flex items-center gap-1.5 cursor-pointer"><Plus className="w-4 h-4" /><span className="hidden sm:inline">New Product</span><span className="sm:hidden">Add</span></button>
            <button onClick={onClose} aria-label="Close" className="shrink-0 w-9 h-9 rounded-full bg-white/5 hover:bg-white/10 text-slate-300 flex items-center justify-center cursor-pointer"><X className="w-5 h-5" /></button>
          </div>

        {/* Tab Body */}
        <div className="admin-tab-body p-2 sm:p-6 overflow-y-auto overflow-x-hidden flex-1 min-w-0 space-y-3 sm:space-y-4 bg-[#0b0b12] text-slate-100">
          
          {/* TAB 1: Analytics Dashboard */}
          {activeTab === 'analytics' && (
            <>
            {/* Admin-only: email OTP setup note (customers never see this) */}
            <details className="rounded-2xl border border-white/10 bg-[#14141f] text-xs text-slate-300">
              <summary className="px-4 py-2.5 font-bold flex items-center gap-1.5 cursor-pointer list-none">
                <Mail className="w-4 h-4 text-violet-300" />
                <span>Sign-up OTP Email {emailOtpStatus ? (emailOtpStatus.emailConfigured ? '— On' : '— Not set up yet') : '— Checking…'}</span>
                <span className="ml-auto text-slate-500">Details</span>
              </summary>
              <div className="px-4 pb-4 space-y-1.5">
              {emailOtpStatus && (
                <p className="leading-relaxed">
                  {emailOtpStatus.emailConfigured
                    ? <>OTP email provider: <b>{emailOtpStatus.provider === 'gmail_smtp' ? 'Gmail SMTP' : emailOtpStatus.provider}</b>
                      {emailOtpStatus.lastSend
                        ? <> · Last attempt: {emailOtpStatus.lastSend.ok ? 'Success ✅' : `Failed ❌ (${emailOtpStatus.lastSend.errorCategory || 'send_failed'})`} · {new Date(emailOtpStatus.lastSend.at).toLocaleString()}</>
                        : ' · No code send attempted yet'}</>
                    : 'OTP email is not set up yet.'}
                  {(emailOtpStatus.provider === 'gmail_smtp' || !emailOtpStatus.emailConfigured) && (
                    <>
                      <br /><b>Important:</b> Render <b>free</b> service blocks Gmail SMTP ports (465/587), so only <code className="font-mono font-bold">GMAIL_APP_PASSWORD</code> will not send codes. Free solution — Brevo (HTTPS):
                      <br />1. Open a free account at brevo.com and verify your Gmail as sender
                      <br />2. Create a key in Brevo → SMTP &amp; API → API Keys
                      <br />3. Add in Render → market-placesbd → Environment: <code className="font-mono font-bold">BREVO_API_KEY</code> = that key (sender will be the <code className="font-mono font-bold">GMAIL_USER</code>Gmail)
                      <br />4. Press Save, rebuild, and deploy. Never share the key/password in chat.
                    </>
                  )}
                </p>
              )}
              {emailOtpStatus && (
                <p className="leading-relaxed pt-1.5 mt-1.5 border-t border-current/15">
                  📱 <b>SMS code (mobile OTP / password reset):</b>{' '}
                  {emailOtpStatus.smsConfigured
                    ? <>On ✅ provider: <b>{emailOtpStatus.smsProvider}</b>
                      {emailOtpStatus.lastSmsSend
                        ? <> · Last attempt: {emailOtpStatus.lastSmsSend.ok ? 'Success ✅' : `Failed ❌ (${emailOtpStatus.lastSmsSend.errorCategory || 'send_failed'})`} · {new Date(emailOtpStatus.lastSmsSend.at).toLocaleString()}</>
                        : ' · No SMS send attempted yet'}</>
                    : <>Not set up yet ⚠️ — customers are honestly told SMS is not set up and to use Gmail code; no fake SMS is sent.
                      <br /><b>To enable low-cost Bangladesh SMS</b> (open an account with a gateway like BulkSMSBD / Greenweb, buy an SMS pack, then set in Render → market-placesbd → Environment):
                      <br />• BulkSMSBD: <code className="font-mono font-bold">SMS_PROVIDER</code>=bulksmsbd, <code className="font-mono font-bold">SMS_API_KEY</code>=your key, <code className="font-mono font-bold">SMS_SENDER_ID</code>=sender ID
                      <br />• Greenweb: <code className="font-mono font-bold">SMS_PROVIDER</code>=greenweb, <code className="font-mono font-bold">SMS_API_KEY</code>=token
                      <br />• MSG91: <code className="font-mono font-bold">MSG91_AUTH_KEY</code> + <code className="font-mono font-bold">MSG91_TEMPLATE_ID</code> · Twilio: <code className="font-mono font-bold">TWILIO_ACCOUNT_SID</code> + <code className="font-mono font-bold">TWILIO_AUTH_TOKEN</code> + <code className="font-mono font-bold">TWILIO_PHONE_NUMBER</code>
                      <br />• Other gateway: <code className="font-mono font-bold">SMS_API_URL</code> (inside {'{apiKey} {sender} {to} {message} {code}'} can be used) + <code className="font-mono font-bold">SMS_API_KEY</code> + <code className="font-mono font-bold">SMS_SENDER_ID</code>
                      <br />Then Save, rebuild, and deploy. Never share the key in chat — set it in Render yourself.</>}
                </p>
              )}
              </div>
            </details>
            <AdminAnalyticsDashboard
              orders={orders}
              products={products}
              agentApplications={agentApplications}
              refundClaims={refundClaims}
              onExportCSV={handleExportCSV}
              onAddProduct={onAddProduct}
              onSwitchTab={setActiveTab}
              onEditProduct={onEditProduct}
              onDeleteProduct={onDeleteProduct}
            />
            </>
          )}

          {activeTab === 'history' && <React.Suspense fallback={<div className="p-4 text-sm">Loading…</div>}><CustomerHistory /></React.Suspense>}
          {activeTab === 'damage' && <SupportTicketsList />}

          {/* TAB 2: Orders List with GPS Maps & Bookkeeping Export */}
          {activeTab === 'orders' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3 flex-wrap pb-2 border-b border-slate-200 dark:border-slate-700">
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-xs font-semibold">
                    {(['all', 'pending', 'confirmed', 'delivered', 'cancelled'] as const).map((status) => (
                      <button
                        key={status}
                        onClick={() => setOrderFilter(status)}
                        className={`px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                          orderFilter === status
                            ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-bold'
                            : 'text-slate-500 hover:text-slate-900'
                        }`}
                      >
                        {status === 'all' && 'All'}
                        {status === 'pending' && 'Pending'}
                        {status === 'confirmed' && 'Confirmed'}
                        {status === 'delivered' && 'Delivered'}
                        {status === 'cancelled' && 'Cancelled'}
                      </button>
                    ))}
                  </div>

                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 rounded-lg text-[11px] font-bold">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                    <span>Live sync active</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {/* Export to CSV Button */}
                  <button
                    type="button"
                    onClick={() => handleExportCSV(filteredOrders, orderFilter)}
                    disabled={orders.length === 0}
                    className="px-3.5 py-1.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                    title="Download customer order data as Excel/CSV for bookkeeping"
                  >
                    <FileSpreadsheet className="w-4 h-4 shrink-0" />
                    <span>Export to CSV ({String(filteredOrders.length)})</span>
                  </button>

                  {orderFilter !== 'all' && orders.length > filteredOrders.length && (
                    <button
                      type="button"
                      onClick={() => handleExportCSV(orders, 'all')}
                      className="px-2.5 py-1.5 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-200 font-semibold text-xs rounded-xl flex items-center gap-1 cursor-pointer transition-colors"
                      title="Export all orders"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>All ({String(orders.length)})</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => playOrderAlertSound()}
                    className="px-2.5 py-1 bg-orange-50 hover:bg-orange-100 dark:bg-slate-800 dark:hover:bg-slate-750 text-[#fb7701] font-bold text-xs rounded-lg border border-orange-200 dark:border-slate-750 flex items-center gap-1 cursor-pointer transition-colors"
                    title="Test new order bell sound"
                  >
                    <span>Sound Test</span>
                  </button>
                </div>
              </div>

              {/* Orders Search Bar */}
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Search by order ID, customer name, phone, product or TrxID..."
                  className="w-full pl-9 pr-8 py-2 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:border-[#fb7701]"
                />
                {orderSearch && (
                  <button
                    type="button"
                    onClick={() => setOrderSearch('')}
                    className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Export Success Notification Banner */}
              {exportNotice && (
                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-800 rounded-xl text-xs text-emerald-800 dark:text-emerald-200 font-bold flex items-center justify-between gap-2 animate-in fade-in">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>{exportNotice}</span>
                  </div>
                  <button
                    onClick={() => setExportNotice(null)}
                    className="text-emerald-700 dark:text-emerald-300 hover:text-emerald-900 p-0.5"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {filteredOrders.length === 0 ? (
                <div className="p-12 text-center text-xs text-slate-500">
                  No orders found.
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredOrders.map((order) => (
                    <div
                      key={order.id}
                      className="p-4 bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xs space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <h5 className="font-bold text-sm text-slate-900 dark:text-white">
                              {order.customerName}
                            </h5>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                order.status === 'delivered' || order.trackingStep === 4
                                  ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                                  : order.trackingStep === 3
                                  ? 'bg-purple-100 dark:bg-purple-950 text-purple-800 dark:text-purple-300'
                                  : order.trackingStep === 2
                                  ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
                                  : order.trackingStep === 1 || order.status === 'confirmed'
                                  ? 'bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300'
                                  : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              {order.status === 'delivered' || order.trackingStep === 4
                                ? '4. Delivery complete'
                                : order.trackingStep === 3
                                ? '3. On the way (ready for delivery)'
                                : order.trackingStep === 2
                                ? '2. Packaging in progress'
                                : order.trackingStep === 1 || order.status === 'confirmed'
                                ? '1. Accepted and confirmed'
                                : 'Pending (new order)'}
                            </span>
                          </div>
                          <div className="flex items-center gap-3 text-xs text-slate-500 mt-1">
                            <span className="flex items-center gap-1">
                              <Phone className="w-3.5 h-3.5 text-slate-400" />
                              <a href={`tel:${order.customerPhone}`} className="hover:underline font-mono">
                                {order.customerPhone}
                              </a>
                            </span>
                            <span>·</span>
                            <span>{order.district}</span>
                          </div>
                        </div>

                        <div className="text-right space-y-0.5">
                          <span className="text-base font-black text-[#fb7701] block">
                            {formatTaka(order.totalAmount)}
                          </span>
                          <span
                            className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              order.paymentMethod === 'bkash'
                                ? 'bg-pink-100 dark:bg-pink-950/60 text-[#E2136E] dark:text-pink-300'
                                : order.paymentMethod === 'nagad'
                                ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                                : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {order.paymentMethod === 'bkash'
                              ? 'bKash'
                              : order.paymentMethod === 'nagad'
                              ? 'Nagad'
                              : 'Cash on Delivery'}
                          </span>
                          {(order.paymentMethod === 'bkash' || order.paymentMethod === 'nagad') &&
                            (order.paymentTrxId || order.paymentSenderPhone) && (
                              <div className="text-[10px] font-mono text-slate-600 dark:text-slate-300">
                                {order.paymentSenderPhone && <span>{order.paymentSenderPhone}</span>}
                                {order.paymentTrxId && <span> · TrxID: {order.paymentTrxId}</span>}
                              </div>
                            )}
                        </div>
                      </div>

                      <div className="p-2.5 bg-slate-50 dark:bg-slate-850 rounded-xl text-xs text-slate-600 dark:text-slate-300">
                        <strong>Product:</strong> {getLocalizedStoredProductTitle(order.productId, order.productTitle, language, products)} (Quantity: {String(order.quantity)})
                        <br />
                        <strong>Address:</strong> {order.deliveryAddress}
                        {order.notes && (
                          <div className="mt-1 text-slate-500">
                            <strong>Special note:</strong> {order.notes}
                          </div>
                        )}
                      </div>

                      {order.paymentSplits && order.paymentSplits.length > 0 && (
                        <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/30 rounded-xl text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
                          <strong>💰 Money split:</strong>
                          {order.paymentSplits.map((sp) => (
                            <div key={sp.ownerId}>
                              {sp.ownerId === 'admin' ? (
                                <span>{sp.ownerName}: total {formatTaka(sp.subtotal)} — all yours</span>
                              ) : (
                                <span>
                                  {sp.ownerName}: total {formatTaka(sp.subtotal)} — your {String(sp.commissionPercent)}% ={' '}
                                  <strong>{formatTaka(sp.adminAmount)}</strong>, agent <strong>{formatTaka(sp.agentAmount)}</strong>
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={async () => {
                          const res = await submitRefundClaim({
                            orderId: order.id,
                            customerName: order.customerName,
                            customerPhone: order.customerPhone,
                            walletKey: order.walletKey || order.customerPhone,
                            issueType: 'other',
                            description: `Admin marked refund — ${getLocalizedStoredProductTitle(order.productId, order.productTitle, language, products)}`,
                            requestedAmount: order.totalAmount
                          });
                          setRefundNotice(
                            res.ok
                              ? `Order ${order.id} moved to Refund ✅ See the Refund tab.`
                              : res.error || 'Could not add refund.'
                          );
                        }}
                        className="px-3 py-2 bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold text-xs rounded-xl cursor-pointer"
                      >
                        ↩️ Request refund for this order
                      </button>
                      {refundNotice && <p className="text-xs font-bold text-emerald-700">{refundNotice}</p>}

                      {order.location && (
                        <div className="flex items-center gap-2">
                          <a
                            href={order.location.mapUrl || `https://www.google.com/maps?q=${order.location.lat},${order.location.lng}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-lg text-xs font-bold border border-emerald-200 transition-colors"
                          >
                            <MapPin className="w-3.5 h-3.5 text-red-500" />
                            <span>View live GPS location on Google Maps</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      )}

                      {/* Unified Single Order Processing Control */}
                      <div className="p-3 bg-slate-50 dark:bg-slate-850 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2.5">
                        <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200">
                          <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                            <Truck className="w-4 h-4" />
                            <span>Order processing control:</span>
                          </span>
                          <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200 font-extrabold">
                            Step: {order.trackingStep || (order.status === 'delivered' ? 4 : order.status === 'confirmed' ? 2 : 1)}/4
                          </span>
                        </div>

                        {/* Single Unified Option: Dropdown + Advance Button */}
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                          <div className="relative flex-1">
                            <select
                              value={
                                order.status === 'delivered' || order.trackingStep === 4
                                  ? 4
                                  : order.trackingStep === 3
                                  ? 3
                                  : order.trackingStep === 2
                                  ? 2
                                  : order.trackingStep === 1 || order.status === 'confirmed'
                                  ? 1
                                  : 0
                              }
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                if (val === 1) onUpdateOrderStatus(order.id, 'confirmed', 1);
                                else if (val === 2) onUpdateOrderStatus(order.id, 'confirmed', 2);
                                else if (val === 3) onUpdateOrderStatus(order.id, 'confirmed', 3);
                                else if (val === 4) onUpdateOrderStatus(order.id, 'delivered', 4);
                              }}
                              className="w-full py-2.5 px-3 bg-white dark:bg-slate-800 border-2 border-[#fb7701]/40 rounded-xl text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-[#fb7701] cursor-pointer shadow-xs"
                            >
                              <option value={0}>Pending (new order)</option>
                              <option value={1}>1. Accept (received and confirmed)</option>
                              <option value={2}>2. Packaging (processing)</option>
                              <option value={3}>3. On the way (out for delivery)</option>
                              <option value={4}>4. Delivery complete</option>
                            </select>
                          </div>

                          {order.status !== 'delivered' && (
                            <button
                              type="button"
                              onClick={() => {
                                const current = order.trackingStep || (order.status === 'confirmed' ? 2 : 1);
                                if (current < 4) {
                                  const nextStep = (current + 1) as 1 | 2 | 3 | 4;
                                  const newStatus = nextStep === 4 ? 'delivered' : 'confirmed';
                                  onUpdateOrderStatus(order.id, newStatus, nextStep);
                                }
                              }}
                              className="py-2.5 px-3.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer active:scale-95 whitespace-nowrap"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Move to next step →</span>
                            </button>
                          )}
                        </div>

                        {/* Order Cancellation Status or Reject Button */}
                        <div className="pt-2 border-t border-slate-200 dark:border-slate-700/80 flex items-center justify-between gap-2">
                          {order.status === 'cancelled' ? (
                            <div className="flex-1 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-xl p-2 text-xs text-red-700 dark:text-red-300">
                              <span className="font-extrabold flex items-center gap-1">
                                <span>❌ This order was cancelled</span>
                              </span>
                              {order.cancelReason && (
                                <p className="mt-0.5 text-[11px] text-red-600 dark:text-red-400">
                                  <strong>Reason:</strong> {order.cancelReason}
                                </p>
                              )}
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setCancellingOrder(order);
                                setCancelReasonText('This product is currently out of stock.');
                              }}
                              className="px-3 py-1.5 bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:hover:bg-red-950/80 text-red-600 dark:text-red-300 rounded-xl text-xs font-bold border border-red-200 dark:border-red-800 transition-colors cursor-pointer flex items-center gap-1.5"
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>Cancel / Reject Order</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[10px] text-slate-400 font-mono">ID: {order.id}</span>
                        {deletingOrderId === order.id ? (
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] font-bold text-red-600">Sure?</span>
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteOrder(order.id);
                                setDeletingOrderId(null);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] font-bold cursor-pointer"
                            >
                              Yes, delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingOrderId(null)}
                              className="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold cursor-pointer"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setDeletingOrderId(order.id)}
                            className="text-red-500 hover:text-red-700 text-xs font-bold px-2 py-1 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: Products Management */}
          {activeTab === 'products' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-700 flex-wrap">
                <span className="text-xs font-bold text-slate-500">
                  {filteredProducts.length} / {products.length} products
                </span>
                <button
                  onClick={onAddProduct}
                  className="px-3.5 py-1.5 bg-[#fb7701] hover:bg-[#e65100] text-white font-bold text-xs rounded-xl shadow-xs flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Product</span>
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-3 bg-orange-50 dark:bg-orange-950/30 rounded-2xl">
                  <div className="text-lg font-black text-[#fb7701]">{String(products.length)}</div>
                  <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">Total Products</div>
                </div>
                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 rounded-2xl">
                  <div className="text-lg font-black text-emerald-600">{String(products.filter((p) => p.sellerRole !== 'agent').length)}</div>
                  <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">My (Admin) Products</div>
                </div>
                <div className="p-3 bg-purple-50 dark:bg-purple-950/30 rounded-2xl">
                  <div className="text-lg font-black text-purple-600">{String(products.filter((p) => p.sellerRole === 'agent').length)}</div>
                  <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">Agent Products</div>
                </div>
              </div>
              <select
                value={ownerFilter}
                onChange={(e) => setOwnerFilter(e.target.value)}
                className="w-full px-3 py-2.5 text-sm font-bold bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:border-[#fb7701]"
              >
                <option value="all">All owners</option>
                <option value="admin">Only mine (Admin)</option>
                {productOwners.map(([id, ownerName]) => (
                  <option key={id} value={id}>
                    Agent: {ownerName} ({products.filter((p) => p.sellerId === id).length})
                  </option>
                ))}
              </select>

              {/* Products Search Bar */}
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="Search by product name, category or seller..."
                  className="w-full pl-9 pr-8 py-2 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:border-[#fb7701]"
                />
                {productSearch && (
                  <button
                    type="button"
                    onClick={() => setProductSearch('')}
                    className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {filteredProducts.map((p) => (
                  <div
                    key={p.id}
                    className="p-3 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center gap-3 shadow-xs"
                  >
                    <img
                      src={p.image}
                      alt={getProductTitle(p, language)}
                      className="w-16 h-16 rounded-xl object-cover shrink-0 bg-slate-100"
                    />
                    <div className="flex-1 min-w-0">
                      <h5 className="font-bold text-xs text-slate-900 dark:text-white truncate">
                        {getProductTitle(p, language)}
                      </h5>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-xs font-black text-[#fb7701]">
                          {formatTaka(p.price)}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {getCategoryName(p.category, language)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                        <span className="text-[10px] bg-slate-100 dark:bg-slate-700 px-2 py-0.5 rounded-full text-slate-600 dark:text-slate-300 font-medium">
                          Seller: {p.sellerName || 'Market places'}
                        </span>
                        {typeof p.stockLeft === 'number' && (
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                              p.stockLeft === 0
                                ? 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                                : 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            Stock: {String(p.stockLeft)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => onEditProduct(p)}
                        className="p-2 text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg cursor-pointer"
                        title="Edit"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      {deletingProductId === p.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteProduct(p.id);
                              setDeletingProductId(null);
                            }}
                            className="px-2 py-1 bg-red-600 text-white text-[10px] font-bold rounded-md cursor-pointer"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingProductId(null)}
                            className="px-2 py-1 bg-slate-200 dark:bg-slate-700 text-[10px] font-bold rounded-md cursor-pointer"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setDeletingProductId(p.id)}
                          className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg cursor-pointer"
                          title="Delete"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 4: Agent & Seller Applications */}
          {activeTab === 'agents' && (
            <div className="space-y-3">
              <AgentManagement products={products} orders={orders} />
              <div className="p-3.5 bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 rounded-2xl text-xs text-purple-900 dark:text-purple-200">
                <h5 className="font-bold flex items-center gap-1.5 mb-1">
                  <Store className="w-4 h-4" />
                  <span>Agent / Seller Permission System:</span>
                </h5>
                <p className="text-[11px] leading-relaxed">
                  Applications from people who want to sell their own products with your permission appear below. Press "Approve" and they can upload products as a verified seller.
                </p>
              </div>

              {agentApplications.length === 0 ? (
                <div className="p-12 text-center text-xs text-slate-500 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700">
                  <Store className="w-10 h-10 text-slate-400 mx-auto mb-2" />
                  <span>No agent applications yet.</span>
                </div>
              ) : (
                <div className="space-y-3">
                  {agentApplications.map((app) => (
                    <div
                      key={app.id}
                      className="p-4 bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xs flex items-center justify-between gap-4 flex-wrap sm:flex-nowrap"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h5 className="font-bold text-sm text-slate-900 dark:text-white">
                            Shop: {app.shopName}
                          </h5>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              app.status === 'approved'
                                ? 'bg-emerald-100 text-emerald-800'
                                : app.status === 'rejected'
                                ? 'bg-red-100 text-red-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {app.status === 'approved' && 'Approved seller'}
                            {app.status === 'rejected' && 'Rejected'}
                            {app.status === 'pending' && 'Waiting for approval'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          Owner: <strong>{app.userName}</strong> | Phone: <a href={`tel:${app.userPhone}`} className="font-mono text-[#fb7701]">{app.userPhone}</a>
                        </p>
                        <p className="text-[11px] text-slate-400">
                          Category: {app.shopCategory} | Address: {app.address || 'Not given'}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {app.status !== 'approved' && (
                          <button
                            onClick={() => onApproveAgent(app.id)}
                            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Approve</span>
                          </button>
                        )}
                        {app.status !== 'rejected' && (
                          <button
                            onClick={() => onRejectAgent(app.id)}
                            className="px-3 py-2 bg-red-50 hover:bg-red-100 text-red-700 font-bold text-xs rounded-xl transition-colors cursor-pointer"
                          >
                            Reject
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 5: Pending Agent Product Approvals */}
          {activeTab === 'approvals' && (
            <div className="space-y-3">
              <p className="px-1 text-[11px] leading-relaxed text-slate-400 flex items-start gap-1.5">
                <CheckCircle className="w-3.5 h-3.5 mt-0.5 shrink-0 text-violet-300" />
                <span>Review agent products and make them live so customers can buy.</span>
              </p>

              {pendingProductCount === 0 ? (
                <div className="p-10 text-center text-xs text-slate-400 bg-[#14141f] rounded-3xl border border-dashed border-white/15">
                  <CheckCircle className="w-10 h-10 text-emerald-400 mx-auto mb-2" />
                  <span>No products waiting for approval. All products are live!</span>
                </div>
              ) : (
                <div className="space-y-3">
                  {products
                    .filter((p) => p.approvalStatus === 'pending')
                    .map((p) => (
                      <div
                        key={p.id}
                        className="p-4 bg-white dark:bg-slate-800 rounded-2xl border border-amber-300 dark:border-amber-800 shadow-xs flex items-center justify-between gap-4 flex-wrap sm:flex-nowrap"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={p.image}
                            alt={getProductTitle(p, language)}
                            className="w-18 h-18 rounded-xl object-cover shrink-0 bg-slate-100"
                          />
                          <div className="space-y-1 min-w-0">
                            <h5 className="font-bold text-sm text-slate-900 dark:text-white truncate">
                              {getProductTitle(p, language)}
                            </h5>
                            <span className="text-xs font-black text-[#fb7701] block">
                              {formatTaka(p.price)}
                            </span>
                            <p className="text-[11px] text-slate-500">
                              Seller agent: <strong>{p.sellerName || 'Agent'}</strong> | Category: {getCategoryName(p.category, language)}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            onClick={() => onApproveProduct(p.id)}
                            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Make Live on Marketplace</span>
                          </button>
                          <button
                            onClick={() => onRejectProduct(p.id)}
                            className="px-3 py-2 bg-red-50 hover:bg-red-100 text-red-700 font-bold text-xs rounded-xl transition-colors cursor-pointer"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 6: Refund Claims & AI Support Agent Setup */}
          {activeTab === 'refunds' && (
            <div className="space-y-4">
              {/* AI Support Agent Setup Launcher Card */}
              <div className="p-4 bg-gradient-to-r from-slate-900 to-slate-800 text-white rounded-2xl flex items-center justify-between gap-3 flex-wrap shadow-sm">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-[#fb7701] text-white flex items-center justify-center shrink-0">
                    <Bot className="w-6 h-6" />
                  </div>
                  <div>
                    <h5 className="font-black text-sm">Market places Support Center — AI Agent Control</h5>
                    <p className="text-[11px] text-slate-300 mt-0.5">
                      Customize support AI name, greeting, shop rules, helpline and WhatsApp number.
                    </p>
                  </div>
                </div>
                {onOpenSupportAiSetup && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenSupportAiSetup();
                    }}
                    className="px-4 py-2 bg-[#fb7701] hover:bg-[#e65100] text-white text-xs font-black rounded-xl shadow-sm flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                  >
                    <Bot className="w-4 h-4" />
                    <span>Open AI Support Setup</span>
                  </button>
                )}
              </div>

              {/* Refund Claims Management */}
              <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-2xl text-xs text-emerald-900 dark:text-emerald-200">
                <h5 className="font-bold flex items-center gap-1.5 mb-1">
                  <Wallet className="w-4 h-4" />
                  <span>Customer Refund Claims and Credit Balance Approval:</span>
                </h5>
                <p className="text-[11px] leading-relaxed">
                  Customer claims from "Guaranteed refund for any issue" appear here. Pressing "Approve & Credit Wallet" adds the amount directly to the customer Credit Balance.
                </p>
              </div>

              {refundClaims.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700">
                  <RefreshCw className="w-9 h-9 text-slate-400 mx-auto mb-2" />
                  <span>No refund claims yet.</span>
                </div>
              ) : (
                <div className="space-y-3">
                  {refundClaims.map((claim) => {
                    const amountValue =
                      refundAmounts[claim.id] !== undefined
                        ? refundAmounts[claim.id]
                        : String(claim.requestedAmount || 0);
                    const noteValue =
                      refundNotes[claim.id] !== undefined ? refundNotes[claim.id] : claim.adminNote || '';

                    return (
                      <div
                        key={claim.id}
                        className="p-4 bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xs space-y-3"
                      >
                        <div className="flex items-start justify-between gap-3 flex-wrap">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-black text-sm text-slate-900 dark:text-white">
                                {claim.customerName}
                              </span>
                              <span className="text-xs font-mono text-slate-500">{claim.customerPhone}</span>
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                  claim.status === 'approved' || claim.status === 'resolved'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : claim.status === 'rejected'
                                    ? 'bg-red-100 text-red-800'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {claim.status === 'pending' && 'Pending'}
                                {claim.status === 'approved' && 'Confirmed'}
                                {claim.status === 'resolved' && 'Resolved'}
                                {claim.status === 'rejected' && 'Rejected'}
                              </span>
                            </div>
                            {(claim.productPrice !== undefined || claim.refundAmount !== undefined) && (
                              <p className="text-xs bg-amber-50 dark:bg-amber-950/30 rounded-lg px-2.5 py-2">
                                💰 Calculation: product price {formatTaka(claim.productPrice || 0)} − 30% deduction {formatTaka(claim.deductionAmount || 0)} ={' '}
                                <strong>Customer gets {formatTaka(claim.refundAmount ?? claim.requestedAmount)}</strong>
                              </p>
                            )}
                            <p className="text-xs text-slate-600 dark:text-slate-300">
                              Order: <strong className="font-mono">{claim.orderId}</strong> | Issue:{' '}
                              <strong>{claim.issueType}</strong> | Requested:{' '}
                              <strong className="text-[#fb7701]">{formatTaka(claim.requestedAmount)}</strong>
                            </p>
                            <p className="text-xs text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-900 p-2 rounded-lg border border-slate-200 dark:border-slate-700">
                              {claim.description}
                            </p>
                            {(() => {
                              const ord = orders.find((o) => o.id === claim.orderId);
                              if (!ord?.paymentSplits?.length) return null;
                              return (
                                <div className="text-xs bg-amber-50 dark:bg-amber-950/30 p-2.5 rounded-lg space-y-1">
                                  <strong>↩️ Refund split (who refunds how much):</strong>
                                  {ord.paymentSplits.map((sp) => (
                                    <div key={sp.ownerId}>
                                      {sp.ownerId === 'admin' ? (
                                        <span>{sp.ownerName}: {formatTaka(sp.subtotal)} — you refund the full amount</span>
                                      ) : (
                                        <span>
                                          {sp.ownerName}: total {formatTaka(sp.subtotal)} — your share {formatTaka(sp.adminAmount)},
                                          agent share {formatTaka(sp.agentAmount)}
                                        </span>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              );
                            })()}
                          </div>
                        </div>

                        {claim.status === 'pending' && onUpdateRefundClaim && (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-700 items-center">
                            <div>
                              <label className="block text-[10px] font-bold text-slate-500 mb-1">
                                Wallet Credit Amount (৳)
                              </label>
                              <input
                                type="number"
                                min={0}
                                value={amountValue}
                                onChange={(e) =>
                                  setRefundAmounts((prev) => ({ ...prev, [claim.id]: e.target.value }))
                                }
                                className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg text-xs font-bold"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-slate-500 mb-1">
                                Admin Note (customer will see)
                              </label>
                              <input
                                type="text"
                                value={noteValue}
                                onChange={(e) =>
                                  setRefundNotes((prev) => ({ ...prev, [claim.id]: e.target.value }))
                                }
                                placeholder="e.g. Refund added to wallet"
                                className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg text-xs"
                              />
                            </div>
                            <div className="flex items-center gap-2 sm:justify-end sm:pt-4">
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateRefundClaim(
                                    claim.id,
                                    'approved',
                                    Math.max(0, Number(amountValue) || claim.requestedAmount || 0),
                                    noteValue || 'Approved & credited to wallet balance'
                                  )
                                }
                                className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-xs flex items-center gap-1 cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Approve and Credit Wallet</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateRefundClaim(
                                    claim.id,
                                    'rejected',
                                    0,
                                    noteValue || 'Claim did not meet refund verification policy'
                                  )
                                }
                                className="px-3 py-2 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold rounded-xl cursor-pointer"
                              >
                                Reject
                              </button>
                            </div>
                          </div>
                        )}

                        {claim.status === 'approved' && onUpdateRefundClaim && (
                          <button
                            type="button"
                            onClick={() => onUpdateRefundClaim(claim.id, 'resolved', claim.refundCreditAmount || 0, claim.adminNote || 'Refund completed')}
                            className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl cursor-pointer"
                          >
                            ✅ Mark Refund as Completed
                          </button>
                        )}
                        {claim.status !== 'pending' && claim.adminNote && (
                          <div className="text-[11px] text-slate-500">
                            <strong>Admin note:</strong> {claim.adminNote}
                            {claim.refundCreditAmount ? ` (${formatTaka(claim.refundCreditAmount)} credit added)` : ''}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

        </div>

        </div>
        </div>
      </div>

      {/* Cancellation Reason Modal */}
      {cancellingOrder && (
        <div className="mp-modal-root fixed inset-0 z-[60] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl p-5 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2 text-red-600">
                <AlertCircle className="w-5 h-5" />
                <h4 className="font-extrabold text-sm">Cancel Order and Give Reason</h4>
              </div>
              <button
                type="button"
                onClick={() => setCancellingOrder(null)}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-1 text-xs">
              <p className="font-bold text-slate-800 dark:text-slate-200">
                Customer: {cancellingOrder.customerName} ({cancellingOrder.customerPhone})
              </p>
              <p className="text-slate-500">
                Product: {getLocalizedStoredProductTitle(cancellingOrder.productId, cancellingOrder.productTitle, language, products)} (Total: {formatTaka(cancellingOrder.totalAmount)})
              </p>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
                Select or write the cancellation reason (customer will see it):
              </label>
              
              <div className="grid grid-cols-1 gap-1.5 text-xs">
                {[
                  'This product is currently out of stock.',
                  'Could not reach the given mobile number.',
                  'Delivery address is incomplete or outside coverage area.',
                  'Order cancelled at customer request.'
                ].map((reason, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setCancelReasonText(reason)}
                    className={`p-2 text-left rounded-lg border text-xs font-medium transition-colors ${
                      cancelReasonText === reason
                        ? 'bg-red-50 border-red-500 text-red-700 font-bold dark:bg-red-950/40 dark:text-red-300'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    • {reason}
                  </button>
                ))}
              </div>

              <textarea
                value={cancelReasonText}
                onChange={(e) => {
                  setCancelReasonText(e.target.value);
                  if (cancelError) setCancelError('');
                }}
                rows={2}
                placeholder="Write another specific reason..."
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white outline-none focus:border-red-500"
              />
              {cancelError && (
                <p className="text-[11px] font-bold text-red-600 dark:text-red-400">
                  {cancelError}
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setCancelError('');
                  setCancellingOrder(null);
                }}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs rounded-xl"
              >
                Go Back
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!cancelReasonText.trim()) {
                    setCancelError('Please write a cancellation reason.');
                    return;
                  }
                  setCancelError('');
                  onUpdateOrderStatus(cancellingOrder.id, 'cancelled', undefined, cancelReasonText.trim());
                  setCancellingOrder(null);
                }}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-xl shadow-md"
              >
                Confirm Cancellation
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
