/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import type {
  Product,
  Order,
  User,
  AppTheme,
  AgentApplication,
  CartItem,
  WalletAccount,
  RefundClaim,
  SupportAgentConfig,
  SellerPaymentInfo
} from './types';
import { INITIAL_PRODUCTS, CATEGORIES } from './data/initialProducts';
import { Header } from './components/Header';
import { ProductGridCard } from './components/ProductGridCard';
import { ProductDetailModal } from './components/ProductDetailModal';
import { TemuSearchModal } from './components/TemuSearchModal';
import { QuickOrderModal } from './components/QuickOrderModal';
import { OrderConfirmationModal } from './components/OrderConfirmationModal';
import { ProductFormModal } from './components/ProductFormModal';
import { AuthModal } from './components/AuthModal';
import { AdminPanelModal } from './components/AdminPanelModal';
import { AgentPortalModal } from './components/AgentPortalModal';
import { CartDrawer } from './components/CartDrawer';
import { CustomerOrdersModal } from './components/CustomerOrdersModal';
import { ProductReviewsModal } from './components/ProductReviewsModal';
import { PWAInstallModal } from './components/PWAInstallModal';
import { getProductRatingStats } from './utils/reviews';
import { OfflineBanner, testLiveInternetConnection } from './components/OfflineBlocker';
import { AppBottomNav } from './components/AppBottomNav';
import { UserProfileModal } from './components/UserProfileModal';
import { TemuCategoriesView } from './components/TemuCategoriesView';
import { TemuYouView } from './components/TemuYouView';
import { TemuCartView } from './components/TemuCartView';
import { TemuVariantSheet } from './components/TemuVariantSheet';
import { TemuMessagesModal, MessagesSubSection } from './components/TemuMessagesModal';
import { TemuSettingsModal } from './components/TemuSettingsModal';
import { LanguageSelectorModal } from './components/LanguageSelectorModal';
import { TrustProtectionModal, TrustProtectionTab } from './components/TrustProtectionModal';
import { SupportCenterModal } from './components/SupportCenterModal';
import { HelpArticlesModal } from './components/HelpArticlesModal';
import { SafetyCenterModal } from './components/SafetyCenterModal';
import { ReferralModal } from './components/ReferralModal';
import { captureRefFromUrl, referralFetch } from './utils/referral';
import { getCurrentUser, setCurrentUser, isAuthorizedAdminEmail } from './utils/auth';
import { getCartItemKey } from './utils/checkout';
import { parseDeepLinkFromLocation, productPath, categoryPath, OFFERS_PATH } from './utils/storeUrl';
import { formatTaka, toBengaliNumber } from './utils/bengali';
import { SupportedLanguage, getSavedLanguage, saveLanguage, LANGUAGE_CHANGE_EVENT, t, getProductTitle, isRtlLanguage, getBadgeLabel, getCategoryName, getProductDescription } from './utils/i18n';
import { useBackNavigation, ModalKey, NavTabKey } from './utils/useBackNavigation';
import { broadcastNewOrder, broadcastOrderUpdate, broadcastProductsUpdate, subscribeToNewOrders, playOrderAlertSound } from './utils/orderAlert';
import {
  fetchBootstrapState,
  getWalletKey,
  fetchWallet,
  claimPromoCredit,
  updateRefundClaim,
  pushOrderToServer,
  cancelOrderByCustomer,
  updateOrderOnServer,
  deleteOrderOnServer,
  saveProductOnServer,
  updateProductOnServer,
  deleteProductOnServer,
  submitAgentOnServer,
  updateAgentOnServer,
  connectRealtimeStream
} from './utils/realtimeClient';
import {
  Zap,
  Star,
  Clock,
  ChevronRight,
  ThumbsUp,
  ShoppingBag,
  ShieldCheck,
  CheckCircle2,
  Search,
  X,
  ArrowLeft,
  BellRing,
  Heart,
  ArrowUpDown,
  Flame
} from 'lucide-react';

const STORAGE_KEY_PRODUCTS = 'marketplaces_products_v2';
const STORAGE_KEY_ORDERS = 'marketplaces_orders_v2';
const STORAGE_KEY_AGENTS = 'marketplaces_agents_v2';
const STORAGE_KEY_CART = 'marketplaces_cart_v2';
const STORAGE_KEY_WISHLIST = 'marketplaces_wishlist_v1';
// v2: only products actually viewed in this version appear (stale v1 entries dropped).
const STORAGE_KEY_RECENT = 'marketplaces_recently_viewed_v2';
const STORAGE_KEY_MY_ORDERS = 'marketplaces_my_order_ids_v1';
const STORAGE_THEME = 'marketplaces_theme_v2';

