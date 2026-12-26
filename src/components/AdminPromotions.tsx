import React, { useEffect, useState } from 'react';
import { referralFetch } from '../utils/referral';

const NAMES:Record<string,string>={gift_game:'🎁 ফ্রি গিফট গেম (৫টা পণ্য + কয়েন)',buy_free:'🎁 কিনলেই ফ্রি পণ্য',spin:'🎡 স্পিন কুপন',pick_gifts:'📦 গিফট প্যাক',energy:'⚡ পাওয়ার ধাপ',discount_card:'💳 ডিসকাউন্ট কার্ড',deal_day:'🔥 আজকের ডিল',coupon_pack:'🎟️ কুপন প্যাক',credit_progress:'👛 ক্রেডিট ধাপ',invite_milestones:'👥 Invite ধাপ'};

export const AdminPromotions:React.FC=()=>{
  const [data,setData]=useState<any>(null); const [offers,setOffers]=useState<any[]>([]); const [msg,setMsg]=useState(''); const [couponsEnabled,setCouponsEnabled]=useState(false);
  const load=()=>referralFetch('/api/admin/promotions').then(r=>{if(r.ok){setData(r);setOffers(r.settings.offers||[]);setCouponsEnabled(Boolean(r.settings.couponsEnabled))}}).catch(()=>{});
  useEffect(()=>{load()},[]);
  if(!data) return <div className="text-sm p-4">অফার লোড হচ্ছে…</div>;
  const save=async()=>{const r=await referralFetch('/api/admin/promotions/settings',{method:'PUT',body:JSON.stringify({offers,couponsEnabled,blockedDevices:data.settings?.blockedDevices||[]})});setMsg(r.ok?'✓ সেভ হয়েছে':'সেভ হয়নি');load();};
  const set=(i:number,k:string,v:any)=>setOffers(prev=>prev.map((o,j)=>j===i?{...o,[k]:v}:o));
  const claimAct=async(id:string,status:string)=>{await referralFetch(`/api/admin/promotions/claims/${id}`,{method:'PATCH',body:JSON.stringify({status})});load();};
  const blockAct=async(hash:string,blocked:boolean)=>{await referralFetch('/api/admin/promotions/block-device',{method:'POST',body:JSON.stringify({hash,blocked})});load();};
  const ticketAct=async(id:string,status:string)=>{await referralFetch(`/api/support/tickets/${id}`,{method:'PATCH',body:JSON.stringify({status})});load();};
  const num=(i:number,k:string,label:string)=><label className="text-[11px] font-bold">{label}<input type="number" value={offers[i][k]??0} onChange={e=>set(i,k,Number(e.target.value))} className="w-full mt-1 border rounded-lg px-2 py-1.5 text-sm"/></label>;
  return <div className="space-y-4" data-no-translate>
    <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3 text-xs leading-relaxed">🎁 <b>ফ্রি পণ্য:</b> পণ্য যোগ/সম্পাদনার সময় “ফ্রি পণ্য (gift) হিসেবে রাখুন” চালু করে দাম বসান। কাস্টমার ওই তালিকা থেকেই বেছে নিবে। এখন ফ্রি পণ্য আছে: <b>{(data.giftProducts||[]).length}টি</b>{(data.giftProducts||[]).map((g:any)=><span key={g.id}> · {g.title} ({g.giftPrice}৳)</span>)}</div>
    {msg&&<div className="text-sm font-bold text-emerald-700">{msg}</div>}
    <div className="rounded-2xl border p-3 bg-white dark:bg-slate-900 flex items-center justify-between gap-3">
      <div className="text-xs leading-relaxed"><b className="text-sm">🎟️ কুপন সিস্টেম</b><br/>বন্ধ থাকলে কোনো কুপন কোডে ছাড় হবে না, নতুন কুপনও দেওয়া হবে না। গিফট/ফ্রি পণ্যের অফার চলবে। পুরনো কুপনের হিসাব মুছবে না।</div>
      <button onClick={()=>setCouponsEnabled(!couponsEnabled)} className={`px-4 py-2 rounded-full text-xs font-black cursor-pointer shrink-0 ${couponsEnabled?'bg-emerald-600 text-white':'bg-slate-200'}`}>{couponsEnabled?'চালু':'বন্ধ'}</button>
    </div>
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      {offers.map((o,i)=><div key={o.type} className="border rounded-2xl p-3 space-y-2 bg-white dark:bg-slate-900">
        <div className="flex justify-between items-center"><b className="text-sm">{NAMES[o.type]||o.type}</b>
        <button onClick={()=>set(i,'enabled',!o.enabled)} className={`px-3 py-1 rounded-full text-xs font-black cursor-pointer ${o.enabled?'bg-emerald-600 text-white':'bg-slate-200'}`}>{o.enabled?'চালু':'বন্ধ'}</button></div>
        <div className="grid grid-cols-3 gap-2">{num(i,'threshold','শর্ত (৳/পাওয়ার/জন)')}{num(i,'rewardAmount','কুপন ৳')}{num(i,'rewardValue','ফ্রি পণ্য সর্বোচ্চ ৳')}{num(i,'minOrder','কুপন min অর্ডার')}{num(i,'expiryDays','মেয়াদ দিন')}{num(i,'cap','মোট সীমা')}</div>
        <label className="text-[11px] font-bold block">কার জন্য অফার<select value={o.targetSegment||'all'} onChange={e=>set(i,'targetSegment',e.target.value)} className="w-full mt-1 border rounded-lg px-2 py-1.5 text-sm"><option value="all">সব কাস্টমার</option><option value="new">শুধু নতুন (কখনো অর্ডার করে নাই)</option><option value="returning">মাঝারি (১-২ অর্ডার)</option><option value="old">শুধু পুরনো (৩+ ডেলিভারি অর্ডার)</option></select></label>
        <div className="flex flex-wrap gap-1">
          <button onClick={()=>set(i,'guestEnabled',o.guestEnabled===false)} className={`px-2 py-1 rounded-full text-[11px] font-black cursor-pointer ${o.guestEnabled!==false?'bg-emerald-100 text-emerald-700':'bg-slate-200'}`}>লগইন ছাড়া: {o.guestEnabled!==false?'চালু':'বন্ধ'}</button>
          <button onClick={()=>set(i,'guestFreeClaim',!o.guestFreeClaim)} className={`px-2 py-1 rounded-full text-[11px] font-black cursor-pointer ${o.guestFreeClaim?'bg-amber-100 text-amber-700':'bg-slate-200'}`}>শর্ত ছাড়া guest claim: {o.guestFreeClaim?'চালু':'বন্ধ'}</button>
        </div>
        <div className="grid grid-cols-3 gap-2">{num(i,'perDeviceLimit','এক ফোনে কয়বার')}{num(i,'periodDays','কত দিন পর আবার (0=একবারই)')}{o.type==='energy'?<>{num(i,'energyPerReferral','বন্ধুতে পাওয়ার')}{num(i,'spendPerEnergy','কত ৳-তে ১ পাওয়ার')}{num(i,'tokenDivisor','কত পাওয়ারে ১ টোকেন')}</>:null}</div>
        {o.type==='gift_game'&&<><div className="grid grid-cols-3 gap-2">{num(i,'coinTarget','কয়েন লক্ষ্য')}{num(i,'pickCount','কয়টা ফ্রি পণ্য')}{num(i,'coinsPerReferral','বন্ধুতে কয়েন')}{num(i,'tkPerCoin','কত ৳ কেনাকাটায় ১ কয়েন')}{num(i,'bonusCoins','বোনাস কয়েন')}{num(i,'rapidMultiplier','Rapid গুণ')}</div>
        <label className="text-[11px] font-bold block">কার্ডের কয়েন (কমা দিয়ে)<input value={(o.flipPrizes||[]).join(',')} onChange={e=>set(i,'flipPrizes',e.target.value.split(',').map(x=>Number(x.trim())).filter(Boolean))} className="w-full mt-1 border rounded-lg px-2 py-1.5 text-sm"/></label>
        <div className="text-[11px] text-slate-500">ফ্রি পণ্যের খরচ আপনার পকেট থেকে যাবে। কাস্টমার শর্ত পূর্ণ করে আবেদন পাঠালে নিচে claim আসবে — অনুমোদন/বাতিল আপনার হাতে। উপরে “ফ্রি পণ্য সর্বোচ্চ ৳” হলো মোট দামের সীমা।</div></>}
        {o.type==='spin'&&<><label className="text-[11px] font-bold block">স্পিনের পুরস্কার ৳ (কমা দিয়ে)<input value={(o.prizes||[]).join(',')} onChange={e=>set(i,'prizes',e.target.value.split(',').map(x=>Number(x.trim())).filter(Boolean))} className="w-full mt-1 border rounded-lg px-2 py-1.5 text-sm"/></label>
        <label className="text-[11px] font-bold block">কোন পুরস্কার কতবার উঠবে / সম্ভাবনা (একই ক্রমে কমা দিয়ে, যেমন 70,20,10)<input value={(o.prizeWeights||[]).join(',')} onChange={e=>set(i,'prizeWeights',e.target.value.split(',').map(x=>Number(x.trim())))} className="w-full mt-1 border rounded-lg px-2 py-1.5 text-sm"/></label></>}
      </div>)}
    </div>
    <button onClick={save} className="px-5 py-2.5 bg-[#fb7701] text-white rounded-full font-black text-sm cursor-pointer">অফার সেভ করুন</button>
    <div className="border rounded-2xl p-3 bg-white dark:bg-slate-900">
      <b className="text-sm">🎁 অফারের আবেদন / claim ({(data.claims||[]).length}) · guest {(data.stats?.guestClaims||0)} · কুপন {(data.stats?.couponsGiven||0)} · বন্ধ ফোন {(data.stats?.blockedDevices||0)}</b><div className="text-[11px] text-slate-500">IP শুধু এডমিন দেখতে পাবেন। VPN ব্যবহার করলে আসল IP দেখা সম্ভব নয় — সন্দেহজনক হলে ⚠️ চিহ্ন আসবে, সাধারণ মোবাইল IP বন্ধ হবে না।</div>
      {(data.claims||[]).slice(0,50).map((c:any)=><div key={c.id} className="flex flex-wrap gap-2 items-center justify-between border-t py-2 text-xs">
        <span>{c.id} · {c.userName}{c.guest?' (guest)':''}{c.segment?` · ${c.segment==='new'?'🆕 নতুন':c.segment==='old'?'⭐ পুরনো':'মাঝারি'} (${c.deliveredCount||0} ডেলিভারি)`:''} · {NAMES[c.offerType]||c.offerType} · <b>{c.status}</b>{c.disabled?' · বন্ধ করা':''}{(c.giftTitles||[]).length?` · ${c.giftTitles.join(', ')}`:''}{c.couponCode?` · ${c.couponCode}`:''}{c.coins?` · 🪙${c.coins}`:''}{c.giftAddress?` · ${c.giftAddress.name}, ${c.giftAddress.phone}, ${c.giftAddress.address}, ${c.giftAddress.district}`:''}<br/><span className="text-slate-500">IP: {c.ip||'—'}{(c.ipFlags||[]).length?` · ⚠️ ${c.ipFlags.join(', ')}`:''} · Device: {(c.deviceHash||c.fingerprintHash||'—').slice(0,8)} · {new Date(c.createdAt).toLocaleString()}</span></span>
        <span className="flex gap-1 flex-wrap">{['approved','fulfilled','rejected'].map(st=><button key={st} onClick={()=>claimAct(c.id,st)} className="px-2 py-1 rounded-full bg-slate-100 font-bold cursor-pointer">{st==='approved'?'অনুমোদন':st==='fulfilled'?'পাঠানো হয়েছে':'বাতিল'}</button>)}
        <button onClick={()=>claimAct(c.id,c.disabled?'enabled':'disabled')} className="px-2 py-1 rounded-full bg-rose-100 text-rose-700 font-bold cursor-pointer">{c.disabled?'claim চালু':'claim বন্ধ'}</button>
        {(c.deviceHash||c.fingerprintHash)&&<button onClick={()=>blockAct(c.deviceHash||c.fingerprintHash,!(data.settings?.blockedDevices||[]).includes(c.deviceHash||c.fingerprintHash))} className="px-2 py-1 rounded-full bg-slate-800 text-white font-bold cursor-pointer">{(data.settings?.blockedDevices||[]).includes(c.deviceHash||c.fingerprintHash)?'ফোন চালু করুন':'এই ফোন বন্ধ করুন'}</button>}</span>
      </div>)}
    </div>
    <div className="border rounded-2xl p-3 bg-white dark:bg-slate-900">
      <b className="text-sm">⚠️ ড্যামেজ / রিফান্ড টিকেট ({(data.tickets||[]).length})</b>
      {(data.tickets||[]).slice(0,50).map((t:any)=><div key={t.id} className="border-t py-2 text-xs space-y-1">
        <div>{t.id} · {t.type} · <b>{t.status}</b> · {t.customerName} {t.customerPhone||''} {t.orderId?`· অর্ডার #${t.orderId}`:''} {t.productTitle||''}</div>
        <div className="text-slate-500">{t.problem}{t.refundAmount?` · রিফান্ড হলে ${t.refundAmount}৳`:''}</div>
        <div className="flex gap-1">{['in_progress','resolved','rejected'].map(st=><button key={st} onClick={()=>ticketAct(t.id,st)} className="px-2 py-1 rounded-full bg-slate-100 font-bold cursor-pointer">{st==='in_progress'?'কাজ চলছে':st==='resolved'?'সমাধান':'বাতিল'}</button>)}</div>
      </div>)}
    </div>
  </div>;
};

