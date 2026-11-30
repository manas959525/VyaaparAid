import React, { useState } from 'react';
import { Check, PackageCheck, ShoppingBag, Star, Truck } from 'lucide-react';
import { useStore } from '../lib/StoreContext';
import { formatINR } from '../shared/finance';

export const PurchasesMarketplaceView: React.FC<{ mode: 'purchases' | 'marketplace' }> = ({ mode }) => {
  const { state, createPurchaseOrder, receivePurchaseOrder } = useStore();
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>('sup-1');
  const [orderQuantities, setOrderQuantities] = useState<Record<string, number>>({});
  const [sortBy, setSortBy] = useState<'rating' | 'leadTime' | 'minOrder'>('rating');

  if (!state) return null;

  const sortedSuppliers = [...state.suppliers].sort((a, b) => {
    if (sortBy === 'leadTime') return a.leadTimeDays - b.leadTimeDays;
    if (sortBy === 'minOrder') return a.minOrderPaise - b.minOrderPaise;
    return b.rating - a.rating;
  });

  const activeSupplier = state.suppliers.find((s) => s.id === selectedSupplierId) || state.suppliers[0];
  const supplierProducts = state.products.filter((p) => p.supplierId === activeSupplier.id);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#0C2923]">
            {mode === 'purchases' ? 'Purchase Orders & Receiving' : 'Local Supplier Marketplace (Demo)'}
          </h2>
          <p className="text-xs text-[#242521]/70">
            {mode === 'purchases'
              ? 'Track supplier orders, mark deliveries received, and automatically restock inventory'
              : 'Demo wholesale marketplace with realistic sample suppliers — clearly labelled, no unverified claims'}
          </p>
        </div>

        {mode === 'marketplace' && (
          <div className="flex items-center gap-1 rounded-xl bg-[#EEE6D7] p-1">
            {(
              [
                ['rating', 'Top Rated'],
                ['leadTime', 'Fastest Delivery'],
                ['minOrder', 'Lowest MOQ'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setSortBy(k)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                  sortBy === k ? 'bg-[#173F35] text-white' : 'text-[#242521]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {mode === 'marketplace' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-5">
            {sortedSuppliers.map((sup) => {
              const selected = sup.id === activeSupplier.id;
              return (
                <button
                  key={sup.id}
                  type="button"
                  onClick={() => setSelectedSupplierId(sup.id)}
                  className={`w-full rounded-2xl border p-4 text-left transition-colors ${
                    selected
                      ? 'border-[#173F35] bg-[#173F35] text-[#F8F5EE]'
                      : 'border-[#173F35]/12 bg-white text-[#242521] hover:bg-[#F8F5EE]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className={`text-[11px] font-medium ${selected ? 'text-[#E8A83E]' : 'text-[#C65A3A]'}`}>
                        {sup.category}
                      </p>
                      <h3 className="font-display text-lg font-semibold">{sup.name}</h3>
                    </div>
                    <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold">
                      <Star className="h-3.5 w-3.5 text-[#E8A83E]" aria-hidden="true" />
                      {sup.rating}
                    </span>
                  </div>
                  <p className={`mt-2 text-xs ${selected ? 'text-[#D8E8D8]' : 'text-[#242521]/70'}`}>
                    {sup.city} · Delivery {sup.leadTimeDays}d · MOQ {formatINR(sup.minOrderPaise)} ·{' '}
                    {sup.reliabilityPercent}% reliable
                  </p>
                </button>
              );
            })}
          </div>

          <div className="rounded-2xl border border-[#173F35]/15 bg-white p-5 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#173F35]/10 pb-3">
              <div>
                <h3 className="font-display text-xl font-semibold text-[#0C2923]">{activeSupplier.name}</h3>
                <p className="text-xs text-[#242521]/65">
                  Wholesale Catalogue · MOQ {formatINR(activeSupplier.minOrderPaise)} · ETA {activeSupplier.leadTimeDays}{' '}
                  day(s)
                </p>
              </div>
              <span className="text-xs text-[#242521]/60">{activeSupplier.phone}</span>
            </div>

            <div className="mt-4 divide-y divide-[#173F35]/8">
              {supplierProducts.map((p) => {
                const qty = orderQuantities[p.id] ?? 10;
                return (
                  <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <p className="text-sm font-medium text-[#0C2923]">{p.name}</p>
                      <p className="font-mono text-xs text-[#242521]/65 tabular-nums">
                        Wholesale {formatINR(p.purchasePricePaise)}/{p.unit} · In Shop: {p.quantity} {p.unit}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min="1"
                        aria-label={`Order quantity for ${p.name}`}
                        value={qty}
                        onChange={(e) =>
                          setOrderQuantities((prev) => ({
                            ...prev,
                            [p.id]: Math.max(1, Number(e.target.value) || 1),
                          }))
                        }
                        className="w-16 rounded-lg border border-[#173F35]/20 px-2 py-1.5 font-mono text-xs tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          createPurchaseOrder(activeSupplier.id, [{ productId: p.id, quantity: qty }], 'Manual Entry')
                        }
                        className="inline-flex items-center gap-1 rounded-xl bg-[#173F35] px-3 py-1.5 text-xs font-semibold text-[#F8F5EE] hover:bg-[#0C2923]"
                      >
                        <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
                        Create PO ({formatINR(qty * p.purchasePricePaise)})
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Purchase Orders Tracker (shown in both views) */}
      <div className="rounded-2xl border border-[#173F35]/12 bg-white p-5">
        <div className="flex items-center gap-2 border-b border-[#173F35]/10 pb-3">
          <Truck className="h-5 w-5 text-[#173F35]" aria-hidden="true" />
          <h3 className="font-display text-xl font-semibold text-[#0C2923]">Purchase Orders</h3>
        </div>
        <div className="mt-3 divide-y divide-[#173F35]/10">
          {state.purchaseOrders.map((po) => (
            <div key={po.id} className="flex flex-wrap items-center justify-between gap-4 py-3.5">
              <div>
                <p className="font-mono text-xs font-semibold text-[#0C2923]">
                  {po.poNumber} · {po.supplierName}
                </p>
                <p className="mt-0.5 text-xs text-[#242521]/75">
                  {po.items.map((i) => `${i.quantity} ${i.unit} ${i.productName}`).join(', ')}
                </p>
                <p className="mt-0.5 text-[11px] text-[#242521]/60">
                  ETA {po.expectedDeliveryDate} · Status: {po.status.toUpperCase()} · Payment: {po.paymentStatus}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono text-sm font-semibold text-[#0C2923] tabular-nums">
                  {formatINR(po.totalPaise)}
                </span>
                {po.status !== 'received' ? (
                  <button
                    type="button"
                    onClick={() => receivePurchaseOrder(po.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#173F35] px-3.5 py-2 text-xs font-semibold text-[#F8F5EE] hover:bg-[#0C2923]"
                  >
                    <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    Mark Received
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#173F35]">
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Stocked
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
