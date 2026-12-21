import React, { useState, useEffect } from 'react';
import {
  ArrowLeft, ShieldCheck, Lock, UserCheck, ShoppingCart, Search, Globe,
  ChevronRight, ThumbsUp, ThumbsDown, AlertTriangle, MailWarning, MessageSquareWarning,
  Flag, Headphones, CheckCircle2
} from 'lucide-react';
import { User } from '../types';
import { getSavedLanguage, saveLanguage, LANGUAGE_CHANGE_EVENT } from '../utils/i18n';
import { useSubLayerBack } from '../utils/useBackNavigation';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  onOpenSupport: () => void;
  onOpenHelpArticles: () => void;
  onOpenAccountSecurity: () => void;
}

interface Article {
  id: string;
  titleEn: string; titleBn: string;
  sections: Array<{ hEn: string; hBn: string; en: string; bn: string }>;
}

const ARTICLES: Article[] = [
  {
    id: 'data-protection', titleEn: 'Data protection', titleBn: 'ডেটা সুরক্ষা',
    sections: [
      { hEn: 'What we collect', hBn: 'আমরা যা সংগ্রহ করি',
        en: 'Only what is needed to run the shop: your name, email/mobile, delivery address, orders and payment details (method, number paid to/from, Transaction ID). Order records are kept for service and legal purposes.',
        bn: 'দোকান চালাতে যতটুকু দরকার শুধু ততটুকু: আপনার নাম, ইমেইল/মোবাইল, ডেলিভারির ঠিকানা, অর্ডার আর পেমেন্টের তথ্য (মাধ্যম, কোন নম্বরে পাঠানো হয়েছে, Transaction ID)। সেবা ও আইনি প্রয়োজনে অর্ডারের record রাখা হয়।' },
      { hEn: 'We never sell your data', hBn: 'আপনার তথ্য কখনো বিক্রি করি না',
        en: 'Market places never sells customer data. Your orders and personal information are visible only to you and the shop admin. Agents see only orders for their own products, and your phone/address stays hidden from them unless the admin grants access.',
        bn: 'Market places কাস্টমারের তথ্য কখনো বিক্রি করে না। আপনার অর্ডার আর ব্যক্তিগত তথ্য শুধু আপনি আর দোকানের এডমিন দেখতে পান। এজেন্টরা শুধু নিজের পণ্যের অর্ডার দেখে, এডমিন access না দিলে আপনার ফোন/ঠিকানা তাদের কাছে লুকানো থাকে।' },
      { hEn: 'Your rights', hBn: 'আপনার অধিকার',
        en: 'In Settings → Privacy you can request access to, correction of, or deletion of your data, and delete your account. See our Privacy Policy and Terms for details.',
        bn: 'Settings → Privacy থেকে আপনার তথ্য দেখা, ঠিক করা বা মুছে ফেলার অনুরোধ করতে পারবেন, অ্যাকাউন্টও মুছতে পারবেন। বিস্তারিত Privacy Policy ও Terms-এ আছে।' }
    ]
  },
  {
    id: 'account-protection', titleEn: 'Account protection', titleBn: 'অ্যাকাউন্ট সুরক্ষা',
    sections: [
      { hEn: 'Password protection', hBn: 'পাসওয়ার্ড সুরক্ষা',
        en: 'Passwords are stored hashed (scrypt with salt), never as plain text. After 10 wrong login attempts in 15 minutes, login is temporarily blocked. Sessions use secure httpOnly cookies.',
        bn: 'পাসওয়ার্ড hash করে (scrypt + salt) রাখা হয়, কখনো সরাসরি লেখা থাকে না। ১৫ মিনিটে ১০ বার ভুল login চেষ্টা হলে login সাময়িকভাবে আটকে যায়। Session নিরাপদ httpOnly cookie-তে থাকে।' },
      { hEn: 'Two-factor authentication (2FA)', hBn: 'টু-ফ্যাক্টর অথেনটিকেশন (2FA)',
        en: 'Turn on 2FA in Settings → Account security. Then login needs your password plus a 6-digit code from an authenticator app (Google Authenticator, Microsoft Authenticator, etc.), so even if someone learns your password they cannot enter your account.',
        bn: 'Settings → Account security থেকে 2FA চালু করুন। তখন login-এ পাসওয়ার্ডের সাথে authenticator app-এর (Google Authenticator ইত্যাদি) 6-digit code লাগবে, তাই কেউ পাসওয়ার্ড জানলেও অ্যাকাউন্টে ঢুকতে পারবে না।' },
      { hEn: 'Sign-in activity', hBn: 'Sign-in activity',
        en: 'Settings → Account security shows your recent sign-ins (time, device, success or failed). If you see a sign-in you do not recognise, change your password immediately and turn on 2FA.',
        bn: 'Settings → Account security-তে আপনার সাম্প্রতিক sign-in দেখা যায় (সময়, ডিভাইস, সফল নাকি ব্যর্থ)। অচেনা sign-in দেখলে সাথে সাথে পাসওয়ার্ড বদলান আর 2FA চালু করুন।' }
    ]
  },
  {
    id: 'payment-protection', titleEn: 'Payment protection', titleBn: 'পেমেন্ট সুরক্ষা',
    sections: [
      { hEn: 'Safe ways to pay', hBn: 'নিরাপদ পেমেন্ট',
        en: 'Pay Cash on Delivery after checking your parcel, or bKash/Nagad only to the number shown at checkout for that product (the product owner\u2019s number; the admin/agent split is shown clearly). Keep your Transaction ID.',
        bn: 'পণ্য চেক করে ক্যাশ অন ডেলিভারিতে টাকা দিন, অথবা চেকআউটে ওই পণ্যের জন্য দেখানো নম্বরেই বিকাশ/নগদ পাঠান (পণ্যের মালিকের নম্বর; এডমিন/এজেন্টের ভাগ স্পষ্ট দেখানো থাকে)। Transaction ID রেখে দিন।' },
      { hEn: 'Never share PIN or OTP', hBn: 'PIN বা OTP কাউকে দেবেন না',
        en: 'Market places staff will NEVER ask for your bKash/Nagad PIN, OTP, password or card details — by call, SMS, email or message. Anyone asking is a scammer.',
        bn: 'Market places-এর কেউ কখনো আপনার বিকাশ/নগদ PIN, OTP, পাসওয়ার্ড বা কার্ডের তথ্য চাইবে না — কল, SMS, ইমেইল বা মেসেজে নয়। কেউ চাইলে সে প্রতারক।' },
      { hEn: 'Refund protection', hBn: 'রিফান্ড সুরক্ষা',
        en: 'If there is a problem, request a refund with your order number and the problem. Refund is the product price minus 30% (you receive 70%), credited to your wallet after admin approval.',
        bn: 'সমস্যা হলে অর্ডার নম্বর আর সমস্যা লিখে রিফান্ড চান। রিফান্ড পাবেন পণ্যের দামের ৩০% কম (৭০%), এডমিন অনুমোদনের পর ওয়ালেটে যোগ হবে।' }
    ]
  },
  {
    id: 'recognize-scams', titleEn: 'Recognize scams', titleBn: 'প্রতারণা চিনুন',
    sections: [
      { hEn: 'Common scams in Bangladesh', hBn: 'বাংলাদেশে সাধারণ প্রতারণা',
        en: 'Fake courier SMS asking an extra delivery charge or clicking a link; fake bKash/Nagad calls saying your account will be blocked unless you share the OTP; prize, gift or job offers asking for a fee first; fake Market places pages asking payment to a personal number outside the order flow.',
        bn: 'ভুয়া কুরিয়ার SMS-এ বাড়তি ডেলিভারি চার্জ বা link-এ ক্লিক করতে বলা; ভুয়া বিকাশ/নগদ কল — OTP না দিলে অ্যাকাউন্ট বন্ধ হয়ে যাবে বলা; পুরস্কার, উপহার বা চাকরির নামে আগে ফি চাওয়া; ভুয়া Market places page থেকে অর্ডারের বাইরে ব্যক্তিগত নম্বরে টাকা পাঠাতে বলা।' },
      { hEn: 'How to stay safe', hBn: 'কীভাবে নিরাপদ থাকবেন',
        en: 'Our only official address is market-placesbd.onrender.com. Never pay outside the checkout flow, never share PIN/OTP, and be careful with urgent messages ("act now", "account blocked today") — scammers create panic. When in doubt, open the shop yourself and ask support.',
        bn: 'আমাদের একমাত্র আসল ঠিকানা market-placesbd.onrender.com। চেকআউটের বাইরে কখনো টাকা পাঠাবেন না, PIN/OTP দেবেন না, আর তাড়াহুড়োর মেসেজে ("এখনই করুন", "আজই অ্যাকাউন্ট বন্ধ") সতর্ক থাকুন — প্রতারকরা আতঙ্ক তৈরি করে। সন্দেহ হলে নিজে দোকান খুলে সাপোর্টে জিজ্ঞেস করুন।' }
    ]
  },
  {
    id: 'scam-emails', titleEn: 'Recognize scam emails', titleBn: 'ভুয়া ইমেইল চিনুন',
    sections: [
      { hEn: 'We never ask for these by email', hBn: 'ইমেইলে আমরা কখনো চাই না',
        en: 'Your password, bKash/Nagad PIN or OTP, card number or security code, or extra fees for a free gift, customs clearance or delivery after you placed an order.',
        bn: 'আপনার পাসওয়ার্ড, বিকাশ/নগদ PIN বা OTP, কার্ড নম্বর বা security code, কিংবা অর্ডারের পর ফ্রি উপহার, কাস্টমস বা ডেলিভারির নামে বাড়তি ফি।' },
      { hEn: 'Warning signs', hBn: 'সতর্ক সংকেত',
        en: 'Sender address that is not our official address, spelling mistakes, urgent threats, attachments you did not expect, and links to look-alike websites. Do not open attachments or click links — go to market-placesbd.onrender.com directly.',
        bn: 'আমাদের আসল ঠিকানা নয় এমন sender, বানান ভুল, তাড়াহুড়োর হুমকি, অপ্রত্যাশিত attachment, আর দেখতে একই রকম ভুয়া website-এর link। Attachment খুলবেন না, link-এ ক্লিক করবেন না — সরাসরি market-placesbd.onrender.com-এ যান।' },
      { hEn: 'If you already clicked', hBn: 'যদি ক্লিক করে ফেলেন',
        en: 'Change your Market places password immediately in Settings, turn on 2FA, and report it to us from this Safety center.',
        bn: 'সাথে সাথে Settings থেকে Market places পাসওয়ার্ড বদলান, 2FA চালু করুন, আর এই Safety center থেকে আমাদের report করুন।' }
    ]
  },
  {
    id: 'scam-messages', titleEn: 'Recognize scam messages', titleBn: 'ভুয়া মেসেজ চিনুন',
    sections: [
      { hEn: 'Fake courier / delivery messages', hBn: 'ভুয়া কুরিয়ার/ডেলিভারি মেসেজ',
        en: 'Scammers send SMS or messages saying "parcel not delivered", "wrong address" or "pay a small charge to release your parcel" with a link. Real delivery updates are in Your orders inside the shop. We never ask extra payment by SMS link.',
        bn: 'প্রতারকরা SMS বা মেসেজ পাঠায় — "পার্সেল ডেলিভারি হয়নি", "ঠিকানা ভুল", "ছোট চার্জ দিলে পার্সেল ছাড়বে" — সাথে link থাকে। আসল ডেলিভারি আপডেট দোকানের "আপনার অর্ডার" অংশে থাকে। SMS link দিয়ে আমরা কখনো বাড়তি টাকা চাই না।' },
      { hEn: 'Fake prize and gift messages', hBn: 'ভুয়া পুরস্কার/উপহার মেসেজ',
        en: '"You won a prize/gift, pay the delivery fee first" is a scam. Market places does not ask a fee to claim any prize or gift.',
        bn: '"পুরস্কার/উপহার জিতেছেন, আগে ডেলিভারি ফি দিন" — এটা প্রতারণা। কোনো পুরস্কার বা উপহার পেতে Market places ফি চায় না।' },
      { hEn: 'What to do', hBn: 'কী করবেন',
        en: 'Do not click the link, do not reply with personal or payment information, block the sender, and report it here so we can warn others.',
        bn: 'Link-এ ক্লিক করবেন না, ব্যক্তিগত বা পেমেন্টের তথ্য দিয়ে reply দেবেন না, sender-কে block করুন, আর এখানে report করুন যাতে অন্যদের সতর্ক করতে পারি।' }
    ]
  },
  {
    id: 'account-more-secure', titleEn: 'How can I make my account more secure?', titleBn: 'অ্যাকাউন্ট আরো নিরাপদ করবো কীভাবে?',
    sections: [
      { hEn: 'Strong password', hBn: 'শক্ত পাসওয়ার্ড',
        en: 'Use at least 8 characters — longer is better — mixing letters, numbers and symbols. Do not reuse your Facebook, Gmail or bKash password here, and never share it with anyone.',
        bn: 'কমপক্ষে ৮ অক্ষরের পাসওয়ার্ড দিন — যত লম্বা তত ভালো — অক্ষর, সংখ্যা আর চিহ্ন মিশিয়ে। Facebook, Gmail বা বিকাশের পাসওয়ার্ড এখানে আবার ব্যবহার করবেন না, কাউকে বলবেনও না।' },
      { hEn: 'Turn on 2FA', hBn: '2FA চালু করুন',
        en: 'Two-factor authentication adds an authenticator-app code at login. Set it up in Settings → Account security, and keep the recovery codes somewhere safe offline.',
        bn: 'টু-ফ্যাক্টর অথেনটিকেশন login-এ authenticator app-এর code যোগ করে। Settings → Account security থেকে চালু করুন, recovery code গুলো নিরাপদ জায়গায় লিখে রাখুন।' },
      { hEn: 'Check sign-in activity', hBn: 'Sign-in activity দেখুন',
        en: 'Review recent sign-ins in Account security. Unknown device or failed attempts you did not make? Change your password right away.',
        bn: 'Account security-তে সাম্প্রতিক sign-in দেখুন। অচেনা ডিভাইস বা নিজে না করা ব্যর্থ চেষ্টা দেখলে সাথে সাথে পাসওয়ার্ড বদলান।' }
    ]
  },
  {
    id: 'protect-info', titleEn: 'How does Market places protect your personal information?', titleBn: 'Market places আপনার তথ্য কীভাবে রক্ষা করে?',
    sections: [
      { hEn: 'Privacy notice summary', hBn: 'গোপনীয়তার সারসংক্ষেপ',
        en: 'We collect only the information needed for your account, orders, delivery and payment. We use it to fulfil orders, provide support, prevent fraud and keep records required for service and legal purposes.',
        bn: 'আপনার অ্যাকাউন্ট, অর্ডার, ডেলিভারি আর পেমেন্টের জন্য যতটুকু দরকার শুধু ততটুকু তথ্য নিই। অর্ডার পৌঁছে দিতে, সাপোর্ট দিতে, প্রতারণা ঠেকাতে আর সেবা ও আইনি প্রয়োজনে record রাখতে তা ব্যবহার হয়।' },
      { hEn: 'Never sold, limited access', hBn: 'কখনো বিক্রি নয়, সীমিত access',
        en: 'We never sell customer data. Access is limited: you see your own orders; agents see only their products\u2019 orders with customer contact hidden unless permitted; the admin manages the shop. Passwords are hashed and login is rate-limited.',
        bn: 'কাস্টমারের তথ্য কখনো বিক্রি করি না। Access সীমিত: আপনি নিজের অর্ডার দেখেন; এজেন্টরা শুধু নিজের পণ্যের অর্ডার দেখে, অনুমতি ছাড়া কাস্টমারের যোগাযোগ লুকানো থাকে; এডমিন দোকান পরিচালনা করেন। পাসওয়ার্ড hash করা থাকে আর login-এ rate-limit আছে।' }
    ]
  },
  {
    id: 'how-we-protect', titleEn: 'How Market places protects you', titleBn: 'Market places আপনাকে কীভাবে রক্ষা করে',
    sections: [
      { hEn: 'Real measures in this shop', hBn: 'এই দোকানের আসল ব্যবস্থা',
        en: 'Hashed passwords (scrypt), login lockout after repeated wrong attempts, secure httpOnly session cookies, security headers, server-side price/refund calculation, customers can only see their own orders, agent access limited by admin-granted permissions, and optional authenticator-app 2FA.',
        bn: 'Hash করা পাসওয়ার্ড (scrypt), বারবার ভুল চেষ্টায় login আটকে যাওয়া, নিরাপদ httpOnly session cookie, security header, server-এ দাম/রিফান্ড হিসাব, কাস্টমার শুধু নিজের অর্ডার দেখতে পাওয়া, এডমিনের দেওয়া অনুমতি অনুযায়ী এজেন্ট access, আর ঐচ্ছিক authenticator-app 2FA।' },
      { hEn: 'Payments we actually use', hBn: 'আমরা যেসব পেমেন্ট ব্যবহার করি',
        en: 'Cash on Delivery, bKash and Nagad to the number shown at checkout. We do not take card payments in the shop, and we do not claim card or international security certifications we do not hold.',
        bn: 'ক্যাশ অন ডেলিভারি, আর চেকআউটে দেখানো নম্বরে বিকাশ ও নগদ। দোকানে কার্ড পেমেন্ট নেওয়া হয় না, আর যেসব কার্ড বা আন্তর্জাতিক security certification আমাদের নেই, সেগুলোর দাবিও করি না।' },
      { hEn: 'Our data promise', hBn: 'তথ্য নিয়ে আমাদের প্রতিশ্রুতি',
        en: 'We collect only necessary information, never sell customer data, and keep order records for service and legal purposes. You can request access, correction or deletion in Settings → Privacy.',
        bn: 'শুধু দরকারি তথ্যই সংগ্রহ করি, কাস্টমারের তথ্য কখনো বিক্রি করি না, সেবা ও আইনি প্রয়োজনে অর্ডারের record রাখি। Settings → Privacy থেকে তথ্য দেখা, ঠিক করা বা মুছে ফেলার অনুরোধ করতে পারবেন।' }
    ]
  }
];

