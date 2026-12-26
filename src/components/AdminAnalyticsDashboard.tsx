import React, { useEffect, useMemo, useState } from 'react';
import { Package, Clock, Truck, RefreshCw, Users, AlertTriangle, Edit3, TrendingUp, TrendingDown, Plus, ShoppingBag, Wallet, Activity, Trash2 } from 'lucide-react';
import { Product, Order, AgentApplication, RefundClaim } from '../types';
import { formatTaka } from '../utils/bengali';
import { referralFetch } from '../utils/referral';

type Tab = 'analytics'|'products'|'orders'|'agents'|'approvals'|'refunds'|'history'|'damage';
interface Props {
  orders: Order[]; products: Product[]; agentApplications: AgentApplication[]; refundClaims: RefundClaim[];
  onExportCSV: (o?: Order[], f?: string) => void; onAddProduct: () => void;
  onSwitchTab: (t: Tab) => void; onEditProduct?: (p: Product) => void; onDeleteProduct?: (id: string) => void;
}
const bn = (n: number) => String(Math.round(n));
const greeting = () => { const h=new Date().getHours(); return h<12?'Good morning':h<17?'Good afternoon':'Good evening'; };
const Section: React.FC<{icon: React.ReactNode; title: string; sub?: string; action?: React.ReactNode; children: React.ReactNode}> = ({icon,title,sub,action,children}) => (
  <section className="bg-[#14141f] rounded-2xl sm:rounded-3xl border border-white/10 overflow-hidden text-slate-100">
    <div className="flex items-center justify-between gap-2 px-3 sm:px-5 py-3 sm:py-3.5 border-b border-white/10">
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-violet-500/15 text-violet-300 flex items-center justify-center shrink-0">{icon}</span>
        <div className="min-w-0"><h4 className="font-black text-white break-words">{title}</h4>{sub && <p className="text-[11px] text-slate-400 break-words">{sub}</p>}</div>
      </div>{action}
    </div>
    <div className="p-3 sm:p-5">{children}</div>
  </section>
);
const Empty = ({text}:{text:string}) => <p className="text-sm text-slate-400 py-3 text-center">{text}</p>;
const Row: React.FC<{img?:string; title:string; sub?:string; right?:React.ReactNode}> = ({img,title,sub,right}) => (
  <div className="flex items-center gap-3 py-2 border-b border-white/10 last:border-0">
    {img ? <img src={img} alt="" className="w-11 h-11 rounded-xl object-cover shrink-0" /> : <span className="w-11 h-11 rounded-xl bg-white/5 flex items-center justify-center shrink-0"><Package className="w-5 h-5 text-slate-400"/></span>}
    <div className="flex-1 min-w-0"><div className="text-sm font-bold truncate">{title}</div>{sub && <div className="text-[11px] text-slate-400 truncate">{sub}</div>}</div>
    {right}
  </div>
);
const btn = "px-3 py-1.5 rounded-full bg-violet-600 text-white text-xs font-black cursor-pointer shrink-0";
const ghost = "px-3 py-1.5 rounded-full bg-white/10 text-slate-100 text-xs font-black cursor-pointer shrink-0";

