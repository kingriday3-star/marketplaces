import React, { useEffect, useMemo, useState } from 'react';
import { Package, Clock, Truck, RefreshCw, Users, AlertTriangle, Edit3, TrendingUp, TrendingDown, Plus, ShoppingBag, Wallet, Activity, Trash2 } from 'lucide-react';
import { Product, Order, AgentApplication, RefundClaim } from '../types';
import { formatTaka, toBengaliNumber } from '../utils/bengali';
import { referralFetch } from '../utils/referral';

type Tab = 'analytics'|'products'|'orders'|'agents'|'approvals'|'refunds'|'history'|'damage';
interface Props {
  orders: Order[]; products: Product[]; agentApplications: AgentApplication[]; refundClaims: RefundClaim[];
  onExportCSV: (o?: Order[], f?: string) => void; onAddProduct: () => void;
  onSwitchTab: (t: Tab) => void; onEditProduct?: (p: Product) => void; onDeleteProduct?: (id: string) => void;
}
const bn = (n: number) => toBengaliNumber(Math.round(n));
const Section: React.FC<{icon: React.ReactNode; title: string; sub?: string; action?: React.ReactNode; children: React.ReactNode}> = ({icon,title,sub,action,children}) => (
  <section className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
    <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="w-9 h-9 rounded-xl bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-300 flex items-center justify-center shrink-0">{icon}</span>
        <div className="min-w-0"><h4 className="font-black text-slate-900 dark:text-white truncate">{title}</h4>{sub && <p className="text-[11px] text-slate-500 truncate">{sub}</p>}</div>
      </div>{action}
    </div>
    <div className="p-4 sm:p-5">{children}</div>
  </section>
);
const Empty = ({text}:{text:string}) => <p className="text-sm text-slate-500 py-3 text-center">{text}</p>;
const Row: React.FC<{img?:string; title:string; sub?:string; right?:React.ReactNode}> = ({img,title,sub,right}) => (
  <div className="flex items-center gap-3 py-2 border-b border-slate-100 dark:border-slate-800 last:border-0">
    {img ? <img src={img} alt="" className="w-11 h-11 rounded-xl object-cover shrink-0" /> : <span className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0"><Package className="w-5 h-5 text-slate-400"/></span>}
    <div className="flex-1 min-w-0"><div className="text-sm font-bold truncate">{title}</div>{sub && <div className="text-[11px] text-slate-500 truncate">{sub}</div>}</div>
    {right}
  </div>
);
const btn = "px-3 py-1.5 rounded-full bg-violet-600 text-white text-xs font-black cursor-pointer shrink-0";
const ghost = "px-3 py-1.5 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-black cursor-pointer shrink-0";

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
    ...orders.slice(0,5).map(o=>({at:o.createdAt,text:`অর্ডার ${o.id} — ${o.productTitle}`,sub:`${o.status} · ${formatTaka(o.totalAmount)}`})),
    ...refundClaims.slice(0,3).map(r=>({at:r.createdAt,text:`রিফান্ড আবেদন — ${r.orderId}`,sub:r.status})),
    ...damageTickets.slice(0,3).map((t:any)=>({at:t.createdAt,text:`ড্যামেজ রিপোর্ট — ${t.orderId||''}`,sub:t.status||''})),
  ].sort((a,b)=>new Date(b.at).getTime()-new Date(a.at).getTime()).slice(0,6);
  const stats = [
    {label:'মোট বিক্রি (বাতিল ছাড়া)', value:formatTaka(revenue), icon:<Wallet className="w-5 h-5"/>},
    {label:'মোট অর্ডার', value:bn(orders.length), icon:<ShoppingBag className="w-5 h-5"/>},
    {label:'প্রোডাক্ট', value:bn(products.length), icon:<Package className="w-5 h-5"/>},
    {label:'পেন্ডিং অর্ডার', value:bn(pendingOrders.length), icon:<Clock className="w-5 h-5"/>},
  ];
  return (
    <div className="space-y-4">
      <div className="rounded-3xl bg-gradient-to-r from-violet-700 via-indigo-600 to-blue-600 text-white p-5 sm:p-6 shadow-lg">
        <p className="text-xs font-bold opacity-80">Market places · এডমিন ড্যাশবোর্ড</p>
        <h3 className="text-xl sm:text-2xl font-black mt-1">আসসালামু আলাইকুম, আপনার দোকানের আজকের হিসাব</h3>
        <p className="text-sm opacity-90 mt-1">রিয়েল টাইম আপডেট চালু আছে — প্রোডাক্ট বদলালে কাস্টমার সাথে সাথে দেখবে।</p>
        <button onClick={onAddProduct} className="mt-4 px-4 py-2 rounded-full bg-white text-indigo-700 text-sm font-black inline-flex items-center gap-1.5 cursor-pointer"><Plus className="w-4 h-4"/> নতুন প্রোডাক্ট যোগ করুন</button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {stats.map(s=>(<div key={s.label} className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <span className="w-10 h-10 rounded-2xl bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-300 flex items-center justify-center">{s.icon}</span>
          <div className="text-xl font-black mt-3 tabular-nums">{s.value}</div><div className="text-[11px] text-slate-500 font-bold mt-0.5">{s.label}</div>
        </div>))}
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-sm">
          <h4 className="font-black">শেষ ৭ দিনের বিক্রি</h4><p className="text-[11px] text-slate-500">আসল অর্ডার থেকে, বাতিল অর্ডার বাদে</p>
          <div className="flex items-end gap-2 h-36 mt-4">
            {days.map(d=>(<div key={d.label} className="flex-1 flex flex-col items-center gap-1.5 min-w-0">
              <span className="text-[10px] font-bold text-slate-500 tabular-nums">{d.value?formatTaka(d.value):'০'}</span>
              <div className="w-full max-w-10 rounded-t-xl bg-gradient-to-t from-violet-600 to-blue-500" style={{height:`${Math.max(4,(d.value/maxDay)*100)}%`}}/>
              <span className="text-[10px] text-slate-500">{d.label}</span></div>))}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-sm">
          <h4 className="font-black flex items-center gap-2"><Activity className="w-4 h-4 text-violet-600"/> সাম্প্রতিক কাজ</h4>
          {activity.length?activity.map((a,i)=>(<div key={i} className="py-2 border-b border-slate-100 dark:border-slate-800 last:border-0">
            <div className="text-xs font-bold truncate">{a.text}</div><div className="text-[11px] text-slate-500">{a.sub} · {new Date(a.at).toLocaleString('bn-BD')}</div></div>)):<Empty text="এখনো কোনো কাজ নেই"/>}
        </div>
      </div>

      <Section icon={<Package className="w-5 h-5"/>} title="১. প্রোডাক্ট" sub={`মোট ${bn(products.length)}টি প্রোডাক্ট`} action={<button className={btn} onClick={()=>onSwitchTab('products')}>সব দেখুন</button>}>
        {products.length?products.slice(0,8).map(p=>(<Row key={p.id} img={p.image} title={p.title} sub={`${p.category} · স্টক ${bn(p.stockLeft??0)}`} right={<span className="font-black text-sm">{formatTaka(p.price)}</span>}/>)):<Empty text="কোনো প্রোডাক্ট নেই"/>}
      </Section>

      <Section icon={<Clock className="w-5 h-5"/>} title="২. পেন্ডিং" sub={`অর্ডার ${bn(pendingOrders.length)} · প্রোডাক্ট অনুমোদন ${bn(pendingProducts.length)} · এজেন্ট ${bn(pendingAgents.length)}`} action={<button className={btn} onClick={()=>onSwitchTab('orders')}>অর্ডার দেখুন</button>}>
        {pendingOrders.length?pendingOrders.slice(0,8).map(o=>(<Row key={o.id} title={`${o.id} — ${o.productTitle}`} sub={`${o.customerName} · ${o.district}`} right={<span className="font-black text-sm">{formatTaka(o.totalAmount)}</span>}/>)):<Empty text="পেন্ডিং অর্ডার নেই"/>}
        {pendingProducts.length>0 && <button className={`${ghost} mt-2`} onClick={()=>onSwitchTab('approvals')}>পণ্য অনুমোদন ({bn(pendingProducts.length)})</button>}
      </Section>

      <Section icon={<Truck className="w-5 h-5"/>} title="৩. ডেলিভারি" sub={`নিশ্চিত/ডেলিভারি হয়েছে ${bn(deliveryOrders.length)}টি`} action={<button className={btn} onClick={()=>onSwitchTab('orders')}>সব অর্ডার</button>}>
        {deliveryOrders.length?deliveryOrders.slice(0,8).map(o=>(<Row key={o.id} title={`${o.id} — ${o.productTitle}`} sub={`${o.customerName} · ${o.status==='delivered'?'ডেলিভারি হয়েছে':'নিশ্চিত হয়েছে'}`} right={<span className="font-black text-sm">{formatTaka(o.totalAmount)}</span>}/>)):<Empty text="ডেলিভারির অর্ডার নেই"/>}
      </Section>

      <Section icon={<RefreshCw className="w-5 h-5"/>} title="৪. রিফান্ড" sub={`মোট আবেদন ${bn(refundClaims.length)}টি`} action={<button className={btn} onClick={()=>onSwitchTab('refunds')}>রিফান্ড দেখুন</button>}>
        {refundClaims.length?refundClaims.slice(0,8).map(r=>(<Row key={r.id} title={`${r.orderId} — ${r.customerName}`} sub={`${r.issueType} · ${r.status}`} right={<span className="font-black text-sm">{formatTaka(r.refundAmount??r.requestedAmount)}</span>}/>)):<Empty text="রিফান্ড আবেদন নেই"/>}
      </Section>

      <Section icon={<Users className="w-5 h-5"/>} title="৫. এজেন্ট" sub={`আবেদন ${bn(agentApplications.length)}টি · পেন্ডিং ${bn(pendingAgents.length)}টি`} action={<button className={btn} onClick={()=>onSwitchTab('agents')}>এজেন্ট দেখুন</button>}>
        {agentApplications.length?agentApplications.slice(0,8).map(a=>(<Row key={a.id} title={`${a.shopName} — ${a.userName}`} sub={`${a.shopCategory} · ${a.status}`}/>)):<Empty text="এজেন্ট আবেদন নেই"/>}
      </Section>

      <Section icon={<AlertTriangle className="w-5 h-5"/>} title="৬. ড্যামেজ রিপোর্ট" sub={`টিকেট ${bn(damageTickets.length)}টি · ড্যামেজ রিফান্ড ${bn(damagedRefunds.length)}টি`} action={<button className={btn} onClick={()=>onSwitchTab('damage')}>সব টিকেট</button>}>
        {(damageTickets.length||damagedRefunds.length)?<>
          {damageTickets.slice(0,6).map((t:any)=>(<Row key={t.id} title={`অর্ডার ${t.orderId||'-'}`} sub={`${t.message||t.description||''} · ${t.status||''}`}/>))}
          {damagedRefunds.slice(0,6).map(r=>(<Row key={r.id} title={`রিফান্ড ${r.orderId} — ${r.customerName}`} sub={r.description} right={<span className="font-black text-sm">{formatTaka(r.refundAmount??r.requestedAmount)}</span>}/>))}
        </>:<Empty text="ড্যামেজ রিপোর্ট নেই"/>}
      </Section>

      <Section icon={<Edit3 className="w-5 h-5"/>} title="৭. প্রোডাক্ট চেঞ্জ/এডিটিং" sub="দাম, ছবি, স্টক বদলালে কাস্টমার রিয়েল টাইমে দেখবে" action={<button className={btn} onClick={onAddProduct}>+ নতুন প্রোডাক্ট</button>}>
        {products.length?products.map(p=>(<Row key={p.id} img={p.image} title={p.title} sub={`${formatTaka(p.price)} · স্টক ${bn(p.stockLeft??0)}`} right={<span className="flex gap-1.5">
          <button className={ghost} onClick={()=>onEditProduct?.(p)}>এডিট</button>
          <button className="px-2.5 py-1.5 rounded-full bg-rose-50 text-rose-600 cursor-pointer" aria-label="মুছুন" onClick={()=>{if(confirm('এই প্রোডাক্ট মুছে ফেলবেন?'))onDeleteProduct?.(p.id)}}><Trash2 className="w-4 h-4"/></button>
        </span>}/>)):<Empty text="কোনো প্রোডাক্ট নেই"/>}
      </Section>

      <Section icon={<TrendingUp className="w-5 h-5"/>} title="৮. কোন প্রোডাক্ট কত মার্কেট পাইছে / কোনটা ডাউনে আছে" sub="আসল হিসাব: প্রোডাক্ট দেখা (view) + অর্ডারের পরিমাণ ও বিক্রি">
        <h5 className="text-sm font-black text-emerald-600 flex items-center gap-1.5"><TrendingUp className="w-4 h-4"/> বেশি মার্কেট পাইছে</h5>
        {market.slice(0,8).map(m=>(<Row key={m.p.id} img={m.p.image} title={m.p.title} sub={`দেখেছে ${bn(m.views)} বার · অর্ডার ${bn(m.count)}টি · বিক্রি ${bn(m.units)}টি`} right={<span className="font-black text-sm">{formatTaka(m.rev)}</span>}/>))}
        <h5 className="text-sm font-black text-rose-600 flex items-center gap-1.5 mt-5"><TrendingDown className="w-4 h-4"/> ডাউনে আছে (কম দেখা/কম বিক্রি)</h5>
        {down.map(m=>(<Row key={m.p.id} img={m.p.image} title={m.p.title} sub={`দেখেছে ${bn(m.views)} বার · বিক্রি ${bn(m.units)}টি · স্টক ${bn(m.p.stockLeft??0)}`} right={<button className={ghost} onClick={()=>onEditProduct?.(m.p)}>এডিট</button>}/>))}
      </Section>
    </div>
  );
};
