import React, { useState } from 'react';
import type { PaymentGroup } from '../utils/paymentSplits';
import { formatTaka, toBengaliNumber, isRealBdNumber } from '../utils/bengali';

interface Props {
  groups: PaymentGroup[];
  method: 'bkash' | 'nagad';
  shopBkash?: string;
  shopNagad?: string;
  isBn: boolean;
}

export const PaymentSplitNotice: React.FC<Props> = ({ groups, method, shopBkash, shopNagad, isBn }) => {
  const [copied, setCopied] = useState('');
  const label = method === 'bkash' ? (isBn ? 'বিকাশে' : 'bKash') : isBn ? 'নগদে' : 'Nagad';
  const rawShopNumber = method === 'bkash' ? shopBkash : shopNagad;
  const shopNumber = isRealBdNumber(rawShopNumber) ? rawShopNumber : undefined;
  const copy = (num?: string) => {
    if (!num) return;
    navigator.clipboard?.writeText(num.replace(/\D/g, '')).catch(() => {});
    setCopied(num);
    setTimeout(() => setCopied(''), 1500);
  };
  const row = (text: string, num?: string, key?: string) => (
    <div key={key} className="flex items-center justify-between gap-2 bg-white dark:bg-slate-900 rounded-lg px-2.5 py-2 border border-slate-200 dark:border-slate-700">
      <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">{text}</span>
      {num ? (
        <button type="button" onClick={() => copy(num)} className="shrink-0 text-[11px] font-extrabold text-[#fb7701] cursor-pointer">
          {copied === num ? '✓ কপি হয়েছে' : num}
        </button>
      ) : (
        <span className="text-[11px] text-red-500 font-bold">{isBn ? 'নম্বর এখনো সেট করা হয়নি — ক্যাশ অন ডেলিভারি নিন' : 'Number not set yet — please use Cash on Delivery'}</span>
      )}
    </div>
  );
  return (
    <div className="space-y-2">
      {groups.map((g) => (
        <div key={g.ownerId} className="space-y-1.5">
          <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
            {g.ownerName} — {isBn ? 'মোট' : 'Total'} {formatTaka(g.subtotal)}
          </p>
          {g.ownerId === 'admin' &&
            row(`${label} ${isBn ? 'পাঠান' : 'send'} ${formatTaka(g.adminAmount)}:`, shopNumber, 'admin')}
          {g.ownerId !== 'admin' && g.adminAmount > 0 &&
            row(
              `${isBn ? 'এডমিনের' : 'Admin'} ${toBengaliNumber(g.commissionPercent)}% = ${formatTaka(g.adminAmount)} ${label} ${isBn ? 'পাঠান' : 'send'}:`,
              shopNumber,
              'commission'
            )}
          {g.ownerId !== 'admin' && g.agentAmount > 0 &&
            row(
              `${isBn ? 'এজেন্টের' : 'Agent'} ${formatTaka(g.agentAmount)} ${label} ${isBn ? 'পাঠান' : 'send'}:`,
              isRealBdNumber(method === 'bkash' ? g.bkashNumber : g.nagadNumber) ? (method === 'bkash' ? g.bkashNumber : g.nagadNumber) : undefined,
              'agent'
            )}
        </div>
      ))}
      <p className="text-[10px] text-slate-500">{isBn ? 'নম্বরে চাপ দিলে কপি হবে। ডেলিভারি চার্জ থাকলে তা এডমিনের নম্বরে যোগ করে পাঠান।' : 'Tap a number to copy. Add any delivery charge to the admin number.'}</p>
      <p className="text-[10px] font-bold text-red-600 dark:text-red-400">🔒 {isBn
        ? 'সতর্কতা: বিকাশ/নগদ PIN বা OTP কাউকে দেবেন না। দোকানের কেউ কখনো PIN/OTP চাইবে না। শুধু উপরের নম্বরে টাকা পাঠিয়ে TrxID দিন।'
        : 'Warning: never share your bKash/Nagad PIN or OTP with anyone. Our staff will never ask. Only send money to the number above and enter the TrxID.'}</p>
    </div>
  );
};