export const AdminAnalyticsDashboard: React.FC<Props> = ({orders,products,agentApplications,refundClaims,onAddProduct,onSwitchTab,onEditProduct,onDeleteProduct}) => {
  const [tickets,setTickets] = useState<any[]>([]);
  useEffect(()=>{ let alive=true; const load=()=>referralFetch('/api/support/tickets').then(r=>{if(alive&&r.ok)setTickets(r.tickets||[])}).catch(()=>{});
    load(); const id=setInterval(load,30000); return ()=>{alive=false;clearInterval(id)}; },[]);
  const valid = orders.filter(o=>o.status!=='cancelled');
  const revenue = valid.reduce((s,o)=>s+(o.totalAmount||0),0);
  const pendingOrders = orders.filter(o=>o.status==='pending');
  const deliveryOrders = orders.filter(o=>o.status==='confirmed'||o.status==='delivered');
  const pendingProducts = products.filter(p=>p.approvalStatus==='pending');
  const pendingAgents = agentApplications.filter(a=>a.status==='pending');
  const damageTickets = tickets.filter(t=>t.type==='damage');
  const damagedRefunds = refundClaims.filter(r=>r.issueType==='damaged');
  const days = useMemo(()=>{ const out:{label:string;value:number}[]=[];
    for(let i=6;i>=0;i--){ const d=new Date(); d.setDate(d.getDate()-i); const key=d.toDateString();
      out.push({label:`${d.getDate()}/${d.getMonth()+1}`, value: valid.filter(o=>new Date(o.createdAt).toDateString()===key).reduce((s,o)=>s+(o.totalAmount||0),0)}); }
    return out; },[orders]);
  const maxDay = Math.max(1,...days.map(d=>d.value));
  const market = useMemo(()=> products.map(p=>{
    let units=0, rev=0, count=0;
    valid.forEach(o=>{ const items=o.items?.length?o.items:[{productId:o.productId,quantity:o.quantity,unitPrice:o.productPrice}];
      items.forEach(it=>{ if(it.productId===p.id){units+=it.quantity||0; rev+=(it.unitPrice||0)*(it.quantity||0); count++;} }); });
    return {p, views:p.viewCount||0, units, rev, count, score:(p.viewCount||0)+units*10};
  }).sort((a,b)=>b.score-a.score),[products,orders]);
  const down = [...market].sort((a,b)=>a.score-b.score).slice(0,5);
  const activity = [
    ...orders.slice(0,5).map(o=>({at:o.createdAt,text:`Order ${o.id} — ${o.productTitle}`,sub:`${o.status} · ${formatTaka(o.totalAmount)}`})),
    ...refundClaims.slice(0,3).map(r=>({at:r.createdAt,text:`Refund request — ${r.orderId}`,sub:r.status})),
    ...damageTickets.slice(0,3).map((t:any)=>({at:t.createdAt,text:`Damage Report — ${t.orderId||''}`,sub:t.status||''})),
  ].sort((a,b)=>new Date(b.at).getTime()-new Date(a.at).getTime()).slice(0,6);
  const stats = [
    {label:'Total Sales', value:formatTaka(revenue), icon:<Wallet className="w-4 h-4"/>},
    {label:'Total Orders', value:bn(orders.length), icon:<ShoppingBag className="w-4 h-4"/>},
    {label:'Products', value:bn(products.length), icon:<Package className="w-4 h-4"/>},
    {label:'Pending Orders', value:bn(pendingOrders.length), icon:<Clock className="w-4 h-4"/>},
  ];
  return (
    <div className="space-y-3 sm:space-y-4">
      <div className="rounded-2xl sm:rounded-3xl bg-gradient-to-r from-violet-600 via-indigo-500 to-blue-500 text-white p-3.5 sm:p-7 shadow-lg overflow-hidden">
        <h3 className="text-base sm:text-3xl font-black leading-snug">{greeting()}, Hridoy</h3>
        <p className="text-[11px] sm:text-sm opacity-90 mt-1 leading-snug">Here's what's happening with your shop today.</p>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3 mt-3.5 sm:mt-5">
          {stats.map(st=>(<div key={st.label} className="rounded-xl sm:rounded-2xl bg-white/15 backdrop-blur border border-white/20 p-2.5 sm:p-4 min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-bold opacity-90">{st.icon}<span className="truncate">{st.label}</span></div>
            <div className="text-base sm:text-2xl font-black mt-1 sm:mt-1.5 tabular-nums truncate">{st.value}</div>
          </div>))}
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-3 sm:gap-4">
        <div className="lg:col-span-2 bg-[#14141f] rounded-2xl sm:rounded-3xl border border-white/10 p-3 sm:p-5 text-slate-100">
          <h4 className="font-black">Sales Growth</h4><p className="text-[11px] text-slate-400">Last 7 days · real orders, cancelled excluded</p>
          <svg viewBox="0 0 300 110" className="w-full h-36 mt-4" preserveAspectRatio="none" aria-hidden="true">
            <defs><linearGradient id="mpSalesFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.45"/><stop offset="100%" stopColor="#8b5cf6" stopOpacity="0"/></linearGradient></defs>
            {[25,55,85].map(y=>(<line key={y} x1="0" x2="300" y1={y} y2={y} stroke="rgba(255,255,255,0.08)" />))}
            <polygon fill="url(#mpSalesFill)" points={`0,110 ${days.map((d,i)=>`${(i/(days.length-1))*300},${105-(d.value/maxDay)*90}`).join(' ')} 300,110`} />
            <polyline fill="none" stroke="#a78bfa" strokeWidth="2.5" points={days.map((d,i)=>`${(i/(days.length-1))*300},${105-(d.value/maxDay)*90}`).join(' ')} />
          </svg>
          <div className="flex gap-2">{days.map(d=>(<div key={d.label} className="flex-1 text-center min-w-0"><div className="text-[10px] font-bold text-slate-300 tabular-nums truncate">{d.value?formatTaka(d.value):'0'}</div><div className="text-[10px] text-slate-500">{d.label}</div></div>))}</div>
        </div>
        <div className="bg-[#14141f] rounded-2xl sm:rounded-3xl border border-white/10 p-3 sm:p-5 text-slate-100">
          <h4 className="font-black flex items-center gap-2"><Activity className="w-4 h-4 text-violet-300"/> Recent Activity</h4>
          {activity.length?activity.map((a,i)=>(<div key={i} className="py-2 border-b border-white/10 last:border-0">
            <div className="text-xs font-bold truncate">{a.text}</div><div className="text-[11px] text-slate-400">{a.sub} · {new Date(a.at).toLocaleString('en-GB')}</div></div>)):<Empty text="No activity yet"/>}
        </div>
      </div>

      <Section icon={<Package className="w-5 h-5"/>} title="1. Products" sub={`${bn(products.length)} products total`} action={<button className={btn} onClick={()=>onSwitchTab('products')}>View all</button>}>
        {products.length?products.slice(0,8).map(p=>(<Row key={p.id} img={p.image} title={p.title} sub={`${p.category} · Stock ${bn(p.stockLeft??0)}`} right={<span className="font-black text-sm">{formatTaka(p.price)}</span>}/>)):<Empty text="No products yet"/>}
      </Section>

      <Section icon={<Clock className="w-5 h-5"/>} title="2. Pending" sub={`Order ${bn(pendingOrders.length)} · Product approval ${bn(pendingProducts.length)} · Agents ${bn(pendingAgents.length)}`} action={<button className={btn} onClick={()=>onSwitchTab('orders')}>View orders</button>}>
        {pendingOrders.length?pendingOrders.slice(0,8).map(o=>(<Row key={o.id} title={`${o.id} — ${o.productTitle}`} sub={`${o.customerName} · ${o.district}`} right={<span className="font-black text-sm">{formatTaka(o.totalAmount)}</span>}/>)):<Empty text="No pending orders"/>}
        {pendingProducts.length>0 && <button className={`${ghost} mt-2`} onClick={()=>onSwitchTab('approvals')}>Product Approval ({bn(pendingProducts.length)})</button>}
      </Section>

      <Section icon={<Truck className="w-5 h-5"/>} title="3. Delivery" sub={`Confirmed/delivered: ${bn(deliveryOrders.length)}`} action={<button className={btn} onClick={()=>onSwitchTab('orders')}>All orders</button>}>
        {deliveryOrders.length?deliveryOrders.slice(0,8).map(o=>(<Row key={o.id} title={`${o.id} — ${o.productTitle}`} sub={`${o.customerName} · ${o.status==='delivered'?'Delivered':'Confirmed'}`} right={<span className="font-black text-sm">{formatTaka(o.totalAmount)}</span>}/>)):<Empty text="No delivery orders"/>}
      </Section>

      <Section icon={<RefreshCw className="w-5 h-5"/>} title="4. Refund" sub={`${bn(refundClaims.length)} requests total`} action={<button className={btn} onClick={()=>onSwitchTab('refunds')}>View refunds</button>}>
        {refundClaims.length?refundClaims.slice(0,8).map(r=>(<Row key={r.id} title={`${r.orderId} — ${r.customerName}`} sub={`${r.issueType} · ${r.status}`} right={<span className="font-black text-sm">{formatTaka(r.refundAmount??r.requestedAmount)}</span>}/>)):<Empty text="No refund requests"/>}
      </Section>

      <Section icon={<Users className="w-5 h-5"/>} title="5. Agents" sub={`Applications ${bn(agentApplications.length)} · Pending ${bn(pendingAgents.length)}`} action={<button className={btn} onClick={()=>onSwitchTab('agents')}>View agents</button>}>
        {agentApplications.length?agentApplications.slice(0,8).map(a=>(<Row key={a.id} title={`${a.shopName} — ${a.userName}`} sub={`${a.shopCategory} · ${a.status}`}/>)):<Empty text="No agent applications"/>}
      </Section>

      <Section icon={<AlertTriangle className="w-5 h-5"/>} title="6. Damage Report" sub={`Tickets ${bn(damageTickets.length)} · Damage refunds ${bn(damagedRefunds.length)}`} action={<button className={btn} onClick={()=>onSwitchTab('damage')}>All tickets</button>}>
        {(damageTickets.length||damagedRefunds.length)?<>
          {damageTickets.slice(0,6).map((t:any)=>(<Row key={t.id} title={`Order ${t.orderId||'-'}`} sub={`${t.message||t.description||''} · ${t.status||''}`}/>))}
          {damagedRefunds.slice(0,6).map(r=>(<Row key={r.id} title={`Refund ${r.orderId} — ${r.customerName}`} sub={r.description} right={<span className="font-black text-sm">{formatTaka(r.refundAmount??r.requestedAmount)}</span>}/>))}
        </>:<Empty text="No damage reports"/>}
      </Section>

      <Section icon={<Edit3 className="w-5 h-5"/>} title="7. Product Edit" sub="Price, photo and stock changes update for customers in real time" action={<button className={btn} onClick={onAddProduct}>+ New Product</button>}>
        {products.length?products.map(p=>(<Row key={p.id} img={p.image} title={p.title} sub={`${formatTaka(p.price)} · Stock ${bn(p.stockLeft??0)}`} right={<span className="flex gap-1.5">
          <button className={ghost} onClick={()=>onEditProduct?.(p)}>Edit</button>
          <button className="px-2.5 py-1.5 rounded-full bg-rose-500/15 text-rose-300 cursor-pointer" aria-label="Delete" onClick={()=>{if(confirm('Delete this product?'))onDeleteProduct?.(p.id)}}><Trash2 className="w-4 h-4"/></button>
        </span>}/>)):<Empty text="No products yet"/>}
      </Section>

      <Section icon={<TrendingUp className="w-5 h-5"/>} title="8. Market / Down" sub="Real data: product views + orders and sales">
        <h5 className="text-sm font-black text-emerald-600 flex items-center gap-1.5"><TrendingUp className="w-4 h-4"/> Top market</h5>
        {market.slice(0,8).map(m=>(<Row key={m.p.id} img={m.p.image} title={m.p.title} sub={`${bn(m.views)} views · ${bn(m.count)} orders · ${bn(m.units)} sold`} right={<span className="font-black text-sm">{formatTaka(m.rev)}</span>}/>))}
        <h5 className="text-sm font-black text-rose-600 flex items-center gap-1.5 mt-5"><TrendingDown className="w-4 h-4"/> Down (low views / low sales)</h5>
        {down.map(m=>(<Row key={m.p.id} img={m.p.image} title={m.p.title} sub={`${bn(m.views)} views · ${bn(m.units)} sold · Stock ${bn(m.p.stockLeft??0)}`} right={<button className={ghost} onClick={()=>onEditProduct?.(m.p)}>Edit</button>}/>))}
      </Section>
    </div>
  );
};
