import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  TrendingUp,
  ShoppingBag,
  Package,
  Users,
  FileSpreadsheet,
  Plus,
  BarChart3,
  Award,
  ArrowUpRight,
  Layers,
  CheckCircle2,
  Clock
} from 'lucide-react';
import { Product, Order, AgentApplication, RefundClaim } from '../types';
import { formatTaka, formatTakaSymbol, toBengaliNumber } from '../utils/bengali';
import { getProductTitle, getCategoryName, getLocalizedStoredProductTitle } from '../utils/i18n';
import { useSavedLanguage } from '../hooks/useSavedLanguage';

interface AdminAnalyticsDashboardProps {
  orders: Order[];
  products: Product[];
  agentApplications: AgentApplication[];
  refundClaims: RefundClaim[];
  onExportCSV: (targetOrders?: Order[], filterName?: string) => void;
  onAddProduct: () => void;
  onSwitchTab: (tab: 'analytics' | 'products' | 'orders' | 'agents' | 'approvals' | 'refunds') => void;
}

type RevenueChartMode = 'daily' | 'category' | 'status';
type RevenueScope = 'valid' | 'delivered';
type TopProductSource = 'orders' | 'catalog';
type TopProductSort = 'revenue' | 'units';

interface RevenuePoint {
  key: string;
  label: string;
  fullLabel: string;
  revenue: number;
  orderCount: number;
  units: number;
  colorClass?: string;
}

interface TopProductItem {
  id: string;
  title: string;
  category: string;
  image?: string;
  units: number;
  revenue: number;
  orderCount: number;
  price: number;
  rating?: number;
  stockLeft?: number;
  sharePct: number;
}

function parseSoldCount(raw?: string): number {
  if (!raw) return 0;
  const cleaned = raw.toUpperCase().replace(/[^0-9.KM]/g, '');
  const match = cleaned.match(/([0-9]+(?:\.[0-9]+)?)\s*([KM]?)/);
  if (!match) return 0;
  const val = parseFloat(match[1]);
  if (Number.isNaN(val)) return 0;
  if (match[2] === 'K') return Math.round(val * 1000);
  if (match[2] === 'M') return Math.round(val * 1000000);
  return Math.round(val);
}

