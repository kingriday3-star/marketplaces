import React, { useEffect, useState } from 'react';
import { referralFetch } from '../utils/referral';
import { PUBLIC_COUPONS } from '../utils/checkout';
import { getDeviceIdentity } from '../utils/device';

const GiftGame=React.lazy(()=>import('./GiftGame').then(m=>({default:m.GiftGame})));
const META: Record<string,{icon:string;bn:string;en:string;descBn:string;descEn:string;color:string}> = {
  buy_free:{icon:'🎁',bn:'কিনলেই ফ্রি পণ্য',en:'Buy & get a free product',descBn:'নির্দিষ্ট টাকার কেনাকাটা হলেই ফ্রি পণ্য বেছে নিন',descEn:'Reach the spend target and pick a free product',color:'from-rose-500 to-orange-500'},
  spin:{icon:'🎡',bn:'স্পিন করে কুপন জিতুন',en:'Spin & win a coupon',descBn:'সত্যিকারের পুরস্কার — যা উঠবে তাই কুপন',descEn:'Real prizes — you get the coupon you land on',color:'from-violet-600 to-fuchsia-500'},
  pick_gifts:{icon:'📦',bn:'গিফট প্যাক',en:'Gift pack',descBn:'৬টা পর্যন্ত ফ্রি পণ্য বেছে রাখুন, পাওয়ার পূর্ণ হলেই প্যাক হবে',descEn:'Pick up to 6 gifts; pack when power is full',color:'from-emerald-600 to-teal-500'},
  energy:{icon:'⚡',bn:'পাওয়ার ধাপ',en:'Power steps',descBn:'কেনাকাটায় পাওয়ার বাড়বে, ধাপ পূর্ণ হলেই কুপন',descEn:'Shopping builds power; full step earns a coupon',color:'from-amber-500 to-yellow-400'},
  discount_card:{icon:'💳',bn:'ডিসকাউন্ট কার্ড',en:'Discount card',descBn:'কেনাকাটার ধাপ পূর্ণ হলে বড় ছাড়ের কার্ড',descEn:'Reach the step for a bigger discount card',color:'from-sky-600 to-cyan-500'},
  deal_day:{icon:'🔥',bn:'আজকের ডিল কুপন',en:'Deal of the day coupon',descBn:'আজকের কেনাকাটায় বাড়তি কুপন',descEn:'Extra coupon on your shopping',color:'from-red-500 to-orange-400'},
  coupon_pack:{icon:'🎟️',bn:'কুপন প্যাক',en:'Coupon pack',descBn:'প্রথম ধাপ পূর্ণ হলেই কুপন প্যাক',descEn:'Coupon pack when the first step completes',color:'from-indigo-600 to-blue-500'},
  credit_progress:{icon:'👛',bn:'ক্রেডিট ধাপ',en:'Credit steps',descBn:'যত কিনবেন, ক্রেডিটের দিকে তত এগিয়ে যাবেন',descEn:'Every purchase moves you toward credit',color:'from-green-600 to-lime-500'},
  invite_milestones:{icon:'👥',bn:'বন্ধু invite ধাপ',en:'Invite milestones',descBn:'বন্ধু যত যোগ দিবে, ধাপে ধাপে পুরস্কার',descEn:'More friends, more milestone rewards',color:'from-pink-600 to-rose-400'},
};

