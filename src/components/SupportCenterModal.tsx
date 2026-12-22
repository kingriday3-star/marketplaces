import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  ArrowLeft,
  Send,
  Headphones,
  Bot,
  Settings,
  ShieldCheck,
  Phone,
  Truck,
  RefreshCw,
  Wallet,
  Package,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  Globe,
  Search,
  Tag,
  ChevronRight,
  Lock
} from 'lucide-react';
import {
  Order,
  SupportAgentConfig,
  SupportChatMessage,
  User,
  Product,
  RefundClaim
} from '../types';
import { SupportedLanguage, LANGUAGES, formatMoney, resolveBaseLang, t, getSavedLanguage, saveLanguage, LANGUAGE_CHANGE_EVENT, getLocalizedStoredProductTitle } from '../utils/i18n';
import { sendSupportAiMessage, updateSupportConfig } from '../utils/realtimeClient';
import { BrandLockup } from './BrandLockup';
import { useSubLayerBack } from '../utils/useBackNavigation';

interface SupportCenterModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  isAdmin: boolean;
  orders: Order[];
  products?: Product[];
  refundClaims?: RefundClaim[];
  walletBalance: number;
  supportConfig: SupportAgentConfig;
  onConfigUpdated?: (cfg: SupportAgentConfig) => void;
  onOpenOrders?: () => void;
  onOpenRefundCenter?: (orderId?: string) => void;
  onOpenDeliveryGuarantee?: () => void;
  onOpenWallet?: () => void;
  onOpenLogin?: () => void;
  onOpenSignup?: () => void;
  onOpenHelpArticles?: () => void;
  language?: SupportedLanguage;
}