function formatShortDateBn(isoOrDateKey: string): string {
  const d = new Date(isoOrDateKey);
  if (Number.isNaN(d.getTime())) return isoOrDateKey;
  const day = toBengaliNumber(d.getDate());
  const months = ['জানু', 'ফেব্রু', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টে', 'অক্টো', 'নভে', 'ডিসে'];
  return `${day} ${months[d.getMonth()] || ''}`;
}

function formatCompactTaka(amount: number): string {
  if (amount >= 100000) {
    return `৳${toBengaliNumber((amount / 100000).toFixed(1))}L`;
  }
  if (amount >= 1000) {
    return `৳${toBengaliNumber((amount / 1000).toFixed(1))}K`;
  }
  return `৳${toBengaliNumber(Math.round(amount))}`;
}

export const AdminAnalyticsDashboard: React.FC<AdminAnalyticsDashboardProps> = ({
  orders,
  products,
  agentApplications,
  refundClaims,
  onExportCSV,
  onAddProduct,
  onSwitchTab
}) => {
  const language = useSavedLanguage();
  const hasLiveOrders = orders.length > 0;

  const [revenueMode, setRevenueMode] = useState<RevenueChartMode>('daily');
  const [revenueScope, setRevenueScope] = useState<RevenueScope>('valid');
  const [selectedRevenueIndex, setSelectedRevenueIndex] = useState<number | null>(null);

  const [topSource, setTopSource] = useState<TopProductSource>(hasLiveOrders ? 'orders' : 'catalog');
  const userToggledSourceRef = useRef(false);
  const [topSort, setTopSort] = useState<TopProductSort>('revenue');
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);

  useEffect(() => {
    if (hasLiveOrders && !userToggledSourceRef.current) {
      setTopSource('orders');
    }
  }, [hasLiveOrders]);

  const productById = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  const metrics = useMemo(() => {
    const validOrders = orders.filter((o) => o.status !== 'cancelled');
    const deliveredOrders = orders.filter((o) => o.status === 'delivered');
    const activePipelineOrders = orders.filter(
      (o) => o.status === 'pending' || o.status === 'confirmed'
    );
    const cancelledOrders = orders.filter((o) => o.status === 'cancelled');

    const totalValidRevenue = validOrders.reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);
    const deliveredRevenue = deliveredOrders.reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);
    const pipelineRevenue = activePipelineOrders.reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);
    const cancelledRevenue = cancelledOrders.reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);

    const totalUnitsSold = validOrders.reduce((sum, o) => sum + (Number(o.quantity) || 1), 0);
    const avgOrderValue = validOrders.length > 0 ? Math.round(totalValidRevenue / validOrders.length) : 0;
    const deliveryRate =
      validOrders.length > 0 ? Math.round((deliveredOrders.length / validOrders.length) * 100) : 0;

    const pendingAgents = agentApplications.filter((a) => a.status === 'pending').length;
    const pendingProducts = products.filter((p) => p.approvalStatus === 'pending').length;
    const pendingRefunds = refundClaims.filter((r) => r.status === 'pending').length;
    const liveProducts = products.filter((p) => p.approvalStatus !== 'rejected').length;

    return {
      validOrders,
      deliveredOrders,
      activePipelineOrders,
      cancelledOrders,
      totalValidRevenue,
      deliveredRevenue,
      pipelineRevenue,
      cancelledRevenue,
      totalUnitsSold,
      avgOrderValue,
      deliveryRate,
      pendingAgents,
      pendingProducts,
      pendingRefunds,
      liveProducts
    };
  }, [orders, products, agentApplications, refundClaims]);

  const couponStats = useMemo(() => {
    const defs = [
      { code: 'WELCOME10', rule: '১০% ছাড় (সর্বোচ্চ ৩০০৳)' },
      { code: 'MEGA100', rule: '১০০০৳+ অর্ডারে ১০০৳ ছাড়' },
      { code: 'FREESHIP', rule: 'ডেলিভারি ফ্রি' }
    ];
    return defs.map((d) => {
      const used = orders.filter(
        (o) => o.status !== 'cancelled' && (o.couponCode || '').toUpperCase() === d.code
      );
      return {
        ...d,
        count: used.length,
        discount: used.reduce((s, o) => s + (Number(o.couponDiscount) || 0), 0)
      };
    });
  }, [orders]);

  const scopedOrders = useMemo(() => {
    return revenueScope === 'delivered' ? metrics.deliveredOrders : metrics.validOrders;
  }, [revenueScope, metrics.deliveredOrders, metrics.validOrders]);

  const revenueSeries: RevenuePoint[] = useMemo(() => {
    if (revenueMode === 'status') {
      const statusDefs: Array<{
        status: Order['status'];
        label: string;
        colorClass: string;
      }> = [
        { status: 'delivered', label: 'ডেলিভারড', colorClass: 'bg-emerald-500' },
        { status: 'confirmed', label: 'অনুমোদিত / পথে', colorClass: 'bg-blue-500' },
        { status: 'pending', label: 'অপেক্ষমাণ', colorClass: 'bg-amber-500' },
        { status: 'cancelled', label: 'বাতিলকৃত', colorClass: 'bg-rose-500' }
      ];

      return statusDefs.map((def) => {
        const subset = orders.filter((o) => o.status === def.status);
        return {
          key: def.status,
          label: def.label,
          fullLabel: `${def.label} অর্ডার`,
          revenue: subset.reduce((s, o) => s + (Number(o.totalAmount) || 0), 0),
          orderCount: subset.length,
          units: subset.reduce((s, o) => s + (Number(o.quantity) || 1), 0),
          colorClass: def.colorClass
        };
      });
    }

    if (revenueMode === 'category') {
      const catMap = new Map<string, RevenuePoint>();
      scopedOrders.forEach((order) => {
        const prod = productById.get(order.productId);
        const category = prod ? getCategoryName(prod.category, language) : getCategoryName('অন্যান্য পণ্য', language);
        const existing = catMap.get(category) || {
          key: category,
          label: category.length > 14 ? `${category.slice(0, 14)}…` : category,
          fullLabel: category,
          revenue: 0,
          orderCount: 0,
          units: 0
        };
        existing.revenue += Number(order.totalAmount) || 0;
        existing.orderCount += 1;
        existing.units += Number(order.quantity) || 1;
        catMap.set(category, existing);
      });

      return Array.from(catMap.values())
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 6);
    }

    // Daily trend: group scopedOrders by YYYY-MM-DD, ensure at least 7-day window ending today (or latest order date)
    const dayTotals = new Map<string, { revenue: number; orderCount: number; units: number }>();
    let latestMs = Date.now();

    scopedOrders.forEach((order) => {
      const parsed = new Date(order.createdAt);
      const ms = Number.isNaN(parsed.getTime()) ? Date.now() : parsed.getTime();
      if (ms > latestMs) latestMs = ms;
      const dayKey = new Date(ms).toISOString().slice(0, 10);
      const prev = dayTotals.get(dayKey) || { revenue: 0, orderCount: 0, units: 0 };
      prev.revenue += Number(order.totalAmount) || 0;
      prev.orderCount += 1;
      prev.units += Number(order.quantity) || 1;
      dayTotals.set(dayKey, prev);
    });

    const points: RevenuePoint[] = [];
    for (let offset = 6; offset >= 0; offset -= 1) {
      const dateObj = new Date(latestMs - offset * 24 * 60 * 60 * 1000);
      const dayKey = dateObj.toISOString().slice(0, 10);
      const stats = dayTotals.get(dayKey) || { revenue: 0, orderCount: 0, units: 0 };
      points.push({
        key: dayKey,
        label: formatShortDateBn(dayKey),
        fullLabel: dateObj.toLocaleDateString('bn-BD', {
          day: 'numeric',
          month: 'short',
          year: 'numeric'
        }),
        revenue: stats.revenue,
        orderCount: stats.orderCount,
        units: stats.units
      });
    }
    return points;
  }, [revenueMode, scopedOrders, orders, productById]);

  const maxRevenueValue = useMemo(() => {
    const rawMax = Math.max(...revenueSeries.map((p) => p.revenue), 0);
    return rawMax > 0 ? rawMax : 1000;
  }, [revenueSeries]);

  const activeRevenuePoint =
    selectedRevenueIndex !== null && revenueSeries[selectedRevenueIndex]
      ? revenueSeries[selectedRevenueIndex]
      : revenueSeries.reduce<RevenuePoint | null>(
          (best, cur) => (!best || cur.revenue > best.revenue ? cur : best),
          null
        );

  const topProductsFromOrders: TopProductItem[] = useMemo(() => {
    const map = new Map<string, Omit<TopProductItem, 'sharePct'>>();
    metrics.validOrders.forEach((order) => {
      const prod = productById.get(order.productId);
      const key = order.productId || order.productTitle;
      const current = map.get(key) || {
        id: key,
        title: prod ? getProductTitle(prod, language) : getLocalizedStoredProductTitle(order.productId, order.productTitle || 'পণ্য', language, products),
        category: prod ? getCategoryName(prod.category, language) : getCategoryName('মার্কেটপ্লেস', language),
        image: prod?.image,
        units: 0,
        revenue: 0,
        orderCount: 0,
        price: prod?.price || order.productPrice || 0,
        rating: prod?.rating,
        stockLeft: prod?.stockLeft
      };
      current.units += Number(order.quantity) || 1;
      current.revenue += Number(order.totalAmount) || 0;
      current.orderCount += 1;
      map.set(key, current);
    });

    const list = Array.from(map.values()).sort((a, b) =>
      topSort === 'units' ? b.units - a.units || b.revenue - a.revenue : b.revenue - a.revenue || b.units - a.units
    );
    const totalMetric = list.reduce((s, item) => s + (topSort === 'units' ? item.units : item.revenue), 0);

    return list.slice(0, 6).map((item) => {
      const val = topSort === 'units' ? item.units : item.revenue;
      return {
        ...item,
        sharePct: totalMetric > 0 ? Math.round((val / totalMetric) * 100) : 0
      };
    });
  }, [metrics.validOrders, productById, topSort, language, products]);

  const topProductsFromCatalog: TopProductItem[] = useMemo(() => {
    const list = products
      .filter((p) => p.approvalStatus !== 'rejected')
      .map((p) => {
        const units = parseSoldCount(p.soldCount);
        const estRevenue = units * (Number(p.price) || 0);
        return {
          id: p.id,
          title: getProductTitle(p, language),
          category: getCategoryName(p.category, language),
          image: p.image,
          units,
          revenue: estRevenue,
          orderCount: p.reviewCount || 0,
          price: Number(p.price) || 0,
          rating: p.rating,
          stockLeft: p.stockLeft
        };
      })
      .sort((a, b) =>
        topSort === 'units' ? b.units - a.units || b.revenue - a.revenue : b.revenue - a.revenue || b.units - a.units
      )
      .slice(0, 6);

    const totalMetric = list.reduce((s, item) => s + (topSort === 'units' ? item.units : item.revenue), 0);
    return list.map((item) => {
      const val = topSort === 'units' ? item.units : item.revenue;
      return {
        ...item,
        sharePct: totalMetric > 0 ? Math.round((val / totalMetric) * 100) : 0
      };
    });
  }, [products, topSort, language]);

  const activeTopProducts =
    topSource === 'orders' ? topProductsFromOrders : topProductsFromCatalog;

  const maxTopMetric = useMemo(() => {
    const raw = Math.max(
      ...activeTopProducts.map((p) => (topSort === 'units' ? p.units : p.revenue)),
      0
    );
    return raw > 0 ? raw : 1;
  }, [activeTopProducts, topSort]);

  const spotlightProduct =
    topProductsFromOrders[0] || topProductsFromCatalog[0] || null;

  const selectedProduct =
    activeTopProducts.find((p) => p.id === selectedProductId) || activeTopProducts[0] || null;

  // SVG Dimensions for Revenue Area/Bar Chart
  const chartW = 640;
  const chartH = 220;
  const padL = 56;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;

  const barCoords = revenueSeries.map((pt, idx) => {
    const slotW = innerW / Math.max(revenueSeries.length, 1);
    const barW = Math.min(44, Math.max(20, slotW * 0.52));
    const x = padL + idx * slotW + (slotW - barW) / 2;
    const cx = padL + idx * slotW + slotW / 2;
    const h = Math.max(pt.revenue > 0 ? 6 : 2, (pt.revenue / maxRevenueValue) * innerH);
    const y = padT + innerH - h;
    return { ...pt, idx, x, y, barW, h, cx, slotW };
  });

  const linePath =
    revenueMode === 'daily' && barCoords.length > 1
      ? barCoords
          .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.cx.toFixed(1)} ${pt.y.toFixed(1)}`)
          .join(' ')
      : '';

  const areaPath =
    revenueMode === 'daily' && barCoords.length > 1
      ? `${linePath} L ${barCoords[barCoords.length - 1].cx.toFixed(1)} ${(padT + innerH).toFixed(1)} L ${barCoords[0].cx.toFixed(1)} ${(padT + innerH).toFixed(1)} Z`
      : '';

  return (
    <div className="space-y-4">
      {/* Top KPI Summary Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* KPI 1: Total Revenue */}
        <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              মোট আয় (Total Revenue)
            </span>
            <span className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2">
            <h4 className="text-2xl font-black text-slate-900 dark:text-white tabular-nums tracking-tight">
              {formatTakaSymbol(metrics.totalValidRevenue)}
            </h4>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              <span>ডেলিভারড: {formatTakaSymbol(metrics.deliveredRevenue)}</span>
              <span className="text-amber-600 dark:text-amber-400 font-semibold">
                চলমান: {formatTakaSymbol(metrics.pipelineRevenue)}
              </span>
            </div>
          </div>
        </div>

        {/* KPI 2: Orders & Average Value */}
        <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              মোট অর্ডার ও গড় মূল্য
            </span>
            <span className="w-8 h-8 rounded-xl bg-orange-50 dark:bg-orange-950/60 text-[#fb7701] flex items-center justify-center shrink-0">
              <ShoppingBag className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2">
            <div className="flex items-baseline gap-2">
              <h4 className="text-2xl font-black text-slate-900 dark:text-white tabular-nums tracking-tight">
                {toBengaliNumber(metrics.validOrders.length)} টি
              </h4>
              <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {toBengaliNumber(metrics.deliveryRate)}% ডেলিভারি
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              <span>গড় অর্ডার: {formatTakaSymbol(metrics.avgOrderValue)}</span>
              <span>বিক্রিত পিস: {toBengaliNumber(metrics.totalUnitsSold)}</span>
            </div>
          </div>
        </div>

        {/* KPI 3: Top-Selling Product Spotlight */}
        <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              সেরা বিক্রিত পণ্য
            </span>
            <span className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Award className="w-4 h-4" />
            </span>
          </div>
          {spotlightProduct ? (
            <div className="mt-2">
              <h4
                className="text-sm font-bold text-slate-900 dark:text-white line-clamp-1"
                title={spotlightProduct.title}
              >
                {spotlightProduct.title}
              </h4>
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                <span className="font-bold text-[#fb7701]">
                  {formatTakaSymbol(spotlightProduct.revenue)}
                </span>
                <span>
                  {toBengaliNumber(spotlightProduct.units)} পিস{' '}
                  {topProductsFromOrders.length > 0 ? '(লাইভ)' : '(ক্যাটালগ)'}
                </span>
              </div>
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-400">কোনো পণ্য ডাটা নেই</p>
          )}
        </div>

        {/* KPI 4: Catalog & Operations */}
        <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              স্টোর ও পেন্ডিং কাজ
            </span>
            <span className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <Package className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2">
            <div className="flex items-baseline gap-2">
              <h4 className="text-2xl font-black text-slate-900 dark:text-white tabular-nums tracking-tight">
                {toBengaliNumber(metrics.liveProducts)} পণ্য
              </h4>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                {toBengaliNumber(agentApplications.length)} এজেন্ট
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              <span>পেন্ডিং অনুমোদন: {toBengaliNumber(metrics.pendingProducts + metrics.pendingAgents)}</span>
              <span>রিফান্ড: {toBengaliNumber(metrics.pendingRefunds)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Coupon usage */}
      <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl">
        <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
          কুপন চালু আছে — ব্যবহারের হিসাব
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {couponStats.map((c) => (
            <div key={c.code} className="rounded-xl bg-slate-50 dark:bg-slate-800/70 px-3 py-2">
              <div className="font-black text-sm text-slate-900 dark:text-white">{c.code}</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">{c.rule}</div>
              <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                ব্যবহার: {toBengaliNumber(c.count)} বার
                {c.discount > 0 ? ` • মোট ছাড়: ${formatTakaSymbol(c.discount)}` : ''}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* CHART 1: Total Revenue Chart (7 cols on lg) */}
        <section
          aria-label="Total Revenue Performance Chart"
          className="lg:col-span-7 p-4 sm:p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl flex flex-col justify-between"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#fb7701]" />
                <h5 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  মোট আয় বিশ্লেষণ (Revenue Chart)
                </h5>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {revenueScope === 'delivered' ? 'ডেলিভারড আয়:' : 'সকল বৈধ অর্ডার আয়:'}{' '}
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  {formatTaka(
                    revenueScope === 'delivered'
                      ? metrics.deliveredRevenue
                      : metrics.totalValidRevenue
                  )}
                </span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {/* Breakdown mode selector */}
              <div className="inline-flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-[11px] font-semibold">
                {(
                  [
                    { id: 'daily', label: 'দৈনিক' },
                    { id: 'category', label: 'ক্যাটাগরি' },
                    { id: 'status', label: 'স্ট্যাটাস' }
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setRevenueMode(tab.id);
                      setSelectedRevenueIndex(null);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer min-h-[34px] ${
                      revenueMode === tab.id
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-bold'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {revenueMode !== 'status' && (
                <button
                  type="button"
                  onClick={() =>
                    setRevenueScope((prev) => (prev === 'valid' ? 'delivered' : 'valid'))
                  }
                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer min-h-[34px] whitespace-nowrap"
                >
                  {revenueScope === 'valid' ? 'ফিল্টার: সব বৈধ' : 'ফিল্টার: ডেলিভারড'}
                </button>
              )}
            </div>
          </div>

          {/* Interactive Readout Bar */}
          {scopedOrders.length > 0 || (revenueMode === 'status' && orders.length > 0) ? (
            <>
              <div className="mt-3 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-800 flex items-center justify-between flex-wrap gap-2 text-xs">
                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200 font-semibold">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#fb7701] shrink-0" />
                  <span>{activeRevenuePoint?.fullLabel || 'তথ্য'}</span>
                </div>
                <div className="flex items-center gap-4 tabular-nums">
                  <span className="font-black text-slate-900 dark:text-white">
                    {formatTakaSymbol(activeRevenuePoint?.revenue || 0)}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {toBengaliNumber(activeRevenuePoint?.orderCount || 0)} অর্ডার •{' '}
                    {toBengaliNumber(activeRevenuePoint?.units || 0)} পিস
                  </span>
                </div>
              </div>

              {/* Responsive Interactive SVG Chart */}
              <div className="mt-3 w-full">
                <svg
                  viewBox={`0 0 ${chartW} ${chartH}`}
                  className="w-full h-auto select-none overflow-visible"
                  role="img"
                  aria-label="Revenue performance bar and trend chart"
                >
                  <defs>
                    <linearGradient id="revenueAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#fb7701" stopOpacity="0.24" />
                      <stop offset="100%" stopColor="#fb7701" stopOpacity="0.01" />
                    </linearGradient>
                    <linearGradient id="revenueBarGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#fb7701" />
                      <stop offset="100%" stopColor="#ea580c" />
                    </linearGradient>
                  </defs>

                  {/* Horizontal Y-Axis Gridlines */}
                  {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                    const y = padT + innerH * (1 - ratio);
                    const tickVal = maxRevenueValue * ratio;
                    return (
                      <g key={ratio}>
                        <line
                          x1={padL}
                          y1={y}
                          x2={chartW - padR}
                          y2={y}
                          stroke="currentColor"
                          className="text-slate-200 dark:text-slate-800"
                          strokeDasharray={ratio === 0 ? undefined : '3 3'}
                          strokeWidth="1"
                        />
                        <text
                          x={padL - 8}
                          y={y + 4}
                          textAnchor="end"
                          className="fill-slate-400 dark:fill-slate-500 text-[10px] font-medium tabular-nums"
                        >
                          {formatCompactTaka(tickVal)}
                        </text>
                      </g>
                    );
                  })}

                  {/* Optional Trend Area in Daily Mode */}
                  {areaPath && <path d={areaPath} fill="url(#revenueAreaGrad)" />}

                  {/* Bars */}
                  {barCoords.map((bar) => {
                    const isActive =
                      selectedRevenueIndex === bar.idx ||
                      (selectedRevenueIndex === null &&
                        activeRevenuePoint?.key === bar.key);
                    const barFill =
                      revenueMode === 'status'
                        ? bar.key === 'delivered'
                          ? '#16a34a'
                          : bar.key === 'confirmed'
                          ? '#2563eb'
                          : bar.key === 'pending'
                          ? '#d97706'
                          : '#dc2626'
                        : 'url(#revenueBarGrad)';

                    return (
                      <g
                        key={bar.key}
                        className="cursor-pointer"
                        onMouseEnter={() => setSelectedRevenueIndex(bar.idx)}
                        onClick={() => setSelectedRevenueIndex(bar.idx)}
                      >
                        {/* Invisible larger hit target for touch */}
                        <rect
                          x={bar.cx - bar.slotW / 2}
                          y={padT}
                          width={bar.slotW}
                          height={innerH + padB}
                          fill="transparent"
                        />
                        {/* Highlight Column Backdrop */}
                        {isActive && (
                          <rect
                            x={bar.x - 4}
                            y={padT}
                            width={bar.barW + 8}
                            height={innerH}
                            rx={8}
                            className="fill-slate-100/80 dark:fill-slate-800/50"
                          />
                        )}
                        {/* Actual Data Bar */}
                        <rect
                          x={bar.x}
                          y={bar.y}
                          width={bar.barW}
                          height={bar.h}
                          rx={6}
                          fill={barFill}
                          opacity={isActive ? 1 : 0.78}
                        />
                        {/* Value Label Above Active Bar */}
                        {bar.revenue > 0 && isActive && (
                          <text
                            x={bar.cx}
                            y={Math.max(padT + 10, bar.y - 6)}
                            textAnchor="middle"
                            className="fill-slate-900 dark:fill-white text-[10px] font-bold tabular-nums"
                          >
                            {formatCompactTaka(bar.revenue)}
                          </text>
                        )}
                        {/* X-Axis Label */}
                        <text
                          x={bar.cx}
                          y={chartH - 10}
                          textAnchor="middle"
                          className={`text-[10px] font-semibold ${
                            isActive
                              ? 'fill-slate-900 dark:fill-white'
                              : 'fill-slate-500 dark:fill-slate-400'
                          }`}
                        >
                          {bar.label}
                        </text>
                      </g>
                    );
                  })}

                  {/* Trend Line Overlay in Daily Mode */}
                  {linePath && (
                    <path
                      d={linePath}
                      fill="none"
                      stroke="#fb7701"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                  {revenueMode === 'daily' &&
                    barCoords.map((pt) => (
                      <circle
                        key={`dot-${pt.key}`}
                        cx={pt.cx}
                        cy={pt.y}
                        r={selectedRevenueIndex === pt.idx ? 4.5 : 3}
                        fill="#ffffff"
                        stroke="#fb7701"
                        strokeWidth="2"
                        className="pointer-events-none"
                      />
                    ))}
                </svg>
              </div>
            </>
          ) : (
            /* Empty Revenue State */
            <div className="my-4 py-10 px-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-dashed border-slate-200 dark:border-slate-700 text-center">
              <div className="w-11 h-11 rounded-2xl bg-orange-50 dark:bg-orange-950/50 text-[#fb7701] flex items-center justify-center mx-auto mb-3">
                <TrendingUp className="w-5 h-5" />
              </div>
              <h6 className="text-sm font-bold text-slate-900 dark:text-white">
                এখনও কোনো কাস্টমার অর্ডারের আয় রেকর্ড হয়নি
              </h6>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto mt-1">
                ক্রেতারা চেকআউট থেকে অর্ডার করলেই এখানে দৈনিক, ক্যাটাগরি ও স্ট্যাটাস ভিত্তিক আয়ের চার্ট স্বয়ংক্রিয়ভাবে দেখাবে।
              </p>
              <div className="mt-4 flex items-center justify-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => onSwitchTab('orders')}
                  className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold cursor-pointer hover:opacity-90 transition-opacity min-h-[40px]"
                >
                  অর্ডার ট্যাব দেখুন
                </button>
                <button
                  type="button"
                  onClick={onAddProduct}
                  className="px-4 py-2 rounded-xl bg-[#fb7701] text-white text-xs font-bold cursor-pointer hover:bg-[#e65100] transition-colors min-h-[40px]"
                >
                  নতুন পণ্য যোগ করুন
                </button>
              </div>
            </div>
          )}

          {/* Bottom Summary Strip inside Revenue Card */}
          <div className="mt-2 pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-3 gap-2 text-center sm:text-left">
            <div className="px-2 py-1">
              <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 flex items-center justify-center sm:justify-start gap-1">
                <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                ডেলিভারড
              </span>
              <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {formatTakaSymbol(metrics.deliveredRevenue)}
              </p>
            </div>
            <div className="px-2 py-1 border-x border-slate-100 dark:border-slate-800">
              <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 flex items-center justify-center sm:justify-start gap-1">
                <Clock className="w-3 h-3 text-amber-500" />
                চলমান পাইপলাইন
              </span>
              <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {formatTakaSymbol(metrics.pipelineRevenue)}
              </p>
            </div>
            <div className="px-2 py-1">
              <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 flex items-center justify-center sm:justify-start gap-1">
                <Layers className="w-3 h-3 text-rose-500" />
                বাতিলকৃত
              </span>
              <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {formatTakaSymbol(metrics.cancelledRevenue)}
              </p>
            </div>
          </div>
        </section>

        {/* CHART 2: Top-Selling Products Horizontal Ranked Chart (5 cols on lg) */}
        <section
          aria-label="Top Selling Products Chart"
          className="lg:col-span-5 p-4 sm:p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl flex flex-col justify-between"
        >
          <div className="flex flex-col gap-2.5 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <Award className="w-4 h-4 text-[#fb7701]" />
                  <h5 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                    সেরা বিক্রিত পণ্য (Top Sellers)
                  </h5>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {topSource === 'orders'
                    ? 'কাস্টমারদের লাইভ অর্ডার অনুযায়ী শীর্ষ পণ্য'
                    : 'ক্যাটালগ বিক্রয় ও জনপ্রিয়তা অনুযায়ী শীর্ষ পণ্য'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSwitchTab('products')}
                className="text-[11px] font-bold text-[#fb7701] hover:underline flex items-center gap-0.5 cursor-pointer shrink-0 py-1"
              >
                <span>সব পণ্য</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 flex-wrap">
              {/* Source Switch: Live Orders vs Catalog Bestsellers */}
              <div className="inline-flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    userToggledSourceRef.current = true;
                    setTopSource('orders');
                    setSelectedProductId(null);
                  }}
                  className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer min-h-[32px] ${
                    topSource === 'orders'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-bold'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  লাইভ অর্ডার ({toBengaliNumber(topProductsFromOrders.length)})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    userToggledSourceRef.current = true;
                    setTopSource('catalog');
                    setSelectedProductId(null);
                  }}
                  className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer min-h-[32px] ${
                    topSource === 'catalog'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-bold'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  ক্যাটালগ সেরা
                </button>
              </div>

              {/* Metric Sort Toggle: Revenue vs Units */}
              <div className="inline-flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setTopSort('revenue')}
                  className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer min-h-[32px] ${
                    topSort === 'revenue'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-bold'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  আয় (৳)
                </button>
                <button
                  type="button"
                  onClick={() => setTopSort('units')}
                  className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer min-h-[32px] ${
                    topSort === 'units'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-bold'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  বিক্রয় সংখ্যা
                </button>
              </div>
            </div>
          </div>

          {/* Horizontal Bar Chart List */}
          {activeTopProducts.length > 0 ? (
            <div className="mt-3 space-y-2.5 flex-1">
              {activeTopProducts.map((item, idx) => {
                const metricVal = topSort === 'units' ? item.units : item.revenue;
                const widthPct = Math.max(8, Math.round((metricVal / maxTopMetric) * 100));
                const isSelected = selectedProduct?.id === item.id;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedProductId(item.id)}
                    onMouseEnter={() => setSelectedProductId(item.id)}
                    className={`w-full text-left p-2.5 rounded-xl border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-orange-50/60 dark:bg-orange-950/20 border-orange-200 dark:border-orange-900/50'
                        : 'bg-white dark:bg-slate-900 border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`w-5 h-5 rounded-md text-[11px] font-black flex items-center justify-center shrink-0 tabular-nums ${
                          idx === 0
                            ? 'bg-[#fb7701] text-white'
                            : idx === 1
                            ? 'bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {toBengaliNumber(idx + 1)}
                      </span>

                      {item.image ? (
                        <img
                          src={item.image}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-8 h-8 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                          <Package className="w-4 h-4 text-slate-400" />
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {item.title}
                          </p>
                          <span className="text-xs font-black text-slate-900 dark:text-white tabular-nums shrink-0">
                            {topSort === 'units'
                              ? `${toBengaliNumber(item.units)} পিস`
                              : formatCompactTaka(item.revenue)}
                          </span>
                        </div>

                        {/* Horizontal Bar */}
                        <div className="mt-1.5 flex items-center gap-2">
                          <div className="flex-1 h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                idx === 0
                                  ? 'bg-[#fb7701]'
                                  : idx === 1
                                  ? 'bg-emerald-500'
                                  : 'bg-slate-500 dark:bg-slate-400'
                              }`}
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                          <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums w-9 text-right">
                            {toBengaliNumber(item.sharePct)}%
                          </span>
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}

              {/* Selected Product Detail Bar */}
              {selectedProduct && (
                <div className="mt-2 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                  <span className="truncate font-semibold">
                    একক দাম: {formatTakaSymbol(selectedProduct.price)}
                  </span>
                  <span className="shrink-0">
                    বিক্রয়: {toBengaliNumber(selectedProduct.units)} পিস • আয়:{' '}
                    <strong className="text-slate-900 dark:text-white">
                      {formatTakaSymbol(selectedProduct.revenue)}
                    </strong>
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className="my-4 py-10 px-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-dashed border-slate-200 dark:border-slate-700 text-center">
              <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                লাইভ অর্ডার থেকে কোনো বিক্রয় ডাটা এখনও জমা হয়নি
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                বর্তমান পণ্যের জনপ্রিয়তা দেখতে উপরের &ldquo;ক্যাটালগ সেরা&rdquo; অপশন চাপুন।
              </p>
              <button
                type="button"
                onClick={() => setTopSource('catalog')}
                className="mt-3 px-4 py-2 rounded-xl bg-[#fb7701] text-white text-xs font-bold cursor-pointer hover:bg-[#e65100] min-h-[38px]"
              >
                ক্যাটালগ সেরা পণ্য দেখুন
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Quick Actions Toolbar */}
      <div className="p-4 bg-slate-50 dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-800 flex items-center justify-between flex-wrap gap-3">
        <div>
          <h5 className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white">
            সুপার এডমিন কুইক অ্যাকশন
          </h5>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            সরাসরি নতুন পণ্য যোগ করুন, অর্ডার CSV এক্সপোর্ট করুন অথবা এজেন্ট অনুমোদন দিন।
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => onExportCSV(orders, 'all')}
            disabled={orders.length === 0}
            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all min-h-[42px]"
            title="বুককিপিং এর জন্য সকল কাস্টমার অর্ডার CSV ডাউনলোড করুন"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Export CSV ({toBengaliNumber(orders.length)})</span>
          </button>
          <button
            type="button"
            onClick={onAddProduct}
            className="px-4 py-2.5 bg-[#fb7701] hover:bg-[#e65100] text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer min-h-[42px]"
          >
            <Plus className="w-4 h-4" />
            <span>নতুন পণ্য যোগ করুন</span>
          </button>
          <button
            type="button"
            onClick={() => onSwitchTab('agents')}
            className="px-4 py-2.5 bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer min-h-[42px]"
          >
            <Users className="w-4 h-4" />
            <span>এজেন্ট অনুমোদন</span>
          </button>
        </div>
      </div>
    </div>
  );
};
