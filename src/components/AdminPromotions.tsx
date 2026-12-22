import React, { useEffect, useState } from 'react';
import { referralFetch } from '../utils/referral';

const NAMES:Record<string,string>={buy_free:'🎁 কিনলেই ফ্রি পণ্য',spin:'🎡 স্পিন কুপন',pick_gifts:'📦 গিফট প্যাক',energy:'⚡ পাওয়ার ধাপ',discount_card:'💳 ডিসকাউন্ট কার্ড',deal_day:'🔥 আজকের ডিল',coupon_pack:'🎟️ কুপন প্যাক',credit_progress:'👛 ক্রেডিট ধাপ',invite_milestones:'👥 Invite ধাপ'};

export const AdminPromotions:React.FC=()=>{
  const [data,setData]=useState<any>(null); const [offers,setOffers]=useState<any[]>([]); const [msg,setMsg]=useState('');
  const load=()=>referralFetch('/api/admin/promotions').then(r=>{if(r.ok){setData(r);setOffers(r.settings.offers||[])}}).catch(()=>{});
  useEffect(()=>{load()},[]);
  if(!data) return <div className="text-sm p-4">অফার লোড হচ্ছে…</div>;
  const save=async()=>{const r=await referralFetch('/api/admin/promotions/settings',{method:'PUT',body:JSON.stringify({offers})});setMsg(r.ok?'✓ সেভ হয়েছে':'সেভ হয়নি');load();};
  const set=(i:number,k:string,v:any)=>setOffers(prev=>prev.map((o,j)=>j===i?{...o,[k]:v}:o));
  const claimAct=async(id:string,status:string)=>{await referralFetch(`/api/admin/promotions/claims/${id}`,{method:'PATCH',body:JSON.stringify({status})});load();};
  const ticketAct=async(id:string,status:string)=>{await referralFetch(`/api/support/tickets/${id}`,{method:'PATCH',body:JSON.stringify({status})});load();};
  const num=(i:number,k:string,label:string)=><label className="text-[11px] font-bold">{label}<input type="number" value={offers[i][k]??0} onChange={e=>set(i,k,Number(e.target.value))} className="w-full mt-1 border rounded-lg px-2 py-1.5 text-sm"/></label>;
  return <div className="space-y-4" data-no-translate>
    <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3 text-xs leading-relaxed">🎁 <b>ফ্রি পণ্য:</b> পণ্য যোগ/সম্পাদনার সময় “ফ্রি পণ্য (gift) হিসেবে রাখুন” চালু করে দাম বসান। কাস্টমার ওই তালিকা থেকেই বেছে নিবে। এখন ফ্রি পণ্য আছে: <b>{(data.giftProducts||[]).length}টি</b>{(data.giftProducts||[]).map((g:any)=><span key={g.id}> · {g.title} ({g.giftPrice}৳)</span>)}</div>
    {msg&&<div className="text-sm font-bold text-emerald-700">{msg}</div>}
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      {offers.map((o,i)=><div key={o.type} className="border rounded-2xl p-3 space-y-2 bg-white dark:bg-slate-900">
        <div className="flex justify-between items-center"><b className="text-sm">{NAMES[o.type]||o.type}</b>
        <button onClick={()=>set(i,'enabled',!o.enabled)} className={`px-3 py-1 rounded-full text-xs font-black cursor-pointer ${o.enabled?'bg-emerald-600 text-white':'bg-slate-200'}`}>{o.enabled?'চালু':'বন্ধ'}</button></div>
        <div className="grid grid-cols-3 gap-2">{num(i,'threshold','শর্ত (৳/পাওয়ার/জন)')}{num(i,'rewardAmount','কুপন ৳')}{num(i,'rewardValue','ফ্রি পণ্য সর্বোচ্চ ৳')}{num(i,'minOrder','কুপন min অর্ডার')}{num(i,'expiryDays','মেয়াদ দিন')}{num(i,'cap','মোট সীমা')}</div>
        {o.type==='spin'&&<label className="text-[11px] font-bold block">স্পিনের পুরস্কার (কমা দিয়ে)<input value={(o.prizes||[]).join(',')} onChange={e=>set(i,'prizes',e.target.value.split(',').map(x=>Number(x.trim())).filter(Boolean))} className="w-full mt-1 border rounded-lg px-2 py-1.5 text-sm"/></label>}
      </div>)}
    </div>
    <button onClick={save} className="px-5 py-2.5 bg-[#fb7701] text-white rounded-full font-black text-sm cursor-pointer">অফার সেভ করুন</button>
    <div className="border rounded-2xl p-3 bg-white dark:bg-slate-900">
      <b className="text-sm">🎁 ফ্রি পণ্য / অফারের আবেদন ({(data.claims||[]).length})</b>
      {(data.claims||[]).slice(0,50).map((c:any)=><div key={c.id} className="flex flex-wrap gap-2 items-center justify-between border-t py-2 text-xs">
        <span>{c.id} · {c.userName} · {NAMES[c.offerType]||c.offerType} · <b>{c.status}</b>{(c.giftTitles||[]).length?` · ${c.giftTitles.join(', ')}`:''}{c.couponCode?` · ${c.couponCode}`:''}</span>
        <span className="flex gap-1">{['approved','fulfilled','rejected'].map(st=><button key={st} onClick={()=>claimAct(c.id,st)} className="px-2 py-1 rounded-full bg-slate-100 font-bold cursor-pointer">{st==='approved'?'অনুমোদন':st==='fulfilled'?'পাঠানো হয়েছে':'বাতিল'}</button>)}</span>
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
