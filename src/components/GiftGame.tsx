import React, { useEffect, useRef, useState } from 'react';
import { referralFetch } from '../utils/referral';
import { getDeviceIdentity } from '../utils/device';

const ORD=['1st','2nd','3rd','4th','5th','6th','7th','8th','9th','10th'];
export const GiftGame:React.FC<{isBn:boolean;currentUser?:any;phone?:string;onInvite?:()=>void}>=({isBn,currentUser,phone,onInvite})=>{
  const [d,setD]=useState<any>(null); const [msg,setMsg]=useState(''); const [busy,setBusy]=useState('');
  const [addr,setAddr]=useState({name:'',phone:phone||'',address:'',district:''});
  const [flipped,setFlipped]=useState<number|null>(null); const [confetti,setConfetti]=useState(0);
  const [packAnim,setPackAnim]=useState(0); const timer=useRef<any>(null);
  const body=()=>({phone,...getDeviceIdentity()});
  const call=async(path:string,extra:any={})=>{ const r=await referralFetch(`/api/promotions/gift-game/${path}`,{method:'POST',body:JSON.stringify({...body(),...extra})}).catch(()=>null); if(r?.ok){setD(r); if(r.game?.address) setAddr(r.game.address);} return r; };
  useEffect(()=>{ call('state'); return ()=>clearInterval(timer.current); },[currentUser?.id]);
  useEffect(()=>{ if(!d) return; const target=d.packPct||0; clearInterval(timer.current); timer.current=setInterval(()=>{ setPackAnim(p=>{ if(p>=target){clearInterval(timer.current);return target;} return Math.min(target,p+(d.game?.rapid?4:2)); }); },60); },[d?.packPct]);
  if(!d) return null;
  if(!d.enabled) return null;
  const cfg=d.config, g=d.game, coins=d.coins, gifts=d.giftProducts||[];
  const picks:string[]=g.picks||[]; const need=cfg.pickCount;
  const pickedGifts=picks.map(id=>gifts.find((x:any)=>x.id===id)).filter(Boolean);
  const value=pickedGifts.reduce((a:number,x:any)=>a+(x.giftPrice||x.price),0);
  const ready=picks.length>=need&&need>0&&!!g.address&&coins.total>=coins.target&&!g.claimId;
  const act=async(name:string,path:string,extra:any={},okMsg?:(r:any)=>string)=>{
    if(busy) return; setBusy(name);
    const r=await call(path,extra); setBusy('');
    if(r?.ok){ if(r.won!==undefined){setConfetti(c=>c+1);} setMsg(okMsg?okMsg(r):''); }
    else setMsg(r?.error||(isBn?'এখনো হয়নি, আবার চেষ্টা করুন।':'Not yet, please try again.'));
    return r;
  };
  const toggle=(id:string)=>{ if(g.claimId) return; const next=picks.includes(id)?picks.filter(x=>x!==id):[...picks,id].slice(0,cfg.pickCount); act('pick','pick',{productIds:next}); };
  const doFlip=(i:number)=>{ if(g.flips>0||busy) return; setFlipped(i); act('flip','flip',{},r=>isBn?`🪙 কার্ডে ${r.won} কয়েন পেয়েছেন!`:`🪙 You got ${r.won} coins!`); };
  const steps=[
    {ok:picks.length>=need&&need>0,label:isBn?`${need}টা ফ্রি পণ্য বেছে নিন (${picks.length}/${need})`:`Pick ${need} free gifts (${picks.length}/${need})`},
    {ok:!!g.address,label:isBn?'ডেলিভারির ঠিকানা নিশ্চিত করুন':'Confirm delivery address'},
    {ok:coins.total>=coins.target,label:isBn?`${coins.target} কয়েন জমান (${coins.total}/${coins.target})`:`Collect ${coins.target} coins (${coins.total}/${coins.target})`},
    {ok:!!g.claimId,label:isBn?'গিফট READY — আবেদন পাঠান, এডমিন অনুমোদন করবেন':'Gift READY — send claim for admin approval'},
  ];
  return <div className="rounded-3xl overflow-hidden border shadow-sm bg-white dark:bg-slate-900 relative" data-no-translate>
    <style>{`@keyframes mpConfetti{0%{transform:translateY(-10px) rotate(0);opacity:1}100%{transform:translateY(220px) rotate(540deg);opacity:0}}@keyframes mpPack{0%,100%{transform:scale(1)}50%{transform:scale(1.06) rotate(-2deg)}}`}</style>
    {confetti>0&&<div key={confetti} className="pointer-events-none absolute inset-x-0 top-0 h-56 overflow-hidden z-20">{Array.from({length:36}).map((_,i)=><span key={i} className="absolute w-2 h-3 rounded-sm" style={{left:`${(i*37)%100}%`,top:-12,background:['#fb7701','#f59e0b','#10b981','#ec4899','#3b82f6'][i%5],animation:`mpConfetti ${1.4+(i%5)*0.25}s ease-in forwards`,animationDelay:`${(i%7)*0.08}s`}}/>)}</div>}
    <div className="bg-gradient-to-r from-rose-600 via-[#fb7701] to-amber-500 text-white p-4">
      <div className="font-black text-lg">🎁 {isBn?'ফ্রি গিফট গেম':'Free Gift Game'}</div>
      <div className="text-xs opacity-95 leading-relaxed">{isBn?`সত্যি নিয়ম: ${cfg.pickCount}টা ফ্রি পণ্য বেছে নিন (সর্বোচ্চ ${cfg.rewardValue}৳), ঠিকানা দিন, ${coins.target} কয়েন জমান — তারপর আবেদন যাবে এডমিনের কাছে। এডমিন অনুমোদন করলেই ফ্রি পণ্য পরের অর্ডারের সাথে পাঠানো হবে। লগইন লাগবে না, এক ফোনে একবারই। কোনো লুকানো শর্ত বা তাড়াহুড়ার টাইমার নেই।`:`Honest rules: pick ${cfg.pickCount} free gifts (up to ${cfg.rewardValue}৳), confirm address, collect ${coins.target} coins — then your claim goes to admin. Gifts are sent with your next order only after admin approval. No login, once per phone. No hidden conditions, no countdown.`}</div>
      <div className="mt-3 flex items-center gap-3">
        <div className="text-4xl" style={{animation:packAnim<100?'mpPack 1.2s ease-in-out infinite':'none'}}>{g.claimId?'🎉':packAnim>=100?'🎁':'📦'}</div>
        <div className="flex-1">
          <div className="flex justify-between text-xs font-black"><span>🪙 {coins.total}/{coins.target} {isBn?'কয়েন':'coins'}</span><span>{isBn?'প্যাকিং':'Packing'} {packAnim}%</span></div>
          <div className="h-3.5 rounded-full bg-white/25 overflow-hidden mt-1"><div className="h-full bg-gradient-to-r from-yellow-200 to-white transition-all duration-500" style={{width:`${Math.min(100,coins.total/Math.max(1,coins.target)*100)}%`}}/></div>
          <div className="text-[11px] mt-1 opacity-95">{isBn?`কেনাকাটা থেকে ${coins.spendCoins} · বন্ধু invite থেকে ${coins.refCoins} · কার্ড/বোনাস থেকে ${coins.gameCoins} কয়েন`:`${coins.spendCoins} from shopping · ${coins.refCoins} from invites · ${coins.gameCoins} from cards/bonus`}</div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 mt-3 text-[11px] font-bold">
        {steps.map((s,i)=><div key={i} className={`rounded-xl px-2 py-1.5 ${s.ok?'bg-emerald-500/90':'bg-white/15'}`}>{s.ok?'✅':'⬜'} {s.label}</div>)}
      </div>
    </div>
    <div className="p-3 space-y-3">
      {msg&&<div className="rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 px-3 py-2 text-sm font-bold flex gap-2"><span className="flex-1">{msg}</span><button onClick={()=>setMsg('')} className="cursor-pointer" aria-label="Close">✕</button></div>}
      {gifts.length===0?<div className="text-sm font-bold text-slate-600">{isBn?'এডমিন এখনো ফ্রি পণ্য যোগ করেননি। ফ্রি পণ্য যোগ হলে এখান থেকে বেছে নিতে পারবেন।':'Admin has not added free gift products yet. They will appear here once added.'}</div>:<>
      <div className="font-black text-sm">{isBn?`ফ্রি পণ্য বেছে নিন — ${picks.length}/${need}টা · মোট ${value}৳ / সর্বোচ্চ ${cfg.rewardValue}৳`:`Pick free gifts — ${picks.length}/${need} · total ${value}৳ / max ${cfg.rewardValue}৳`}</div>
      <div className="grid grid-cols-3 gap-2">{gifts.map((x:any)=>{const idx=picks.indexOf(x.id);return <button key={x.id} onClick={()=>toggle(x.id)} className={`relative rounded-2xl border-2 overflow-hidden text-left cursor-pointer ${idx>=0?'border-emerald-500 ring-2 ring-emerald-200':'border-slate-200'}`}>
        <img loading="lazy" decoding="async" src={x.image} alt="" className="w-full h-20 object-cover"/>
        {idx>=0&&<span className="absolute top-1 left-1 bg-emerald-600 text-white text-[10px] font-black rounded-full px-2 py-0.5">{ORD[idx]} ✓</span>}
        <div className="p-2"><div className="text-[11px] font-bold line-clamp-2">{isBn?x.title:(x.titleEn||x.title)}</div><div className="text-[11px] font-black text-emerald-600">{isBn?'ফ্রি':'FREE'} · {x.giftPrice}৳</div></div></button>})}</div>
      {/* bottom tray */}
      <div className="sticky bottom-2 z-10 bg-slate-900 text-white rounded-3xl p-3 shadow-xl"><div className="text-[11px] font-black mb-2">🎁 {isBn?`বাছাই করা গিফট ট্রে (${picks.length}/${need})`:`Picked gifts tray (${picks.length}/${need})`}</div>
        <div className="flex gap-2">{Array.from({length:cfg.pickCount}).map((_,i)=>{const x=pickedGifts[i];return <div key={i} className="flex-1 text-center">
          <div className={`h-14 rounded-2xl overflow-hidden border-2 ${x?'border-emerald-400':'border-dashed border-white/40'} bg-white/10 flex items-center justify-center`}>{x?<img src={x.image} alt="" className="w-full h-full object-cover"/>:<span className="text-xl opacity-60">🎁</span>}</div>
          <div className="text-[10px] font-black mt-1">{ORD[i]}{x?' ✓':''}</div></div>})}</div>
        <button disabled={picks.length<need||!!g.claimId} onClick={()=>setMsg(isBn?'✓ পণ্য বাছাই ঠিক আছে। এখন ঠিকানা আর কয়েন পূর্ণ করুন।':'✓ Gifts confirmed. Now finish address and coins.')} className="w-full mt-2 py-2.5 rounded-full bg-[#fb7701] font-black text-sm cursor-pointer disabled:opacity-50">{g.claimId?(isBn?'✓ আবেদন পাঠানো হয়েছে':'✓ Claim sent'):picks.length>=need?(isBn?'✓ এই পণ্যগুলোই নিবো':'✓ Confirm these gifts'):(isBn?`আর ${need-picks.length}টা বেছে নিন`:`Pick ${need-picks.length} more`)}</button>
      </div></>}
      {/* address */}
      <div className="rounded-2xl border p-3 space-y-2">
        <div className="font-black text-sm">🏠 {isBn?'ডেলিভারির ঠিকানা':'Delivery address'} {g.address?'✅':''}</div>
        <div className="grid grid-cols-2 gap-2">
          <input value={addr.name} onChange={e=>setAddr({...addr,name:e.target.value})} placeholder={isBn?'আপনার নাম':'Your name'} className="border rounded-xl px-3 py-2 text-sm min-w-0"/>
          <input value={addr.phone} onChange={e=>setAddr({...addr,phone:e.target.value})} placeholder={isBn?'মোবাইল নম্বর':'Mobile number'} className="border rounded-xl px-3 py-2 text-sm min-w-0"/>
          <input value={addr.address} onChange={e=>setAddr({...addr,address:e.target.value})} placeholder={isBn?'বাসা/রাস্তা/এলাকা':'House/road/area'} className="border rounded-xl px-3 py-2 text-sm col-span-2 min-w-0"/>
          <input value={addr.district} onChange={e=>setAddr({...addr,district:e.target.value})} placeholder={isBn?'জেলা':'District'} className="border rounded-xl px-3 py-2 text-sm min-w-0"/>
          <button disabled={busy==='addr'} onClick={()=>act('addr','address',addr,()=>isBn?'✓ ঠিকানা নিশ্চিত হয়েছে।':'✓ Address confirmed.')} className="py-2 rounded-xl bg-emerald-600 text-white font-black text-sm cursor-pointer disabled:opacity-60">{isBn?'ঠিকানা নিশ্চিত করুন':'Confirm address'}</button>
        </div>
      </div>
      {/* coins games */}
      <div className="rounded-2xl border p-3 space-y-3">
        <div className="font-black text-sm">🪙 {isBn?'কয়েন জমান':'Collect coins'}</div>
        <div className="text-[11px] text-slate-500 leading-relaxed">{isBn?`ডেলিভারি/পেমেন্ট নিশ্চিত কেনাকাটায় প্রতি ${cfg.tkPerCoin}৳-তে ১ কয়েন · বন্ধু যোগ দিলে ${cfg.coinsPerReferral} কয়েন · কার্ড উল্টালে ${(cfg.flipPrizes||[]).join('/')} কয়েনের যেকোনো একটি${g.rapid?` (Rapid mode-এ ${cfg.rapidMultiplier} গুণ!)`:''} · বোনাস ${cfg.bonusCoins} কয়েন। সবই একবার করে।`:`1 coin per ${cfg.tkPerCoin}৳ delivered/paid shopping · ${cfg.coinsPerReferral} coins per friend joined · flip card wins one of ${(cfg.flipPrizes||[]).join('/')} coins${g.rapid?` (${cfg.rapidMultiplier}x in Rapid mode!)`:''} · ${cfg.bonusCoins} bonus coins. Each once.`}</div>
        <div className="grid grid-cols-3 gap-2">{[0,1,2].map(i=><button key={i} disabled={g.flips>0||busy==='flip'} onClick={()=>doFlip(i)} className="h-24 rounded-2xl font-black text-white cursor-pointer disabled:cursor-default transition-transform duration-500" style={{background:flipped===i||g.flips>0?'linear-gradient(135deg,#059669,#10b981)':'linear-gradient(135deg,#7c3aed,#ec4899)',transform:flipped===i?'rotateY(180deg)':'none'}}>
          {g.flips>0?(flipped===i?`🪙 +${g.flipCoins}`:'🪙'):'🃏\n'+(isBn?'কার্ড উল্টান':'Flip card')}</button>)}</div>
        <div className="grid grid-cols-2 gap-2">
          <button disabled={g.doubled||!(g.flipCoins>0)||busy==='double'} onClick={()=>act('double','double',{},r=>isBn?`✖️২ দ্বিগুণ! আরো ${r.won} কয়েন পেয়েছেন।`:`✖️2 Doubled! +${r.won} more coins.`)} className="py-2.5 rounded-full bg-violet-600 text-white font-black text-sm cursor-pointer disabled:opacity-50">{g.doubled?(isBn?'✓ দ্বিগুণ হয়েছে':'✓ Doubled'):(isBn?'✖️২ কার্ডের কয়েন দ্বিগুণ':'✖️2 Double flip coins')}</button>
          <button disabled={g.bonus||busy==='bonus'} onClick={()=>act('bonus','bonus',{},r=>isBn?`🎉 বোনাস ${r.won} কয়েন পেয়েছেন!`:`🎉 Bonus ${r.won} coins!`)} className="py-2.5 rounded-full bg-amber-500 text-white font-black text-sm cursor-pointer disabled:opacity-50">{g.bonus?(isBn?'✓ বোনাস নেওয়া হয়েছে':'✓ Bonus taken'):(isBn?`🎉 বোনাস ${cfg.bonusCoins} কয়েন`:`🎉 Bonus ${cfg.bonusCoins} coins`)}</button>
          <button onClick={()=>act('rapid','rapid',{on:!g.rapid},()=>g.rapid?(isBn?'Rapid mode বন্ধ।':'Rapid mode off.'):(isBn?`⚡ Rapid mode চালু — কার্ডে ${cfg.rapidMultiplier} গুণ কয়েন, প্যাকিংও দ্রুত!`:`⚡ Rapid mode on — ${cfg.rapidMultiplier}x flip coins, faster packing!`))} className={`py-2.5 rounded-full font-black text-sm cursor-pointer ${g.rapid?'bg-rose-600 text-white':'bg-rose-50 text-rose-700 border border-rose-200'}`}>⚡ Rapid mode: {g.rapid?(isBn?'চালু':'ON'):(isBn?'বন্ধ':'OFF')}</button>
          <button onClick={()=>onInvite?.()} className="py-2.5 rounded-full bg-pink-600 text-white font-black text-sm cursor-pointer">👥 {isBn?`বন্ধু invite (${d.progress?.referrals||0} জন)`:`Invite friends (${d.progress?.referrals||0})`}</button>
        </div>
        <div>
          <div className="flex justify-between text-[11px] font-bold"><span>{isBn?'বন্ধু invite অগ্রগতি':'Invite progress'}</span><span>{d.progress?.referrals||0} {isBn?'জন':'friends'} · {coins.refCoins} 🪙</span></div>
          <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden mt-1"><div className="h-full bg-gradient-to-r from-pink-500 to-rose-400 transition-all duration-700" style={{width:`${Math.min(100,(d.progress?.referrals||0)/5*100)}%`}}/></div>
        </div>
      </div>
      <button disabled={!ready||busy==='claim'} onClick={()=>act('claim','claim',{},r=>isBn?`🎉 গিফট READY! আবেদন ${r.claim?.id} এডমিনের কাছে গেছে। অনুমোদন হলেই জানাবো।`:`🎉 Gift READY! Claim ${r.claim?.id} sent to admin.`)} className="w-full py-3.5 rounded-full bg-gradient-to-r from-emerald-600 to-teal-500 text-white font-black cursor-pointer disabled:opacity-50">
        {g.claimId?(isBn?'✓ গিফটের আবেদন পাঠানো হয়েছে — এডমিন অনুমোদনের অপেক্ষায়':'✓ Gift claim sent — awaiting admin approval'):ready?(isBn?'🎁 গিফট READY — আবেদন পাঠান':'🎁 Gift READY — send claim'):(isBn?`আর একটু হলেই READY (${packAnim}%)`:`Almost READY (${packAnim}%)`)}
      </button>
    </div>
  </div>;
};
