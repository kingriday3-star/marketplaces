import React, { useEffect, useState } from 'react';
import { ArrowLeft, Copy, Check, Users, Gift, Ticket, Share2, Info } from 'lucide-react';
import { User } from '../types';
import { SupportedLanguage, resolveBaseLang } from '../utils/i18n';
import { referralFetch, PersonalCoupon, ReferralRecord, ReferralSettings } from '../utils/referral';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  onOpenLogin: () => void;
  language?: SupportedLanguage;
}

export const ReferralModal: React.FC<Props> = ({ isOpen, onClose, currentUser, onOpenLogin, language = 'en' }) => {
  const bn = resolveBaseLang(language) === 'bn';
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const [applyCode, setApplyCode] = useState('');
  const [applyMsg, setApplyMsg] = useState('');
  const [applying, setApplying] = useState(false);

  const load = async () => {
    if (!currentUser) return;
    setLoading(true); setError('');
    const r = await referralFetch('/api/referral/me');
    setLoading(false);
    if (r.ok) setData(r);
    else setError(bn ? 'তথ্য আনা যায়নি। আবার login করে চেষ্টা করুন।' : 'Could not load. Please log in again and retry.');
  };
  useEffect(() => { if (isOpen) load(); }, [isOpen, currentUser?.id]);

  if (!isOpen) return null;
  const settings: ReferralSettings | undefined = data?.settings;
  const code: string = data?.code || '';
  const inviteLink = code ? `${window.location.origin}/?ref=${code}` : '';
  const shareText = bn
    ? `Market places-এ আমার invite দিয়ে যোগ দাও, দুজনেই কুপন পাবো! আমার কোড: ${code}`
    : `Join Market places with my invite and we both get a coupon! My code: ${code}`;

  const copy = async (text: string, key: string) => {
    try { await navigator.clipboard.writeText(text); } catch { /* ignore */ }
    setCopied(key); setTimeout(() => setCopied(''), 2000);
  };
  const share = (url: string) => window.open(url, '_blank', 'noopener,noreferrer');

  const apply = async () => {
    if (!applyCode.trim()) return;
    setApplying(true); setApplyMsg('');
    const r = await referralFetch('/api/referral/apply', { method: 'POST', body: JSON.stringify({ code: applyCode.trim() }) });
    setApplying(false);
    if (r.ok) {
      setApplyMsg(bn ? `🎉 হয়ে গেছে! আপনার কুপন: ${r.coupon?.code}` : `🎉 Done! Your coupon: ${r.coupon?.code}`);
      setApplyCode(''); load();
    } else setApplyMsg(r.error || (bn ? 'হয়নি, আবার চেষ্টা করুন।' : 'Failed, please retry.'));
  };

  const rulesBn = settings ? [
    `আপনার invite লিংক বা কোড বন্ধুকে পাঠান (WhatsApp, Messenger, Facebook)।`,
    `নতুন বন্ধু আপনার লিংক দিয়ে signup করলে কোড নিজে নিজে বসে যাবে। দুজনেই ${settings.rewardAmount}৳ ছাড়ের কুপন পাবেন।`,
    `আগে থেকে অ্যাকাউন্ট থাকলে বন্ধু এই পেজে আপনার কোড বসিয়ে একবার যোগ দিতে পারবে, তখনো দুজনেই কুপন পাবেন।`,
    `কুপন কমপক্ষে ${settings.minOrder}৳ অর্ডারে চলবে, মেয়াদ ${settings.expiryDays} দিন, একবারই ব্যবহার করা যাবে। চেকআউটে কুপন কোড বসান।`,
    `নিজের কোড নিজে ব্যবহার করা যাবে না। একই বন্ধুর জন্য একবারই পুরস্কার। ভুয়া অ্যাকাউন্ট হলে admin রেফারেল বন্ধ করে দিতে পারবে।`,
    `এটা ফ্রি gift নয়, শুধু ছাড়ের কুপন। Admin চাইলে যেকোনো সময় অফার বন্ধ বা পুরস্কার বদলাতে পারবে।`,
    `পুরস্কারের খবর Messages → Promotions ও Credit balance-এ আসবে।`
  ] : [];
  const rulesEn = settings ? [
    `Send your invite link or code to a friend (WhatsApp, Messenger, Facebook).`,
    `When a new friend signs up with your link, the code fills in automatically. You both get a ${settings.rewardAmount}৳ off coupon.`,
    `Existing users can enter your code once on this page; then you both get a coupon.`,
    `Coupon works on orders of ${settings.minOrder}৳ or more, valid ${settings.expiryDays} days, one-time use. Enter it at checkout.`,
    `You cannot use your own code. One reward per friend. Admin may disable referral for fake accounts.`,
    `Coupons only — no free gifts. Admin may stop the offer or change the reward anytime.`,
    `Reward notices appear in Messages → Promotions and Credit balance.`
  ] : [];

  return (
    <div className="mp-modal-root fixed inset-0 z-50 bg-[#f4f4f4] dark:bg-slate-950 flex flex-col overflow-hidden text-slate-900 dark:text-slate-100">
      <div className="sticky top-0 z-30 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
        <div className="w-full max-w-4xl mx-auto px-3 sm:px-5 h-13 flex items-center gap-2">
          <button type="button" onClick={onClose} className="min-w-[44px] min-h-[44px] -ml-1 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer" aria-label="Back">
            <ArrowLeft className="w-6 h-6" />
          </button>
          <h1 className="text-base sm:text-lg font-black">{bn ? 'বন্ধু invite করুন' : 'Invite friends'}</h1>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto w-full max-w-4xl mx-auto pb-24 p-3 sm:p-4 space-y-3">
        {!currentUser ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 text-center space-y-3">
            <Users className="w-10 h-10 mx-auto text-[#fb7701]" />
            <p className="text-sm font-bold">{bn ? 'বন্ধু invite করতে আগে login বা signup করুন।' : 'Log in or sign up first to invite friends.'}</p>
            <button type="button" onClick={onOpenLogin} className="px-6 py-3 rounded-full bg-[#fb7701] text-white font-black cursor-pointer">{bn ? 'Login / Signup' : 'Log in / Sign up'}</button>
          </div>
        ) : loading && !data ? (
          <div className="text-center py-10 text-sm font-bold">{bn ? 'লোড হচ্ছে…' : 'Loading…'}</div>
        ) : error ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 text-center space-y-3">
            <p className="text-sm font-bold text-rose-600">{error}</p>
            <button type="button" onClick={load} className="px-5 py-2.5 rounded-full bg-[#fb7701] text-white font-black cursor-pointer">{bn ? 'আবার চেষ্টা' : 'Retry'}</button>
          </div>
        ) : data && (
          <>
            <div className="rounded-2xl bg-gradient-to-r from-[#fb7701] to-[#ff5000] text-white p-4 sm:p-5 shadow-lg space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-white/20 flex items-center justify-center shrink-0"><Gift className="w-6 h-6" /></div>
                <div>
                  <div className="font-black text-base sm:text-lg">{bn ? 'বন্ধু আনুন, দুজনেই কুপন পান' : 'Bring a friend, both get a coupon'}</div>
                  <div className="text-xs text-orange-50">
                    {settings?.enabled
                      ? (bn ? `দুজনেই ${settings.rewardAmount}৳ ছাড়ের কুপন (কমপক্ষে ${settings.minOrder}৳ অর্ডারে)` : `Both get ${settings.rewardAmount}৳ off (min ${settings.minOrder}৳ order)`)
                      : (bn ? 'অফার এখন বন্ধ আছে' : 'Offer is currently off')}
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="bg-white/15 rounded-xl py-2.5"><div className="text-xl font-black">{data.invitedCount}</div><div className="text-[11px]">{bn ? 'বন্ধু যোগ দিয়েছে' : 'Friends joined'}</div></div>
                <div className="bg-white/15 rounded-xl py-2.5"><div className="text-xl font-black">৳{data.rewardsEarned}</div><div className="text-[11px]">{bn ? 'মোট কুপন পুরস্কার' : 'Total coupon rewards'}</div></div>
              </div>
              <div className="bg-white text-slate-900 rounded-xl px-3 py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0"><div className="text-[10px] font-bold text-slate-500">{bn ? 'আপনার রেফারেল কোড' : 'Your referral code'}</div><div className="font-black text-lg tracking-wide">{code}</div></div>
                <button type="button" onClick={() => copy(code, 'code')} className="shrink-0 px-3 py-2 rounded-full bg-orange-50 text-[#fb7701] text-xs font-black flex items-center gap-1 cursor-pointer">
                  {copied === 'code' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}{copied === 'code' ? (bn ? 'কপি হয়েছে' : 'Copied') : (bn ? 'কপি' : 'Copy')}
                </button>
              </div>
              <div className="bg-white/15 rounded-xl px-3 py-2.5 flex items-center justify-between gap-2">
                <span className="text-xs font-bold break-all">{inviteLink}</span>
                <button type="button" onClick={() => copy(inviteLink, 'link')} className="shrink-0 px-3 py-2 rounded-full bg-white text-[#fb7701] text-xs font-black flex items-center gap-1 cursor-pointer">
                  {copied === 'link' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}{bn ? 'লিংক কপি' : 'Copy link'}
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button type="button" onClick={() => share(`https://wa.me/?text=${encodeURIComponent(shareText + ' ' + inviteLink)}`)} className="py-2.5 rounded-xl bg-[#25D366] text-white text-xs font-black cursor-pointer">WhatsApp</button>
                <button type="button" onClick={() => { const nav = navigator as any; if (nav.share) nav.share({ title: 'Market places', text: shareText, url: inviteLink }).catch(() => {}); else copy(inviteLink, 'link'); }} className="py-2.5 rounded-xl bg-[#0084FF] text-white text-xs font-black cursor-pointer">Messenger</button>
                <button type="button" onClick={() => share(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(inviteLink)}`)} className="py-2.5 rounded-xl bg-[#1877F2] text-white text-xs font-black cursor-pointer">Facebook</button>
              </div>
              {typeof navigator !== 'undefined' && (navigator as any).share && (
                <button type="button" onClick={() => (navigator as any).share({ title: 'Market places', text: shareText, url: inviteLink }).catch(() => {})} className="w-full py-2.5 rounded-xl bg-white text-[#fb7701] text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer">
                  <Share2 className="w-4 h-4" />{bn ? 'আরো জায়গায় share করুন' : 'Share elsewhere'}
                </button>
              )}
            </div>

            {!data.joined && settings?.enabled && (
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 space-y-2.5 border border-slate-200 dark:border-slate-800">
                <h2 className="text-sm font-black">{bn ? 'বন্ধুর কোড আছে? এখানে বসান' : "Have a friend's code? Enter it here"}</h2>
                <p className="text-xs text-slate-500">{bn ? 'আগে থেকে অ্যাকাউন্ট থাকলেও একবার কোড বসিয়ে অফারে যোগ দেওয়া যাবে।' : 'Existing users can join the offer once by entering a code.'}</p>
                <div className="flex gap-2">
                  <input value={applyCode} onChange={(e) => setApplyCode(e.target.value.toUpperCase())} placeholder={bn ? 'রেফারেল কোড লিখুন' : 'Enter referral code'} className="flex-1 min-w-0 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm font-bold uppercase" />
                  <button type="button" disabled={applying || !applyCode.trim()} onClick={apply} className="px-4 py-2.5 rounded-xl bg-[#fb7701] disabled:opacity-50 text-white text-sm font-black cursor-pointer">{applying ? '…' : (bn ? 'যোগ দিন' : 'Join')}</button>
                </div>
                {applyMsg && <p className="text-xs font-bold">{applyMsg}</p>}
              </div>
            )}
            {data.joined && (
              <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-2xl px-4 py-3 text-sm font-bold text-emerald-800 dark:text-emerald-200">
                {bn ? '✅ আপনি রেফারেল অফারে যোগ দিয়েছেন।' : '✅ You have joined the referral offer.'}
              </div>
            )}

            <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 space-y-2.5 border border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-black flex items-center gap-1.5"><Ticket className="w-4 h-4 text-[#fb7701]" />{bn ? 'আমার কুপন' : 'My coupons'}</h2>
              {(data.coupons as PersonalCoupon[]).length === 0 ? (
                <p className="text-xs text-slate-500">{bn ? 'এখনো কোনো personal কুপন নেই। বন্ধু যোগ দিলে এখানে আসবে।' : 'No personal coupons yet. They will appear here when a friend joins.'}</p>
              ) : (data.coupons as PersonalCoupon[]).map((c) => {
                const expired = new Date(c.expiresAt).getTime() < Date.now();
                return (
                  <button key={c.id} type="button" onClick={() => copy(c.code, c.id)} className="w-full text-left border border-dashed border-orange-300 dark:border-orange-800 bg-orange-50/60 dark:bg-slate-800 rounded-xl px-3 py-2.5 cursor-pointer">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-black">{c.code}</span>
                      <span className="text-[11px] font-black text-[#fb7701]">{copied === c.id ? (bn ? '✓ কপি হয়েছে' : '✓ Copied') : (bn ? 'ট্যাপ করে কপি' : 'Tap to copy')}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {bn ? `${c.amount}৳ ছাড় · কমপক্ষে ${c.minOrder}৳ অর্ডার · মেয়াদ ${new Date(c.expiresAt).toLocaleDateString('bn-BD')}` : `${c.amount}৳ off · min ${c.minOrder}৳ · expires ${new Date(c.expiresAt).toLocaleDateString()}`}
                      {c.usedAt ? (bn ? ' · ব্যবহার হয়ে গেছে' : ' · Used') : expired ? (bn ? ' · মেয়াদ শেষ' : ' · Expired') : (bn ? ' · চালু আছে' : ' · Active')}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 space-y-2.5 border border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-black flex items-center gap-1.5"><Users className="w-4 h-4 text-[#fb7701]" />{bn ? 'Invite history' : 'Invite history'}</h2>
              {(data.history as ReferralRecord[]).length === 0 ? (
                <p className="text-xs text-slate-500">{bn ? 'এখনো কেউ আপনার invite দিয়ে যোগ দেয়নি।' : 'No one has joined with your invite yet.'}</p>
              ) : (data.history as ReferralRecord[]).map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0">
                  <div className="min-w-0">
                    <div className="text-sm font-bold truncate">{r.inviterUserId === currentUser.id ? r.inviteeName : r.inviterName}</div>
                    <div className="text-[11px] text-slate-500">{new Date(r.createdAt).toLocaleString(bn ? 'bn-BD' : 'en-GB')} · {r.source === 'signup' ? (bn ? 'নতুন signup' : 'New signup') : (bn ? 'আগের user' : 'Existing user')}</div>
                  </div>
                  <span className="text-sm font-black text-emerald-600 shrink-0">+৳{r.rewardAmount}</span>
                </div>
              ))}
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 space-y-2 border border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-black flex items-center gap-1.5"><Info className="w-4 h-4 text-[#fb7701]" />{bn ? 'নিয়ম (Rules)' : 'Rules'}</h2>
              <ol className="list-decimal ms-5 space-y-1.5 text-[13px] leading-relaxed text-slate-700 dark:text-slate-300">
                {(bn ? rulesBn : rulesEn).map((r, i) => <li key={i}>{r}</li>)}
              </ol>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
