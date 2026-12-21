import React, { useState, useEffect } from 'react';
import { ArrowLeft, ChevronDown, ChevronRight, Globe, Headphones, Lock } from 'lucide-react';
import { User } from '../types';
import { getSavedLanguage, saveLanguage, LANGUAGE_CHANGE_EVENT } from '../utils/i18n';

interface HelpArticlesModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  onOpenLogin: () => void;
  onOpenSupport: () => void;
  onOpenRecords: () => void;
}

interface Topic { titleEn: string; titleBn: string; bodyEn: string; bodyBn: string }

const TOPICS: Topic[] = [
  {
    titleEn: 'Recommended topics', titleBn: 'প্রস্তাবিত বিষয়',
    bodyEn: 'Most customers ask about delivery time, Cash on Delivery, bKash/Nagad payment and refunds. Tap "Contact us" below to chat with our AI assistant after logging in, or read the topics here.',
    bodyBn: 'বেশিরভাগ কাস্টমার ডেলিভারির সময়, ক্যাশ অন ডেলিভারি, বিকাশ/নগদ পেমেন্ট আর রিফান্ড নিয়ে জানতে চান। লগইন করে নিচের "Contact us" বোতামে AI সহকারীর সাথে কথা বলুন, অথবা এখানকার বিষয়গুলো পড়ুন।'
  },
  {
    titleEn: 'Order issues', titleBn: 'অর্ডারের সমস্যা',
    bodyEn: 'Check your order status in Your orders. If an item is wrong or damaged, check it at delivery time and tell the delivery person, then contact support with your order number.',
    bodyBn: 'আপনার অর্ডারের অবস্থা "আপনার অর্ডার" অংশে দেখুন। পণ্য ভুল বা নষ্ট হলে ডেলিভারির সময় চেক করে ডেলিভারি ম্যানকে জানান, তারপর অর্ডার নম্বর দিয়ে সাপোর্টে যোগাযোগ করুন।'
  },
  {
    titleEn: 'Shipping & delivery', titleBn: 'ডেলিভারি',
    bodyEn: 'Delivery usually takes 2–5 working days nationwide. Delivery charge: inside Dhaka ৳60, Gazipur/Narayanganj ৳100, other districts ৳120; free on ৳1,500+ orders. Cash on Delivery is available — pay after checking your parcel.',
    bodyBn: 'সারা দেশে সাধারণত ২–৫ কর্মদিবস লাগে। ডেলিভারি চার্জ: ঢাকার ভিতরে ৳৬০, গাজীপুর/নারায়ণগঞ্জ ৳১০০, অন্য জেলা ৳১২০; ৳১,৫০০+ অর্ডারে ফ্রি। ক্যাশ অন ডেলিভারি আছে — পণ্য চেক করে টাকা দিন।'
  },
  {
    titleEn: 'Return & refund', titleBn: 'রিটার্ন ও রিফান্ড',
    bodyEn: 'To request a refund you must give your order number and describe the problem. The refund is the product price minus 30% (you receive 70%). Example: price 1000৳ → refund 700৳. After admin approval the money goes to your wallet balance.',
    bodyBn: 'রিফান্ড চাইতে অর্ডার নম্বর আর কি সমস্যা হয়েছে তা লিখতে হবে। রিফান্ড পাবেন পণ্যের দামের ৩০% কম, মানে ৭০%। যেমন দাম ১০০০৳ হলে রিফান্ড ৭০০৳। এডমিন অনুমোদন করলে টাকা ওয়ালেট ব্যালেন্সে যোগ হবে।'
  },
  {
    titleEn: 'Product & stock', titleBn: 'পণ্য ও স্টক',
    bodyEn: 'Product pages show price, quality, what is included and benefits. If a product you want is not in the shop, use "Request an item" below and we will try to bring it.',
    bodyBn: 'পণ্যের পেজে দাম, মান, কি কি আছে আর সুবিধা লেখা থাকে। চাওয়া পণ্য দোকানে না থাকলে নিচের "পণ্যের অনুরোধ" দিয়ে জানান, আমরা আনার চেষ্টা করবো।'
  },
  {
    titleEn: 'Managing my account', titleBn: 'আমার অ্যাকাউন্ট',
    bodyEn: 'Sign up once to create your profile, then log in with your Gmail/mobile and password. You can change your password in Settings. Never share your password, PIN or OTP with anyone.',
    bodyBn: 'একবার সাইন আপ করলেই প্রোফাইল তৈরি হবে, তারপর জিমেইল/মোবাইল আর পাসওয়ার্ড দিয়ে লগইন করুন। সেটিংস থেকে পাসওয়ার্ড বদলাতে পারবেন। পাসওয়ার্ড, PIN বা OTP কাউকে দেবেন না।'
  },
  {
    titleEn: 'Payment & promos', titleBn: 'পেমেন্ট ও অফার',
    bodyEn: 'Pay Cash on Delivery, or by bKash/Nagad to the number shown at checkout (the product owner\'s number). Keep your Transaction ID. Never share your bKash/Nagad PIN or OTP — shop staff will never ask for it.',
    bodyBn: 'ক্যাশ অন ডেলিভারিতে, অথবা চেকআউটে দেখানো নম্বরে বিকাশ/নগদে পেমেন্ট করুন (পণ্যের মালিকের নম্বর)। Transaction ID রেখে দিন। বিকাশ/নগদ PIN বা OTP কাউকে দেবেন না — দোকানের কেউ কখনো চাইবে না।'
  },
  {
    titleEn: 'Your security', titleBn: 'আপনার নিরাপত্তা',
    bodyEn: 'Your orders and personal information are only visible to you and the shop admin. Agents see only their own products\' orders, and customer phone/address is hidden unless the admin grants access.',
    bodyBn: 'আপনার অর্ডার আর ব্যক্তিগত তথ্য শুধু আপনি আর দোকানের এডমিন দেখতে পান। এজেন্টরা শুধু নিজের পণ্যের অর্ডার দেখে, আর এডমিন access না দিলে কাস্টমারের ফোন/ঠিকানা লুকানো থাকে।'
  },
  {
    titleEn: 'Policies & others', titleBn: 'নীতি ও অন্যান্য',
    bodyEn: 'Order records (address, times, payment details) are kept for service and legal purposes. See Privacy Policy and Terms in Settings for details.',
    bodyBn: 'সেবা ও আইনি প্রয়োজনে অর্ডারের record (ঠিকানা, সময়, পেমেন্টের তথ্য) রাখা হয়। বিস্তারিত সেটিংসের Privacy Policy ও Terms-এ দেখুন।'
  }
];