export default function App() {
  // Language & Theme State
  const [language, setLanguage] = useState<SupportedLanguage>(() => getSavedLanguage());
  const [theme, setTheme] = useState<AppTheme>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_THEME);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {}
    return 'light';
  });

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language;
      document.documentElement.dir = isRtlLanguage(language) ? 'rtl' : 'ltr';
    }
  }, [language]);

  const handleLanguageChange = (newLang: SupportedLanguage) => {
    setLanguage(newLang);
    saveLanguage(newLang);
  };

  // Keep the whole app in sync when language is changed from
  // support / settings / profile toggles.
  useEffect(() => {
    const onLang = (e: Event) => {
      const code = (e as CustomEvent<string>).detail;
      if (code) setLanguage(code as SupportedLanguage);
    };
    window.addEventListener(LANGUAGE_CHANGE_EVENT, onLang);
    return () => window.removeEventListener(LANGUAGE_CHANGE_EVENT, onLang);
  }, []);

  const handleThemeToggle = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    try {
      localStorage.setItem(STORAGE_THEME, nextTheme);
    } catch {}
  };

  // Products State
  const [products, setProducts] = useState<Product[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_PRODUCTS);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return INITIAL_PRODUCTS;
  });

  // Orders State
  const [orders, setOrders] = useState<Order[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_ORDERS);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  // Agent Applications State
  const [agentApplications, setAgentApplications] = useState<AgentApplication[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_AGENTS);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [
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
    ];
  });

  // Cart State
  const [cartItems, setCartItems] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_CART);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  // Save changes to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(products));
    } catch {}
  }, [products]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_ORDERS, JSON.stringify(orders));
    } catch {}
  }, [orders]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_AGENTS, JSON.stringify(agentApplications));
    } catch {}
  }, [agentApplications]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_CART, JSON.stringify(cartItems));
    } catch {}
  }, [cartItems]);

  // Wishlist, Recently Viewed & Local Order IDs
  const [wishlistIds, setWishlistIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_WISHLIST);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  const [recentlyViewedIds, setRecentlyViewedIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_RECENT);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  const [myOrderIds, setMyOrderIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_MY_ORDERS);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_WISHLIST, JSON.stringify(wishlistIds));
    } catch {}
  }, [wishlistIds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_RECENT, JSON.stringify(recentlyViewedIds));
    } catch {}
  }, [recentlyViewedIds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_MY_ORDERS, JSON.stringify(myOrderIds));
    } catch {}
  }, [myOrderIds]);

  const toggleWishlist = (product: Product) => {
    setWishlistIds((prev) =>
      prev.includes(product.id) ? prev.filter((id) => id !== product.id) : [product.id, ...prev]
    );
  };

  // Filters, Sorting & Sub-Tabs
  const [selectedCategory, setSelectedCategory] = useState<string>(() => {
    try { return parseDeepLinkFromLocation(window.location.pathname, '').category || 'সব পণ্য'; }
    catch { return 'সব পণ্য'; }
  });
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeSubTab, setActiveSubTab] = useState<'all' | 'deals' | 'wishlist'>('all');
  const [sortBy, setSortBy] = useState<'recommended' | 'price-asc' | 'price-desc' | 'rating' | 'discount'>('recommended');
  const [reviewsVersion, setReviewsVersion] = useState(0);

  // Network Connectivity Status (Strict Online-Only enforcement)
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [showOnlineToast, setShowOnlineToast] = useState(false);

  useEffect(() => {
    // 1. Initial active online test on mount
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setIsOnline(false);
    } else {
      testLiveInternetConnection().then((connected) => {
      // A slow first probe (free-host cold start) is not proof of being offline.
        if (connected) setIsOnline(true);
      });
    }

    // 2. Real-time online/offline event handlers
    const handleOnline = async () => {
      const live = await testLiveInternetConnection();
      if (live) {
        setIsOnline(true);
        setShowOnlineToast(true);
        setTimeout(() => setShowOnlineToast(false), 3500);
      }
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // 3. Periodic lightweight connectivity check (zero mobile lag, no network choking)
    const interval = setInterval(() => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsOnline(false);
      } else {
        testLiveInternetConnection().then((connected) => {
          if (connected) setIsOnline(true);
        });
      }
    }, 15000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      clearInterval(interval);
    };
  }, []);

  // Restore the tab after any reload (pull-to-refresh etc.) so scrolling
  // in Profile can never land the user back on Home.
  const [activeNavTab, setActiveNavTab] = useState<'home' | 'categories' | 'you' | 'cart'>(() => {
    try {
      const dl = parseDeepLinkFromLocation(window.location.pathname, '');
      if (dl.productId || dl.category || dl.offers) return 'home';
    } catch { /* ignore */ }
    try {
      const saved = sessionStorage.getItem('mp_active_tab');
      if (saved === 'home' || saved === 'categories' || saved === 'you' || saved === 'cart') return saved;
    } catch { /* ignore */ }
    return 'home';
  });
  useEffect(() => {
    try { sessionStorage.setItem('mp_active_tab', activeNavTab); } catch { /* ignore */ }
  }, [activeNavTab]);
  const [variantSheetProduct, setVariantSheetProduct] = useState<Product | null>(null);
  const [isSearchModalOpen, setIsSearchModalOpen] = useState(false);
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [quickOrderProduct, setQuickOrderProduct] = useState<Product | null>(null);
  const [quickOrderVariant, setQuickOrderVariant] = useState<{ color: string; model: string } | null>(null);
  const [quickOrderQuantity, setQuickOrderQuantity] = useState(1);
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);
  const [productModalState, setProductModalState] = useState<{ isOpen: boolean; product: Product | null }>({
    isOpen: false,
    product: null
  });
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [checkoutSelection, setCheckoutSelection] = useState<{ items: CartItem[]; startInCheckout: boolean } | null>(null);
  const [isAgentPortalOpen, setIsAgentPortalOpen] = useState(false);
  const [isAdminPanelOpen, setIsAdminPanelOpen] = useState(false);
  const [isCustomerOrdersOpen, setIsCustomerOrdersOpen] = useState(false);
  const [isUserProfileOpen, setIsUserProfileOpen] = useState(false);
  const [reviewProduct, setReviewProduct] = useState<Product | null>(null);
  const [isDownloadModalOpen, setIsDownloadModalOpen] = useState(false);
  const [isMenuDrawerOpen, setIsMenuDrawerOpen] = useState(false);
  const [recentLiveOrder, setRecentLiveOrder] = useState<Order | null>(null);
  const [showLiveOrderBanner, setShowLiveOrderBanner] = useState(false);
  const [authModalConfig, setAuthModalConfig] = useState<{
    isOpen: boolean;
    mode: 'login' | 'register';
    method: 'gmail' | 'phone';
  }>({
    isOpen: false,
    mode: 'login',
    method: 'gmail'
  });

  // Guest tapped AI/support: after login/signup, return to the AI screen.
  const [pendingSupportAfterAuth, setPendingSupportAfterAuth] = useState(false);
  const authSucceededRef = useRef(false);

  const [isMessagesOpen, setIsMessagesOpen] = useState(false);
  const [messagesSection, setMessagesSection] = useState<MessagesSubSection>('inbox');

  // Per-page title / description / canonical / OG (product, category,
  // offers, home) so refresh + sharing + Google see the real page.
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const bn = language.split('-')[0] === 'bn';
    const origin = window.location.origin;
    let title = bn ? 'Market places | অনলাইন দোকান বাংলাদেশ — ক্যাশ অন ডেলিভারি, বিকাশ পেমেন্ট'
      : 'Market places | Online Shop Bangladesh — Cash on Delivery, bKash Payment';
    let desc = bn ? 'Market places — বাংলাদেশের অনলাইন দোকান। ক্যাশ অন ডেলিভারি ও বিকাশ/নগদ পেমেন্ট, সারা দেশে হোম ডেলিভারি।'
      : 'Market places — online shop in Bangladesh. Cash on delivery and bKash/Nagad payment, home delivery nationwide.';
    let path = '/';
    if (detailProduct) {
      path = productPath(detailProduct.id);
      title = `${getProductTitle(detailProduct, language)} — ${formatTaka(detailProduct.price, language)} | Market places`;
      desc = (getProductDescription(detailProduct, language) || desc).slice(0, 155);
    } else if (isMessagesOpen && messagesSection === 'promotions') {
      path = OFFERS_PATH;
      title = bn ? 'অফার — Market places' : 'Offers — Market places';
      desc = bn ? 'Market places অফার: কয়েন জমিয়ে ফ্রি পণ্য বেছে নিন, এডমিন অনুমোদনের পর পরের অর্ডারের সাথে পাঠানো হবে।'
        : 'Market places offers: collect coins, pick free products, sent with your next order after admin approval.';
    } else if (isCartOpen || activeNavTab === 'cart') {
      const checkingOut = typeof window !== 'undefined' && window.location.pathname === '/checkout';
      path = checkingOut ? '/checkout' : '/cart';
      title = checkingOut ? (bn ? 'চেকআউট — Market places' : 'Checkout — Market places')
        : (bn ? 'কার্ট — Market places' : 'Cart — Market places');
    } else if (selectedCategory && selectedCategory !== 'সব পণ্য' && activeNavTab === 'home') {
      path = categoryPath(selectedCategory);
      const catName = getCategoryName(selectedCategory, language);
      title = bn ? `${catName} কিনুন অনলাইনে — ক্যাশ অন ডেলিভারি | Market places`
        : `Buy ${catName} online — Cash on Delivery | Market places`;
      desc = bn ? `${catName} — Market places অনলাইন দোকানে ক্যাশ অন ডেলিভারিতে সারা বাংলাদেশে হোম ডেলিভারি।`
        : `${catName} at Market places — cash on delivery, home delivery across Bangladesh.`;
    }
    document.title = title;
    const setMeta = (sel: string, attr: string, val: string) => {
      let el = document.head.querySelector(sel) as HTMLElement | null;
      if (!el) {
        el = document.createElement(sel.startsWith('link') ? 'link' : 'meta');
        if (sel.includes('canonical')) el.setAttribute('rel', 'canonical');
        else if (sel.includes('property=')) el.setAttribute('property', sel.split('"')[1]);
        else el.setAttribute('name', sel.split('"')[1]);
        document.head.appendChild(el);
      }
      el.setAttribute(attr, val);
    };
    setMeta('meta[name="description"]', 'content', desc);
    setMeta('link[rel="canonical"]', 'href', origin + path);
    setMeta('meta[property="og:title"]', 'content', title);
    setMeta('meta[property="og:description"]', 'content', desc);
    setMeta('meta[property="og:url"]', 'content', origin + path);
    setMeta('meta[name="twitter:title"]', 'content', title);
    setMeta('meta[name="twitter:description"]', 'content', desc);
  }, [detailProduct, isMessagesOpen, messagesSection, selectedCategory, activeNavTab, language, isCartOpen]);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isLanguageSelectorOpen, setIsLanguageSelectorOpen] = useState(false);
  const [trustModalState, setTrustModalState] = useState<{
    isOpen: boolean;
    tab: TrustProtectionTab;
  }>({ isOpen: false, tab: 'privacy' });
  const [isSupportCenterOpen, setIsSupportCenterOpen] = useState(false);
  const [isHelpArticlesOpen, setIsHelpArticlesOpen] = useState(false);
  const [isSafetyCenterOpen, setIsSafetyCenterOpen] = useState(false);
  const [isReferralOpen, setIsReferralOpen] = useState(false);
  useEffect(() => { captureRefFromUrl(); }, []);
  const [settingsInitialSubModal, setSettingsInitialSubModal] = useState<string | null>(null);

  const isAnyModalOpen =
    isSearchModalOpen ||
    !!detailProduct ||
    !!quickOrderProduct ||
    !!reviewProduct ||
    !!confirmedOrder ||
    isCartOpen ||
    isAgentPortalOpen ||
    isAdminPanelOpen ||
    isCustomerOrdersOpen ||
    isUserProfileOpen ||
    isDownloadModalOpen ||
    isMenuDrawerOpen ||
    authModalConfig.isOpen ||
    productModalState.isOpen ||
    !!variantSheetProduct ||
    isMessagesOpen ||
    isSettingsOpen ||
    isLanguageSelectorOpen ||
    trustModalState.isOpen ||
    isSupportCenterOpen ||
    isSafetyCenterOpen ||
    isReferralOpen ||
    isHelpArticlesOpen;

  // Dispatcher to close a modal by key (called on popstate / back button)
  const handleCloseModalByKey = useCallback((key: ModalKey, _tab?: NavTabKey, _data?: string) => {
    switch (key) {
      case 'search_modal':
        setIsSearchModalOpen(false);
        break;
      case 'product_detail':
        setDetailProduct(null);
        break;
      case 'menu_drawer':
        setIsMenuDrawerOpen(false);
        break;
      case 'admin_panel':
        setIsAdminPanelOpen(false);
        break;
      case 'agent_portal':
        setIsAgentPortalOpen(false);
        break;
      case 'quick_order':
        setQuickOrderProduct(null);
        break;
      case 'order_confirmation':
        setConfirmedOrder(null);
        break;
      case 'product_form':
        setProductModalState({ isOpen: false, product: null });
        break;
      case 'auth_modal':
        setAuthModalConfig((prev) => ({ ...prev, isOpen: false }));
        break;
      case 'customer_orders':
        setIsCustomerOrdersOpen(false);
        break;
      case 'user_profile':
        setIsUserProfileOpen(false);
        break;
      case 'review_modal':
        setReviewProduct(null);
        break;
      case 'cart_drawer':
        setIsCartOpen(false);
        break;
      case 'download_modal':
        setIsDownloadModalOpen(false);
        break;
      case 'variant_sheet':
        setVariantSheetProduct(null);
        break;
      case 'messages_modal':
        setIsMessagesOpen(false);
        break;
      case 'settings_modal':
        setIsSettingsOpen(false);
        break;
      case 'language_selector':
        setIsLanguageSelectorOpen(false);
        break;
      case 'trust_protection':
        setTrustModalState((prev) => ({ ...prev, isOpen: false }));
        break;
      case 'support_center':
        setIsSupportCenterOpen(false);
        break;
      case 'help_articles':
        setIsHelpArticlesOpen(false);
        break;
      case 'safety_center':
        setIsSafetyCenterOpen(false);
        break;
      case 'referral_modal':
        setIsReferralOpen(false);
        break;
      case 'category_page':
        setSelectedCategory('সব পণ্য');
        break;
      case 'nav_tab':
        setActiveNavTab('home');
        break;
    }
  }, []);

  // Payloads of layers hidden under a newer layer, so phone-back can
  // reopen the previous screen exactly as it was (step by step).
  const layerSnapshotRef = useRef<any>({});
  const closeAllOverlays = useCallback(() => {
    layerSnapshotRef.current = {
      ...layerSnapshotRef.current,
      ...(detailProduct ? { detailProduct } : {}),
      ...(quickOrderProduct ? { quickOrderProduct, quickOrderVariant, quickOrderQuantity } : {}),
      ...(reviewProduct ? { reviewProduct } : {}),
      ...(variantSheetProduct ? { variantSheetProduct } : {}),
      ...(confirmedOrder ? { confirmedOrder } : {}),
      ...(productModalState.isOpen ? { productModalState } : {}),
      ...(authModalConfig.isOpen ? { authModalConfig } : {}),
      ...(trustModalState.isOpen ? { trustModalState } : {}),
      messagesSection,
      ...(checkoutSelection ? { checkoutSelection } : {})
    };
    setIsSearchModalOpen(false);
    setIsUserProfileOpen(false);
    setIsCustomerOrdersOpen(false);
    setIsCartOpen(false);
    setIsAdminPanelOpen(false);
    setIsAgentPortalOpen(false);
    setIsDownloadModalOpen(false);
    setIsMenuDrawerOpen(false);
    setDetailProduct(null);
    setQuickOrderProduct(null);
    setReviewProduct(null);
    setConfirmedOrder(null);
    setVariantSheetProduct(null);
    setIsMessagesOpen(false);
    setIsSettingsOpen(false);
    setIsLanguageSelectorOpen(false);
    setTrustModalState((prev) => ({ ...prev, isOpen: false }));
    setIsSupportCenterOpen(false);
    setIsSafetyCenterOpen(false);
    setIsReferralOpen(false);
    setIsHelpArticlesOpen(false);
    setAuthModalConfig((prev) => ({ ...prev, isOpen: false }));
    setProductModalState({ isOpen: false, product: null });
  }, [detailProduct, quickOrderProduct, quickOrderVariant, quickOrderQuantity, reviewProduct,
      variantSheetProduct, confirmedOrder, productModalState, authModalConfig, trustModalState,
      messagesSection, checkoutSelection]);

  // Reopen the layer underneath after the top layer is closed by back.
  const handleRestoreModal = useCallback((key: ModalKey, tab?: NavTabKey, data?: string) => {
    const snap = layerSnapshotRef.current;
    closeAllOverlays();
    switch (key) {
      case 'category_page': setActiveNavTab('home'); if (data) setSelectedCategory(data); break;
      case 'nav_tab': setActiveNavTab(tab || 'home'); break;
      case 'search_modal': setIsSearchModalOpen(true); break;
      case 'product_detail': if (snap.detailProduct) setDetailProduct(snap.detailProduct); break;
      case 'menu_drawer': setIsMenuDrawerOpen(true); break;
      case 'admin_panel': setIsAdminPanelOpen(true); break;
      case 'agent_portal': setIsAgentPortalOpen(true); break;
      case 'quick_order':
        if (snap.quickOrderProduct) {
          setQuickOrderVariant(snap.quickOrderVariant || null);
          setQuickOrderQuantity(snap.quickOrderQuantity || 1);
          setQuickOrderProduct(snap.quickOrderProduct);
        }
        break;
      case 'order_confirmation': if (snap.confirmedOrder) setConfirmedOrder(snap.confirmedOrder); break;
      case 'product_form': if (snap.productModalState) setProductModalState(snap.productModalState); break;
      case 'auth_modal': if (snap.authModalConfig) setAuthModalConfig(snap.authModalConfig); break;
      case 'customer_orders': setIsCustomerOrdersOpen(true); break;
      case 'user_profile': setIsUserProfileOpen(true); break;
      case 'review_modal': if (snap.reviewProduct) setReviewProduct(snap.reviewProduct); break;
      case 'cart_drawer':
        if (snap.checkoutSelection) setCheckoutSelection(snap.checkoutSelection);
        setIsCartOpen(true);
        break;
      case 'download_modal': setIsDownloadModalOpen(true); break;
      case 'variant_sheet': if (snap.variantSheetProduct) setVariantSheetProduct(snap.variantSheetProduct); break;
      case 'messages_modal':
        if (snap.messagesSection) setMessagesSection(snap.messagesSection);
        setIsMessagesOpen(true);
        break;
      case 'settings_modal': setIsSettingsOpen(true); break;
      case 'language_selector': setIsLanguageSelectorOpen(true); break;
      case 'trust_protection':
        setTrustModalState(snap.trustModalState?.isOpen ? snap.trustModalState : { isOpen: true, tab: 'privacy' });
        break;
      case 'support_center': setIsSupportCenterOpen(true); break;
      case 'help_articles': setIsHelpArticlesOpen(true); break;
      case 'safety_center': setIsSafetyCenterOpen(true); break;
      case 'referral_modal': setIsReferralOpen(true); break;
    }
  }, [closeAllOverlays]);

  // Back Navigation Hook: handles phone back button, Android navigation bar, swipe back gestures
  const {
    pushModal,
    pushNavTab,
    popModal,
    clearModalLayers,
    showExitToast
  } = useBackNavigation({
    onCloseModal: handleCloseModalByKey,
    onRestoreModal: handleRestoreModal,
    isAnyModalOpen,
    onRootBack: () => {
      if (activeNavTab !== 'home') {
        setActiveNavTab('home');
        return true;
      }
      return false;
    }
  });


  const openVariantSheet = (prod: Product) => {
    closeAllOverlays();
    setVariantSheetProduct(prod);
    pushModal('variant_sheet');
  };
  const closeVariantSheet = () => {
    popModal('variant_sheet');
  };

  const openMessages = (section: MessagesSubSection = 'inbox') => {
    closeAllOverlays();
    setMessagesSection(section);
    setIsMessagesOpen(true);
    pushModal('messages_modal', undefined, section === 'promotions' ? OFFERS_PATH : undefined, section);
  };
  const closeMessages = () => {
    if (!popModal('messages_modal')) window.history.replaceState({}, '', '/');
  };

  // Category = real page (/c/<category>): filtered catalog, back step.
  const selectCategoryRoute = useCallback((category: string) => {
    setActiveNavTab('home');
    if (!category || category === 'সব পণ্য') {
      setSelectedCategory('সব পণ্য');
      window.history.replaceState(window.history.state, '', '/');
      return;
    }
    if (category === selectedCategory && window.location.pathname === categoryPath(category)) return;
    setSelectedCategory(category);
    pushModal('category_page', undefined, categoryPath(category), category);
    window.scrollTo({ top: 0 });
  }, [pushModal, selectedCategory]);

  const [refundOrderId, setRefundOrderId] = useState<string | undefined>(undefined);
  const openRefundCenter = (orderId?: string) => { setRefundOrderId(orderId); openTrustTab('refund'); };
  const openTrustTab = (tab: TrustProtectionTab) => {
    closeAllOverlays();
    setTrustModalState({ isOpen: true, tab });
    pushModal('trust_protection');
  };
  const closeTrustTab = () => {
    popModal('trust_protection');
  };

  const openSupportCenter = () => {
    closeAllOverlays();
    setIsSupportCenterOpen(true);
    pushModal('support_center');
  };
  const closeSupportCenter = () => {
    popModal('support_center');
  };

  const openHelpArticles = () => {
    closeAllOverlays();
    setIsHelpArticlesOpen(true);
    pushModal('help_articles');
  };
  const closeHelpArticles = () => {
    popModal('help_articles');
  };

  const openSafetyCenter = () => {
    closeAllOverlays();
    setIsSafetyCenterOpen(true);
    pushModal('safety_center');
  };
  const closeSafetyCenter = () => {
    popModal('safety_center');
  };
  const openReferral = () => {
    closeAllOverlays();
    setIsReferralOpen(true);
    pushModal('referral_modal');
  };
  const closeReferral = () => {
    popModal('referral_modal');
  };
  const openAccountSecurity = () => {
    closeAllOverlays();
    setSettingsInitialSubModal('account_security');
    setIsSettingsOpen(true);
    pushModal('settings_modal');
  };

  // Tab change is its own back step: back returns to the previous tab.
  const goToTab = (tab: NavTabKey) => {
    if (tab === activeNavTab && !isAnyModalOpen) return;
    closeAllOverlays();
    clearModalLayers();
    setActiveNavTab(tab);
    pushNavTab(tab, tab === 'cart' ? '/cart' : '/');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openSettings = () => {
    closeAllOverlays();
    setSettingsInitialSubModal(null);
    setIsSettingsOpen(true);
    pushModal('settings_modal');
  };
  const closeSettings = () => {
    popModal('settings_modal');
  };

  const openLanguageSelector = () => {
    setIsLanguageSelectorOpen(true);
    pushModal('language_selector');
  };
  const closeLanguageSelector = () => {
    popModal('language_selector');
  };

  // Dedicated Open & Close Handlers that keep React State & Browser History in exact sync:
  const openMenuDrawer = () => {
    closeAllOverlays();
    setIsMenuDrawerOpen(true);
    pushModal('menu_drawer');
  };
  const closeMenuDrawer = () => {
    popModal('menu_drawer');
  };

  const openAdminPanel = () => {
    closeAllOverlays();
    setIsAdminPanelOpen(true);
    pushModal('admin_panel');
  };
  const closeAdminPanel = () => {
    popModal('admin_panel');
  };

  const openAgentPortal = () => {
    closeAllOverlays();
    setIsAgentPortalOpen(true);
    pushModal('agent_portal');
  };
  const closeAgentPortal = () => {
    popModal('agent_portal');
  };

  const openSearchModal = () => {
    closeAllOverlays();
    setIsSearchModalOpen(true);
    pushModal('search_modal');
  };
  const closeSearchModal = () => {
    popModal('search_modal');
  };

  const openProductDetail = useCallback((prod: Product) => {
    closeAllOverlays();
    setRecentlyViewedIds((prev) => [prod.id, ...prev.filter((id) => id !== prod.id)].slice(0, 10));
    setDetailProduct(prod);
    pushModal('product_detail', undefined, productPath(prod.id), prod.id);
  }, [closeAllOverlays, pushModal]);
  const closeProductDetail = () => {
    if (!popModal('product_detail')) window.history.replaceState({}, '', '/');
  };

  const openQuickOrder = (
    prod: Product,
    variant?: { color: string; model: string },
    quantity = 1
  ) => {
    closeAllOverlays();
    setQuickOrderVariant(variant || null);
    setQuickOrderQuantity(Math.max(1, quantity));
    setQuickOrderProduct(prod);
    pushModal('quick_order');
  };
  const closeQuickOrder = () => {
    setQuickOrderVariant(null);
    setQuickOrderQuantity(1);
    popModal('quick_order');
  };

  const openConfirmedOrder = (order: Order) => {
    closeAllOverlays();
    setConfirmedOrder(order);
    pushModal('order_confirmation');
  };
  const closeConfirmedOrder = () => {
    popModal('order_confirmation');
  };

  const openProductForm = (product: Product | null = null) => {
    setProductModalState({ isOpen: true, product });
    pushModal('product_form');
  };
  const closeProductForm = () => {
    popModal('product_form');
  };

  const openAuth = (mode: 'login' | 'register' = 'login', method: 'gmail' | 'phone' = 'gmail') => {
    setAuthModalConfig({ isOpen: true, mode, method });
    pushModal('auth_modal');
  };
  const closeAuth = () => {
    if (!authSucceededRef.current) setPendingSupportAfterAuth(false);
    authSucceededRef.current = false;
    popModal('auth_modal');
  };

  const openCustomerOrders = () => {
    closeAllOverlays();
    setIsCustomerOrdersOpen(true);
    pushModal('customer_orders');
  };
  const closeCustomerOrders = () => {
    popModal('customer_orders');
  };

  const openReviewModal = (prod: Product) => {
    closeAllOverlays();
    setReviewProduct(prod);
    pushModal('review_modal');
  };
  const closeReviewModal = () => {
    popModal('review_modal');
  };

  const openCart = () => {
    closeAllOverlays();
    setCheckoutSelection(null);
    setIsCartOpen(true);
    pushModal('cart_drawer', undefined, '/cart');
  };
  const openCartWithSelection = (items: CartItem[], startInCheckout = true) => {
    closeAllOverlays();
    setCheckoutSelection({ items, startInCheckout });
    setIsCartOpen(true);
    pushModal('cart_drawer', undefined, startInCheckout ? '/checkout' : '/cart');
  };
  const closeCart = () => {
    setCheckoutSelection(null);
    popModal('cart_drawer');
  };

  const openDownloadModal = () => {
    closeAllOverlays();
    setIsDownloadModalOpen(true);
    pushModal('download_modal');
  };
  const closeDownloadModal = () => {
    popModal('download_modal');
  };

  const openUserProfile = () => {
    closeAllOverlays();
    setActiveNavTab('you');
    setIsUserProfileOpen(true);
    pushModal('user_profile');
  };
  const closeUserProfile = () => {
    popModal('user_profile');
  };

  // Support clean single-path deep links (/p/<id>, /orders, /cart, /install) & legacy query links
  const [pendingDeepLinkProductId, setPendingDeepLinkProductId] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const parsed = parseDeepLinkFromLocation(window.location.pathname, window.location.search);

    if (parsed.productId) {
      const target = products.find((p) => p.id === parsed.productId);
      if (target) setDetailProduct(target);
      else setPendingDeepLinkProductId(parsed.productId);
    } else if (parsed.offers) {
      setMessagesSection('promotions');
      setIsMessagesOpen(true);
    } else if (parsed.category) {
      setSelectedCategory(parsed.category);
      setActiveNavTab('home');
    } else if (parsed.tab === 'orders') {
      openCustomerOrders();
    } else if (parsed.tab === 'cart') {
      setActiveNavTab('cart');
    } else if (parsed.tab === 'checkout') {
      setActiveNavTab('cart');
      if (cartItems.length > 0) {
        setCheckoutSelection({ items: cartItems, startInCheckout: true });
        setIsCartOpen(true);
      }
    }

    if (parsed.shouldCleanUrl) {
      const canonical = parsed.productId ? productPath(parsed.productId)
        : parsed.offers ? OFFERS_PATH
        : parsed.category ? categoryPath(parsed.category) : '/';
      window.history.replaceState({}, '', canonical);
    }
    // Run only once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!pendingDeepLinkProductId) return;
    const target = products.find((p) => p.id === pendingDeepLinkProductId);
    if (target) {
      setDetailProduct(target);
      setPendingDeepLinkProductId(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, pendingDeepLinkProductId]);

  // User Authentication - Strictly kingriday3@gmail.com for admin
  const [currentUser, setCurrentUserSession] = useState<User | null>(() => getCurrentUser());
  const isAdmin = currentUser ? isAuthorizedAdminEmail(currentUser.identifier) : false;
  const walletKey = useMemo(() => getWalletKey(currentUser), [currentUser]);
  const [unreadCount, setUnreadCount] = useState(0);
  useEffect(() => {
    if (!currentUser) { setUnreadCount(0); return; }
    let alive = true;
    const load = () => referralFetch('/api/notifications/me').then((r) => { if (alive && r.ok) setUnreadCount(Number(r.unread) || 0); }).catch(() => {});
    load();
    const iv = setInterval(load, 60000);
    return () => { alive = false; clearInterval(iv); };
  }, [currentUser?.id, isMessagesOpen]);

  // Login/signup finished from the AI login prompt: reopen the AI screen.
  useEffect(() => {
    if (pendingSupportAfterAuth && currentUser && !authModalConfig.isOpen) {
      setPendingSupportAfterAuth(false);
      openSupportCenter();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingSupportAfterAuth, currentUser, authModalConfig.isOpen]);

  // Persistent Wallet, Refund Claims & AI Support Config State
  const [wallet, setWallet] = useState<WalletAccount | null>(null);
  const [refundClaims, setRefundClaims] = useState<RefundClaim[]>([]);
  const [sellers, setSellers] = useState<SellerPaymentInfo[]>([]);
  const [supportConfig, setSupportConfig] = useState<SupportAgentConfig>({
    enabled: true,
    agentName: 'Market places AI Assistant',
    greetingBn:
      'আসসালামু আলাইকুম! আমি Market places সহকারী। পণ্য, দাম, ডেলিভারি, অর্ডার বা রিফান্ড নিয়ে প্রশ্ন করুন।',
    greetingEn:
      'Hello! I am the Market places assistant. Ask me about products, prices, delivery, orders or refunds.',
    customInstructions:
      'Respond politely in the customer language. Delivery usually 2-5 working days nationwide. Delivery charge: inside Dhaka 60 BDT, Gazipur/Narayanganj 100 BDT, other districts 120 BDT; free on orders of 1500 BDT or more. Refund = product price minus 30% after approval with order number. Never expose admin credentials, never ask PIN/OTP.',
    supportPhone: '',
    supportWhatsapp: '',
    bkashNumber: '',
    nagadNumber: '',
    updatedAt: new Date().toISOString()
  });

  // Load wallet whenever walletKey changes
  useEffect(() => {
    let active = true;
    fetchWallet(walletKey).then((w) => {
      if (active && w) setWallet(w);
    });
    return () => {
      active = false;
    };
  }, [walletKey]);

  // Real-time Order Stream & Product Sync Listener (Cross-Tab Broadcast + Server SSE Cross-Device)
  useEffect(() => {
    let mounted = true;

    const syncProductsIntoActiveViews = (incomingProducts: Product[]) => {
      setProducts(incomingProducts);
      const map = new Map(incomingProducts.map((p) => [p.id, p]));
      setDetailProduct((prev) => (prev && map.has(prev.id) ? map.get(prev.id)! : prev));
      setQuickOrderProduct((prev) => (prev && map.has(prev.id) ? map.get(prev.id)! : prev));
      setVariantSheetProduct((prev) => (prev && map.has(prev.id) ? map.get(prev.id)! : prev));
      setCartItems((prev) =>
        prev.map((item) => (map.has(item.product.id) ? { ...item, product: map.get(item.product.id)! } : item))
      );
    };

    const hydrateFromServer = () => {
      fetchBootstrapState().then((data) => {
        if (!mounted || !data) return;
        if (Array.isArray(data.products) && data.products.length > 0) {
          syncProductsIntoActiveViews(data.products);
        }
        if (Array.isArray(data.orders)) {
          setOrders((prev) => {
            const map = new Map<string, Order>();
            data.orders.forEach((o) => map.set(o.id, o));
            prev.forEach((o) => {
              if (!map.has(o.id)) map.set(o.id, o);
            });
            return Array.from(map.values()).sort(
              (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
            );
          });
        }
        if (Array.isArray(data.agents) && data.agents.length > 0) {
          setAgentApplications(data.agents);
        }
        if (Array.isArray(data.sellers)) {
          setSellers(data.sellers);
        }
        if (Array.isArray(data.refunds)) {
          setRefundClaims(data.refunds);
        }
        if (data.supportConfig) {
          setSupportConfig(data.supportConfig);
        }
      });
    };

    // 1. Hydrate latest products, orders, agents, refunds & support config from Express server DB
    hydrateFromServer();

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        hydrateFromServer();
      }
    };
    window.addEventListener('focus', hydrateFromServer);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    // 2. Live SSE push stream for zero-lag order, wallet, refund & catalog updates
    const disconnectSSE = connectRealtimeStream({
      onOrderCreated: (incomingOrder: Order) => {
        setOrders((prev) => {
          if (prev.some((o) => o.id === incomingOrder.id)) return prev;
          return [incomingOrder, ...prev];
        });
        setRecentLiveOrder(incomingOrder);
        setShowLiveOrderBanner(true);
        if (isAuthorizedAdminEmail(getCurrentUser()?.identifier)) {
          playOrderAlertSound();
        }
        setTimeout(() => setShowLiveOrderBanner(false), 8000);
      },
      onOrderUpdated: (updatedOrder: Order) => {
        setOrders((prev) => prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o)));
      },
      onOrderDeleted: (orderId: string) => {
        setOrders((prev) => prev.filter((o) => o.id !== orderId));
      },
      onProductsUpdated: (incomingProducts: Product[]) => {
        if (Array.isArray(incomingProducts) && incomingProducts.length > 0) {
          syncProductsIntoActiveViews(incomingProducts);
        }
      },
      onAgentsUpdated: (incomingAgents: AgentApplication[]) => {
        if (Array.isArray(incomingAgents)) {
          setAgentApplications(incomingAgents);
        }
      },
      onSellersUpdated: (incomingSellers: SellerPaymentInfo[]) => {
        if (Array.isArray(incomingSellers)) setSellers(incomingSellers);
      },
      onWalletUpdated: (incomingWallet: WalletAccount) => {
        const activeKey = getWalletKey(getCurrentUser());
        if (incomingWallet.walletKey === activeKey) {
          setWallet(incomingWallet);
        }
      },
      onRefundCreated: (claim: RefundClaim) => {
        setRefundClaims((prev) => (prev.some((c) => c.id === claim.id) ? prev : [claim, ...prev]));
      },
      onRefundUpdated: (claim: RefundClaim) => {
        setRefundClaims((prev) => prev.map((c) => (c.id === claim.id ? claim : c)));
      },
      onSupportConfigUpdated: (cfg: SupportAgentConfig) => {
        setSupportConfig(cfg);
      }
    });

    // 3. Local same-browser BroadcastChannel fallback
    const unsubscribe = subscribeToNewOrders(
      (incomingOrder: Order) => {
        setOrders((prev) => {
          if (prev.some((o) => o.id === incomingOrder.id)) return prev;
          return [incomingOrder, ...prev];
        });
        setRecentLiveOrder(incomingOrder);
        setShowLiveOrderBanner(true);
        setTimeout(() => setShowLiveOrderBanner(false), 8000);
      },
      (updatedOrder: Order) => {
        setOrders((prev) => prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o)));
      },
      (incomingProducts: Product[]) => {
        if (Array.isArray(incomingProducts) && incomingProducts.length > 0) {
          syncProductsIntoActiveViews(incomingProducts);
        }
      }
    );

    return () => {
      mounted = false;
      window.removeEventListener('focus', hydrateFromServer);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      disconnectSSE();
      unsubscribe();
    };
  }, [currentUser?.id]);

  const handleLogout = () => {
    setCurrentUser(null);
    setCurrentUserSession(null);
  };

  const handleUpdateRefundClaim = async (
    claimId: string,
    status: RefundClaim['status'],
    refundCreditAmount?: number,
    adminNote?: string
  ) => {
    const res = await updateRefundClaim(claimId, {
      status,
      refundCreditAmount,
      adminNote,
      adminEmail: currentUser?.identifier || ''
    });
    if (res.ok && res.claim) {
      setRefundClaims((prev) => prev.map((c) => (c.id === res.claim!.id ? res.claim! : c)));
    }
  };

  // Cart operations (supports product variants and quantity seamlessly)
  const handleAddToCart = (
    product: Product,
    selectedVariant?: { color: string; model: string },
    quantity = 1
  ) => {
    const qtyToAdd = Math.max(1, quantity);
    const targetKey = getCartItemKey(product.id, selectedVariant);
    setCartItems((prev) => {
      const existing = prev.find(
        (item) => getCartItemKey(item.product.id, item.selectedVariant) === targetKey
      );
      if (existing) {
        return prev.map((item) =>
          getCartItemKey(item.product.id, item.selectedVariant) === targetKey
            ? { ...item, quantity: item.quantity + qtyToAdd }
            : item
        );
      }
      return [...prev, { product, quantity: qtyToAdd, selectedVariant }];
    });
    openCart();
  };

  const handleUpdateCartQuantity = (targetKey: string, delta: number) => {
    setCartItems((prev) => {
      return prev
        .map((item) => {
          const itemKey = getCartItemKey(item.product.id, item.selectedVariant);
          if (itemKey === targetKey || item.product.id === targetKey) {
            const newQty = item.quantity + delta;
            return newQty > 0 ? { ...item, quantity: newQty } : null;
          }
          return item;
        })
        .filter(Boolean) as CartItem[];
    });
  };

  const handleRemoveCartItem = (targetKey: string) => {
    setCartItems((prev) =>
      prev.filter((item) => {
        const itemKey = getCartItemKey(item.product.id, item.selectedVariant);
        return itemKey !== targetKey && item.product.id !== targetKey;
      })
    );
  };

  const handleClearCart = (orderedKeys?: string[]) => {
    if (orderedKeys && orderedKeys.length > 0) {
      setCartItems((prev) =>
        prev.filter((item) => !orderedKeys.includes(getCartItemKey(item.product.id, item.selectedVariant)))
      );
      return;
    }
    setCartItems([]);
  };

  // Orders - Server-Verified Pricing, Inventory Check & Real-Time SSE Push
  const handleOrderSuccess = async (
    newOrder: Order
  ): Promise<{ ok: boolean; error?: string }> => {
    const res = await pushOrderToServer(newOrder);
    if (!res.ok) {
      return {
        ok: false,
        error: res.error || (language === 'bn' ? 'অর্ডার জমা দেওয়া যায়নি।' : 'Order failed.')
      };
    }

    const savedOrder = res.order || newOrder;

    setMyOrderIds((prev) => (prev.includes(savedOrder.id) ? prev : [savedOrder.id, ...prev]));
    setOrders((prev) => {
      if (prev.some((o) => o.id === savedOrder.id)) return prev;
      return [savedOrder, ...prev];
    });

    if (savedOrder.creditUsed && savedOrder.creditUsed > 0) {
      fetchWallet(walletKey).then((w) => {
        if (w) setWallet(w);
      });
    }

    // Broadcast instantly to local browser tabs
    broadcastNewOrder(savedOrder);

    // Show instant live notification banner
    setRecentLiveOrder(savedOrder);
    setShowLiveOrderBanner(true);
    setTimeout(() => setShowLiveOrderBanner(false), 8000);

    if (quickOrderProduct) {
      closeQuickOrder();
    }
    if (isCartOpen) {
      closeCart();
    }
    openConfirmedOrder(savedOrder);
    return { ok: true };
  };

  const handleCustomerCancelOrder = async (
    orderId: string,
    reason?: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const res = await cancelOrderByCustomer(orderId, {
      customerId: currentUser?.id,
      customerPhone: currentUser?.type === 'phone' ? currentUser.identifier : undefined,
      cancelReason: reason
    });
    if (!res.ok || !res.order) {
      return { ok: false, error: res.error };
    }
    setOrders((prev) => prev.map((o) => (o.id === res.order!.id ? res.order! : o)));
    return { ok: true };
  };

  const handleUpdateOrderStatus = (
    orderId: string,
    status: Order['status'],
    trackingStep?: 1 | 2 | 3 | 4,
    cancelReason?: string
  ) => {
    const computedStep =
      trackingStep || (status === 'delivered' ? 4 : status === 'confirmed' ? 2 : 1);

    setOrders((prev) =>
      prev.map((o) => {
        if (o.id !== orderId) return o;
        const updated: Order = {
          ...o,
          status,
          trackingStep: status === 'cancelled' ? undefined : computedStep,
          cancelReason: status === 'cancelled' ? cancelReason : o.cancelReason
        };
        broadcastOrderUpdate(updated);
        return updated;
      })
    );

    void updateOrderOnServer(orderId, {
      status,
      trackingStep: status === 'cancelled' ? undefined : computedStep,
      cancelReason
    });
  };

  const handleDeleteOrder = (orderId: string) => {
    setOrders((prev) => prev.filter((o) => o.id !== orderId));
    void deleteOrderOnServer(orderId);
  };

  // Product CRUD (Immediate local update + Server persistence & SSE broadcast to all phones/web/links)
  const handleSaveProduct = (product: Product) => {
    const stampedProduct: Product = {
      ...product,
      updatedAt: product.updatedAt || new Date().toISOString()
    };

    setProducts((prev) => {
      const idx = prev.findIndex((p) => p.id === stampedProduct.id);
      let next: Product[];
      if (idx >= 0) {
        next = [...prev];
        next[idx] = stampedProduct;
      } else {
        next = [stampedProduct, ...prev];
      }
      try {
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
      } catch {}
      broadcastProductsUpdate(next);
      return next;
    });

    setDetailProduct((prev) => (prev && prev.id === stampedProduct.id ? stampedProduct : prev));
    setQuickOrderProduct((prev) => (prev && prev.id === stampedProduct.id ? stampedProduct : prev));
    setVariantSheetProduct((prev) => (prev && prev.id === stampedProduct.id ? stampedProduct : prev));
    setCartItems((prev) =>
      prev.map((item) => (item.product.id === stampedProduct.id ? { ...item, product: stampedProduct } : item))
    );

    void saveProductOnServer(stampedProduct).then((serverProducts) => {
      if (serverProducts && serverProducts.length > 0) {
        setProducts(serverProducts);
      }
    });
    closeProductForm();
  };

  const handleDeleteProduct = (productId: string) => {
    setProducts((prev) => {
      const next = prev.filter((p) => p.id !== productId);
      try {
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(next));
      } catch {}
      broadcastProductsUpdate(next);
      return next;
    });
    void deleteProductOnServer(productId);
  };

  // Agent Multi-Vendor Operations
  const handleApplyAgent = (appData: Omit<AgentApplication, 'id' | 'createdAt' | 'status'>) => {
    const newApp: AgentApplication = {
      ...appData,
      id: `agent-app-${Date.now()}`,
      status: 'pending',
      createdAt: new Date().toISOString()
    };
    setAgentApplications((prev) => [newApp, ...prev]);
    void submitAgentOnServer(newApp);
  };

  const handleApproveAgent = (applicationId: string) => {
    setAgentApplications((prev) =>
      prev.map((a) => (a.id === applicationId ? { ...a, status: 'approved' } : a))
    );
    void updateAgentOnServer(applicationId, 'approved');
  };

  const handleRejectAgent = (applicationId: string) => {
    setAgentApplications((prev) =>
      prev.map((a) => (a.id === applicationId ? { ...a, status: 'rejected' } : a))
    );
    void updateAgentOnServer(applicationId, 'rejected');
  };

  const handleAddAgentProduct = (
    productData: Omit<Product, 'id' | 'rating' | 'reviewCount' | 'sellerRole' | 'approvalStatus'>
  ) => {
    const newProduct: Product = {
      ...productData,
      id: `prod-agent-${Date.now()}`,
      rating: 0,
      reviewCount: 0,
      sellerRole: 'agent',
      approvalStatus: currentUser?.permissions?.addEditProducts ? 'approved' : 'pending'
    };
    setProducts((prev) => [newProduct, ...prev]);
    void saveProductOnServer(newProduct);
  };

  const handleEditAgentProduct = (product: Product) => {
    setProducts((prev) => prev.map((p) => (p.id === product.id ? product : p)));
    void updateProductOnServer(product.id, product).then((serverProducts) => {
      if (serverProducts && serverProducts.length > 0) setProducts(serverProducts);
    });
  };

  const handleDeleteAgentProduct = (productId: string) => {
    setProducts((prev) => prev.filter((p) => p.id !== productId));
    void deleteProductOnServer(productId);
  };

  const handleApproveProduct = (productId: string) => {
    setProducts((prev) =>
      prev.map((p) => (p.id === productId ? { ...p, approvalStatus: 'approved' } : p))
    );
    void updateProductOnServer(productId, { approvalStatus: 'approved' });
  };

  const handleRejectProduct = (productId: string) => {
    setProducts((prev) =>
      prev.map((p) => (p.id === productId ? { ...p, approvalStatus: 'rejected' } : p))
    );
    void updateProductOnServer(productId, { approvalStatus: 'rejected' });
  };

  const approvedProducts = useMemo(() => {
    return products.filter((p) => {
      if (isAdmin) return true;
      return p.approvalStatus === 'approved' || !p.approvalStatus;
    });
  }, [products, isAdmin]);

  // Filtered & Sorted Products for Catalog
  const filteredProducts = useMemo(() => {
    let list = [...approvedProducts];

    // Category filter
    if (selectedCategory !== 'সব পণ্য') {
      list = list.filter((p) => p.category === selectedCategory ||
        // Men's Fashion also includes the men's jacket and men's bracelet,
        // whose primary categories stay unchanged.
        (selectedCategory === 'পুরুষ ফ্যাশন' && (p.id === 'prod-tactical-jacket' || p.id === 'prod-bracelet-mens')));
    }

    // Search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          (p.titleEn && p.titleEn.toLowerCase().includes(q)) ||
          getProductTitle(p, language).toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          (p.descriptionEn && p.descriptionEn.toLowerCase().includes(q)) ||
          p.category.toLowerCase().includes(q) ||
          (p.badge && p.badge.toLowerCase().includes(q))
      );
    }

    // Secondary sub-tab filter
    if (activeSubTab === 'deals') {
      // Honest discounted products: real struck-through price only.
      list = list.filter((p) => p.originalPrice && p.originalPrice > p.price);
    } else if (activeSubTab === 'wishlist') {
      list = list.filter((p) => wishlistIds.includes(p.id));
    }

    // Sorting
    if (sortBy === 'price-asc') {
      list = [...list].sort((a, b) => a.price - b.price);
    } else if (sortBy === 'price-desc') {
      list = [...list].sort((a, b) => b.price - a.price);
    } else if (sortBy === 'rating') {
      list = [...list].sort((a, b) => getProductRatingStats(b.id).average - getProductRatingStats(a.id).average);
    } else if (sortBy === 'discount') {
      list = [...list].sort((a, b) => {
        const discA = a.originalPrice && a.originalPrice > a.price ? (a.originalPrice - a.price) / a.originalPrice : 0;
        const discB = b.originalPrice && b.originalPrice > b.price ? (b.originalPrice - b.price) / b.originalPrice : 0;
        return discB - discA;
      });
    }

    return list;
  }, [approvedProducts, selectedCategory, searchQuery, activeSubTab, sortBy, wishlistIds, language]);

  const recentlyViewedProducts = useMemo(() => {
    const map = new Map(approvedProducts.map((p) => [p.id, p]));
    return recentlyViewedIds.map((id) => map.get(id)).filter(Boolean) as Product[];
  }, [approvedProducts, recentlyViewedIds]);

  // Discounted products for the horizontal carousel (real price cuts only)
  const lightningDeals = useMemo(() => {
    return approvedProducts
      .filter((p) => p.originalPrice && p.originalPrice > p.price)
      .slice(0, 8);
  }, [approvedProducts]);

  const clearanceSpotlight = useMemo(() => {
    const discounted = [...approvedProducts]
      .filter((p) => p.originalPrice && p.originalPrice > p.price)
      .sort((a, b) => {
        const da = a.originalPrice ? (a.originalPrice - a.price) / a.originalPrice : 0;
        const db = b.originalPrice ? (b.originalPrice - b.price) / b.originalPrice : 0;
        return db - da;
      });
    return discounted[0] || approvedProducts[0];
  }, [approvedProducts]);

  const lightningSpotlight = useMemo(() => {
    return (
      lightningDeals.find((d) => d.id !== clearanceSpotlight?.id) ||
      lightningDeals[0] ||
      approvedProducts[1] ||
      approvedProducts[0]
    );
  }, [lightningDeals, clearanceSpotlight, approvedProducts]);

  // Current user's agent application
  const myAgentApplication = useMemo(() => {
    if (!currentUser) return null;
    return agentApplications.find(
      (a) => a.userId === currentUser.id || a.userPhone === currentUser.identifier || a.userEmail === currentUser.identifier
    ) || null;
  }, [agentApplications, currentUser]);

  const myAgentProducts = useMemo(() => {
    if (!currentUser) return [];
    return products.filter((p) => p.sellerId === currentUser.id);
  }, [products, currentUser]);

  const isDark = theme === 'dark';

  // Real 404 for unknown paths (server also returns 404 status).
  const knownPath = (() => {
    try {
      const path = window.location.pathname.replace(/\/+$/, '') || '/';
      return ['/', '/offers', '/cart', '/checkout', '/orders', '/install', '/privacy-policy', '/terms', '/delete-account'].includes(path)
        || path.startsWith('/p/') || path.startsWith('/c/');
    } catch { return true; }
  })();
  if (!knownPath) {
    const bn404 = language.split('-')[0] === 'bn';
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 p-6 text-center bg-[#f7f7f7] dark:bg-slate-950 text-slate-900 dark:text-slate-100">
        <div className="text-5xl font-black text-[#fb7701]">404</div>
        <h1 className="text-lg font-black">{bn404 ? 'এই পেজটি পাওয়া যায়নি' : 'Page not found'}</h1>
        <p className="text-sm text-slate-500">{bn404 ? 'লিংকটি ভুল হতে পারে। হোম পেজ থেকে আবার শুরু করুন।' : 'The link may be wrong. Start again from the home page.'}</p>
        <div className="flex gap-2">
          <a href="/" className="px-5 py-2.5 rounded-full bg-[#fb7701] text-white text-sm font-black">{bn404 ? 'হোম পেজ' : 'Home'}</a>
          <a href="/offers" className="px-5 py-2.5 rounded-full bg-white dark:bg-slate-900 border text-sm font-black">{bn404 ? 'অফার দেখুন' : 'See offers'}</a>
        </div>
      </div>
    );
  }

  return (
    <div className={`min-h-screen flex flex-col font-sans transition-colors duration-200 ${isDark ? 'dark bg-slate-950 text-slate-100' : 'bg-[#f7f7f7] text-slate-900'}`}>
      {!isOnline && (
        <OfflineBanner
          language={language}
          onRetrySuccess={() => {
            setIsOnline(true);
            setShowOnlineToast(true);
            setTimeout(() => setShowOnlineToast(false), 3500);
          }}
        />
      )}

      {activeNavTab === 'home' && (
        <>
          {/* 1. Authentic TEMU Header */}
          <Header
            currentUser={currentUser}
            onLoginClick={() => openAuth('login', 'gmail')}
            onLogoutClick={handleLogout}
            onAdminPanelClick={openAdminPanel}
            onAgentPortalClick={openAgentPortal}
            onMyOrdersClick={openCustomerOrders}
            onUserProfileClick={() => goToTab('you')}
            onCartClick={() => goToTab('cart')}
            onDownloadClick={openDownloadModal}
            cartCount={cartItems.reduce((sum, item) => sum + item.quantity, 0)}
            orderCount={orders.length}
            onSelectCategory={selectCategoryRoute}
            activeCategory={selectedCategory}
            theme={theme}
            onThemeToggle={handleThemeToggle}
            language={language}
            onLanguageChange={handleLanguageChange}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            products={products}
            onProductSelect={openProductDetail}
            isOnline={isOnline}
            isMenuDrawerOpen={isMenuDrawerOpen}
            onOpenMenuDrawer={openMenuDrawer}
            onCloseMenuDrawer={closeMenuDrawer}
            onSearchClick={openSearchModal}
            onOpenLanguageSelector={openLanguageSelector}
            onOpenPrivacy={() => openTrustTab('privacy')}
            onOpenGuarantee={(tab) => openTrustTab(tab)}
          />

      {/* Main Content Area */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-5 py-3 sm:py-4">

        {selectedCategory==='সব পণ্য'&&<a href="/offers" onClick={(e) => { e.preventDefault(); openMessages('promotions'); }} className="block w-full mb-3.5 rounded-3xl bg-gradient-to-r from-[#7c2d12] via-[#fb7701] to-[#f59e0b] text-white p-4 text-left shadow-lg cursor-pointer active:scale-[0.99] overflow-hidden relative">
          <div className="font-black text-base sm:text-lg">🎁 {language === 'bn' ? 'অফার ও পুরস্কার' : 'Offers & rewards'}</div>
          <div className="text-xs sm:text-sm mt-1 opacity-95">{language === 'bn' ? '🪙 ১০০০ কয়েন জমালে ৫০০৳ পর্যন্ত ফ্রি পণ্য বেছে নিন · কেনাকাটা/invite/কার্ডে কয়েন · এডমিন অনুমোদনের পর পরের অর্ডারের সাথে' : '🪙 Collect 1,000 coins, pick up to ৳500 free products · Earn coins by shopping/invite/cards · Sent with next order after admin approval'}</div>
          <div className="mt-2.5 flex items-center gap-2"><span className="bg-white text-orange-700 text-xs font-black px-3 py-1.5 rounded-full">{language === 'bn' ? 'সব অফার দেখুন ›' : 'See all offers ›'}</span><span className="text-[11px] font-bold opacity-90">{language === 'bn' ? 'লগইন ছাড়াই অফার নিন, এক ফোনে একবার' : 'Claim offers with no login, once per phone'}</span></div>
        </a>}
        {selectedCategory!=='সব পণ্য'&&<div className="mb-3.5"><h1 className="text-xl sm:text-2xl font-black text-slate-950 dark:text-white">{getCategoryName(selectedCategory,language)}</h1><p className="text-xs text-slate-500 mt-1">{language==='bn'?'এই ক্যাটাগরির পণ্য · ক্যাশ অন ডেলিভারি সারা বাংলাদেশে':'Products in this category · Cash on Delivery across Bangladesh'}</p></div>}
        {/* 1B. Dual Hero Deal Cards: Clearance deals + Lightning deals (Screenshot 6) */}
        {selectedCategory==='সব পণ্য' && clearanceSpotlight && lightningSpotlight && (
          <section className="mb-3.5 grid grid-cols-2 gap-2.5 sm:gap-3.5">
            {/* Left Warm Gold Card: Clearance deals */}
            <div
              onClick={() => {
                setSelectedCategory('সব পণ্য');
                setActiveSubTab('all');
                setSortBy('discount');
                document.getElementById('product-catalog-section')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="rounded-2xl p-2.5 sm:p-3 bg-gradient-to-b from-[#fef3c7] via-[#fde68a] to-[#fffbeb] dark:from-amber-950/60 dark:via-amber-900/40 dark:to-slate-900 border border-amber-200 dark:border-amber-800/60 cursor-pointer hover:shadow-md transition-all flex flex-col"
            >
              <div className="flex items-center justify-center gap-1 text-xs sm:text-sm font-black text-[#991b1b] dark:text-amber-300 mb-2">
                <Flame className="w-3.5 h-3.5 fill-current shrink-0" />
                <span className="truncate">
                  {language === 'bn' ? 'ছাড়ের পণ্য' : 'Discounted products'}
                </span>
                <ChevronRight className="w-3.5 h-3.5 shrink-0" />
              </div>

              <div
                onClick={(e) => {
                  e.stopPropagation();
                  openProductDetail(clearanceSpotlight);
                }}
                className="relative aspect-square w-full rounded-xl overflow-hidden bg-white dark:bg-slate-800 border border-amber-200/70 dark:border-slate-700"
              >
                <img
                  src={clearanceSpotlight.image}
                  alt={getProductTitle(clearanceSpotlight, language)}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="mt-2 flex items-baseline justify-center gap-1.5 tabular-nums">
                <span className="text-sm sm:text-base font-black text-[#b91c1c] dark:text-[#fb7701]">
                  {formatTaka(clearanceSpotlight.price, language)}
                </span>
                {clearanceSpotlight.originalPrice && clearanceSpotlight.originalPrice > clearanceSpotlight.price && (
                  <span className="text-[11px] text-slate-500 line-through font-bold">
                    {formatTaka(clearanceSpotlight.originalPrice, language)}
                  </span>
                )}
              </div>
            </div>

            {/* Right Warm Cream/Orange Card: Lightning deals */}
            <div
              onClick={() => openMessages('promotions')}
              className="rounded-2xl p-2.5 sm:p-3 bg-gradient-to-b from-[#fef9c3] via-[#fef08a] to-[#fffbeb] dark:from-orange-950/60 dark:via-amber-900/30 dark:to-slate-900 border border-amber-200 dark:border-orange-800/60 cursor-pointer hover:shadow-md transition-all flex flex-col"
            >
              <div className="flex items-center justify-center gap-1 text-xs sm:text-sm font-black text-[#9a3412] dark:text-orange-300 mb-2">
                <Zap className="w-3.5 h-3.5 fill-current shrink-0" />
                <span className="truncate">{language === 'bn' ? 'অফার দেখুন' : 'See offers'}</span>
                <ChevronRight className="w-3.5 h-3.5 shrink-0" />
              </div>

              <div
                onClick={(e) => {
                  e.stopPropagation();
                  openProductDetail(lightningSpotlight);
                }}
                className="relative aspect-square w-full rounded-xl overflow-hidden bg-white dark:bg-slate-800 border border-amber-200/70 dark:border-slate-700"
              >
                <img
                  src={lightningSpotlight.image}
                  alt={getProductTitle(lightningSpotlight, language)}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="mt-2 flex items-baseline justify-center gap-1.5 tabular-nums">
                <span className="text-sm sm:text-base font-black text-[#fb7701]">
                  {formatTaka(lightningSpotlight.price, language)}
                </span>
                {lightningSpotlight.originalPrice && lightningSpotlight.originalPrice > lightningSpotlight.price && (
                  <span className="text-[11px] text-slate-500 line-through font-bold">
                    {formatTaka(lightningSpotlight.originalPrice, language)}
                  </span>
                )}
              </div>
            </div>
          </section>
        )}

        {/* 2. Lightning deals section */}
        {selectedCategory==='সব পণ্য'&&<section className="mb-4 bg-white dark:bg-slate-900 rounded-2xl p-3 sm:p-4 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('সব পণ্য');
                setActiveSubTab('deals');
                document.getElementById('product-catalog-section')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="flex items-center gap-1.5 cursor-pointer hover:opacity-80 transition-opacity"
            >
              <Zap className="w-5 h-5 text-black dark:text-white fill-black dark:fill-white" />
              <h3 className="text-base sm:text-lg font-black tracking-tight text-slate-950 dark:text-white flex items-center gap-1">
                <span>{language === 'bn' ? 'ছাড়ের পণ্য' : 'Discounted products'}</span>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </h3>
            </button>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {language === 'bn' ? 'আসল ছাড়ের দাম' : 'Real discounted prices'}
            </span>
          </div>

          {/* Horizontal scroll cards */}
          <div className="flex items-center gap-3 overflow-x-auto pb-2 scrollbar-none">
            {lightningDeals.map((deal) => (
              <a
                key={deal.id}
                href={productPath(deal.id)}
                onClick={(e) => { e.preventDefault(); openProductDetail(deal); }}
                className="block w-36 sm:w-44 shrink-0 bg-[#fafafa] dark:bg-slate-800/80 rounded-xl overflow-hidden border border-slate-200/70 dark:border-slate-700/80 cursor-pointer hover:shadow-md transition-all group"
              >
                {/* Image */}
                <div className="relative aspect-square bg-slate-100 dark:bg-slate-700 overflow-hidden">
                  <img
                    src={deal.image}
                    alt={getProductTitle(deal, language)}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  {typeof deal.stockLeft === 'number' && deal.stockLeft > 0 && deal.stockLeft <= 10 && (
                    <span className="absolute bottom-1.5 left-1.5 bg-black/75 text-white text-[9px] font-bold px-1.5 py-0.5 rounded">
                      {t('onlyLeft', language)}: {toBengaliNumber(deal.stockLeft, language)}
                    </span>
                  )}
                  {deal.badge && (
                    <span className="absolute top-1.5 left-1.5 bg-[#d9261c] text-white text-[9px] font-black px-1.5 py-0.5 rounded shadow-xs">
                      {getBadgeLabel(deal.badge, language)}
                    </span>
                  )}
                </div>

                {/* Price and sold info */}
                <div className="p-2 sm:p-2.5">
                  <div className="flex items-baseline gap-1">
                    <span className="text-xs sm:text-sm font-black text-[#fb7701]">
                      {formatTaka(deal.price, language)}
                    </span>
                    <span className="text-[10px] text-slate-700 dark:text-slate-300 font-bold truncate">
                      {deal.originalPrice && deal.originalPrice > deal.price
                        ? <span className="line-through text-slate-400">{formatTaka(deal.originalPrice, language)}</span>
                        : ''}
                    </span>
                  </div>                </div>
              </a>
            ))}
          </div>
        </section>}

        {/* Recently Viewed Horizontal Strip */}
        {selectedCategory==='সব পণ্য' && recentlyViewedProducts.length > 0 && (
          <section className="mb-4 bg-white dark:bg-slate-900 rounded-2xl p-3 sm:p-4 border border-slate-200/80 dark:border-slate-800 shadow-xs">
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="text-sm sm:text-base font-black text-slate-950 dark:text-white flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-[#fb7701]" />
                <span>{language === 'bn' ? 'সম্প্রতি দেখা পণ্য' : 'Recently Viewed'}</span>
              </h3>
            </div>
            <div className="flex items-center gap-2.5 overflow-x-auto pb-1 scrollbar-none">
              {recentlyViewedProducts.map((item) => (
                <a
                  key={item.id}
                  href={productPath(item.id)}
                  onClick={(e) => { e.preventDefault(); openProductDetail(item); }}
                  className="block w-28 sm:w-32 shrink-0 bg-[#fafafa] dark:bg-slate-800/80 rounded-xl overflow-hidden border border-slate-200/70 dark:border-slate-700/80 text-left cursor-pointer hover:shadow-sm transition-all"
                >
                  <div className="aspect-square bg-slate-100 dark:bg-slate-700 overflow-hidden">
                    <img
                      src={item.image}
                      alt={getProductTitle(item, language)}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-2">
                    <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200 truncate">
                      {getProductTitle(item, language)}
                    </div>
                    <div className="text-xs font-black text-[#fb7701] mt-0.5">
                      {formatTaka(item.price, language)}
                    </div>
                  </div>
                </a>
              ))}
            </div>
          </section>
        )}

        {/* 3. Secondary Sub-Filter Row + Wishlist + Sort */}
        <section className="mb-3.5 border-b border-slate-200 dark:border-slate-800 pb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-5 sm:gap-7 overflow-x-auto scrollbar-none whitespace-nowrap text-xs sm:text-sm font-bold">
            <button
              onClick={() => setActiveSubTab('all')}
              className={`relative py-1 cursor-pointer transition-colors ${
                activeSubTab === 'all'
                  ? 'text-slate-950 dark:text-white font-extrabold'
                  : 'text-slate-800 hover:text-slate-950 dark:text-slate-200 dark:hover:text-white font-bold'
              }`}
            >
              <span>{t('tabAll', language)}</span>
              {activeSubTab === 'all' && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-slate-950 dark:bg-white rounded-full" />
              )}
            </button>

            <button
              onClick={() => setActiveSubTab('deals')}
              className={`relative py-1 flex items-center gap-1 cursor-pointer transition-colors ${
                activeSubTab === 'deals'
                  ? 'text-slate-950 dark:text-white font-extrabold'
                  : 'text-slate-800 hover:text-slate-950 dark:text-slate-200 dark:hover:text-white font-bold'
              }`}
            >
              <Zap className="w-3.5 h-3.5 fill-current" />
              <span>{t('tabDeals', language)}</span>
              {activeSubTab === 'deals' && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-slate-950 dark:bg-white rounded-full" />
              )}
            </button>

            <button
              onClick={() => setActiveSubTab('wishlist')}
              className={`relative py-1 flex items-center gap-1 cursor-pointer transition-colors ${
                activeSubTab === 'wishlist'
                  ? 'text-rose-600 dark:text-rose-400 font-extrabold'
                  : 'text-slate-800 hover:text-rose-600 dark:text-slate-200 dark:hover:text-rose-400 font-bold'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${wishlistIds.length > 0 ? 'fill-rose-500 text-rose-500' : ''}`} />
              <span>{language === 'bn' ? 'উইশলিস্ট' : 'Wishlist'}</span>
              {wishlistIds.length > 0 && (
                <span className="text-[10px] font-black text-rose-600 dark:text-rose-400">
                  ({toBengaliNumber(wishlistIds.length, language)})
                </span>
              )}
              {activeSubTab === 'wishlist' && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-rose-500 rounded-full" />
              )}
            </button>
          </div>

          {/* Sort Select */}
          <div className="flex items-center gap-1.5 text-xs">
            <ArrowUpDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              aria-label="Sort products"
              className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-bold text-slate-800 dark:text-slate-200 cursor-pointer focus:outline-none focus:border-[#fb7701]"
            >
              <option value="recommended">{language === 'bn' ? 'জনপ্রিয়' : 'Recommended'}</option>
              <option value="price-asc">{language === 'bn' ? 'কম থেকে বেশি দাম' : 'Price: Low to High'}</option>
              <option value="price-desc">{language === 'bn' ? 'বেশি থেকে কম দাম' : 'Price: High to Low'}</option>
              <option value="rating">{language === 'bn' ? 'সেরা রেটিং' : 'Top Rated'}</option>
              <option value="discount">{language === 'bn' ? 'সর্বোচ্চ ছাড়' : 'Biggest Discount'}</option>
            </select>
          </div>
        </section>

        {/* 4. 2-Column Product Grid */}
        <section id="product-catalog-section">
          {/* Active Search Status Banner with Clear Button */}
          {searchQuery.trim() && (
            <div className="mb-3.5 p-3 bg-orange-50 dark:bg-slate-800 border border-orange-200 dark:border-slate-700 rounded-2xl flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2">
                <Search className="w-4 h-4 text-[#fb7701]" />
                <span className="font-bold text-slate-800 dark:text-slate-100">
                  {t('searchFoundForPrefix', language)} ‘{searchQuery}’ —{' '}
                  {toBengaliNumber(filteredProducts.length, language)} {t('itemsFoundSuffix', language)}
                </span>
              </div>
              <button
                onClick={() => setSearchQuery('')}
                className="px-2.5 py-1 bg-white dark:bg-slate-700 hover:bg-orange-100 dark:hover:bg-slate-600 text-[#fb7701] font-bold rounded-xl border border-orange-200 dark:border-slate-600 flex items-center gap-1 text-[11px] cursor-pointer transition-colors"
                title={t('clearSearch', language)}
              >
                <X className="w-3.5 h-3.5" />
                <span>{t('clearSearchBtn', language)}</span>
              </button>
            </div>
          )}

          {filteredProducts.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 rounded-2xl p-12 text-center border border-slate-200 dark:border-slate-800 space-y-3">
              <ShoppingBag className="w-12 h-12 text-slate-300 mx-auto" />
              <h4 className="font-bold text-sm text-slate-700 dark:text-slate-300">
                {t('noCategoryProducts', language)}
              </h4>
              <button
                onClick={() => {
                  setSelectedCategory('সব পণ্য');
                  setSearchQuery('');
                  setActiveSubTab('all');
                }}
                className="px-5 py-2 bg-[#fb7701] text-white font-bold text-xs rounded-xl shadow-xs cursor-pointer"
              >
                {t('viewAllProducts', language)}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
              {filteredProducts.map((product) => (
                <ProductGridCard
                  key={`${product.id}-${reviewsVersion}`}
                  product={product}
                  language={language}
                  onProductClick={openProductDetail}
                  onOrderClick={(p) => openQuickOrder(p)}
                  onAddToCart={openVariantSheet}
                  onEditClick={(p) => openProductForm(p)}
                  onDeleteClick={handleDeleteProduct}
                  onReviewClick={openReviewModal}
                  isWishlisted={wishlistIds.includes(product.id)}
                  onToggleWishlist={toggleWishlist}
                  isAdmin={isAdmin}
                />
              ))}
            </div>
          )}
        </section>

        <footer className="mt-8 mb-4 text-center text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
          <p className="font-bold text-slate-700 dark:text-slate-200">Market places</p>
          <p>{language === 'bn' ? 'বাংলাদেশের অনলাইন শপিং — ক্যাশ অন ডেলিভারি সারাদেশে।' : 'Online shopping in Bangladesh — cash on delivery nationwide.'}</p>
          <p>{language === 'bn' ? 'সাহায্য লাগলে প্রোফাইল → সাপোর্ট (হেডসেট) থেকে মেসেজ করুন।' : 'Need help? Message us from Profile → Support (headset).'}</p>
          <p>{language === 'bn' ? 'পণ্যে সমস্যা হলে অর্ডার নম্বর ও সমস্যা লিখে রিফান্ডের আবেদন করুন।' : 'If there is a problem, apply for a refund with your order number and the problem.'}</p>
          <p className="mt-1">🔒 {language === 'bn'
            ? 'নিরাপদ কেনাকাটা: আপনার ফোন নম্বর ও ঠিকানা অন্য কাস্টমার দেখতে পায় না। বিকাশ/নগদ PIN বা OTP কাউকে দেবেন না — দোকানের কর্মীও কখনো চাইবে না।'
            : 'Safe shopping: other customers cannot see your phone or address. Never share your bKash/Nagad PIN or OTP with anyone — our staff will never ask.'}</p>
          <p>{language === 'bn'
            ? 'রিফান্ড: অর্ডার নম্বর ও সমস্যা লিখে আবেদন করুন, পণ্যের দামের ৩০% কম ফেরত পাবেন।'
            : 'Refunds: apply with your order number and the problem; you receive the product price minus 30%.'}</p>
          <p className="mt-1 space-x-3">
            <a className="underline font-semibold" href="/privacy-policy">{language === 'bn' ? 'গোপনীয়তা নীতি' : 'Privacy Policy'}</a>
            <a className="underline font-semibold" href="/terms">{language === 'bn' ? 'শর্তাবলী' : 'Terms'}</a>
          </p>
        </footer>

      </main>
    </>
  )}

  {/* 2. Authentic Categories Page */}
  {activeNavTab === 'categories' && (
    <div className="flex-1 pb-28">
      <TemuCategoriesView
        products={approvedProducts}
        onSelectCategory={(category) => selectCategoryRoute(category)}
        onOpenSearch={openSearchModal}
        onOpenPromotions={() => openMessages('promotions')}
        language={language}
      />
    </div>
  )}

  {/* 3. Authentic You / Profile Page */}
  {activeNavTab === 'you' && (
    <div className="flex-1 pb-28">
      <TemuYouView
        currentUser={currentUser}
        orders={orders}
        products={approvedProducts}
        onOpenOrders={openCustomerOrders}
        onOpenSettings={openSettings}
        onOpenMessages={() => openMessages('inbox')}
        onOpenProductDetail={openProductDetail}
        onQuickOrder={(p) => openQuickOrder(p)}
        onAddToCart={openVariantSheet}
        onOpenReviews={openReviewModal}
        onOpenLogin={() => openAuth('login', 'gmail')}
        isAdmin={isAdmin}
        onOpenAdminPanel={openAdminPanel}
        onOpenDownload={openDownloadModal}
        onOpenWallet={() => openMessages('wallet')}
        onOpenSupportCenter={openSupportCenter}
        onOpenReferral={openReferral}
        onOpenPromotions={() => openMessages('promotions')}
        walletBalance={wallet?.balance || 0}
        wishlistCount={wishlistIds.length}
        wishlistIds={wishlistIds}
        onToggleWishlist={toggleWishlist}
        onOpenWishlist={() => {
          goToTab('home');
          setActiveSubTab('wishlist');
        }}
        onSelectPromoDeal={(tab) => {
          goToTab('home');
          setActiveSubTab(tab);
        }}
        language={language}
      />
    </div>
  )}

  {/* 4. Authentic Cart Page */}
  {activeNavTab === 'cart' && (
    <div className="flex-1 pb-28">
      <TemuCartView
        cartItems={cartItems}
        products={approvedProducts}
        onUpdateQuantity={handleUpdateCartQuantity}
        onRemoveItem={handleRemoveCartItem}
        onClearCart={() => handleClearCart()}
        onCheckout={(selectedItems) => openCartWithSelection(selectedItems, true)}
        onBackToHome={() => goToTab('home')}
        onProductClick={openProductDetail}
        onOrderClick={(p) => openQuickOrder(p)}
        onAddToCart={openVariantSheet}
        onOpenReviews={openReviewModal}
        onOpenTrustTab={openTrustTab}
        wishlistIds={wishlistIds}
        onToggleWishlist={toggleWishlist}
        language={language}
      />
    </div>
  )}

  {/* Floating Shopping Cart Trigger on Home if cart has items */}
  {activeNavTab === 'home' && cartItems.length > 0 && !isCartOpen && (
    <button
      onClick={() => goToTab('cart')}
      className="fixed bottom-20 right-4 z-40 bg-[#fb7701] hover:bg-[#e65100] text-white p-3.5 rounded-full shadow-2xl flex items-center gap-2 cursor-pointer transition-transform active:scale-95"
      title={t('cart', language)}
    >
      <ShoppingBag className="w-6 h-6" />
      <span className="font-black text-xs">
        {toBengaliNumber(cartItems.reduce((sum, item) => sum + item.quantity, 0), language)}{' '}
        {t('itemsCountLabel', language)}
      </span>
    </button>
  )}

  {/* Floating Super Admin Control Dashboard Shortcut */}
  {isAdmin && (
    <button
      onClick={openAdminPanel}
      className="fixed bottom-[5.5rem] left-3 z-40 bg-gradient-to-r from-emerald-600 via-teal-700 to-emerald-800 hover:brightness-110 text-white px-2.5 py-1.5 rounded-full shadow-lg flex items-center gap-1.5 border border-emerald-300/80 cursor-pointer active:scale-95 transition-all text-[11px] font-black backdrop-blur-md"
      title={t('adminDashboard', language)}
    >
      <ShieldCheck className="w-4 h-4 text-white" />
      <span>{t('navAdmin', language)}</span>
      {orders.filter((o) => o.status === 'pending').length > 0 && (
        <span className="bg-red-500 text-white text-[10px] font-black px-1.5 py-0.2 rounded-full">
          {toBengaliNumber(orders.filter((o) => o.status === 'pending').length, language)}
        </span>
      )}
    </button>
  )}

  {/* Mobile Bottom Navigation Bar (Matches Temu 4 Tabs: Home, Categories, You, Cart) */}
  <AppBottomNav
    currentUser={currentUser}
    orderCount={orders.length}
    cartCount={cartItems.reduce((sum, item) => sum + item.quantity, 0)}
    unreadCount={unreadCount}
    language={language}
    activeTab={activeNavTab}
    onTabChange={goToTab}
  />

  {/* Temu Variant Selection Bottom Sheet */}
  <TemuVariantSheet
    isOpen={!!variantSheetProduct}
    onClose={closeVariantSheet}
    product={variantSheetProduct}
    onConfirm={(selectedOptions) => {
      if (variantSheetProduct) {
        handleAddToCart(variantSheetProduct, selectedOptions);
        closeVariantSheet();
      }
    }}
    language={language}
  />

      {/* MODALS - All with Step-by-Step Hardware Back Button & Gesture Support */}

      {/* Temu Full-Screen Search Modal */}
      <TemuSearchModal
        isOpen={isSearchModalOpen}
        onClose={closeSearchModal}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        products={approvedProducts}
        onProductClick={(prod) => openProductDetail(prod)}
        onOrderClick={(prod) => openQuickOrder(prod)}
        onAddToCart={(prod) => handleAddToCart(prod)}
        language={language}
      />

      {/* Product Detail Modal with Gallery, Reviews & Step-by-Step Back Navigation */}
      <ProductDetailModal
        isOpen={!!detailProduct}
        product={detailProduct}
        allProducts={approvedProducts}
        currentUser={currentUser}
        onClose={closeProductDetail}
        onOrderNow={(prod, variant, qty) => openQuickOrder(prod, variant, qty)}
        onAddToCart={(prod, variant, qty) => handleAddToCart(prod, variant, qty)}
        onOpenReviews={(prod) => openReviewModal(prod)}
        onSelectProduct={openProductDetail}
        onOpenSearch={openSearchModal}
        onReviewAdded={() => setReviewsVersion((v) => v + 1)}
        onRequireLogin={() => openAuth('login', 'gmail')}
        isWishlisted={detailProduct ? wishlistIds.includes(detailProduct.id) : false}
        onToggleWishlist={toggleWishlist}
        wishlistIds={wishlistIds}
        publicSiteUrl={supportConfig.publicSiteUrl}
        language={language}
      />

      {/* Cart Drawer & Checkout */}
      <CartDrawer
        isOpen={isCartOpen}
        onClose={closeCart}
        cartItems={cartItems}
        checkoutItems={checkoutSelection?.items}
        startInCheckout={checkoutSelection?.startInCheckout || false}
        language={language}
        currentUser={currentUser}
        walletBalance={wallet?.balance || 0}
        walletKey={walletKey}
        isOnline={isOnline}
        bkashNumber={supportConfig.bkashNumber}
        nagadNumber={supportConfig.nagadNumber}
        sellers={sellers}
        onUpdateQuantity={handleUpdateCartQuantity}
        onRemoveItem={handleRemoveCartItem}
        onClearCart={handleClearCart}
        onCheckoutSuccess={handleOrderSuccess}
      />

      {/* 1-Tap Quick Order Modal (COD / bKash / Nagad) */}
      {quickOrderProduct && (
        <QuickOrderModal
          onClose={closeQuickOrder}
          product={quickOrderProduct}
          language={language}
          onSuccess={handleOrderSuccess}
          currentUser={currentUser}
          walletBalance={wallet?.balance || 0}
          walletKey={walletKey}
          initialVariant={quickOrderVariant}
          initialQuantity={quickOrderQuantity}
          isOnline={isOnline}
          bkashNumber={supportConfig.bkashNumber}
          nagadNumber={supportConfig.nagadNumber}
          sellers={sellers}
        />
      )}

      {/* Order Confirmation modal */}
      {confirmedOrder && (
        <OrderConfirmationModal
          onClose={closeConfirmedOrder}
          order={confirmedOrder}
          supportWhatsapp={supportConfig.supportWhatsapp}
          language={language}
        />
      )}

      {/* Agent & Multi-Vendor Seller Portal Modal */}
      <AgentPortalModal
        isOpen={isAgentPortalOpen}
        onClose={closeAgentPortal}
        currentUser={currentUser}
        agentApplication={myAgentApplication}
        onSubmitApplication={handleApplyAgent}
        agentProducts={myAgentProducts}
        orders={orders}
        onAddAgentProduct={handleAddAgentProduct}
        onEditAgentProduct={handleEditAgentProduct}
        onDeleteAgentProduct={handleDeleteAgentProduct}
        onUpdateOrderStatus={handleUpdateOrderStatus}
        onOpenLogin={() => openAuth('login', 'gmail')}
      />

      {/* Super Admin Control Panel Modal (Strictly kingriday3@gmail.com) */}
      <AdminPanelModal
        isOpen={isAdminPanelOpen}
        onClose={closeAdminPanel}
        currentUser={currentUser}
        products={products}
        orders={orders}
        agentApplications={agentApplications}
        onApproveAgent={handleApproveAgent}
        onRejectAgent={handleRejectAgent}
        onApproveProduct={handleApproveProduct}
        onRejectProduct={handleRejectProduct}
        onAddProduct={() => openProductForm(null)}
        onEditProduct={(p) => openProductForm(p)}
        onDeleteProduct={handleDeleteProduct}
        onUpdateOrderStatus={handleUpdateOrderStatus}
        onDeleteOrder={handleDeleteOrder}
        onAdminLoginSuccess={(adminUser) => setCurrentUserSession(adminUser)}
        refundClaims={refundClaims}
        onUpdateRefundClaim={handleUpdateRefundClaim}
        onOpenSupportAiSetup={openSupportCenter}
      />

      {/* Product Add / Edit Modal for Admin */}
      {productModalState.isOpen && (
        <ProductFormModal
          onClose={closeProductForm}
          onSave={handleSaveProduct}
          product={productModalState.product}
          sellers={sellers}
        />
      )}

      {/* User Login & Registration Modal */}
      <AuthModal
        isOpen={authModalConfig.isOpen}
        onClose={closeAuth}
        initialMode={authModalConfig.mode}
        initialMethod={authModalConfig.method}
        onAuthSuccess={(user: User) => {
          authSucceededRef.current = true;
          setCurrentUserSession(user);
          setCurrentUser(user);
        }}
        language={language}
        onOpenTrustTab={(tab) => { closeAuth(); openTrustTab(tab); }}
        onOpenSupport={() => { closeAuth(); openSupportCenter(); }}
      />

      {/* Customer Orders History Modal (Privacy-scoped) */}
      <CustomerOrdersModal
        isOpen={isCustomerOrdersOpen}
        onClose={closeCustomerOrders}
        currentUser={currentUser}
        orders={orders}
        products={products}
        myOrderIds={myOrderIds}
        isAdmin={isAdmin}
        onReorderProduct={(title) => {
          const match = products.find((p) => p.title === title || p.titleEn === title);
          if (match) {
            handleAddToCart(match);
          }
        }}
        refundClaims={refundClaims}
        onOpenRefundCenter={openRefundCenter}
        onCancelOrder={handleCustomerCancelOrder}
        language={language}
      />

      {/* Temu Messages, Promotions & Credit Balance Wallet Modal */}
      <TemuMessagesModal
        isOpen={isMessagesOpen}
        initialSection={messagesSection}
        onClose={closeMessages}
        products={approvedProducts}
        wallet={wallet}
        walletKey={walletKey}
        onWalletUpdated={(updatedWallet) => setWallet(updatedWallet)}
        onOpenProductDetail={openProductDetail}
        onQuickOrder={(p) => openQuickOrder(p)}
        onAddToCart={openVariantSheet}
        onOpenReviews={openReviewModal}
        onOpenOrders={openCustomerOrders}
        onOpenSupportCenter={openSupportCenter}
        onOpenTrustTab={openTrustTab}
        onOpenReferral={openReferral}
        onRequireLogin={() => openAuth('login', 'gmail')}
        currentUser={currentUser}
        language={language}
      />

      <ReferralModal
        isOpen={isReferralOpen}
        onClose={closeReferral}
        currentUser={currentUser}
        onOpenLogin={() => { closeReferral(); openAuth('register', 'gmail'); }}
        language={language}
      />

      {/* Temu Settings Modal */}
      <TemuSettingsModal
        isOpen={isSettingsOpen}
        onClose={closeSettings}
        currentUser={currentUser}
        onLogout={handleLogout}
        onAccountDeleted={handleLogout}
        language={language}
        onOpenLanguageSelector={openLanguageSelector}
        isAdmin={isAdmin}
        onOpenAdminPanel={openAdminPanel}
        onOpenTrustTab={openTrustTab}
        publicSiteUrl={supportConfig.publicSiteUrl}
        onOpenLogin={() => openAuth('login', 'gmail')}
        onOpenHelpArticles={openHelpArticles}
        onOpenSafetyCenter={openSafetyCenter}
        initialSubModal={settingsInitialSubModal}
        key={`settings-${settingsInitialSubModal || 'root'}-${isSettingsOpen ? 'open' : 'closed'}`}
      />

      <SafetyCenterModal
        isOpen={isSafetyCenterOpen}
        onClose={closeSafetyCenter}
        currentUser={currentUser}
        onOpenSupport={openSupportCenter}
        onOpenHelpArticles={openHelpArticles}
        onOpenAccountSecurity={openAccountSecurity}
      />

      {/* Security & Privacy / Guaranteed Refund / Delivery Guarantee Modal */}
      <TrustProtectionModal
        isOpen={trustModalState.isOpen}
        initialTab={trustModalState.tab}
        initialOrderId={refundOrderId}
        onClose={closeTrustTab}
        currentUser={currentUser}
        walletKey={walletKey}
        orders={orders}
        refundClaims={refundClaims}
        onRefundSubmitted={(claim) =>
          setRefundClaims((prev) => (prev.some((c) => c.id === claim.id) ? prev : [claim, ...prev]))
        }
        onOpenOrders={openCustomerOrders}
        onOpenSupport={openSupportCenter}
        language={language}
      />

      {/* AI assistant lives in Profile (headset icon) — no floating button over products */}

      {/* Market places Support Center with Editable Store AI Agent */}
      <SupportCenterModal
        isOpen={isSupportCenterOpen}
        onClose={closeSupportCenter}
        currentUser={currentUser}
        isAdmin={isAdmin}
        orders={orders}
        products={products}
        refundClaims={refundClaims}
        walletBalance={wallet?.balance || 0}
        supportConfig={supportConfig}
        onConfigUpdated={(cfg) => setSupportConfig(cfg)}
        onOpenOrders={openCustomerOrders}
        onOpenRefundCenter={openRefundCenter}
        onOpenDeliveryGuarantee={() => openTrustTab('delivery')}
        onOpenWallet={() => openMessages('wallet')}
        onOpenLogin={() => { setPendingSupportAfterAuth(true); closeSupportCenter(); openAuth('login', 'gmail'); }}
        onOpenSignup={() => { setPendingSupportAfterAuth(true); closeSupportCenter(); openAuth('register', 'gmail'); }}
        onOpenHelpArticles={openHelpArticles}
        language={language}
      />

      <HelpArticlesModal
        isOpen={isHelpArticlesOpen}
        onClose={closeHelpArticles}
        currentUser={currentUser}
        onOpenLogin={() => { setPendingSupportAfterAuth(true); closeHelpArticles(); openAuth('login', 'gmail'); }}
        onOpenSupport={openSupportCenter}
        onOpenRecords={openCustomerOrders}
      />

      {/* 108+ World Languages Selector Modal */}
      <LanguageSelectorModal
        isOpen={isLanguageSelectorOpen}
        onClose={closeLanguageSelector}
        currentLanguage={language}
        onSelectLanguage={handleLanguageChange}
      />

      {/* User Profile Modal (Full Customer/Admin Profile with Edit & Order Stats) */}
      <UserProfileModal
        isOpen={isUserProfileOpen}
        onClose={closeUserProfile}
        currentUser={currentUser}
        orders={orders}
        products={approvedProducts}
        onOpenOrders={openCustomerOrders}
        onOpenSearch={openSearchModal}
        onOpenAdminPanel={isAdmin ? openAdminPanel : undefined}
        onOpenAgentPortal={openAgentPortal}
        onOpenDownload={openDownloadModal}
        onOpenMessages={() => openMessages('inbox')}
        onOpenSettings={openSettings}
        onOpenProductDetail={openProductDetail}
        onQuickOrder={(p) => openQuickOrder(p)}
        onAddToCart={openVariantSheet}
        onOpenReviews={openReviewModal}
        onLogout={handleLogout}
        onOpenLogin={() => openAuth('login', 'gmail')}
        onUserUpdated={(updated) => setCurrentUserSession(updated)}
        walletBalance={wallet?.balance || 0}
        wishlistIds={wishlistIds}
        onToggleWishlist={toggleWishlist}
        onOpenWishlist={() => {
          closeUserProfile();
          goToTab('home');
          setActiveSubTab('wishlist');
        }}
        language={language}
      />

      {/* 5-Star Product Reviews & Ratings Modal */}
      {reviewProduct && (
        <ProductReviewsModal
          isOpen={!!reviewProduct}
          onClose={closeReviewModal}
          product={reviewProduct}
          currentUser={currentUser}
          language={language}
          onReviewAdded={() => setReviewsVersion((v) => v + 1)}
          onRequireLogin={() => openAuth('login', 'gmail')}
        />
      )}

      {/* PWA & Share Modal */}
      <PWAInstallModal
        isOpen={isDownloadModalOpen}
        onClose={closeDownloadModal}
        products={approvedProducts}
        publicSiteUrl={supportConfig.publicSiteUrl}
        language={language}
      />

      {/* Real-Time Live Order Alert Banner (Direct Instant Push Notification) */}
      {showLiveOrderBanner && recentLiveOrder && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[1000002] max-w-md w-[92vw] bg-slate-900/98 text-white p-3 sm:p-3.5 rounded-2xl shadow-2xl border-2 border-[#fb7701] backdrop-blur-md flex items-center justify-between gap-3 animate-in slide-in-from-top duration-300">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#fb7701] flex items-center justify-center text-white shrink-0 shadow">
              <BellRing className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] bg-red-600 text-white font-black px-1.5 py-0.2 rounded uppercase tracking-wider">
                  {language === 'bn' ? 'নতুন অর্ডার!' : 'New Order!'}
                </span>
                <span className="text-xs font-bold truncate">{recentLiveOrder.customerName}</span>
              </div>
              <div className="text-[11px] text-slate-300 truncate">
                {recentLiveOrder.productTitle} • <span className="text-amber-400 font-bold">{formatTaka(recentLiveOrder.totalAmount, language)}</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {isAdmin ? (
              <button
                onClick={() => {
                  setShowLiveOrderBanner(false);
                  openAdminPanel();
                }}
                className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold rounded-lg cursor-pointer shadow transition-colors"
              >
                {language === 'bn' ? 'অর্ডার দেখুন' : 'View Order'}
              </button>
            ) : (
              <button
                onClick={() => {
                  setShowLiveOrderBanner(false);
                  openCustomerOrders();
                }}
                className="px-2.5 py-1.5 bg-[#fb7701] hover:bg-[#e65100] text-white text-[11px] font-bold rounded-lg cursor-pointer shadow transition-colors"
              >
                {language === 'bn' ? 'ট্র্যাকিং' : 'Track'}
              </button>
            )}
            <button
              onClick={() => setShowLiveOrderBanner(false)}
              className="p-1 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Phone Back Button Double-Tap Exit Guard Toast */}
      {showExitToast && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[1000000] bg-slate-900/95 text-white text-xs font-bold px-4 py-2.5 rounded-full shadow-2xl border border-slate-700 backdrop-blur-md flex items-center gap-2 animate-in fade-in zoom-in-95 duration-200 pointer-events-none">
          <ArrowLeft className="w-4 h-4 text-[#fb7701]" />
          <span>{t('exitPrompt', language)}</span>
        </div>
      )}

      {/* Live Internet Restored Toast Notification */}
      {showOnlineToast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[1000000] bg-emerald-600 text-white px-4 py-2.5 rounded-full shadow-2xl flex items-center gap-2 text-xs font-bold animate-in fade-in slide-in-from-top duration-300 pointer-events-none">
          <CheckCircle2 className="w-4 h-4 text-emerald-100" />
          <span>{t('onlineSyncMode', language)}</span>
        </div>
      )}

    </div>
  );
}