export const SupportCenterModal: React.FC<SupportCenterModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  isAdmin,
  orders,
  products = [],
  refundClaims = [],
  walletBalance,
  supportConfig,
  onConfigUpdated,
  onOpenOrders,
  onOpenRefundCenter,
  onOpenDeliveryGuarantee,
  onOpenWallet,
  onOpenLogin,
  onOpenSignup,
  onOpenHelpArticles,
  language = 'en'
}) => {
  // Support opens in English the first time; the chosen language is remembered.
  const [refundDetailId, setRefundDetailId] = useState<string | null>(null);
  const [supportLang, setSupportLang] = useState<string>(() => {
    try { return getSavedLanguage(); } catch { return 'en'; }
  });
  const [showLangMenu, setShowLangMenu] = useState(false);
  const [askText, setAskText] = useState('');
  const [chipLang, setChipLang] = useState<string>(() => {
    try { return getSavedLanguage().split('-')[0]; } catch { return 'en'; }
  });
  useEffect(() => {
    const onLang = (e: Event) => {
      const code = (e as CustomEvent<string>).detail || 'en';
      setSupportLang(code);
      setChipLang(code.split('-')[0]);
    };
    window.addEventListener(LANGUAGE_CHANGE_EVENT, onLang);
    return () => window.removeEventListener(LANGUAGE_CHANGE_EVENT, onLang);
  }, []);
  const baseLang = supportLang.split('-')[0];

  // Support-screen strings. Fully translated: English, Bengali, Arabic, Hindi, Urdu.
  // Other languages fall back to English UI text; AI replies follow the
  // language the customer writes in (detected per message on the server).
  const STR: Record<string, Record<string, string>> = {
    en: { guarantee: 'Order guarantee | Credit for delay · Return if item is damaged', heading: 'Hi, how can we help you?', askPlaceholder: 'Have any questions? Ask them here!', refundCard: 'Return & Refund', deliveryCard: 'Delivery', offersCard: 'Promotions', selectOrder: 'Select an order to get help with items, shipping, return or refund problems.', noOrders: 'No orders yet. When you order, your orders will appear here for quick help.', loginToSee: 'Log in to see your orders here', login: 'Log in', items: 'items', helpOrder: 'Get help', refund: 'Refund', delivered: 'Delivered', cancelled: 'Cancelled', pending: 'Pending', confirmed: 'Confirmed', support: 'Support', typing: 'Typing…', typeHere: 'Type your question or issue here...', fallbackNote: 'Showing English — write in your language and the AI will reply in your language.', loginRequiredTitle: 'Log in to use the AI assistant', loginRequiredText: 'Please log in, or sign up first to create your profile. After that you can chat with our AI assistant anytime.', signup: 'Sign up' },
    bn: { guarantee: 'অর্ডার গ্যারান্টি | দেরি হলে ক্রেডিট · পণ্য নষ্ট হলে রিটার্ন', heading: 'আসসালামু আলাইকুম, কিভাবে সাহায্য করতে পারি?', askPlaceholder: 'কোনো প্রশ্ন আছে? এখানে জিজ্ঞেস করুন!', refundCard: 'রিটার্ন ও রিফান্ড', deliveryCard: 'ডেলিভারি', offersCard: 'অফার ও প্রমোশন', selectOrder: 'পণ্য, ডেলিভারি, রিটার্ন বা রিফান্ডের সাহায্যের জন্য অর্ডার বেছে নিন।', noOrders: 'এখনো কোনো অর্ডার নেই। অর্ডার করলে দ্রুত সাহায্যের জন্য এখানে দেখা যাবে।', loginToSee: 'আপনার অর্ডার দেখতে লগইন করুন', login: 'লগইন করুন', items: 'টি পণ্য', helpOrder: 'সাহায্য নিন', refund: 'রিফান্ড', delivered: 'ডেলিভারি হয়েছে', cancelled: 'বাতিল', pending: 'অপেক্ষমাণ', confirmed: 'নিশ্চিত হয়েছে', support: 'সাপোর্ট', typing: 'লিখছে…', typeHere: 'আপনার সমস্যা বা প্রশ্ন এখানে লিখুন...', fallbackNote: '', loginRequiredTitle: 'AI সহকারী ব্যবহার করতে লগইন করুন', loginRequiredText: 'আগে লগইন করুন, অথবা সাইন আপ করে আপনার প্রোফাইল তৈরি করুন। তারপর যেকোনো সময় AI সহকারীর সাথে কথা বলতে পারবেন।', signup: 'সাইন আপ করুন' },
    ar: { guarantee: 'ضمان الطلب | رصيد عند التأخير · إرجاع إذا كان المنتج تالفًا', heading: 'مرحبًا، كيف يمكننا مساعدتك؟', askPlaceholder: 'هل لديك أي سؤال؟ اسأل هنا!', refundCard: 'الإرجاع والاسترداد', deliveryCard: 'التوصيل', offersCard: 'العروض', selectOrder: 'اختر طلبًا للحصول على مساعدة بشأن المنتجات أو الشحن أو الإرجاع أو الاسترداد.', noOrders: 'لا توجد طلبات بعد. عند الطلب ستظهر طلباتك هنا للمساعدة السريعة.', loginToSee: 'سجّل الدخول لرؤية طلباتك هنا', login: 'تسجيل الدخول', items: 'منتجات', helpOrder: 'مساعدة', refund: 'استرداد', delivered: 'تم التوصيل', cancelled: 'ملغي', pending: 'قيد الانتظار', confirmed: 'مؤكد', support: 'الدعم', typing: 'يكتب…', typeHere: 'اكتب سؤالك أو مشكلتك هنا...', fallbackNote: '', loginRequiredTitle: 'سجّل الدخول لاستخدام المساعد الذكي', loginRequiredText: 'يرجى تسجيل الدخول، أو إنشاء حساب أولًا لعمل ملفك الشخصي. بعد ذلك يمكنك التحدث مع المساعد الذكي في أي وقت.', signup: 'إنشاء حساب' },
    hi: { guarantee: 'ऑर्डर गारंटी | देरी पर क्रेडिट · सामान खराब हो तो रिटर्न', heading: 'नमस्ते, हम आपकी कैसे मदद कर सकते हैं?', askPlaceholder: 'कोई सवाल है? यहाँ पूछें!', refundCard: 'रिटर्न और रिफंड', deliveryCard: 'डिलीवरी', offersCard: 'ऑफ़र', selectOrder: 'सामान, डिलीवरी, रिटर्न या रिफंड की मदद के लिए ऑर्डर चुनें।', noOrders: 'अभी कोई ऑर्डर नहीं है। ऑर्डर करने पर आपके ऑर्डर यहाँ दिखेंगे।', loginToSee: 'अपने ऑर्डर देखने के लिए लॉगिन करें', login: 'लॉगिन करें', items: 'आइटम', helpOrder: 'मदद लें', refund: 'रिफंड', delivered: 'डिलीवर हो गया', cancelled: 'रद्द', pending: 'लंबित', confirmed: 'पुष्टि हो गई', support: 'सपोर्ट', typing: 'लिख रहा है…', typeHere: 'अपना सवाल या समस्या यहाँ लिखें...', fallbackNote: '', loginRequiredTitle: 'AI सहायक उपयोग करने के लिए लॉगिन करें', loginRequiredText: 'कृपया लॉगिन करें, या पहले साइन अप करके अपनी प्रोफ़ाइल बनाएँ। उसके बाद आप कभी भी AI सहायक से बात कर सकते हैं।', signup: 'साइन अप करें' },
    ur: { guarantee: 'آرڈر گارنٹی | تاخیر پر کریڈٹ · سامان خراب ہو تو واپسی', heading: 'السلام علیکم، ہم آپ کی کیسے مدد کر سکتے ہیں؟', askPlaceholder: 'کوئی سوال ہے؟ یہاں پوچھیں!', refundCard: 'واپسی اور رقم کی واپسی', deliveryCard: 'ڈیلیوری', offersCard: 'آفرز', selectOrder: 'سامان، ڈیلیوری، واپسی یا رقم کی واپسی کے لیے آرڈر منتخب کریں۔', noOrders: 'ابھی کوئی آرڈر نہیں ہے۔ آرڈر کرنے پر آپ کے آرڈر یہاں نظر آئیں گے۔', loginToSee: 'اپنے آرڈر دیکھنے کے لیے لاگ ان کریں', login: 'لاگ ان کریں', items: 'اشیاء', helpOrder: 'مدد لیں', refund: 'رقم واپسی', delivered: 'ڈیلیور ہو گیا', cancelled: 'منسوخ', pending: 'زیر التوا', confirmed: 'تصدیق ہو گئی', support: 'سپورٹ', typing: 'لکھ رہا ہے…', typeHere: 'اپنا سوال یا مسئلہ یہاں لکھیں...', fallbackNote: '', loginRequiredTitle: 'AI معاون استعمال کرنے کے لیے لاگ ان کریں', loginRequiredText: 'براہ کرم لاگ ان کریں، یا پہلے سائن اپ کرکے اپنی پروفائل بنائیں۔ اس کے بعد آپ کسی بھی وقت AI معاون سے بات کر سکتے ہیں۔', signup: 'سائن اپ کریں' }
  };
  const S = STR[baseLang] || STR.en;
  const activeLangObj = LANGUAGES.find((l) => l.code === supportLang) || LANGUAGES.find((l) => l.code === 'en')!;
  const isRtl = ['ar', 'ur', 'fa', 'he', 'ps'].includes(baseLang);
  const chooseSupportLang = (code: string) => {
    setSupportLang(code);
    setChipLang(code.split('-')[0]);
    setShowLangMenu(false);
    try { saveLanguage(code); } catch { /* ignore */ }
    setMessages((prev) => prev.filter((m) => m.id !== 'welcome-msg'));
  };
  // Detect the language of a typed message so chips follow the customer.
  const detectChipLang = (text: string): string => {
    if (/[\u0980-\u09FF]/.test(text)) return 'bn';
    if (/[\u0900-\u097F]/.test(text)) return 'hi';
    if (/[\u0600-\u06FF]/.test(text)) return /[ےھٹڈڑچپگ]/.test(text) ? 'ur' : 'ar';
    const low = ` ${text.toLowerCase()} `;
    if (/\b(kivabe|koto|dam|chai|hobe|ache|kobe|keno|taka|refund chai|order korsi|bolen|janaben|pathaben|lagbe)\b/.test(low)) return 'bn-latn';
    return 'en';
  };
  const isBn = baseLang === 'bn';
  const isAr = baseLang === 'ar';

  const [messages, setMessages] = useState<SupportChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Admin AI Agent & Store Config drawer state
  const [showAdminConfig, setShowAdminConfig] = useState(false);
  const [cfgEnabled, setCfgEnabled] = useState(supportConfig.enabled);
  const [cfgName, setCfgName] = useState(supportConfig.agentName);
  const [cfgGreetingBn, setCfgGreetingBn] = useState(supportConfig.greetingBn);
  const [cfgGreetingEn, setCfgGreetingEn] = useState(supportConfig.greetingEn);
  const [cfgInstructions, setCfgInstructions] = useState(supportConfig.customInstructions);
  const [cfgPhone, setCfgPhone] = useState(supportConfig.supportPhone);
  const [cfgWhatsapp, setCfgWhatsapp] = useState(supportConfig.supportWhatsapp);
  const [cfgBkash, setCfgBkash] = useState(supportConfig.bkashNumber || '');
  const [cfgNagad, setCfgNagad] = useState(supportConfig.nagadNumber || '');
  const [cfgPublicUrl, setCfgPublicUrl] = useState(supportConfig.publicSiteUrl || '');
  const [savingConfig, setSavingConfig] = useState(false);
  const [configSavedNotice, setConfigSavedNotice] = useState('');

  const chatEndRef = useRef<HTMLDivElement>(null);
  // Phone back closes AI setup first, returning to the chat.
  useSubLayerBack(isOpen && showAdminConfig, () => setShowAdminConfig(false));

  useEffect(() => {
    setCfgEnabled(supportConfig.enabled);
    setCfgName(supportConfig.agentName);
    setCfgGreetingBn(supportConfig.greetingBn);
    setCfgGreetingEn(supportConfig.greetingEn);
    setCfgInstructions(supportConfig.customInstructions);
    setCfgPhone(supportConfig.supportPhone);
    setCfgWhatsapp(supportConfig.supportWhatsapp);
    setCfgBkash(supportConfig.bkashNumber || '');
    setCfgNagad(supportConfig.nagadNumber || '');
    setCfgPublicUrl(supportConfig.publicSiteUrl || '');
  }, [supportConfig]);

  useEffect(() => {
    if (isOpen && currentUser && messages.length === 0) {
      setMessages([
        {
          id: 'welcome-msg',
          role: 'assistant',
          text: isBn
            ? supportConfig.greetingBn
            : isAr
            ? `مرحباً بك في ${supportConfig.agentName}! كيف يمكنني مساعدتك اليوم بخصوص الطلبات أو الاسترداد أو التوصيل؟`
            : baseLang === 'hi'
            ? `नमस्ते! ${supportConfig.agentName} में आपका स्वागत है। ऑर्डर, डिलीवरी या रिफंड के बारे में पूछें।`
            : baseLang === 'ur'
            ? `السلام علیکم! ${supportConfig.agentName} میں خوش آمدید۔ آرڈر، ڈیلیوری یا رقم کی واپسی کے بارے میں پوچھیں۔`
            : supportConfig.greetingEn,
          timestamp: new Date().toISOString()
        }
      ]);
    }
  }, [isOpen, currentUser, messages.length, isBn, isAr, supportConfig.greetingBn, supportConfig.greetingEn, supportConfig.agentName]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  if (!isOpen) return null;

  const phoneTail = (v?: string) => (v || '').replace(/\D/g, '').slice(-10);
  const claimFor = (o: Order) => refundClaims.find((c) => c.orderId === o.id);
  const myOrders = orders
    .filter((o) => {
      if (!currentUser) return false;
      if (isAdmin || currentUser.role === 'admin') return true;
      if (currentUser.role === 'agent') return o.sellerId === currentUser.id || (o.items || []).some((i) => i.sellerId === currentUser.id);
      return o.customerId === currentUser.id || (!!phoneTail(currentUser.identifier) && phoneTail(o.customerPhone) === phoneTail(currentUser.identifier));
    })
    .sort((a, b) => {
      const rank = (o: Order) => claimFor(o) || o.status === 'cancelled' ? 1 : o.status === 'delivered' ? 0 : 2;
      return rank(a) - rank(b) || String(b.createdAt).localeCompare(String(a.createdAt));
    })
    .slice(0, 12);

  const handleSend = async (customText?: string) => {
    const query = (customText ?? inputText).trim();
    if (!query || sending || !currentUser) return;

    setErrorMsg('');
    if (!customText) setInputText('');

    setChipLang(detectChipLang(query));
    const userMsg: SupportChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: query,
      timestamp: new Date().toISOString()
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setSending(true);

    const res = await sendSupportAiMessage({
      message: query,
      history: nextHistory.map((m) => ({ role: m.role, text: m.text })),
      language: supportLang,
      customerContext: {
        name: currentUser?.name || 'Customer',
        creditBalance: walletBalance,
        recentOrders: myOrders.map((o) => ({
          id: o.id,
          productTitle: o.productTitle,
          status: o.status,
          totalAmount: o.totalAmount
        }))
      }
    });

    setSending(false);

    if (!res.ok || !res.reply) {
      setErrorMsg(
        res.error ||
          (isBn
            ? 'AI সাপোর্ট সার্ভিসে সংযোগ পাওয়া যায়নি। নিচের দ্রুত অপশন বা হেল্পলাইনে যোগাযোগ করুন।'
            : 'Support AI could not respond right now. Use quick actions or helpline below.')
      );
      return;
    }

    setMessages((prev) => [
      ...prev,
      {
        id: `ai-${Date.now()}`,
        role: 'assistant',
        text: res.reply!,
        timestamp: new Date().toISOString()
      }
    ]);
  };

  const handleSaveAdminConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser?.identifier) return;
    setSavingConfig(true);
    setConfigSavedNotice('');
    const res = await updateSupportConfig(
      {
        enabled: cfgEnabled,
        agentName: cfgName.trim() || 'Market places AI Agent',
        greetingBn: cfgGreetingBn.trim(),
        greetingEn: cfgGreetingEn.trim(),
        customInstructions: cfgInstructions.trim(),
        supportPhone: cfgPhone.trim(),
        supportWhatsapp: cfgWhatsapp.trim(),
        bkashNumber: cfgBkash.trim(),
        nagadNumber: cfgNagad.trim(),
        publicSiteUrl: cfgPublicUrl.trim()
      },
      currentUser.identifier
    );
    setSavingConfig(false);
    if (res.ok && res.supportConfig) {
      onConfigUpdated?.(res.supportConfig);
      setConfigSavedNotice(
        isBn ? 'AI সাপোর্ট এজেন্ট সেটিংস সেভ হয়েছে!' : 'AI Support Agent configuration saved!'
      );
      setTimeout(() => {
        setConfigSavedNotice('');
        setShowAdminConfig(false);
      }, 1500);
    } else {
      setErrorMsg(res.error || 'Failed to update AI Support config');
    }
  };

  const QUICK: Record<string, string[]> = {
    en: ['I am looking for a product', 'How long is delivery?', 'Is Cash on Delivery available?', 'How do I pay with bKash?', 'How do I get a refund?', 'Where is my order?'],
    bn: ['পণ্য খুঁজছি', 'ডেলিভারি কতদিনে?', 'ক্যাশ অন ডেলিভারি আছে?', 'বিকাশে পেমেন্ট কিভাবে?', 'রিফান্ড কিভাবে পাবো?', 'আমার অর্ডার এখন কোথায় আছে?'],
    'bn-latn': ['product khujchi', 'delivery kotodine hobe?', 'cash on delivery ache?', 'bkash e payment kivabe?', 'refund kivabe pabo?', 'amar order kothay ache?'],
    ar: ['أبحث عن منتج', 'كم يستغرق التوصيل؟', 'هل الدفع عند الاستلام متاح؟', 'كيف أدفع؟', 'كيف أطلب استرداد الأموال؟', 'أين طلبي الآن؟'],
    hi: ['मुझे प्रोडक्ट चाहिए', 'डिलीवरी कितने दिन में होगी?', 'क्या कैश ऑन डिलीवरी है?', 'पेमेंट कैसे करूँ?', 'रिफंड कैसे मिलेगा?', 'मेरा ऑर्डर कहाँ है?'],
    ur: ['مجھے پروڈکٹ چاہیے', 'ڈیلیوری کتنے دن میں ہوگی؟', 'کیا کیش آن ڈیلیوری ہے؟', 'ادائیگی کیسے کروں؟', 'رقم واپسی کیسے ملے گی؟', 'میرا آرڈر کہاں ہے؟']
  };
  const quickPrompts = QUICK[chipLang] || QUICK.en;
  const cardQuestions: Record<string, { delivery: string; offers: string }> = {
    en: { delivery: 'How long is delivery?', offers: 'What offers and promotions are available?' },
    bn: { delivery: 'ডেলিভারি কতদিনে?', offers: 'কি কি অফার আছে?' },
    ar: { delivery: 'كم يستغرق التوصيل؟', offers: 'ما هي العروض المتاحة؟' },
    hi: { delivery: 'डिलीवरी कितने दिन में होगी?', offers: 'कौन से ऑफ़र उपलब्ध हैं?' },
    ur: { delivery: 'ڈیلیوری کتنے دن میں ہوگی؟', offers: 'کون سی آفرز دستیاب ہیں؟' }
  };
  const cq = cardQuestions[baseLang] || cardQuestions.en;
  const statusLabel = (st: string) =>
    st === 'delivered' ? S.delivered : st === 'cancelled' ? S.cancelled : st === 'confirmed' ? S.confirmed : S.pending;

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="mp-modal-root fixed inset-0 z-[100001] flex items-center justify-center p-0 sm:p-4 bg-white dark:bg-slate-900 sm:bg-slate-950/80 sm:backdrop-blur-xs">
      <div className="relative w-full h-[100dvh] sm:h-[90vh] sm:max-w-2xl sm:max-h-[760px] bg-white dark:bg-slate-900 rounded-none sm:rounded-3xl shadow-none sm:shadow-2xl border-0 sm:border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col animate-in fade-in duration-200">
        {/* Top Support Center Header */}
        <div className="bg-slate-900 text-white p-3 sm:p-4 flex flex-wrap items-center gap-x-2 gap-y-2 shrink-0 border-b border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer shrink-0"
              title={t('back', language)}
            >
              <ArrowLeft className="w-4 h-4 stroke-[2.5]" />
            </button>
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-[#fb7701] to-amber-500 flex items-center justify-center shadow-md shrink-0">
              <Bot className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h3 className="text-sm sm:text-base font-black flex flex-wrap items-baseline gap-x-1.5 leading-tight">
                  <BrandLockup size="sm" inverted />
                  <span>{S.support}</span>
                </h3>
                <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[9px] font-black uppercase shrink-0 whitespace-nowrap">
                  {supportConfig.enabled ? 'AI Live' : 'Offline'}
                </span>
              </div>
              <p className="text-[11px] text-slate-300 leading-snug">
                {supportConfig.agentName} · 24/7
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 ms-auto">
            {/* Language selector — all app languages, remembered */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowLangMenu(!showLangMenu)}
                className="shrink-0 whitespace-nowrap px-2.5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-[11px] font-black flex items-center gap-1.5 cursor-pointer"
                title="Language / ভাষা"
                aria-label="Choose language"
              >
                <Globe className="w-4 h-4" />
                <span data-no-translate className="whitespace-nowrap">{activeLangObj.nativeName}</span>
                <span className="text-[8px] opacity-70">▼</span>
              </button>
              {showLangMenu && (
                <div className="absolute right-0 top-full mt-2 w-60 bg-white dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl py-2 z-50 max-h-[60vh] overflow-y-auto">
                  {LANGUAGES.map((l) => (
                    <button
                      key={l.code}
                      type="button"
                      onClick={() => chooseSupportLang(l.code)}
                      className={`w-full text-left px-3.5 py-2.5 text-xs flex items-center justify-between hover:bg-orange-50 dark:hover:bg-slate-750 cursor-pointer ${supportLang === l.code ? 'text-[#fb7701] font-black bg-orange-50/70' : 'text-slate-700 dark:text-slate-200 font-medium'}`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <Globe className="w-3.5 h-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                        <span data-no-translate className="truncate">{l.nativeName}</span>
                        <span className="text-[10px] text-slate-400 truncate">{l.name}</span>
                      </span>
                      {supportLang === l.code && <CheckCircle2 className="w-3.5 h-3.5 text-[#fb7701] shrink-0" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {/* Strictly Visible ONLY for Admin so owner can customize AI Agent rules/persona */}
            {isAdmin && (
              <button
                type="button"
                onClick={() => setShowAdminConfig(!showAdminConfig)}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black flex items-center gap-1 cursor-pointer transition-colors ${
                  showAdminConfig
                    ? 'bg-emerald-500 text-white'
                    : 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 border border-emerald-500/40'
                }`}
                title="Configure AI Support Agent"
              >
                <Settings className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{isBn ? 'AI সেটআপ' : 'AI Setup'}</span>
              </button>
            )}
            {supportConfig.supportPhone && (
            <a
              href={`tel:${supportConfig.supportPhone}`}
              className="p-2 rounded-full bg-white/10 hover:bg-[#fb7701] text-white transition-colors"
              title={supportConfig.supportPhone}
            >
              <Phone className="w-4 h-4" />
            </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              title={t('close', language)}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Admin AI Support Agent Configurator (Strictly Admin Only) */}
        {isAdmin && showAdminConfig ? (
          <form onSubmit={handleSaveAdminConfig} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-emerald-50/40 dark:bg-slate-900">
            <div className="flex items-center justify-between pb-2 border-b border-emerald-200 dark:border-slate-800">
              <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-black text-sm">
                <ShieldCheck className="w-4 h-4" />
                <span>{isBn ? 'এজেন্ট AI কাস্টমাইজেশন (এডমিন)' : 'Configure Store AI Support Agent'}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowAdminConfig(false)}
                className="text-xs font-bold text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
              >
                {isBn ? 'চ্যাটে ফিরুন' : 'Back to Chat'}
              </button>
            </div>

            {configSavedNotice && (
              <div className="p-2.5 rounded-xl bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{configSavedNotice}</span>
              </div>
            )}

            <div className="flex items-center justify-between p-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <div>
                <div className="text-xs font-black text-slate-900 dark:text-white">
                  {isBn ? 'AI সাপোর্ট এজেন্ট চালু রাখুন' : 'Enable AI Support Agent'}
                </div>
                <div className="text-[10px] text-slate-500">
                  {isBn ? 'গ্রাহকদের প্রশ্নের তাৎক্ষণিক উত্তর দিবে' : 'Automatically assists customers 24/7'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCfgEnabled(!cfgEnabled)}
                className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer ${
                  cfgEnabled ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-600'
                }`}
              >
                <div
                  className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    cfgEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {isBn ? 'AI এজেন্টের নাম' : 'AI Agent Name'}
                </label>
                <input
                  type="text"
                  value={cfgName}
                  onChange={(e) => setCfgName(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {isBn ? 'হেল্পলাইন নম্বর' : 'Support Phone Number'}
                </label>
                <input
                  type="text"
                  value={cfgPhone}
                  onChange={(e) => setCfgPhone(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {isBn ? 'হোয়াটসঅ্যাপ নম্বর (অর্ডার মেমো)' : 'WhatsApp Order Number'}
                </label>
                <input
                  type="text"
                  value={cfgWhatsapp}
                  onChange={(e) => setCfgWhatsapp(e.target.value)}
                  placeholder="88017XXXXXXXX"
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {isBn ? 'বিকাশ নম্বর (bKash Payment)' : 'bKash Merchant / Personal'}
                </label>
                <input
                  type="text"
                  value={cfgBkash}
                  onChange={(e) => setCfgBkash(e.target.value)}
                  placeholder="017XXXXXXXX"
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {isBn ? 'নগদ নম্বর (Nagad Payment)' : 'Nagad Merchant / Personal'}
                </label>
                <input
                  type="text"
                  value={cfgNagad}
                  onChange={(e) => setCfgNagad(e.target.value)}
                  placeholder="017XXXXXXXX"
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {isBn
                    ? 'কাস্টম স্টোর ডোমেইন / লিংক (যেমন: marketplace.com)'
                    : 'Custom Store Domain / Clean URL (e.g. marketplace.com)'}
                </label>
                <input
                  type="text"
                  value={cfgPublicUrl}
                  onChange={(e) => setCfgPublicUrl(e.target.value)}
                  placeholder="marketplace.com"
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl outline-none"
                />
                <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                  {isBn
                    ? 'আপনার নিজস্ব ডোমেইন কিনে সার্ভারে যুক্ত করলে এখানে লিখুন — তাহলে সব শেয়ার লিংক ও QR কোড ওই এক নামে যাবে। ফাঁকা রাখলে বর্তমান লাইভ লিংক চলবে।'
                    : 'Enter your own connected domain here so all share links & QR codes use that single name. Leave blank to use the live server URL.'}
                </p>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                {isBn ? 'স্বাগতম বার্তা (বাংলা)' : 'Welcome Greeting (Bengali)'}
              </label>
              <input
                type="text"
                value={cfgGreetingBn}
                onChange={(e) => setCfgGreetingBn(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                {isBn ? 'স্বাগতম বার্তা (ইংরেজি)' : 'Welcome Greeting (English)'}
              </label>
              <input
                type="text"
                value={cfgGreetingEn}
                onChange={(e) => setCfgGreetingEn(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                {isBn
                  ? 'স্টোরের নিয়ম ও AI নির্দেশনা (রিফান্ড, ডেলিভারি ও নীতিমালা)'
                  : 'AI Store Knowledge & Policy Instructions'}
              </label>
              <textarea
                rows={4}
                value={cfgInstructions}
                onChange={(e) => setCfgInstructions(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={savingConfig}
              className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black rounded-xl shadow-md cursor-pointer"
            >
              {savingConfig
                ? isBn
                  ? 'সেভ হচ্ছে...'
                  : 'Saving...'
                : isBn
                ? 'AI এজেন্ট কনফিগারেশন সেভ করুন'
                : 'Save AI Agent Configuration'}
            </button>
          </form>
        ) : !currentUser ? (
          /* Guests must log in / sign up before using the AI assistant */
          <div className="flex-1 overflow-y-auto p-0 sm:p-4 bg-white sm:bg-[#f7f7f7] dark:bg-slate-900 sm:dark:bg-slate-950 flex flex-col">
            <div className="bg-white dark:bg-slate-900 rounded-none sm:rounded-3xl border-0 sm:border border-slate-200 dark:border-slate-800 overflow-hidden shadow-none sm:shadow-xs w-full flex-1">
              <div className="bg-[#0a8a3c] text-white px-4 py-2.5 text-[12px] sm:text-[13px] font-bold flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span className="leading-snug">{S.guarantee}</span>
                <ChevronRight className="w-4 h-4 shrink-0 ms-auto" />
              </div>
              <div className="p-6 space-y-4 text-center">
                <h2 className="text-xl sm:text-2xl font-black text-[#fb7701]">{S.heading}</h2>
                <div className="mx-auto w-16 h-16 rounded-full bg-orange-50 dark:bg-slate-800 flex items-center justify-center">
                  <Lock className="w-8 h-8 text-[#fb7701]" />
                </div>
                <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">{S.loginRequiredTitle}</h3>
                <p className="text-sm font-semibold text-slate-600 dark:text-slate-300 leading-relaxed">{S.loginRequiredText}</p>
                <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                  <button type="button" onClick={onOpenLogin} className="flex-1 px-5 py-3.5 rounded-full bg-[#fb7701] hover:bg-[#e65100] text-white text-sm font-black cursor-pointer active:scale-95">{S.login}</button>
                  <button type="button" onClick={onOpenSignup} className="flex-1 px-5 py-3.5 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-black cursor-pointer active:scale-95">{S.signup}</button>
                </div>
                {!STR[baseLang] && <p className="text-[11px] text-slate-500">{S.fallbackNote}</p>}
                {onOpenHelpArticles && (
                  <button type="button" onClick={onOpenHelpArticles} className="text-sm font-black text-[#fb7701] hover:underline cursor-pointer">
                    {baseLang === 'bn' ? 'সাহায্য আর্টিকেল পড়ুন' : 'Read help articles'}
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* Customer Interactive AI Chat Body */
          <>
            <div className="flex-1 overflow-y-auto p-0 sm:p-4 space-y-0 sm:space-y-3 bg-white sm:bg-[#f7f7f7] dark:bg-slate-900 sm:dark:bg-slate-950 flex flex-col">
              {/* Temu-style support home: guarantee bar, ask box, cards, orders */}
              <div className="bg-white dark:bg-slate-900 rounded-none sm:rounded-3xl border-0 sm:border border-slate-200 dark:border-slate-800 overflow-hidden shadow-none sm:shadow-xs w-full flex-1">
                <div className="bg-[#0a8a3c] text-white px-4 py-2.5 text-[12px] sm:text-[13px] font-bold flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span className="leading-snug">{S.guarantee}</span>
                  <ChevronRight className="w-4 h-4 shrink-0 ms-auto" />
                </div>
                <div className="p-4 space-y-4">
                  <h2 className="text-center text-xl sm:text-2xl font-black text-[#fb7701]">{S.heading}</h2>
                  {onOpenHelpArticles && (
                    <div className="text-center -mt-2">
                      <button type="button" onClick={onOpenHelpArticles} className="text-xs font-black text-[#fb7701] hover:underline cursor-pointer">
                        {baseLang === 'bn' ? 'সাহায্য আর্টিকেল পড়ুন' : 'Read help articles'}
                      </button>
                    </div>
                  )}
                  <form
                    onSubmit={(e) => { e.preventDefault(); const q = askText.trim(); if (q) { setAskText(''); void handleSend(q); } }}
                    className="flex items-center gap-2 rounded-full border-2 border-slate-900 dark:border-slate-200 bg-white dark:bg-slate-800 p-1.5 ps-4"
                  >
                    <input
                      type="text"
                      value={askText}
                      onChange={(e) => setAskText(e.target.value)}
                      placeholder={S.askPlaceholder}
                      className="flex-1 min-w-0 bg-transparent outline-none text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-500"
                    />
                    <button type="submit" disabled={sending || !askText.trim()} className="w-11 h-11 rounded-full bg-[#fb7701] hover:bg-[#e65100] disabled:opacity-50 text-white flex items-center justify-center shrink-0 cursor-pointer active:scale-95" aria-label="Ask">
                      <Search className="w-5 h-5" />
                    </button>
                  </form>
                  {!STR[baseLang] && <p className="text-center text-[11px] text-slate-500">{S.fallbackNote}</p>}
                  <div className="grid grid-cols-3 gap-2.5">
                    <button type="button" onClick={() => { if (onOpenRefundCenter) { onClose(); onOpenRefundCenter(); } }} className="rounded-2xl bg-orange-50 dark:bg-slate-800 py-4 px-1 flex flex-col items-center gap-2 cursor-pointer active:scale-95">
                      <RefreshCw className="w-7 h-7 text-[#fb7701]" />
                      <span className="text-[12px] sm:text-[13px] font-black text-[#fb7701] text-center leading-tight">{S.refundCard}</span>
                    </button>
                    <button type="button" onClick={() => void handleSend(cq.delivery)} className="rounded-2xl bg-emerald-50 dark:bg-slate-800 py-4 px-1 flex flex-col items-center gap-2 cursor-pointer active:scale-95">
                      <Truck className="w-7 h-7 text-[#0a8a3c]" />
                      <span className="text-[12px] sm:text-[13px] font-black text-[#0a8a3c] text-center leading-tight">{S.deliveryCard}</span>
                    </button>
                    <button type="button" onClick={() => void handleSend(cq.offers)} className="rounded-2xl bg-rose-50 dark:bg-slate-800 py-4 px-1 flex flex-col items-center gap-2 cursor-pointer active:scale-95">
                      <Tag className="w-7 h-7 text-rose-600" />
                      <span className="text-[12px] sm:text-[13px] font-black text-rose-600 text-center leading-tight">{S.offersCard}</span>
                    </button>
                  </div>
                  <div>
                    <p className="text-[13px] font-bold text-slate-800 dark:text-slate-100 mb-2">{S.selectOrder}</p>
                    {!currentUser ? (
                      <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-4 text-center space-y-2">
                        <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">{S.loginToSee}</p>
                        {onOpenLogin && (
                          <button type="button" onClick={onOpenLogin} className="px-5 py-2.5 rounded-full bg-[#fb7701] text-white text-xs font-black cursor-pointer active:scale-95">{S.login}</button>
                        )}
                      </div>
                    ) : myOrders.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-4 text-center">
                        <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">{S.noOrders}</p>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {myOrders.map((o, idx) => { const claim = claimFor(o); const section = claim || o.status === 'cancelled' ? 'refunded' : o.status === 'delivered' ? 'delivered' : 'other'; const prev = idx > 0 ? (claimFor(myOrders[idx - 1]) || myOrders[idx - 1].status === 'cancelled' ? 'refunded' : myOrders[idx - 1].status === 'delivered' ? 'delivered' : 'other') : ''; const prod = products.find((p) => p.id === o.productId || p.title === o.productTitle || p.titleEn === o.productTitle); return (
                          <React.Fragment key={o.id}>
                          {section !== prev && <p className="text-[12px] font-black pt-1">{section === 'delivered' ? (isBn ? '✓ ডেলিভার্ড' : '✓ Delivered') : section === 'refunded' ? (isBn ? '↩ রিফান্ডেড / রিটার্ন' : '↩ Refunded / Returns') : (isBn ? 'চলমান অর্ডার' : 'Ongoing orders')}</p>}
                          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                            <div className="flex items-center gap-2 px-3 py-2 bg-slate-50 dark:bg-slate-800">
                              <span className={`px-2.5 py-1 rounded-md text-[11px] font-black text-white ${o.status === 'delivered' ? 'bg-[#0a8a3c]' : o.status === 'cancelled' ? 'bg-slate-500' : 'bg-[#fb7701]'}`}>
                                {claim ? (claim.status === 'approved' || claim.status === 'resolved' ? (isBn ? '↩ রিফান্ড হয়েছে' : '↩ Refunded') : claim.status === 'rejected' ? (isBn ? 'রিফান্ড বাতিল' : 'Refund rejected') : (isBn ? 'রিফান্ড অপেক্ষমাণ' : 'Refund pending')) : <>{o.status === 'delivered' ? '✓ ' : ''}{statusLabel(o.status)}</>}
                              </span>
                              <span className="ms-auto text-[11px] font-bold text-slate-500 truncate">
                                {(o.items?.reduce((n, i) => n + (i.quantity || 1), 0) || o.quantity || 1)} {S.items} · {isBn ? 'মোট' : 'Total'} {formatMoney(o.totalAmount, supportLang)}{claim ? ` · ${isBn ? 'রিফান্ড' : 'Refund'} ${formatMoney(claim.refundAmount || claim.requestedAmount, supportLang)}` : ''} · {new Date(o.createdAt).toLocaleDateString()}
                              </span>
                            </div>
                            <div className="p-3 flex items-center gap-3">
                              <div className="w-12 h-12 rounded-xl bg-orange-50 dark:bg-slate-800 flex items-center justify-center shrink-0 overflow-hidden">
                                {prod?.image ? <img src={prod.image} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" /> : <Package className="w-5 h-5 text-[#fb7701]" />}
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{getLocalizedStoredProductTitle(o.productId, o.productTitle, supportLang as any)}</p>
                                <p className="text-[11px] text-slate-500">#{o.id}</p>
                              </div>
                              <button type="button" onClick={() => void handleSend(`Order #${o.id} (${getLocalizedStoredProductTitle(o.productId, o.productTitle, supportLang as any)}) — I need help with this order.`)} className="px-3 py-2 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[11px] font-black cursor-pointer shrink-0 active:scale-95">{S.helpOrder}</button>
                              {claim || o.status === 'cancelled' ? (
                                <button type="button" onClick={() => setRefundDetailId(refundDetailId === o.id ? null : o.id)} className="px-3 py-2 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-black cursor-pointer shrink-0 active:scale-95">{isBn ? 'রিফান্ড বিবরণ' : 'Refund details'}</button>
                              ) : onOpenRefundCenter && (
                                <button type="button" onClick={() => { onClose(); onOpenRefundCenter(o.id); }} className="px-3 py-2 rounded-full bg-orange-50 text-[#fb7701] text-[11px] font-black cursor-pointer shrink-0 active:scale-95">{isBn ? 'রিটার্ন/রিফান্ড' : 'Return/Refund'}</button>
                              )}
                            </div>
                            {refundDetailId === o.id && (
                              <div className="px-3 pb-3 text-[11px] space-y-1 bg-emerald-50 dark:bg-emerald-950/30">
                                {claim ? <>
                                  <p className="font-black">{isBn ? 'রিফান্ড বিবরণ' : 'Refund details'} · {claim.status}</p>
                                  <p>{isBn ? 'দাম' : 'Price'} {formatMoney(claim.productPrice || o.productPrice || o.totalAmount, supportLang)} · {isBn ? '৩০% বাদ' : '30% deducted'} −{formatMoney(claim.deductionAmount || 0, supportLang)} · <b>{isBn ? 'রিফান্ড' : 'Refund'} {formatMoney(claim.refundAmount || claim.requestedAmount, supportLang)}</b></p>
                                  <p className="text-slate-500">{claim.description}</p>
                                </> : <p>{isBn ? 'এই অর্ডারে রিফান্ড আবেদন নেই। সমস্যা থাকলে Return/Refund চাপুন — অনুমোদনে দামের ৭০% ফেরত।' : 'No refund claim yet. Approved refund = 70% of price.'}</p>}
                              </div>
                            )}
                          </div>
                          </React.Fragment>); })}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex items-end gap-2 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  {msg.role === 'assistant' && (
                    <div className="w-7 h-7 rounded-full bg-[#fb7701] text-white flex items-center justify-center shrink-0 shadow-xs">
                      <Sparkles className="w-3.5 h-3.5" />
                    </div>
                  )}
                  <div
                    className={`max-w-[82%] px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed whitespace-pre-wrap shadow-xs ${
                      msg.role === 'user'
                        ? 'bg-[#fb7701] text-white rounded-br-sm font-medium'
                        : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-bl-sm'
                    }`}
                  >
                    {msg.text}
                  </div>
                </div>
              ))}

              {sending && (
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-full bg-[#fb7701] text-white flex items-center justify-center shrink-0">
                    <Headphones className="w-3.5 h-3.5 animate-pulse" />
                  </div>
                  <div className="px-3.5 py-2 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-500">
                    {S.typing}
                  </div>
                </div>
              )}

              {errorMsg && (
                <div className="p-3 rounded-2xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs font-semibold flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div>{errorMsg}</div>
                    {supportConfig.supportPhone && (
                    <a
                      href={`tel:${supportConfig.supportPhone}`}
                      className="inline-flex items-center gap-1 text-[11px] font-black underline"
                    >
                      <Phone className="w-3 h-3" />
                      <span>
                        {isBn ? 'সরাসরি হেল্পলাইনে কল করুন:' : 'Call helpline:'} {supportConfig.supportPhone}
                      </span>
                    </a>
                    )}
                  </div>
                </div>
              )}

              <div ref={chatEndRef} />
            </div>

            {/* Quick Suggestion Chips */}
            <div className="px-3 py-2 bg-white dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto scrollbar-none shrink-0">
              {quickPrompts.map((promptText, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => void handleSend(promptText)}
                  disabled={sending}
                  className="px-3.5 py-2 rounded-full bg-orange-50 dark:bg-slate-800 hover:bg-orange-100 dark:hover:bg-slate-700 border border-orange-200/80 dark:border-slate-700 text-[11px] font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap cursor-pointer transition-colors"
                >
                  {promptText}
                </button>
              ))}
            </div>

            {/* Message Input Bar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSend();
              }}
              className="p-3 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 shrink-0"
            >
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder={S.typeHere}
                className="flex-1 px-4 py-2.5 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 rounded-full text-xs sm:text-sm outline-none focus:border-[#fb7701]"
              />
              <button
                type="submit"
                disabled={sending || !inputText.trim()}
                className="w-10 h-10 rounded-full bg-[#fb7701] hover:bg-[#e65100] disabled:opacity-50 text-white flex items-center justify-center shadow-md cursor-pointer shrink-0 active:scale-95 transition-all"
                title="Send"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
};