export const HelpArticlesModal: React.FC<HelpArticlesModalProps> = ({
  isOpen, onClose, currentUser, onOpenLogin, onOpenSupport, onOpenRecords
}) => {
  const [lang, setLang] = useState<string>(() => {
    try { return getSavedLanguage().split('-')[0]; } catch { return 'en'; }
  });
  useEffect(() => {
    const onLang = (e: Event) => setLang(((e as CustomEvent<string>).detail || 'en').split('-')[0]);
    window.addEventListener(LANGUAGE_CHANGE_EVENT, onLang);
    return () => window.removeEventListener(LANGUAGE_CHANGE_EVENT, onLang);
  }, []);
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  const [showRequest, setShowRequest] = useState(false);
  const [productName, setProductName] = useState('');
  const [details, setDetails] = useState('');
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState('');
  const bn = lang === 'bn';

  if (!isOpen) return null;

  const submitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) { onOpenLogin(); return; }
    if (!productName.trim() || sending) return;
    setSending(true); setNotice('');
    try {
      const res = await fetch('/api/item-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productName: productName.trim(), details: details.trim() })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed');
      setProductName(''); setDetails('');
      setNotice(bn ? 'ধন্যবাদ! আপনার অনুরোধ এডমিনের কাছে পৌঁছেছে।' : 'Thank you! Your request has reached the admin.');
    } catch (err: any) {
      setNotice(err?.message || (bn ? 'পাঠানো যায়নি, আবার চেষ্টা করুন।' : 'Could not send, please try again.'));
    } finally { setSending(false); }
  };

  return (
    <div className="mp-modal-root fixed inset-0 z-[100002] bg-[#f7f7f7] dark:bg-slate-950 flex flex-col overflow-hidden text-slate-900 dark:text-slate-100">
      <div className="sticky top-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-3xl mx-auto px-4 h-14 flex items-center gap-2">
          <button type="button" onClick={onClose} className="min-w-[44px] min-h-[44px] -ml-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer" aria-label="Back">
            <ArrowLeft className="w-6 h-6 stroke-[2.2]" />
          </button>
          <h1 className="text-lg font-black">{bn ? 'সাহায্য আর্টিকেল' : 'Help articles'}</h1>
          <button type="button" onClick={() => { const next = bn ? 'en' : 'bn'; setLang(next); try { saveLanguage(next); } catch { /* ignore */ } }}
            className="ms-auto flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-black cursor-pointer">
            <Globe className="w-4 h-4" />{bn ? 'English' : 'বাংলা'}
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto max-w-3xl w-full mx-auto pb-10">
        <div className="mt-2.5 bg-white dark:bg-slate-900 border-y border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          {TOPICS.map((topic, i) => (
            <div key={topic.titleEn}>
              <button type="button" onClick={() => setOpenIdx(openIdx === i ? null : i)}
                className="w-full px-4 py-4 flex items-center justify-between text-left cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                <span className="text-[15px] font-bold">{bn ? topic.titleBn : topic.titleEn}</span>
                <ChevronDown className={`w-5 h-5 text-slate-400 transition-transform ${openIdx === i ? 'rotate-180' : ''}`} />
              </button>
              {openIdx === i && (
                <p className="px-4 pb-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{bn ? topic.bodyBn : topic.bodyEn}</p>
              )}
            </div>
          ))}
        </div>

        <div className="mt-2.5 bg-white dark:bg-slate-900 border-y border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          <button type="button" onClick={() => (currentUser ? onOpenRecords() : onOpenLogin())}
            className="w-full px-4 py-4 flex items-center justify-between text-left cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
            <span className="flex items-center gap-2 text-[15px] font-bold">
              {!currentUser && <Lock className="w-4 h-4 text-slate-400" />}
              {bn ? 'কাস্টমার সাপোর্ট রেকর্ড' : 'Customer support records'}
            </span>
            <ChevronRight className="w-5 h-5 text-slate-400" />
          </button>
          <button type="button" onClick={() => (currentUser ? setShowRequest(!showRequest) : onOpenLogin())}
            className="w-full px-4 py-4 flex items-center justify-between text-left cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
            <span className="flex items-center gap-2 text-[15px] font-bold">
              {!currentUser && <Lock className="w-4 h-4 text-slate-400" />}
              {bn ? 'পণ্যের অনুরোধ করুন' : 'Request an item'}
            </span>
            <ChevronRight className="w-5 h-5 text-slate-400" />
          </button>
          {showRequest && currentUser && (
            <form onSubmit={submitRequest} className="px-4 py-4 space-y-2.5">
              <input type="text" value={productName} onChange={(e) => setProductName(e.target.value)} required
                placeholder={bn ? 'কোন পণ্যটি চান? নাম লিখুন' : 'Which product do you want? Write its name'}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm outline-none focus:border-[#fb7701]" />
              <textarea value={details} onChange={(e) => setDetails(e.target.value)} rows={3}
                placeholder={bn ? 'বিস্তারিত (রঙ, সাইজ, বাজেট...)' : 'Details (colour, size, budget...)'}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm outline-none focus:border-[#fb7701]" />
              <button type="submit" disabled={sending || !productName.trim()}
                className="w-full py-3 rounded-full bg-[#fb7701] hover:bg-[#e65100] disabled:opacity-50 text-white text-sm font-black cursor-pointer active:scale-[0.98]">
                {sending ? '...' : bn ? 'অনুরোধ পাঠান' : 'Send request'}
              </button>
              {notice && <p className="text-xs font-bold text-emerald-600">{notice}</p>}
            </form>
          )}
        </div>

        <div className="px-4 pt-8 text-center space-y-3">
          <p className="text-[15px] font-bold text-slate-600 dark:text-slate-300">
            {bn ? 'এখনো সমস্যার সমাধান হয়নি?' : "Still can't solve the problem?"}
          </p>
          <button type="button" onClick={onOpenSupport}
            className="w-full max-w-md mx-auto py-3.5 rounded-full border-2 border-slate-900 dark:border-white text-base font-black flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] bg-white dark:bg-slate-900">
            <Headphones className="w-5 h-5" />
            {bn ? 'যোগাযোগ করুন' : 'Contact us'}
          </button>
          {!currentUser && (
            <p className="text-[11px] font-semibold text-slate-500">
              {bn ? 'AI সহকারীর সাথে কথা বলতে আগে লগইন বা সাইন আপ করুন।' : 'Please log in or sign up first to chat with the AI assistant.'}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
