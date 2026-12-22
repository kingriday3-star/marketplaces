import React, { useEffect, useState } from 'react';
import { Users, Gift, Ticket, Save } from 'lucide-react';
import { referralFetch } from '../utils/referral';

export const AdminReferralDashboard: React.FC = () => {
  const [data, setData] = useState<any>(null);
  const [form, setForm] = useState({ enabled: true, rewardAmount: 50, minOrder: 500, expiryDays: 30 });
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    const r = await referralFetch('/api/admin/referral');
    if (r.ok) { setData(r); setForm({ enabled: r.settings.enabled, rewardAmount: r.settings.rewardAmount, minOrder: r.settings.minOrder, expiryDays: r.settings.expiryDays }); }
    else setMsg(r.error || 'তথ্য আনা যায়নি');
  };
  useEffect(() => { load(); }, []);

  const save = async () => {
    setSaving(true); setMsg('');
    const r = await referralFetch('/api/admin/referral/settings', { method: 'PUT', body: JSON.stringify(form) });
    setSaving(false);
    setMsg(r.ok ? '✅ সেভ হয়েছে' : (r.error || 'সেভ হয়নি'));
    if (r.ok) load();
  };
  const toggleDisable = async (id: string, disabled: boolean) => {
    await referralFetch(`/api/admin/referral/users/${id}/disable`, { method: 'POST', body: JSON.stringify({ disabled }) });
    load();
  };

  if (!data) return <div className="p-4 text-sm font-bold">{msg || 'লোড হচ্ছে…'}</div>;
  const st = data.stats;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
        {[
          [st.totalReferrals, 'মোট referral'],
          [st.couponsGiven, 'কুপন দেওয়া হয়েছে'],
          [st.couponsUsed, 'কুপন ব্যবহার হয়েছে'],
          [`৳${st.totalDiscountUsed}`, 'ছাড় গেছে (ব্যবহারে)']
        ].map(([v, l]) => (
          <div key={String(l)} className="bg-orange-50 dark:bg-slate-800 rounded-xl py-3 px-2">
            <div className="text-lg font-black text-[#fb7701]">{v}</div><div className="text-[11px] font-bold text-slate-500">{l}</div>
          </div>
        ))}
      </div>
      <p className="text-xs text-slate-500">মনে রাখবেন: কুপনের ছাড় আপনার পকেট থেকে যাবে। মোট দেওয়া কুপনের মূল্য ৳{st.totalDiscountGiven}।</p>

      <div className="border border-slate-200 dark:border-slate-700 rounded-2xl p-4 space-y-3">
        <h3 className="text-sm font-black flex items-center gap-1.5"><Gift className="w-4 h-4 text-[#fb7701]" />Referral সেটিংস</h3>
        <label className="flex items-center justify-between gap-3 text-sm font-bold">
          অফার চালু
          <input type="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} className="w-5 h-5 accent-[#fb7701]" />
        </label>
        {([
          ['rewardAmount', 'পুরস্কার কুপন (৳ ছাড়)'],
          ['minOrder', 'কমপক্ষে অর্ডার (৳)'],
          ['expiryDays', 'কুপনের মেয়াদ (দিন)']
        ] as const).map(([key, label]) => (
          <label key={key} className="flex items-center justify-between gap-3 text-sm font-bold">
            {label}
            <input type="number" min={0} value={form[key]} onChange={(e) => setForm({ ...form, [key]: Number(e.target.value) })} className="w-28 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm font-black text-right" />
          </label>
        ))}
        <button type="button" disabled={saving} onClick={save} className="w-full py-2.5 rounded-xl bg-[#fb7701] disabled:opacity-50 text-white text-sm font-black flex items-center justify-center gap-1.5 cursor-pointer">
          <Save className="w-4 h-4" />{saving ? 'সেভ হচ্ছে…' : 'সেভ করুন'}
        </button>
        {msg && <p className="text-xs font-bold">{msg}</p>}
      </div>

      <div className="border border-slate-200 dark:border-slate-700 rounded-2xl p-4 space-y-2">
        <h3 className="text-sm font-black flex items-center gap-1.5"><Users className="w-4 h-4 text-[#fb7701]" />Referral তালিকা</h3>
        {data.referrals.length === 0 ? <p className="text-xs text-slate-500">এখনো কোনো referral হয়নি।</p> :
          data.referrals.map((r: any) => (
            <div key={r.id} className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0 text-sm">
              <div className="min-w-0"><span className="font-bold">{r.inviterName}</span> → <span className="font-bold">{r.inviteeName}</span>
                <div className="text-[11px] text-slate-500">{new Date(r.createdAt).toLocaleString('bn-BD')} · {r.source === 'signup' ? 'নতুন signup' : 'আগের user'}</div></div>
              <span className="font-black text-emerald-600 shrink-0">৳{r.rewardAmount} ×2</span>
            </div>
          ))}
      </div>

      <div className="border border-slate-200 dark:border-slate-700 rounded-2xl p-4 space-y-2">
        <h3 className="text-sm font-black flex items-center gap-1.5"><Ticket className="w-4 h-4 text-[#fb7701]" />User ও abuse বন্ধ</h3>
        {data.users.map((u: any) => (
          <div key={u.id} className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0 text-sm">
            <div className="min-w-0">
              <div className="font-bold truncate">{u.name} <span className="text-[11px] text-slate-500">({u.identifier})</span></div>
              <div className="text-[11px] text-slate-500">কোড: {u.referralCode || '-'} · invite করেছে: {u.invited} জন{u.referralDisabled ? ' · ⛔ বন্ধ' : ''}</div>
            </div>
            <button type="button" onClick={() => toggleDisable(u.id, !u.referralDisabled)} className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-black cursor-pointer ${u.referralDisabled ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
              {u.referralDisabled ? 'চালু করুন' : 'বন্ধ করুন'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
