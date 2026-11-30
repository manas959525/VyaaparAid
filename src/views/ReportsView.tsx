import React, { useState } from 'react';
import { BarChart3, Mic } from 'lucide-react';
import { useStore } from '../lib/StoreContext';
import {
  calculateInventoryValuePaise,
  calculateProfitMetrics,
  calculateTotalReceivablesPaise,
  formatINR,
  isSameDayISO,
} from '../shared/finance';

type Period = 'daily' | 'weekly' | 'monthly' | 'yearly';

export const ReportsView: React.FC<{ onTriggerVoiceCommand: (cmd?: string) => void }> = ({
  onTriggerVoiceCommand,
}) => {
  const { state } = useStore();
  const [period, setPeriod] = useState<Period>('monthly');

  if (!state) return null;

  const now = new Date();
  const filterFn = (ts: string) => {
    const d = new Date(ts);
    if (period === 'daily') return isSameDayISO(ts, now);
    if (period === 'weekly') return now.getTime() - d.getTime() <= 7 * 86400000;
    if (period === 'monthly') return now.getTime() - d.getTime() <= 30 * 86400000;
    return now.getTime() - d.getTime() <= 365 * 86400000;
  };

  const metrics = calculateProfitMetrics(state.sales, state.expenses, filterFn);
  const invValue = calculateInventoryValuePaise(state.products);
  const receivables = calculateTotalReceivablesPaise(state.customers);

  // Build 7-day chart buckets
  const chartDays = Array.from({ length: 7 }, (_, idx) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - idx));
    const dateKey = d.toISOString().slice(0, 10);
    const dayMetrics = calculateProfitMetrics(state.sales, state.expenses, (ts) => ts.slice(0, 10) === dateKey);
    return {
      label: d.toLocaleDateString('en-IN', { weekday: 'short' }),
      revenuePaise: dayMetrics.revenuePaise,
      grossProfitPaise: dayMetrics.grossProfitPaise,
    };
  });
  const maxBar = Math.max(10000, ...chartDays.map((c) => c.revenuePaise));

  // Product profitability ranking
  const productProfits = new Map<string, { name: string; qty: number; revenuePaise: number; profitPaise: number }>();
  for (const s of state.sales) {
    if (s.isReversed || !filterFn(s.timestamp)) continue;
    for (const item of s.items) {
      const cur = productProfits.get(item.productId) || {
        name: item.productName,
        qty: 0,
        revenuePaise: 0,
        profitPaise: 0,
      };
      cur.qty += item.quantity;
      cur.revenuePaise += item.lineTotalPaise;
      cur.profitPaise += item.lineTotalPaise - item.cogsPaise;
      productProfits.set(item.productId, cur);
    }
  }
  const topProducts = Array.from(productProfits.values())
    .sort((a, b) => b.profitPaise - a.profitPaise)
    .slice(0, 8);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#0C2923]">Revenue &amp; Profit Analytics</h2>
          <p className="text-xs text-[#242521]/70">
            Deterministic integer-paise accounting separating Revenue, COGS, Gross Profit &amp; Net Operating Profit
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl bg-[#EEE6D7] p-1">
            {(['daily', 'weekly', 'monthly', 'yearly'] as Period[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize ${
                  period === p ? 'bg-[#173F35] text-white' : 'text-[#242521]'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => onTriggerVoiceCommand('आज कितना profit हुआ?')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#173F35] px-3.5 py-2 text-xs font-semibold text-[#F8F5EE]"
          >
            <Mic className="h-3.5 w-3.5 text-[#E8A83E]" aria-hidden="true" />
            Ask Profit by Voice
          </button>
        </div>
      </div>

      {/* Deterministic P&L Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#173F35]/12 bg-white p-4">
          <p className="text-xs text-[#242521]/65">Total Revenue</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#0C2923] tabular-nums">
            {formatINR(metrics.revenuePaise)}
          </p>
          <p className="mt-1 text-xs text-[#242521]/60">
            {metrics.saleCount} bills · Avg {formatINR(metrics.averageOrderValuePaise)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#173F35]/12 bg-white p-4">
          <p className="text-xs text-[#242521]/65">Gross Profit (Rev - COGS)</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#173F35] tabular-nums">
            {formatINR(metrics.grossProfitPaise)}
          </p>
          <p className="mt-1 text-xs text-[#242521]/60">
            COGS {formatINR(metrics.cogsPaise)} · {metrics.grossMarginPercent}% margin
          </p>
        </div>
        <div className="rounded-2xl border border-[#173F35]/15 bg-[#173F35] p-4 text-[#F8F5EE]">
          <p className="text-xs text-[#D8E8D8]">Net Operating Profit</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
            {formatINR(metrics.netOperatingProfitPaise)}
          </p>
          <p className="mt-1 text-xs text-[#D8E8D8]">
            After {formatINR(metrics.expensesPaise)} expenses ({metrics.netMarginPercent}%)
          </p>
        </div>
        <div className="rounded-2xl border border-[#173F35]/12 bg-white p-4">
          <p className="text-xs text-[#242521]/65">Receivables &amp; Stock Value</p>
          <p className="mt-1 font-mono text-xl font-semibold text-[#0C2923] tabular-nums">
            {formatINR(invValue)}
          </p>
          <p className="mt-1 text-xs text-[#C65A3A]">Khata due: {formatINR(receivables)}</p>
        </div>
      </div>

      {/* 7-Day Revenue vs Gross Profit Chart + Payment Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#173F35]/12 bg-white p-5 lg:col-span-7">
          <div className="flex items-center justify-between border-b border-[#173F35]/10 pb-3">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#173F35]" aria-hidden="true" />
              <h3 className="font-display text-lg font-semibold text-[#0C2923]">7-Day Sales &amp; Gross Profit</h3>
            </div>
            <span className="text-xs text-[#242521]/65">Forest: Revenue · Saffron: Gross Profit</span>
          </div>

          <div className="mt-6 flex items-end justify-between gap-3 h-48">
            {chartDays.map((day) => {
              const revH = Math.max(8, Math.round((day.revenuePaise / maxBar) * 150));
              const profH = Math.max(4, Math.round((day.grossProfitPaise / maxBar) * 150));
              return (
                <div key={day.label} className="flex-1 flex flex-col items-center gap-2">
                  <svg
                    viewBox="0 0 40 160"
                    className="h-40 w-8 sm:w-10"
                    role="img"
                    aria-label={`${day.label}: Revenue ${formatINR(day.revenuePaise)}, Gross Profit ${formatINR(day.grossProfitPaise)}`}
                  >
                    <rect
                      x="2"
                      y={160 - revH}
                      width="16"
                      height={revH}
                      rx="4"
                      fill="#173F35"
                    />
                    <rect
                      x="22"
                      y={160 - profH}
                      width="14"
                      height={profH}
                      rx="4"
                      fill="#E8A83E"
                    />
                  </svg>
                  <span className="text-[11px] font-medium text-[#242521]/70">{day.label}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-[#173F35]/12 bg-[#F8F5EE] p-5 lg:col-span-5 space-y-4">
          <h3 className="font-display text-lg font-semibold text-[#0C2923]">Payment Method Breakdown</h3>
          <div className="space-y-3 font-mono text-xs tabular-nums">
            {[
              { label: 'Cash Sales', val: metrics.cashSalesPaise, fill: '#173F35' },
              { label: 'UPI Sales', val: metrics.upiSalesPaise, fill: '#E8A83E' },
              { label: 'Customer Credit (Udhar)', val: metrics.creditSalesPaise, fill: '#C65A3A' },
              { label: 'Card & Bank', val: metrics.cardSalesPaise + metrics.bankSalesPaise, fill: '#0C2923' },
            ].map((row) => {
              const pct = metrics.revenuePaise > 0 ? Math.round((row.val / metrics.revenuePaise) * 100) : 0;
              return (
                <div key={row.label}>
                  <div className="flex justify-between mb-1">
                    <span className="font-sans font-medium text-[#0C2923]">{row.label}</span>
                    <span>
                      {formatINR(row.val)} ({pct}%)
                    </span>
                  </div>
                  <svg
                    viewBox="0 0 100 8"
                    preserveAspectRatio="none"
                    role="progressbar"
                    aria-label={`${row.label} share`}
                    aria-valuenow={pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="h-2 w-full rounded-full overflow-hidden block"
                  >
                    <rect width="100" height="8" rx="4" fill="#EEE6D7" />
                    <rect width={Math.max(0, Math.min(100, pct))} height="8" rx="4" fill={row.fill} />
                  </svg>
                </div>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => onTriggerVoiceCommand('इस महीने मेरी सबसे ज्यादा कमाई किस product से हुई?')}
            className="w-full rounded-xl border border-[#173F35]/20 bg-white py-2 text-xs font-semibold text-[#173F35] hover:bg-[#EEE6D7]"
          >
            Ask: Which product earned the most?
          </button>
        </div>
      </div>

      {/* Product Profitability */}
      <div className="rounded-2xl border border-[#173F35]/12 bg-white p-5">
        <h3 className="font-display text-xl font-semibold text-[#0C2923]">Product-Wise Profitability</h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#173F35]/12 text-xs text-[#242521]/65">
                <th className="py-2 pr-4 font-medium">Product</th>
                <th className="py-2 pr-4 font-medium text-right">Units Sold</th>
                <th className="py-2 pr-4 font-medium text-right">Revenue</th>
                <th className="py-2 font-medium text-right">Gross Profit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#173F35]/8 font-mono text-xs tabular-nums">
              {topProducts.map((tp) => (
                <tr key={tp.name}>
                  <td className="py-2.5 pr-4 font-sans font-medium text-[#0C2923]">{tp.name}</td>
                  <td className="py-2.5 pr-4 text-right">{tp.qty}</td>
                  <td className="py-2.5 pr-4 text-right">{formatINR(tp.revenuePaise)}</td>
                  <td className="py-2.5 text-right font-semibold text-[#173F35]">{formatINR(tp.profitPaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
