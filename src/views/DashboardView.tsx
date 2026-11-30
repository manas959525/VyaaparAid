import React from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  IndianRupee,
  Mic,
  Package,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useStore } from '../lib/StoreContext';
import {
  calculateCashInHandPaise,
  calculateInventoryValuePaise,
  calculatePendingPaymentsPaise,
  calculateProfitMetrics,
  calculateTotalReceivablesPaise,
  computeBusinessInsights,
  formatINR,
  isSameDayISO,
  sumPaise,
} from '../shared/finance';

export const DashboardView: React.FC<{ onTriggerVoiceCommand: (cmd?: string) => void }> = ({
  onTriggerVoiceCommand,
}) => {
  const { state, setActiveTab } = useStore();
  if (!state) return null;

  const todayMetrics = calculateProfitMetrics(state.sales, state.expenses, (ts) => isSameDayISO(ts));
  const cashInHandPaise = calculateCashInHandPaise(state);
  const outstandingCreditPaise = calculateTotalReceivablesPaise(state.customers);
  const inventoryValuePaise = calculateInventoryValuePaise(state.products);
  const totalExpenses30dPaise = sumPaise(state.expenses.filter((e) => !e.isReversed).map((e) => e.amountPaise));
  const pendingSupplierPaymentsPaise = calculatePendingPaymentsPaise(state.purchaseOrders);
  const insights = computeBusinessInsights(state);

  const metrics = [
    {
      label: "Today's Revenue",
      value: formatINR(todayMetrics.revenuePaise),
      sub: `${todayMetrics.saleCount} bills today`,
      icon: IndianRupee,
      onClick: () => setActiveTab('sales'),
    },
    {
      label: "Today's Gross Profit",
      value: formatINR(todayMetrics.grossProfitPaise),
      sub: `${todayMetrics.grossMarginPercent}% gross margin`,
      icon: TrendingUp,
      onClick: () => setActiveTab('reports'),
    },
    {
      label: 'Net Operating Profit',
      value: formatINR(todayMetrics.netOperatingProfitPaise),
      sub: 'After today’s expenses',
      icon: TrendingUp,
      onClick: () => setActiveTab('reports'),
    },
    {
      label: 'Cash in Hand (Galla)',
      value: formatINR(cashInHandPaise),
      sub: 'Live drawer balance',
      icon: Wallet,
      onClick: () => setActiveTab('cashbook'),
    },
    {
      label: 'UPI Sales Today',
      value: formatINR(todayMetrics.upiSalesPaise),
      sub: 'Digital receipts',
      icon: ArrowUpRight,
      onClick: () => setActiveTab('sales'),
    },
    {
      label: 'Customer Khata Due',
      value: formatINR(outstandingCreditPaise),
      sub: `${state.customers.filter((c) => c.balancePaise > 0).length} active accounts`,
      icon: BookOpen,
      onClick: () => setActiveTab('khata'),
    },
    {
      label: 'Inventory Value',
      value: formatINR(inventoryValuePaise),
      sub: `${state.products.length} products in stock`,
      icon: Package,
      onClick: () => setActiveTab('inventory'),
    },
    {
      label: 'Expenses (30d) / Pending POs',
      value: `${formatINR(totalExpenses30dPaise)}`,
      sub: `Pending supplier pay: ${formatINR(pendingSupplierPaymentsPaise)}`,
      icon: AlertTriangle,
      onClick: () => setActiveTab('purchases'),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Primary Voice Prompt Strip */}
      <div className="rounded-2xl border border-[#173F35]/20 bg-[#173F35] p-5 text-[#F8F5EE] flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className="text-xs font-medium text-[#E8A83E]">
            {state.shop.name} · {state.shop.hindiName} {state.shop.isDemo ? '· Starter Sample' : ''}
          </p>
          <h2 className="mt-1 font-display text-2xl font-semibold">
            Namaste {state.shop.ownerName.split(' ')[0]} ji, what happened at the counter?
          </h2>
          <p className="mt-1 text-xs text-[#D8E8D8]">
            Tap to speak a sale, stock addition, khata credit, expense, or ask for today&apos;s profit.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onTriggerVoiceCommand()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#E8A83E] px-5 py-3 text-sm font-semibold text-[#0C2923] hover:bg-[#eab354] transition-colors whitespace-nowrap"
          >
            <Mic className="h-4 w-4" aria-hidden="true" />
            Speak to VyaaparAid
          </button>
          <button
            type="button"
            onClick={() => onTriggerVoiceCommand('आज दुकान में क्या-क्या हुआ?')}
            className="rounded-xl border border-[#F8F5EE]/25 px-4 py-3 text-xs font-medium text-[#F8F5EE] hover:bg-[#0C2923] transition-colors whitespace-nowrap"
          >
            Narrate Today&apos;s Summary
          </button>
        </div>
      </div>

      {/* 8-Metric Command Center Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map((m) => {
          const Icon = m.icon;
          return (
            <button
              key={m.label}
              type="button"
              onClick={m.onClick}
              className="group rounded-2xl border border-[#173F35]/12 bg-white p-4 text-left hover:border-[#173F35]/35 transition-colors"
            >
              <div className="flex items-center justify-between text-[#242521]/65">
                <span className="text-xs font-medium">{m.label}</span>
                <Icon className="h-4 w-4 text-[#173F35]/60 group-hover:text-[#173F35]" aria-hidden="true" />
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold text-[#0C2923] tabular-nums">{m.value}</p>
              <p className="mt-1 text-xs text-[#242521]/65">{m.sub}</p>
            </button>
          );
        })}
      </div>

      {/* Split Lower Workspace: Live Activity Feed + Contextual Real Insights */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Live Activity Feed */}
        <div className="rounded-2xl border border-[#173F35]/12 bg-white p-5 lg:col-span-7">
          <div className="flex items-center justify-between border-b border-[#173F35]/10 pb-3">
            <div>
              <h3 className="font-display text-xl font-semibold text-[#0C2923]">Live Dukaan Activity</h3>
              <p className="text-xs text-[#242521]/65">Sales, expenses, khata &amp; stock movements with source trace</p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('daily_log')}
              className="text-xs font-semibold text-[#173F35] hover:underline whitespace-nowrap"
            >
              Full Daily Log
            </button>
          </div>

          <div className="mt-3 divide-y divide-[#173F35]/8">
            {state.activityLogs.slice(0, 8).map((act) => (
              <div key={act.id} className="flex items-start justify-between gap-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#0C2923] truncate">{act.description}</p>
                  <p className="mt-0.5 text-xs text-[#242521]/60">
                    <span>{act.type.toUpperCase()}</span>
                    <span aria-hidden="true"> · </span>
                    <span>Source: {act.source}</span>
                    <span aria-hidden="true"> · </span>
                    <span>
                      {new Date(act.timestamp).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </p>
                </div>
                {act.amountPaise !== undefined && (
                  <p className="shrink-0 font-mono text-sm font-semibold text-[#0C2923] tabular-nums">
                    {formatINR(act.amountPaise)}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Deterministic Business Insights */}
        <div className="rounded-2xl border border-[#173F35]/12 bg-[#F8F5EE] p-5 lg:col-span-5">
          <div className="border-b border-[#173F35]/10 pb-3">
            <h3 className="font-display text-xl font-semibold text-[#0C2923]">Dukaan Intelligence</h3>
            <p className="text-xs text-[#242521]/65">Computed deterministically from your store records</p>
          </div>

          <div className="mt-2 divide-y divide-[#173F35]/10">
            {insights.length === 0 ? (
              <p className="text-sm text-[#242521]/70 py-6 text-center">
                All inventory levels, khata dues, and cash balances look healthy right now.
              </p>
            ) : (
              insights.map((ins) => (
                <div key={ins.id} className="py-3.5 first:pt-2 last:pb-1">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-xs font-semibold ${
                        ins.severity === 'alert'
                          ? 'text-[#C65A3A]'
                          : ins.severity === 'warning'
                            ? 'text-[#B27614]'
                            : 'text-[#173F35]'
                      }`}
                    >
                      {ins.category.toUpperCase()} · {ins.severity.toUpperCase()}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setActiveTab(
                          ins.category === 'stock'
                            ? 'inventory'
                            : ins.category === 'credit'
                              ? 'khata'
                              : ins.category === 'cash'
                                ? 'cashbook'
                                : 'reports'
                        )
                      }
                      className="text-xs font-semibold text-[#173F35] hover:underline whitespace-nowrap"
                    >
                      Open {ins.category === 'credit' ? 'Khata' : ins.category === 'stock' ? 'Inventory' : ins.category} →
                    </button>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-[#0C2923]">{ins.title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-[#242521]/75">{ins.detail}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