const REPORT_TYPES = [
  { id: 'suspicious_message', en: 'Report a suspicious phone call, email or SMS/text message', bn: 'সন্দেহজনক কল, ইমেইল বা SMS report করুন' },
  { id: 'fake_site', en: 'Report a fake website or app similar to Market places', bn: 'Market places-এর মতো ভুয়া website/app report করুন' },
  { id: 'fake_promo', en: 'Report fake promotions, gift card fraud, fake job opportunities, etc', bn: 'ভুয়া অফার, গিফট প্রতারণা, ভুয়া চাকরি ইত্যাদি report করুন' }
];

export const SafetyCenterModal: React.FC<Props> = ({ isOpen, onClose, currentUser, onOpenSupport, onOpenHelpArticles, onOpenAccountSecurity }) => {
  const [lang, setLang] = useState<string>(() => {
    try { return getSavedLanguage().split('-')[0]; } catch { return 'en'; }
  });
  useEffect(() => {
    const onLang = (e: Event) => setLang(((e as CustomEvent<string>).detail || 'en').split('-')[0]);
    window.addEventListener(LANGUAGE_CHANGE_EVENT, onLang);
    return () => window.removeEventListener(LANGUAGE_CHANGE_EVENT, onLang);
  }, []);
  const bn = lang === 'bn';
  const [articleId, setArticleId] = useState<string | null>(null);
  const [reportType, setReportType] = useState<string | null>(null);
  const [details, setDetails] = useState('');
  const [contact, setContact] = useState('');
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState('');
  const [feedback, setFeedback] = useState<Record<string, 'yes' | 'no'>>({});
  const [ask, setAsk] = useState('');

  // Phone back: article/report -> safety home -> settings (one step each).
  useSubLayerBack(isOpen && (!!articleId || !!reportType), () => { setArticleId(null); setReportType(null); setNotice(''); });

  if (!isOpen) return null;
  const article = ARTICLES.find((a) => a.id === articleId) || null;
  const toggleLang = () => {
    const next = bn ? 'en' : 'bn';
    setLang(next);
    try { saveLanguage(next); } catch { /* ignore */ }
  };

  const submitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportType || details.trim().length < 5 || sending) return;
    setSending(true); setNotice('');
    try {
      const res = await fetch('/api/safety-reports', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
        body: JSON.stringify({ type: reportType, details: details.trim(), contact: contact.trim() || undefined })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed');
      setDetails(''); setContact('');
      setNotice(bn ? `ধন্যবাদ! আপনার report এডমিনের কাছে পৌঁছেছে। Report নম্বর: ${data.report?.id || ''}` : `Thank you! Your report has reached the admin. Report number: ${data.report?.id || ''}`);
    } catch (err: any) {
      setNotice(err?.message || (bn ? 'পাঠানো যায়নি, আবার চেষ্টা করুন।' : 'Could not send, please try again.'));
    } finally { setSending(false); }
  };

  const sendFeedback = async (id: string, helpful: boolean) => {
    setFeedback((f) => ({ ...f, [id]: helpful ? 'yes' : 'no' }));
    try {
      await fetch('/api/article-feedback', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ articleId: id, helpful })
      });
    } catch { /* acknowledgement already shown */ }
  };

  const cardBtn = 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl p-4 flex flex-col items-center gap-2 text-center cursor-pointer hover:border-emerald-500 active:scale-[0.98] transition-all min-h-[104px] justify-center';

  return (
    <div className="mp-modal-root fixed inset-0 z-[100003] bg-[#f4f4f4] dark:bg-slate-950 flex flex-col overflow-hidden text-slate-900 dark:text-slate-100">
      <div className="bg-emerald-600 text-white sticky top-0 z-10">
        <div className="max-w-3xl mx-auto px-4 h-14 flex items-center gap-2">
          <button type="button" aria-label="Back"
            onClick={() => { if (articleId || reportType) { setArticleId(null); setReportType(null); setNotice(''); } else onClose(); }}
            className="min-w-[44px] min-h-[44px] -ml-2 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer">
            <ArrowLeft className="w-6 h-6 stroke-[2.2] rtl:rotate-180" />
          </button>
          <h1 className="text-lg font-black flex items-center gap-2 truncate">
            <ShieldCheck className="w-6 h-6 shrink-0" />
            {article ? (bn ? article.titleBn : article.titleEn) : reportType ? (bn ? 'Report করুন' : 'Report') : (bn ? 'সেফটি সেন্টার' : 'Safety center')}
          </h1>
          <button type="button" onClick={toggleLang}
            className="ms-auto flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/15 text-[11px] font-black cursor-pointer shrink-0">
            <Globe className="w-4 h-4" />{bn ? 'English' : 'বাংলা'}
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto max-w-3xl w-full mx-auto pb-12">
        {!article && !reportType && (
          <>
            <form className="px-4 pt-4" onSubmit={(e) => { e.preventDefault(); onOpenSupport(); }}>
              <div className="flex items-center bg-white dark:bg-slate-900 border-2 border-slate-900 dark:border-slate-600 rounded-full overflow-hidden">
                <input value={ask} onChange={(e) => setAsk(e.target.value)}
                  placeholder={bn ? 'কোনো প্রশ্ন আছে? এখানে জিজ্ঞেস করুন!' : 'Have any questions? Ask them here!'}
                  className="flex-1 min-w-0 px-4 py-3 text-sm bg-transparent outline-none" />
                <button type="submit" aria-label="Ask" className="m-1 px-5 py-2.5 rounded-full bg-slate-900 dark:bg-emerald-600 text-white cursor-pointer">
                  <Search className="w-5 h-5" />
                </button>
              </div>
              {!currentUser && <p className="text-[11px] font-semibold text-slate-500 mt-1.5 px-1">{bn ? 'AI সহকারীকে জিজ্ঞেস করতে আগে লগইন বা সাইন আপ করুন।' : 'Please log in or sign up first to ask the AI assistant.'}</p>}
            </form>

            <section className="px-4 pt-5">
              <h2 className="text-base font-black mb-3">{bn ? 'Market places-এ আপনার তথ্য আমরা রক্ষা করি' : 'We protect your information on Market places'}</h2>
              <div className="grid grid-cols-3 gap-2.5">
                <button type="button" className={cardBtn} onClick={() => setArticleId('data-protection')}>
                  <Lock className="w-8 h-8 text-emerald-600" />
                  <span className="text-xs font-black">{bn ? 'ডেটা সুরক্ষা' : 'Data protection'} ›</span>
                </button>
                <button type="button" className={cardBtn} onClick={() => setArticleId('account-protection')}>
                  <UserCheck className="w-8 h-8 text-emerald-600" />
                  <span className="text-xs font-black">{bn ? 'অ্যাকাউন্ট সুরক্ষা' : 'Account protection'} ›</span>
                </button>
                <button type="button" className={cardBtn} onClick={() => setArticleId('payment-protection')}>
                  <ShoppingCart className="w-8 h-8 text-emerald-600" />
                  <span className="text-xs font-black">{bn ? 'পেমেন্ট সুরক্ষা' : 'Payment protection'} ›</span>
                </button>
              </div>
            </section>

            <section className="px-4 pt-6">
              <h2 className="text-base font-black mb-3">{bn ? 'প্রতারকদের থেকে নিরাপদ থাকুন' : 'Stay safe from scammers'}</h2>
              <div className="grid grid-cols-3 gap-2.5">
                <button type="button" className={cardBtn} onClick={() => setArticleId('recognize-scams')}>
                  <AlertTriangle className="w-8 h-8 text-emerald-600" />
                  <span className="text-xs font-black">{bn ? 'প্রতারণা চিনুন' : 'Recognize scams'} ›</span>
                </button>
                <button type="button" className={cardBtn} onClick={() => setArticleId('scam-emails')}>
                  <MailWarning className="w-8 h-8 text-emerald-600" />
                  <span className="text-xs font-black">{bn ? 'ভুয়া ইমেইল চিনুন' : 'Recognize scam emails'} ›</span>
                </button>
                <button type="button" className={cardBtn} onClick={() => setArticleId('scam-messages')}>
                  <MessageSquareWarning className="w-8 h-8 text-emerald-600" />
                  <span className="text-xs font-black">{bn ? 'ভুয়া মেসেজ চিনুন' : 'Recognize scam messages'} ›</span>
                </button>
              </div>
            </section>

            <section className="px-4 pt-6">
              <h2 className="text-base font-black mb-3">{bn ? 'সন্দেহজনক কিছু report করুন' : 'Report something suspicious'}</h2>
              <div className="space-y-2.5">
                {REPORT_TYPES.map((r) => (
                  <button key={r.id} type="button" onClick={() => { setReportType(r.id); setNotice(''); }}
                    className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl px-4 py-4 flex items-center gap-3 text-left cursor-pointer hover:border-emerald-500 active:scale-[0.99]">
                    <Flag className="w-5 h-5 text-emerald-600 shrink-0" />
                    <span className="flex-1 text-sm font-bold">{bn ? r.bn : r.en}</span>
                    <ChevronRight className="w-5 h-5 text-slate-400 rtl:rotate-180" />
                  </button>
                ))}
              </div>
            </section>

            <section className="px-4 pt-6">
              <h2 className="text-base font-black mb-2">{bn ? 'Market places আপনাকে কীভাবে রক্ষা করে' : 'How Market places protects you'}</h2>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl p-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {bn
                  ? 'আমরা শুধু দরকারি তথ্য সংগ্রহ করি, কাস্টমারের তথ্য কখনো বিক্রি করি না। পেমেন্ট ক্যাশ অন ডেলিভারি, বিকাশ ও নগদে হয়। '
                  : 'We collect only necessary information and never sell customer data. Payments are Cash on Delivery, bKash and Nagad. '}
                <button type="button" onClick={() => setArticleId('how-we-protect')} className="text-emerald-700 dark:text-emerald-400 font-black underline cursor-pointer">
                  {bn ? 'আরো জানুন ›' : 'Learn more ›'}
                </button>
              </div>
              <div className="mt-4 space-y-1">
                <h3 className="text-sm font-black">{bn ? 'সম্পর্কিত বিষয়' : 'Related categories'}</h3>
                {ARTICLES.filter((a) => ['account-more-secure', 'protect-info', 'how-we-protect'].includes(a.id)).map((a, i) => (
                  <button key={a.id} type="button" onClick={() => setArticleId(a.id)}
                    className="block text-left text-sm font-bold text-sky-700 dark:text-sky-400 underline py-1 cursor-pointer">
                    {i + 1}. {bn ? a.titleBn : a.titleEn}
                  </button>
                ))}
                <button type="button" onClick={onOpenHelpArticles} className="block text-left text-sm font-bold text-sky-700 dark:text-sky-400 underline py-1 cursor-pointer">
                  4. {bn ? 'সাহায্য আর্টিকেল' : 'Help articles'}
                </button>
              </div>
            </section>
          </>
        )}

        {article && (
          <article className="px-4 pt-5">
            <h2 className="text-xl font-black leading-snug">{bn ? article.titleBn : article.titleEn}</h2>
            {article.sections.map((sec) => (
              <div key={sec.hEn} className="pt-4">
                <h3 className="text-[15px] font-black">{bn ? sec.hBn : sec.hEn}</h3>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300 pt-1">{bn ? sec.bn : sec.en}</p>
              </div>
            ))}
            {(article.id === 'account-protection' || article.id === 'account-more-secure') && (
              <button type="button" onClick={onOpenAccountSecurity}
                className="mt-5 w-full py-3.5 rounded-full bg-emerald-600 text-white text-sm font-black cursor-pointer active:scale-[0.98]">
                {bn ? 'Account security-তে যান (2FA চালু করুন)' : 'Go to Account security (turn on 2FA)'}
              </button>
            )}
            {(article.id === 'data-protection' || article.id === 'protect-info') && (
              <div className="mt-5 flex gap-2 text-xs font-black">
                <a href="/privacy-policy" target="_blank" rel="noopener noreferrer" className="px-3 py-2 rounded-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-emerald-700 dark:text-emerald-400">Privacy Policy</a>
                <a href="/terms" target="_blank" rel="noopener noreferrer" className="px-3 py-2 rounded-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-emerald-700 dark:text-emerald-400">Terms</a>
              </div>
            )}
            <div className="mt-8 border-t border-slate-200 dark:border-slate-800 pt-5 text-center">
              {feedback[article.id] ? (
                <p className="text-sm font-black text-emerald-600 flex items-center justify-center gap-1.5">
                  <CheckCircle2 className="w-5 h-5" />{bn ? 'ধন্যবাদ আপনার মতামতের জন্য!' : 'Thanks for your feedback!'}
                </p>
              ) : (
                <>
                  <p className="text-sm font-bold text-slate-500">{bn ? 'এটা কি আপনার কাজে লেগেছে?' : 'Is this helpful for you?'}</p>
                  <div className="flex gap-3 mt-3 max-w-md mx-auto">
                    <button type="button" onClick={() => sendFeedback(article.id, true)}
                      className="flex-1 py-3 rounded-full border-2 border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 font-black text-sm flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98]">
                      <ThumbsUp className="w-4 h-4" />{bn ? 'হ্যাঁ' : 'Yes'}
                    </button>
                    <button type="button" onClick={() => sendFeedback(article.id, false)}
                      className="flex-1 py-3 rounded-full border-2 border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 font-black text-sm flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98]">
                      <ThumbsDown className="w-4 h-4" />{bn ? 'না' : 'No'}
                    </button>
                  </div>
                </>
              )}
            </div>
            <div className="mt-8">
              <h3 className="text-base font-black">{bn ? 'সম্পর্কিত বিষয়' : 'Related categories'}</h3>
              {ARTICLES.filter((a) => a.id !== article.id).map((a, i) => (
                <button key={a.id} type="button" onClick={() => setArticleId(a.id)}
                  className="block text-left text-sm font-bold text-sky-700 dark:text-sky-400 underline py-1.5 cursor-pointer">
                  {i + 1}. {bn ? a.titleBn : a.titleEn}
                </button>
              ))}
            </div>
            <div className="pt-8 text-center space-y-3">
              <p className="text-[15px] font-bold text-slate-600 dark:text-slate-300">{bn ? 'এখনো সমস্যার সমাধান হয়নি?' : "Still can't solve the problem?"}</p>
              <button type="button" onClick={onOpenSupport}
                className="w-full max-w-md mx-auto py-3.5 rounded-full border-2 border-slate-900 dark:border-white text-base font-black flex items-center justify-center gap-2 cursor-pointer bg-white dark:bg-slate-900 active:scale-[0.98]">
                <Headphones className="w-5 h-5" />{bn ? 'যোগাযোগ করুন' : 'Contact us'}
              </button>
            </div>
          </article>
        )}

        {reportType && (
          <form onSubmit={submitReport} className="px-4 pt-5 space-y-3">
            <h2 className="text-lg font-black">{bn ? REPORT_TYPES.find((r) => r.id === reportType)?.bn : REPORT_TYPES.find((r) => r.id === reportType)?.en}</h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {bn ? 'কি হয়েছে বিস্তারিত লিখুন — নম্বর, link বা মেসেজের লেখা থাকলে দিন। PIN/OTP কখনো লিখবেন না। Report সরাসরি এডমিনের কাছে যাবে।'
                  : 'Write what happened in detail — include the number, link or message text if you have it. Never write your PIN/OTP. The report goes directly to the admin.'}
            </p>
            <textarea value={details} onChange={(e) => setDetails(e.target.value)} rows={5} required
              placeholder={bn ? 'বিস্তারিত লিখুন…' : 'Write the details…'}
              className="w-full px-3.5 py-3 rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm outline-none focus:border-emerald-600" />
            <input value={contact} onChange={(e) => setContact(e.target.value)}
              placeholder={bn ? 'আপনার মোবাইল/ইমেইল (ঐচ্ছিক, যোগাযোগের জন্য)' : 'Your mobile/email (optional, for follow-up)'}
              className="w-full px-3.5 py-3 rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm outline-none focus:border-emerald-600" />
            <button type="submit" disabled={sending || details.trim().length < 5}
              className="w-full py-3.5 rounded-full bg-emerald-600 disabled:opacity-50 text-white text-sm font-black cursor-pointer active:scale-[0.98]">
              {sending ? '...' : bn ? 'Report পাঠান' : 'Send report'}
            </button>
            {notice && <p className="text-sm font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950 border border-emerald-200 dark:border-emerald-800 rounded-2xl px-4 py-3">{notice}</p>}
          </form>
        )}
      </div>
    </div>
  );
};
