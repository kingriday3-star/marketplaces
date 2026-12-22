import React, { useEffect, useMemo, useState } from 'react';
import type { Order, RefundClaim, AuditEvent } from '../types';
import { formatTaka, toBengaliNumber } from '../utils/bengali';
import { getAuthToken } from '../utils/auth';
import { getLocalizedStoredProductTitle } from '../utils/i18n';
import { useSavedLanguage } from '../hooks/useSavedLanguage';

interface CustomerRow {
  phone: string;
  name: string;
  orderCount: number;
  totalSpent: number;
  lastOrderAt: string;
  deliveredCount?: number;
  segment?: string;
  segmentLabelBn?: string;
}

function authHeaders(): Record<string, string> {
  const t = getAuthToken();
  return t ? { Authorization: `Bearer ${t}` } : {};
}

async function downloadCsv(path: string, fallbackName: string): Promise<boolean> {
  try {
    const res = await fetch(path, { headers: authHeaders(), credentials: 'same-origin' });
    if (!res.ok) return false;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fallbackName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return true;
  } catch {
    return false;
  }
}

export const CustomerHistory: React.FC = () => {
  const language = useSavedLanguage();
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [refunds, setRefunds] = useState<RefundClaim[]>([]);
  const [auditLog, setAuditLog] = useState<AuditEvent[]>([]);
  const [safetyReports, setSafetyReports] = useState<any[]>([]);
  const [privacyRequests, setPrivacyRequests] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [openPhone, setOpenPhone] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const dhaka = (iso?: string) => iso
    ? new Date(iso).toLocaleString('bn-BD', { timeZone: 'Asia/Dhaka' })
    : '—';

  useEffect(() => {
    fetch('/api/admin/history', { headers: authHeaders(), credentials: 'same-origin', cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) {
          setCustomers(data.customers || []);
          setOrders(data.orders || []);
          setRefunds(data.refunds || []);
          setAuditLog(data.auditLog || []);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
    fetch('/api/safety-reports', { headers: authHeaders(), credentials: 'same-origin', cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => { if (data) { setSafetyReports(data.reports || []); setPrivacyRequests(data.privacyRequests || []); } })
      .catch(() => {});
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) => c.name.toLowerCase().includes(q) || c.phone.includes(q));
  }, [customers, search]);

  const say = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 3500);
  };

  if (loading) return <p className="text-sm text-slate-500">কাস্টমার হিস্ট্রি লোড হচ্ছে…</p>;

  return (
    <div className="space-y-3">
      {(safetyReports.length > 0 || privacyRequests.length > 0) && (
        <div className="bg-emerald-50 dark:bg-emerald-950 border border-emerald-200 dark:border-emerald-800 rounded-2xl p-4 space-y-3">
          <h3 className="text-sm font-black">🛡️ সেফটি report ও privacy অনুরোধ ({safetyReports.length + privacyRequests.length})</h3>
          {safetyReports.map((r) => (
            <div key={r.id} className="bg-white dark:bg-slate-900 rounded-xl p-3 text-xs space-y-1">
              <p className="font-black">{r.id} · {r.type} · {dhaka(r.createdAt)}</p>
              <p className="text-slate-600 dark:text-slate-300">{r.details}</p>
              <p className="text-slate-500">{r.customerName || 'অতিথি'}{r.contact ? ` · যোগাযোগ: ${r.contact}` : ''}</p>
            </div>
          ))}
          {privacyRequests.map((r) => (
            <div key={r.id} className="bg-white dark:bg-slate-900 rounded-xl p-3 text-xs space-y-1">
              <p className="font-black">{r.id} · Privacy: {r.type} · {dhaka(r.createdAt)}</p>
              {r.details && <p className="text-slate-600 dark:text-slate-300">{r.details}</p>}
              <p className="text-slate-500">{r.customerName}</p>
            </div>
          ))}
        </div>
      )}
      <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl p-3 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
        ⚠️ <b>গুরুত্বপূর্ণ:</b> এই হিস্ট্রি সার্ভারে থাকে, কিন্তু ফ্রি সার্ভার রিস্টার্ট/আপডেট হলে ডাটা মুছে যেতে পারে।
        তাই <b>নিয়মিত CSV ডাউনলোড করে নিজের ফোনে/কম্পিউটারে রেখে দিন</b> — কোনো সমস্যা বা আইনি দরকার হলে সেই ফাইলটাই প্রমাণ হিসেবে দিতে পারবেন।
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          onClick={async () => say((await downloadCsv('/api/admin/export/orders.csv', 'marketplaces-all-orders.csv')) ? '✅ সব অর্ডারের CSV ডাউনলোড হয়েছে' : 'ডাউনলোড হয়নি, আবার চেষ্টা করুন')}
          className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold rounded-xl cursor-pointer"
        >
          ⬇️ সব অর্ডারের CSV ডাউনলোড
        </button>
        <button
          onClick={async () => say((await downloadCsv('/api/admin/export/audit.csv', 'marketplaces-audit.csv')) ? '✅ হিস্ট্রি লগ CSV ডাউনলোড হয়েছে' : 'ডাউনলোড হয়নি, আবার চেষ্টা করুন')}
          className="px-4 py-2.5 bg-slate-700 hover:bg-slate-800 text-white text-sm font-bold rounded-xl cursor-pointer"
        >
          ⬇️ হিস্ট্রি লগ (কে কখন কি করেছে) CSV
        </button>
      </div>
      {notice && <p className="text-xs font-bold text-emerald-600">{notice}</p>}

      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="কাস্টমারের নাম বা মোবাইল নম্বর দিয়ে খুঁজুন…"
        className="w-full px-3 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#fb7701]"
      />

      {filtered.length === 0 && <p className="text-sm text-slate-500">কোনো কাস্টমার পাওয়া যায়নি।</p>}

      {filtered.map((c) => {
        const myOrders = orders.filter((o) => o.customerPhone.replace(/\D/g, '').slice(-10) === c.phone.slice(-10));
        const myRefunds = refunds.filter((r) => r.customerPhone.replace(/\D/g, '').slice(-10) === c.phone.slice(-10));
        const myAudit = auditLog.filter((e) => e.customerPhone && e.customerPhone.slice(-10) === c.phone.slice(-10));
        const open = openPhone === c.phone;
        return (
          <div key={c.phone} className="border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800">
            <button
              onClick={() => setOpenPhone(open ? null : c.phone)}
              className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <span className="text-sm font-bold text-slate-800 dark:text-slate-100">
                {c.name} · {c.phone}
                <span className="block text-xs font-medium text-slate-500">
                  {c.segment==='old'?'⭐ পুরনো কাস্টমার':c.segment==='new'?'🆕 নতুন কাস্টমার':'মাঝারি কাস্টমার'} · অর্ডার {toBengaliNumber(c.orderCount)}টি (ডেলিভারি {toBengaliNumber(c.deliveredCount||0)}) · মোট কেনাকাটা {formatTaka(c.totalSpent)} · শেষ অর্ডার {dhaka(c.lastOrderAt)}
                </span>
              </span>
              <span className="text-slate-400">{open ? '▲' : '▼'}</span>
            </button>
            {open && (
              <div className="px-4 pb-4 space-y-3 text-xs text-slate-700 dark:text-slate-200">
                <button
                  onClick={async () => say((await downloadCsv(`/api/admin/export/orders.csv?phone=${encodeURIComponent(c.phone)}`, `marketplaces-customer-${c.phone}.csv`)) ? '✅ এই কাস্টমারের CSV ডাউনলোড হয়েছে' : 'ডাউনলোড হয়নি')}
                  className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg cursor-pointer"
                >
                  ⬇️ এই কাস্টমারের হিস্ট্রি CSV
                </button>
                {myOrders.map((o) => (
                  <div key={o.id} className="border border-slate-100 dark:border-slate-700 rounded-lg p-2.5 space-y-0.5">
                    <p className="font-bold">অর্ডার {o.id} · অবস্থা: {o.status}</p>
                    <p>🕐 অর্ডার করেছে: {dhaka(o.createdAt)}{o.confirmedAt ? ` · কনফার্ম: ${dhaka(o.confirmedAt)}` : ''}{o.deliveredAt ? ` · ✅ ডেলিভারি পেয়েছে: ${dhaka(o.deliveredAt)}` : ''}{o.cancelledAt ? ` · বাতিল: ${dhaka(o.cancelledAt)}` : ''}</p>
                    <p>👤 {o.customerName} · 📱 {o.customerPhone}</p>
                    <p>📍 ঠিকানা: {o.deliveryAddress}, {o.district}
                      {o.location ? <> · <a className="underline text-[#fb7701] font-bold" target="_blank" rel="noreferrer" href={`https://www.google.com/maps?q=${o.location.lat},${o.location.lng}`}>Google Maps লোকেশন</a></> : null}
                    </p>
                    <p>🛍️ {(o.items && o.items.length ? o.items.map((it) => `${getLocalizedStoredProductTitle(it.productId, it.productTitle, language)} x${it.quantity} (${formatTaka(it.unitPrice)})`).join(', ') : getLocalizedStoredProductTitle(o.productId, o.productTitle, language))}</p>
                    <p>💰 মোট {formatTaka(o.totalAmount)} (পণ্য {formatTaka(o.productPrice)} + ডেলিভারি {formatTaka(o.deliveryCharge)}) · পেমেন্ট: {o.paymentMethod === 'cod' ? 'ক্যাশ অন ডেলিভারি' : o.paymentMethod === 'bkash' ? 'বিকাশ' : 'নগদ'}</p>
                    {o.paymentMethod !== 'cod' && (
                      <p>📲 যে নম্বর থেকে পাঠিয়েছে: {o.paymentSenderPhone || '—'} · Transaction ID: {o.paymentTrxId || '—'}</p>
                    )}
                    {(o.paymentSplits || []).map((sp) => (
                      <p key={sp.ownerId}>
                        টাকার ভাগ — {sp.ownerName}: এডমিন {formatTaka(sp.adminAmount)} ({toBengaliNumber(sp.commissionPercent)}%)
                        {o.paymentMethod !== 'cod' && sp.adminAmount > 0 ? ` → ${(o.paymentMethod === 'bkash' ? sp.shopBkashNumber : sp.shopNagadNumber) || 'নম্বর দেওয়া হয়নি'}` : ''}
                        {' / '}এজেন্ট {formatTaka(sp.agentAmount)}
                        {o.paymentMethod !== 'cod' && sp.agentAmount > 0 ? ` → ${(o.paymentMethod === 'bkash' ? sp.bkashNumber : sp.nagadNumber) || 'নম্বর দেওয়া হয়নি'}` : ''}
                      </p>
                    ))}
                    {o.notes && <p>নোট: {o.notes}</p>}
                    {o.cancelReason && <p>বাতিলের কারণ: {o.cancelReason}</p>}
                  </div>
                ))}
                {myRefunds.map((r) => (
                  <p key={r.id} className="text-rose-600 dark:text-rose-400">
                    ↩️ রিফান্ড {r.id} (অর্ডার {r.orderId}): {r.description} — ফেরত {formatTaka(r.refundAmount || 0)} — অবস্থা: {r.status} — আবেদন: {dhaka(r.createdAt)}{r.decidedAt ? ` — সিদ্ধান্ত: ${dhaka(r.decidedAt)}` : ''}
                  </p>
                ))}
                {myAudit.length > 0 && (
                  <div className="space-y-0.5">
                    <p className="font-bold">সময় অনুযায়ী ঘটনা:</p>
                    {myAudit.map((e) => (
                      <p key={e.id}>• {dhaka(e.at)} — {e.summary} <span className="text-slate-400">({e.actor})</span></p>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
