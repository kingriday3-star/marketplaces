import React, { useEffect, useState } from 'react';
import type { AgentPermissions, User, Product, Order } from '../types';
import { DEFAULT_AGENT_PERMISSIONS } from '../types';
import { toBengaliNumber, formatTaka } from '../utils/bengali';
import {
  fetchAdminAgents,
  createAdminAgent,
  updateAdminAgent,
  deleteAdminAgent
} from '../utils/realtimeClient';

const PERMISSION_LABELS: Array<{ key: keyof AgentPermissions; label: string }> = [
  { key: 'addEditProducts', label: 'পণ্য যোগ/সম্পাদনা' },
  { key: 'deleteProducts', label: 'পণ্য মুছা' },
  { key: 'changePrice', label: 'দাম/ডিসকাউন্ট বদলানো' },
  { key: 'viewOrders', label: 'অর্ডার দেখা' },
  { key: 'manageOrders', label: 'অর্ডার পরিবর্তন (স্ট্যাটাস)' },
  { key: 'viewCustomerInfo', label: 'কাস্টমার তথ্য দেখা' }
];

const inputCls =
  'w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white';

export const AgentManagement: React.FC<{ products?: Product[]; orders?: Order[] }> = ({ products = [], orders = [] }) => {
  const [agents, setAgents] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [shopName, setShopName] = useState('');
  const [bkash, setBkash] = useState('');
  const [nagad, setNagad] = useState('');
  const [percent, setPercent] = useState('10');
  const [perms, setPerms] = useState<AgentPermissions>({ ...DEFAULT_AGENT_PERMISSIONS });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    const list = await fetchAdminAgents();
    if (list) setAgents(list);
    setLoading(false);
  };
  useEffect(() => {
    void load();
  }, []);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setIdentifier('');
    setPassword('');
    setShopName('');
    setBkash('');
    setNagad('');
    setPercent('10');
    setPerms({ ...DEFAULT_AGENT_PERMISSIONS });
    setError('');
  };

  const startEdit = (a: User) => {
    setEditingId(a.id);
    setName(a.name);
    setIdentifier(a.identifier);
    setPassword('');
    setShopName(a.shopName || '');
    setBkash(a.bkashNumber || '');
    setNagad(a.nagadNumber || '');
    setPercent(String(a.commissionPercent ?? 0));
    setPerms({ ...DEFAULT_AGENT_PERMISSIONS, ...(a.permissions || {}) });
    setError('');
    setSuccess('');
  };

  const validatePhone = (v: string, label: string): string | null => {
    const digits = v.replace(/\D/g, '').replace(/^880/, '0');
    if (v.trim() && !/^01[3-9]\d{8}$/.test(digits)) {
      return `সঠিক ১১ সংখ্যার ${label} নম্বর দিন (যেমন: 017xxxxxxxx)।`;
    }
    return null;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    const pct = Number(percent);
    if (!name.trim()) return setError('এজেন্টের নাম দিন।');
    if (!editingId && !identifier.trim()) return setError('এজেন্টের ইমেইল বা মোবাইল নম্বর দিন।');
    if (!editingId && password.length < 6) return setError('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।');
    if (editingId && password && password.length < 6) return setError('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।');
    const phoneErr = validatePhone(bkash, 'বিকাশ') || validatePhone(nagad, 'নগদ');
    if (phoneErr) return setError(phoneErr);
    if (Number.isNaN(pct) || pct < 0 || pct > 100) return setError('আপনার পার্সেন্টেজ ০ থেকে ১০০-এর মধ্যে দিন।');

    setSaving(true);
    const payload = {
      name: name.trim(),
      shopName: shopName.trim(),
      bkashNumber: bkash.trim(),
      nagadNumber: nagad.trim(),
      commissionPercent: Math.round(pct),
      permissions: perms,
      ...(password ? { password } : {})
    };
    const res = editingId
      ? await updateAdminAgent(editingId, payload)
      : await createAdminAgent({ ...payload, identifier: identifier.trim(), password });
    setSaving(false);
    if (res.error) return setError(res.error);
    setSuccess(editingId ? 'এজেন্ট আপডেট হয়েছে ✅' : 'নতুন এজেন্ট যোগ হয়েছে ✅ এখন সে এই ইমেইল/নম্বর আর পাসওয়ার্ড দিয়ে লগইন করতে পারবে।');
    resetForm();
    await load();
  };

  const toggleDisabled = async (a: User) => {
    const res = await updateAdminAgent(a.id, { isDisabled: !a.isDisabled });
    if (res.error) setError(res.error);
    await load();
  };

  const remove = async (a: User) => {
    if (!window.confirm(`"${a.name}" এজেন্টকে মুছে ফেলবেন? তার পণ্য থেকে যাবে।`)) return;
    const res = await deleteAdminAgent(a.id);
    if (res.error) setError(res.error);
    await load();
  };

  return (
    <div className="space-y-3">
      <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-2xl text-xs text-emerald-900 dark:text-emerald-200">
        <h5 className="font-bold mb-1">👥 আমার এজেন্ট (নিজে যোগ করুন)</h5>
        <p className="text-[11px] leading-relaxed">
          এখানে এজেন্ট যোগ করে তার বিকাশ/নগদ নম্বর আর আপনার পার্সেন্টেজ ঠিক করে দিন। যার পণ্য বিক্রি হবে,
          আপনার পার্সেন্টেজের টাকা আপনার বিকাশে আর বাকি টাকা এজেন্টের বিকাশে যাবে। যেটুকু access দেবেন,
          এজেন্ট শুধু সেটুকুই করতে পারবে।
        </p>
      </div>

      <form onSubmit={handleSave} className="p-4 bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3">
        <h5 className="font-bold text-sm text-slate-900 dark:text-white">
          {editingId ? '✏️ এজেন্ট সম্পাদনা' : '➕ নতুন এজেন্ট যোগ করুন'}
        </h5>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
            এজেন্টের নাম *
            <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="যেমন: রফিকুল ইসলাম" />
          </label>
          <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
            দোকানের নাম
            <input className={inputCls} value={shopName} onChange={(e) => setShopName(e.target.value)} placeholder="যেমন: রফিক গ্যাজেট জোন" />
          </label>
          <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
            লগইন ইমেইল / মোবাইল নম্বর *
            <input
              className={inputCls}
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="017xxxxxxxx বা email@gmail.com"
              disabled={Boolean(editingId)}
            />
          </label>
          <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
            পাসওয়ার্ড {editingId ? '(বদলাতে চাইলে লিখুন)' : '*'}
            <input className={inputCls} type="text" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="কমপক্ষে ৬ অক্ষর" />
          </label>
          <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
            এজেন্টের বিকাশ নম্বর
            <input className={inputCls} value={bkash} onChange={(e) => setBkash(e.target.value)} placeholder="017xxxxxxxx" inputMode="numeric" />
          </label>
          <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
            এজেন্টের নগদ নম্বর
            <input className={inputCls} value={nagad} onChange={(e) => setNagad(e.target.value)} placeholder="017xxxxxxxx" inputMode="numeric" />
          </label>
          <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
            আমার পার্সেন্টেজ (%) — আমি রাখবো
            <input className={inputCls} value={percent} onChange={(e) => setPercent(e.target.value)} placeholder="যেমন: 10" inputMode="numeric" />
            <span className="block mt-1 font-normal text-[11px] text-slate-500">
              যেমন ১০ দিলে ১০০০৳ পণ্যে আপনার ১০০৳, এজেন্টের ৯০০৳। ০ দিলে সব টাকা এজেন্টের।
            </span>
          </label>
        </div>

        <div>
          <p className="text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">এজেন্টকে কি কি access দেবেন?</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {PERMISSION_LABELS.map(({ key, label }) => (
              <label key={key} className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-700/50 rounded-xl px-2.5 py-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={perms[key]}
                  onChange={(e) => setPerms((prev) => ({ ...prev, [key]: e.target.checked }))}
                  className="w-4 h-4 accent-[#fb7701]"
                />
                {label}
              </label>
            ))}
          </div>
        </div>

        {error && <p className="text-xs font-bold text-red-600 bg-red-50 dark:bg-red-950/40 rounded-xl px-3 py-2">{error}</p>}
        {success && <p className="text-xs font-bold text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 rounded-xl px-3 py-2">{success}</p>}

        <div className="flex gap-2">
          <button type="submit" disabled={saving} className="px-5 py-2.5 bg-[#fb7701] hover:bg-[#e56a00] disabled:opacity-50 text-white font-bold text-sm rounded-xl cursor-pointer">
            {saving ? 'সেভ হচ্ছে…' : editingId ? 'আপডেট করুন' : 'এজেন্ট যোগ করুন'}
          </button>
          {editingId && (
            <button type="button" onClick={resetForm} className="px-4 py-2.5 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-sm rounded-xl cursor-pointer">
              বাতিল
            </button>
          )}
        </div>
      </form>

      {loading ? (
        <p className="text-xs text-slate-500 text-center py-4">এজেন্টের তালিকা লোড হচ্ছে…</p>
      ) : agents.length === 0 ? (
        <p className="text-xs text-slate-500 text-center py-4 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700">
          এখনো কোনো এজেন্ট যোগ করেননি। উপরের ফর্মে প্রথম এজেন্ট যোগ করুন।
        </p>
      ) : (
        <div className="space-y-2.5">
          {agents.map((a) => (
            <div key={a.id} className="p-4 bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-1.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h5 className="font-bold text-sm text-slate-900 dark:text-white">
                  {a.shopName || a.name} <span className="font-normal text-xs text-slate-500">({a.name})</span>
                </h5>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${a.isDisabled ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-800'}`}>
                  {a.isDisabled ? 'বন্ধ করা আছে' : 'চালু আছে'}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                লগইন: <span className="font-mono">{a.identifier}</span> · আমার পার্সেন্টেজ:{' '}
                <strong>{toBengaliNumber(a.commissionPercent ?? 0)}%</strong>
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                বিকাশ: <span className="font-mono">{a.bkashNumber || 'দেওয়া হয়নি'}</span> · নগদ:{' '}
                <span className="font-mono">{a.nagadNumber || 'দেওয়া হয়নি'}</span>
              </p>
              {(() => {
                const myProductCount = products.filter((p) => p.sellerId === a.id).length;
                const splits = orders
                  .filter((o) => o.status !== 'cancelled')
                  .flatMap((o) => (o.paymentSplits || []).filter((sp) => sp.ownerId === a.id));
                const sales = splits.reduce((sum, sp) => sum + sp.subtotal, 0);
                const myCommission = splits.reduce((sum, sp) => sum + sp.adminAmount, 0);
                const agentEarned = splits.reduce((sum, sp) => sum + sp.agentAmount, 0);
                return (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center pt-1">
                    <div className="p-2 bg-slate-50 dark:bg-slate-700/50 rounded-xl">
                      <div className="font-black text-sm">{toBengaliNumber(myProductCount)}</div>
                      <div className="text-[10px] font-bold text-slate-500">তার পণ্য</div>
                    </div>
                    <div className="p-2 bg-slate-50 dark:bg-slate-700/50 rounded-xl">
                      <div className="font-black text-sm">{toBengaliNumber(splits.length)}</div>
                      <div className="text-[10px] font-bold text-slate-500">অর্ডার</div>
                    </div>
                    <div className="p-2 bg-emerald-50 dark:bg-emerald-950/30 rounded-xl">
                      <div className="font-black text-sm text-emerald-700 dark:text-emerald-300">{formatTaka(myCommission)}</div>
                      <div className="text-[10px] font-bold text-slate-500">আমার কমিশন (মোট বিক্রি {formatTaka(sales)})</div>
                    </div>
                    <div className="p-2 bg-purple-50 dark:bg-purple-950/30 rounded-xl">
                      <div className="font-black text-sm text-purple-700 dark:text-purple-300">{formatTaka(agentEarned)}</div>
                      <div className="text-[10px] font-bold text-slate-500">এজেন্ট পেয়েছে</div>
                    </div>
                  </div>
                );
              })()}
              <p className="text-[11px] text-slate-500">
                Access:{' '}
                {PERMISSION_LABELS.filter(({ key }) => a.permissions?.[key]).map(({ label }) => label).join(', ') || 'কিছুই না'}
              </p>
              <div className="flex gap-2 pt-1 flex-wrap">
                <button onClick={() => startEdit(a)} className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold text-xs rounded-lg cursor-pointer">সম্পাদনা</button>
                <button onClick={() => void toggleDisabled(a)} className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-700 font-bold text-xs rounded-lg cursor-pointer">
                  {a.isDisabled ? 'চালু করুন' : 'বন্ধ করুন'}
                </button>
                <button onClick={() => void remove(a)} className="px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 font-bold text-xs rounded-lg cursor-pointer">মুছে ফেলুন</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
