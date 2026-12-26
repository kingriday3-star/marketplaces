import React, { useEffect, useState } from 'react';
import { referralFetch } from '../utils/referral';

export const SupportTicketsList:React.FC=()=>{
  const [tickets,setTickets]=useState<any[]>([]);
  const load=()=>referralFetch('/api/support/tickets').then(r=>{if(r.ok)setTickets(r.tickets||[])}).catch(()=>{});
  useEffect(()=>{load()},[]);
  if(!tickets.length) return null;
  return <div className="border rounded-2xl p-3 bg-amber-50 space-y-2" data-no-translate>
    <b className="text-sm">⚠️ Damage / Refund Tickets ({tickets.length})</b>
    {tickets.slice(0,30).map(t=><div key={t.id} className="bg-white rounded-xl p-3 text-xs space-y-1">
      <div>{t.id} · {t.type} · <b>{t.status}</b> · {t.customerName} {t.orderId?`· #${t.orderId}`:''} {t.productTitle||''}</div>
      <div className="text-slate-500">{t.problem}</div>
      <div className="flex gap-1">{['in_progress','resolved'].map(st=><button key={st} onClick={async()=>{await referralFetch(`/api/support/tickets/${t.id}`,{method:'PATCH',body:JSON.stringify({status:st})});load();}} className="px-2 py-1 rounded-full bg-slate-100 font-bold cursor-pointer">{st==='in_progress'?'In Progress':'Resolved'}</button>)}</div>
    </div>)}
  </div>;
};