export const SupportTicketsList:React.FC=()=>{
  const [tickets,setTickets]=useState<any[]>([]);
  const load=()=>referralFetch('/api/support/tickets').then(r=>{if(r.ok)setTickets(r.tickets||[])}).catch(()=>{});
  useEffect(()=>{load()},[]);
  if(!tickets.length) return null;
  return <div className="border rounded-2xl p-3 bg-amber-50 space-y-2" data-no-translate>
    <b className="text-sm">⚠️ ড্যামেজ / রিফান্ড টিকেট ({tickets.length})</b>
    {tickets.slice(0,30).map(t=><div key={t.id} className="bg-white rounded-xl p-3 text-xs space-y-1">
      <div>{t.id} · {t.type} · <b>{t.status}</b> · {t.customerName} {t.orderId?`· #${t.orderId}`:''} {t.productTitle||''}</div>
      <div className="text-slate-500">{t.problem}</div>
      <div className="flex gap-1">{['in_progress','resolved'].map(st=><button key={st} onClick={async()=>{await referralFetch(`/api/support/tickets/${t.id}`,{method:'PATCH',body:JSON.stringify({status:st})});load();}} className="px-2 py-1 rounded-full bg-slate-100 font-bold cursor-pointer">{st==='in_progress'?'কাজ চলছে':'সমাধান'}</button>)}</div>
    </div>)}
  </div>;
};