export const PromotionsHub: React.FC<{isBn:boolean;currentUser?:any;onOpenReferral?:()=>void;onRequireLogin?:()=>void}> = ({isBn,currentUser,onOpenReferral,onRequireLogin})=>{
  const [data,setData]=useState<any>(()=>{try{const c=sessionStorage.getItem('mp_offers_cache');return c?JSON.parse(c):null}catch{return null}}); const [msg,setMsg]=useState(''); const [showRules,setShowRules]=useState(true); const [spinDeg,setSpinDeg]=useState(0); const [spinOpen,setSpinOpen]=useState(false); const [spinning,setSpinning]=useState(false); const [spinResult,setSpinResult]=useState<any>(null); const [busy,setBusy]=useState(''); const [phone,setPhone]=useState(()=>{try{return localStorage.getItem('mp_offer_phone')||''}catch{return ''}});
  const load=()=>{ const req=currentUser?referralFetch('/api/promotions/me'):referralFetch('/api/promotions/guest-state',{method:'POST',body:JSON.stringify({...getDeviceIdentity(),phone})}); req.then(r=>{if(r.ok){setData(r);try{sessionStorage.setItem('mp_offers_cache',JSON.stringify({settings:r.settings,referralSettings:r.referralSettings,giftProducts:r.giftProducts,progress:r.progress,claims:r.claims,giftPicks:r.giftPicks,referralCode:r.referralCode}))}catch{}}}).catch(()=>{}); };
  useEffect(load,[currentUser?.id]);
  if(!data) return <div className="rounded-2xl bg-white dark:bg-slate-900 border p-4 text-sm">{isBn?'অফার লোড হচ্ছে…':'Loading offers…'}</div>;
  const pr=data.progress||{spend:0,referrals:0,energy:0,tokens:0};
  const offers=(data.settings?.offers||[]).filter((o:any)=>o.enabled&&o.type!=='gift_game');
  const claimed=new Set((data.claims||[]).filter((c:any)=>c.status!=='rejected').map((c:any)=>c.offerType));
  const guest=!currentUser; const link=data.referralCode?`${window.location.origin}/?ref=${data.referralCode}`:'';
  const copy=(t:string)=>{navigator.clipboard?.writeText(t).catch(()=>{});setMsg(isBn?'✓ কপি হয়েছে':'✓ Copied');};
  const claim=async(type:string)=>{
    const cfg=offers.find((o:any)=>o.type===type); const pp=cfg?progressOf(cfg):null;
    if(cfg&&pp&&pp.cur<pp.target&&!(guest&&cfg.guestFreeClaim)){setMsg(isBn?`আর ${pp.target-pp.cur}${type==='invite_milestones'?' জন বন্ধু':type==='pick_gifts'?' পাওয়ার':'৳ কেনাকাটা'} হলেই এই পুরস্কার পাবেন। কোনো তাড়া নেই।`:`${pp.target-pp.cur} more to go for this reward. No rush.`); return;}
    setBusy(type);
    const r=await referralFetch('/api/promotions/claim',{method:'POST',body:JSON.stringify({offerType:type,phone,...getDeviceIdentity()})}).catch(()=>null);
    setBusy('');
    setMsg(r?.ok?(r.claim?.couponCode?(isBn?`🎉 কুপন পেয়েছেন: ${r.claim.couponCode}`:`🎉 Coupon: ${r.claim.couponCode}`):(isBn?'🎁 আবেদন পাঠানো হয়েছে, এডমিন অনুমোদন করলেই জানাবো।':'🎁 Claim sent for admin approval.')):(r?.error||(isBn?'এখনো হয়নি, আর একটু হলেই পাবেন।':'Not yet — almost there.')));
    load(); return r;
  };
  const spinCfg=offers.find((o:any)=>o.type==='spin'); const spinPrizes:number[]=(spinCfg?.prizes&&spinCfg.prizes.length?spinCfg.prizes:[20,50,50,100]);
  const doSpin=async()=>{
    if(spinning||busy==='spin') return;
    setSpinning(true); setSpinResult(null);
    const r=await claim('spin');
    if(!r?.ok){ setSpinning(false); return; }
    const amount=r.claim?.rewardAmount;
    let idx=spinPrizes.indexOf(amount); if(idx<0) idx=0;
    const seg=360/spinPrizes.length;
    const target=360*6 + (360-(idx*seg+seg/2));
    setSpinDeg(d=>{ const base=Math.ceil(d/360)*360; return base+target; });
    setTimeout(()=>{ setSpinning(false); setSpinResult(r.claim); },4200);
  };
  const togglePick=async(id:string)=>{
    const cur:string[]=data.giftPicks||[]; const next=cur.includes(id)?cur.filter(x=>x!==id):[...cur,id].slice(0,6);
    setData({...data,giftPicks:next});
    await referralFetch('/api/promotions/gift-picks',{method:'POST',body:JSON.stringify({productIds:next,...getDeviceIdentity()})}).catch(()=>{});
  };
  const progressOf=(o:any)=>{
    if(o.type==='invite_milestones') return {cur:pr.referrals,target:o.threshold,label:isBn?`${pr.referrals}/${o.threshold} জন বন্ধু`:`${pr.referrals}/${o.threshold} friends`};
    if(o.type==='pick_gifts') return {cur:pr.energy,target:o.threshold,label:isBn?`পাওয়ার ${pr.energy}/${o.threshold}`:`Power ${pr.energy}/${o.threshold}`};
    return {cur:pr.spend,target:o.threshold,label:isBn?`${pr.spend}৳ / ${o.threshold}৳`:`${pr.spend}৳ / ${o.threshold}৳`};
  };
  return <div className="space-y-3" data-no-translate>
    <div className="rounded-3xl bg-gradient-to-r from-[#7c2d12] via-[#fb7701] to-[#f59e0b] text-white p-4 shadow-lg overflow-hidden relative">
      <div className="font-black text-lg">⚡ {isBn?'আপনার পাওয়ার':'Your power'} {pr.energy} · 🪙 {isBn?'টোকেন':'Tokens'} {pr.tokens}</div>
      <div className="mt-2 h-3 rounded-full bg-white/25 overflow-hidden"><div className="h-full bg-gradient-to-r from-yellow-200 to-white transition-all duration-700" style={{width:`${Math.min(100,pr.energy%100|| (pr.energy?100:0))}%`}}/></div>
      <div className="text-xs mt-2 text-orange-50">{isBn?`আর ${100-(pr.energy%100||0)} পাওয়ার হলেই পরের ধাপ! বন্ধু invite আর ডেলিভারি হওয়া অর্ডারে পাওয়ার বাড়বে।`:`${100-(pr.energy%100||0)} more power to the next step!`}</div>
      <div className="mt-3 bg-white/15 rounded-2xl p-3">
        <div className="text-xs font-bold">{guest?(isBn?'👥 বন্ধু invite করুন — দুজনেই কুপন পাবেন':'👥 Invite friends — both get a coupon'):(isBn?'আপনার invite কোড':'Your invite code')}{!guest&&<span className="font-black text-base">: {data.referralCode}</span>}</div>
        <div className="text-[11px] break-all opacity-90">{guest?(isBn?`লগইন করলেই আপনার নিজের invite কোড ও লিংক পাবেন। বন্ধু যোগ দিলে দুজনেই ${data.referralSettings?.rewardAmount||50}৳ কুপন (${data.referralSettings?.minOrder||500}৳+ অর্ডারে)।`:`Log in to get your own invite code & link. When a friend joins, you both get a ${data.referralSettings?.rewardAmount||50}৳ coupon (${data.referralSettings?.minOrder||500}৳+ orders).`):link}</div>
        <div className="flex gap-2 mt-2 flex-wrap">
          {guest?<button onClick={()=>onRequireLogin?.()} className="px-4 py-2 bg-white text-orange-700 rounded-full text-xs font-black cursor-pointer">{isBn?'🔐 লগইন করে শুরু করুন':'🔐 Log in to start'}</button>:<>
          <button onClick={()=>copy(data.referralCode)} className="px-3 py-1.5 bg-white text-orange-700 rounded-full text-xs font-black cursor-pointer">{isBn?'কোড কপি':'Copy code'}</button>
          <button onClick={()=>copy(link)} className="px-3 py-1.5 bg-white text-orange-700 rounded-full text-xs font-black cursor-pointer">{isBn?'লিংক কপি':'Copy link'}</button>
          <a href={`https://wa.me/?text=${encodeURIComponent(link)}`} target="_blank" rel="noreferrer" className="px-3 py-1.5 bg-emerald-600 text-white rounded-full text-xs font-black">WhatsApp</a>
          <button onClick={()=>onOpenReferral?.()} className="px-3 py-1.5 bg-black/25 text-white rounded-full text-xs font-black cursor-pointer">{isBn?'বন্ধু invite':'Invite friends'}</button></>}
        </div>
      </div>
    </div>
    <React.Suspense fallback={null}><GiftGame isBn={isBn} currentUser={currentUser} phone={phone} onInvite={()=>guest?onRequireLogin?.():onOpenReferral?.()}/></React.Suspense>
    <div className="rounded-2xl bg-white dark:bg-slate-900 border px-4 py-3 text-xs leading-relaxed">
      <div className="font-black text-sm mb-1">{isBn?'কীভাবে পাবেন — মাত্র ৩ ধাপ':'How it works — just 3 steps'}</div>
      <div>{isBn?'১) অফার দেখুন · ২) শর্ত পূর্ণ করুন · ৩) লগইন ছাড়াই একবার চাপ দিলেই পুরস্কার (এক ফোনে একবার)। কোনো লুকানো শর্ত নেই, তাড়াহুড়ার টাইমার নেই।':'1) View offers · 2) Meet the condition · 3) Claim with one tap, no login (once per phone). No hidden conditions, no countdown pressure.'}</div>
    </div>
    {guest&&<div className="rounded-2xl bg-white dark:bg-slate-900 border px-4 py-3 flex gap-2 items-center"><input value={phone} onChange={e=>{setPhone(e.target.value);try{localStorage.setItem('mp_offer_phone',e.target.value)}catch{}}} placeholder={isBn?'অর্ডারের মোবাইল নম্বর (কেনাকাটা গুনতে)':'Order mobile number (to count shopping)'} className="flex-1 border rounded-full px-3 py-2 text-sm min-w-0"/><button onClick={load} className="px-4 py-2 bg-[#fb7701] text-white rounded-full text-xs font-black cursor-pointer shrink-0">{isBn?'চেক করুন':'Check'}</button></div>}
    {msg&&<div className="rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 px-4 py-3 text-sm font-bold flex items-center gap-2"><span className="flex-1">{msg}</span>{guest&&<button onClick={()=>onRequireLogin?.()} className="px-3 py-1.5 bg-emerald-600 text-white rounded-full text-xs font-black cursor-pointer shrink-0">{isBn?'লগইন':'Log in'}</button>}<button onClick={()=>setMsg('')} aria-label="Close" className="text-lg leading-none cursor-pointer shrink-0">✕</button></div>}
    <div className="grid grid-cols-3 gap-2">
      {PUBLIC_COUPONS.map(c=><button key={c.code} onClick={()=>copy(c.code)} className="bg-white dark:bg-slate-900 border-2 border-dashed border-orange-300 rounded-2xl px-2 py-2 text-left cursor-pointer"><div className="font-black text-xs">{c.code}</div><div className="text-[10px] text-slate-500">{isBn?c.titleBn:c.titleEn}</div></button>)}
    </div>
    {false&&<div className="rounded-3xl bg-white dark:bg-slate-900 border p-3">
      <div className="font-black text-sm">🎁 {isBn?'ফ্রি পণ্য বেছে রাখুন (৬টা পর্যন্ত)':'Pick your free products (up to 6)'}</div>
      <div className="grid grid-cols-3 gap-2 mt-2">{data.giftProducts.map((g:any)=>{const picked=(data.giftPicks||[]).includes(g.id);return <button key={g.id} onClick={()=>togglePick(g.id)} className={`rounded-2xl border-2 overflow-hidden text-left cursor-pointer ${picked?'border-emerald-500 ring-2 ring-emerald-200':'border-slate-200'}`}>
        <img loading="lazy" decoding="async" src={g.image} alt="" className="w-full h-20 object-cover"/><div className="p-2"><div className="text-[11px] font-bold line-clamp-2">{isBn?g.title:(g.titleEn||g.title)}</div><div className="text-[11px] font-black text-emerald-600">{isBn?'ফ্রি':'FREE'} · {g.giftPrice}৳ {picked?'✓':''}</div></div></button>})}</div>
    </div>}
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {offers.map((o:any)=>{const m=META[o.type]; if(!m)return null; const p=progressOf(o); const pct=Math.min(100,Math.round(p.cur/Math.max(1,p.target)*100)); const done=p.cur>=p.target; const isClaimed=claimed.has(o.type);
        return <div key={o.type} className="rounded-3xl bg-white dark:bg-slate-900 border shadow-sm overflow-hidden">
          <div className={`bg-gradient-to-r ${m.color} text-white p-3 flex items-center gap-3`}>
            {o.type==='spin'?<div className="w-14 h-14 rounded-full shrink-0 border-4 border-white/70 transition-transform duration-[1400ms]" style={{transform:`rotate(${spinDeg}deg)`,background:'conic-gradient(#fbbf24 0 25%,#fff 0 50%,#fb7185 0 75%,#fff 0)'}}/>:<div className="text-3xl">{m.icon}</div>}
            <div><div className="font-black text-sm">{isBn?m.bn:m.en}</div><div className="text-[11px] opacity-90">{isBn?m.descBn:m.descEn}</div></div>
          </div>
          <div className="p-3 space-y-2">
            <div className="flex justify-between text-[11px] font-bold"><span>{p.label}</span><span>{done?(isBn?'হয়ে গেছে! 🎉':'Done! 🎉'):(isBn?'আর একটু হলেই পাবেন':'Almost there')}</span></div>
            <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden"><div className="h-full bg-gradient-to-r from-orange-500 to-amber-400 transition-all duration-700" style={{width:`${pct}%`}}/></div>
            <div className="text-[11px] text-slate-500 leading-relaxed">
              {o.type==='spin'?(isBn?`পুরস্কার: ${(o.prizes||[20,50,100]).join('/')}৳ কুপনের যেকোনো একটি`:`Prize: one of ${(o.prizes||[20,50,100]).join('/')}৳ coupons`):o.rewardAmount?`${isBn?'পুরস্কার':'Reward'}: ${o.rewardAmount}৳ ${isBn?'কুপন':'coupon'}`:o.rewardValue?`${isBn?'সর্বোচ্চ':'Up to'} ${o.rewardValue}৳ ${isBn?'ফ্রি পণ্য (এডমিন অনুমোদনের পর)':'free product (after admin approval)'}`:''}
              {o.rewardAmount||o.type==='spin'?` · ${isBn?`কুপন চলবে ${o.minOrder||500}৳+ অর্ডারে, মেয়াদ ${o.expiryDays||30} দিন`:`Coupon on ${o.minOrder||500}৳+ orders, valid ${o.expiryDays||30} days`}`:''}
              {' · '}{isBn?'এক ফোনে একবারই নেওয়া যাবে, লগইন লাগবে না':'Once per phone, no login needed'}
            </div>
            <button disabled={isClaimed||busy===o.type} onClick={()=>o.type==='spin'?setSpinOpen(true):claim(o.type)} className={`w-full py-2.5 rounded-full text-sm font-black cursor-pointer ${isClaimed?'bg-slate-200 text-slate-500':done?'bg-[#fb7701] text-white':'bg-orange-50 text-orange-700 border border-orange-200'}`}>
              {isClaimed?(isBn?'✓ নেওয়া হয়েছে':'✓ Claimed'):o.type==='spin'?(isBn?'🎡 স্পিন করুন':'🎡 Spin now'):done?(isBn?'🎁 পুরস্কার নিন':'🎁 Claim reward'):(isBn?'কত বাকি দেখুন':'See what is left')}
            </button>
          </div>
        </div>})}
    </div>
    <div className="rounded-3xl bg-gradient-to-r from-emerald-600 to-teal-500 text-white p-4 flex items-center gap-3">
      <div className="text-3xl">👥</div><div className="flex-1"><div className="font-black text-sm">{isBn?'বন্ধু invite — দুজনেই কুপন':'Invite friends — both get a coupon'}</div><div className="text-[11px] opacity-90">{isBn?`নতুন বন্ধু আপনার লিংকে যোগ দিলে দুজনেই ${data.referralSettings?.rewardAmount||50}৳ কুপন পাবেন।`:`When a new friend joins with your link, you both get a ${data.referralSettings?.rewardAmount||50}৳ coupon.`}</div></div>
      <button onClick={()=>guest?onRequireLogin?.():onOpenReferral?.()} className="px-3 py-2 bg-white text-emerald-700 rounded-full text-xs font-black cursor-pointer shrink-0">{guest?(isBn?'লগইন':'Log in'):(isBn?'invite করুন':'Invite')}</button>
    </div>
    <div className="rounded-3xl bg-white dark:bg-slate-900 border p-4">
      <button onClick={()=>setShowRules(!showRules)} className="font-black text-sm cursor-pointer">📜 {isBn?'নিয়ম (Rules) ও ইতিহাস':'Rules & history'} {showRules?'▲':'▼'}</button>
      {showRules&&<div className="text-xs leading-relaxed mt-2 space-y-1 text-slate-600 dark:text-slate-300">
        <p>{isBn?'• পুরস্কার শুধু শর্ত সত্যি পূর্ণ হলেই পাওয়া যাবে — ডেলিভারি হওয়া বা পেমেন্ট নিশ্চিত অর্ডার, অথবা বন্ধুর সাইন আপ।':'• Rewards only when conditions are truly met — delivered/paid orders or friend signups.'}</p>
        <p>{isBn?'• ফ্রি পণ্য এডমিনের দেওয়া তালিকা থেকেই বেছে নিতে হবে, দামের সীমা অফারে লেখা আছে। এডমিন অনুমোদনের পর পরের অর্ডারের সাথে পাঠানো হবে।':'• Free products come from the admin list within the value limit, sent after admin approval.'}</p>
        <p>{isBn?'• প্রতিটা অফার একবারই নেওয়া যাবে, কুপনের মেয়াদ ও সর্বনিম্ন অর্ডার কুপনে লেখা থাকবে। এডমিন যেকোনো অফার বন্ধ করতে পারবেন।':'• Each offer once; coupon expiry/minimum shown on coupon. Admin may stop offers.'}</p>
        {(data.claims||[]).map((c:any)=><p key={c.id}>• {c.id} · {c.offerType} · {c.status}{c.couponCode?` · ${c.couponCode}`:''}{(c.giftTitles||[]).length?` · ${c.giftTitles.join(', ')}`:''}</p>)}
      </div>}
    </div>
    {spinOpen&&<div className="fixed inset-0 z-[120] bg-black/70 flex items-center justify-center p-4" onClick={()=>{if(!spinning)setSpinOpen(false)}}>
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 w-full max-w-sm text-center shadow-2xl" onClick={e=>e.stopPropagation()}>
        <div className="font-black text-lg">🎡 {isBn?'স্পিন করে কুপন জিতুন':'Spin & win a coupon'}</div>
        <div className="text-xs text-slate-500 mt-1">{isBn?'লগইন ছাড়াই নেওয়া যাবে, এক ফোনে একবার':'No login needed, once per phone'}</div>
        <div className="relative w-64 h-64 mx-auto my-4">
          <div className="absolute left-1/2 -translate-x-1/2 -top-1 z-10 text-2xl">▼</div>
          <div className="w-64 h-64 rounded-full border-8 border-amber-400 shadow-xl relative overflow-hidden" style={{transform:`rotate(${spinDeg}deg)`,transition:spinning?'transform 4.2s cubic-bezier(.12,.8,.08,1)':'none',background:`conic-gradient(${spinPrizes.map((_,i)=>`${['#fbbf24','#fff7ed','#fb7185','#a78bfa','#34d399','#60a5fa'][i%6]} ${i*360/spinPrizes.length}deg ${(i+1)*360/spinPrizes.length}deg`).join(',')})`}}>
            {spinPrizes.map((amt,i)=>{const a=(i+0.5)*360/spinPrizes.length;return <div key={i} className="absolute left-1/2 top-1/2 font-black text-sm text-slate-800" style={{transform:`translate(-50%,-50%) rotate(${a}deg) translateY(-88px) rotate(${-a}deg)`}}>{amt}৳</div>})}
          </div>
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-16 h-16 rounded-full bg-[#fb7701] text-white flex items-center justify-center font-black shadow-lg border-4 border-white">{spinning?'…':'GO'}</div>
        </div>
        {spinResult?<div className="space-y-2"><div className="font-black text-emerald-600">🎉 {isBn?`আপনি ${spinResult.rewardAmount}৳ কুপন জিতেছেন!`:`You won a ${spinResult.rewardAmount}৳ coupon!`}</div>
          <button onClick={()=>copy(spinResult.couponCode)} className="w-full py-3 rounded-full bg-emerald-50 border-2 border-dashed border-emerald-400 font-black cursor-pointer">{spinResult.couponCode} · {isBn?'কপি করুন':'Copy'}</button>
          <button onClick={()=>setSpinOpen(false)} className="w-full py-2.5 rounded-full bg-[#fb7701] text-white font-black cursor-pointer">{isBn?'ঠিক আছে':'Done'}</button></div>
        :<div className="flex gap-2"><button disabled={spinning} onClick={doSpin} className="flex-1 py-3 rounded-full bg-[#fb7701] text-white font-black cursor-pointer disabled:opacity-60">{spinning?(isBn?'ঘুরছে…':'Spinning…'):(isBn?'🎡 স্পিন করুন':'🎡 Spin now')}</button>
          <button disabled={spinning} onClick={()=>setSpinOpen(false)} className="px-5 py-3 rounded-full bg-slate-100 font-black cursor-pointer disabled:opacity-60">{isBn?'পরে':'Later'}</button></div>}
      </div>
    </div>}
  </div>;
};
