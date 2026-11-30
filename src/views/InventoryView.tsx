import React, { useState } from 'react';
import { Download, Mic, PackagePlus, Search, ShoppingCart } from 'lucide-react';
import { StockAdjustmentPanel } from '../components/StockAdjustmentPanel';
import { useStore } from '../lib/StoreContext';
import { computeReorderRecommendations, computeStockHealth, formatINR, toPaise } from '../shared/finance';
import type { Product, StockHealthStatus } from '../shared/types';

const HEALTH_STYLES: Record<StockHealthStatus, { label: string; textClass: string }> = {
  healthy: { label: 'Healthy', textClass: 'text-[#173F35]' },
  low_stock: { label: 'Low Stock', textClass: 'text-[#B27614]' },
  out_of_stock: { label: 'Out of Stock', textClass: 'text-[#C65A3A]' },
  expiring_soon: { label: 'Expiring Soon', textClass: 'text-[#B27614]' },
};

export const InventoryView: React.FC<{ onTriggerVoiceCommand: (cmd?: string) => void }> = ({
  onTriggerVoiceCommand,
}) => {
  const { state, adjustStock, addProduct, createPurchaseOrder, notify } = useStore();
  const [search, setSearch] = useState('');
  const [healthFilter, setHealthFilter] = useState<'all' | StockHealthStatus>('all');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editedOrderQty, setEditedOrderQty] = useState<Record<string, number>>({});
  const [rejectedRecs, setRejectedRecs] = useState<string[]>([]);

  // New product form
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState('Staples');
  const [newUnit, setNewUnit] = useState('kg');
  const [newBuyRs, setNewBuyRs] = useState('40');
  const [newSellRs, setNewSellRs] = useState('50');
  const [newQty, setNewQty] = useState('20');

  if (!state) return null;

  const recommendations = computeReorderRecommendations(state.products, state.sales).filter(
    (r) => !rejectedRecs.includes(r.productId)
  );

  const filteredProducts = state.products.filter((p) => {
    const q = search.toLowerCase();
    const matchesSearch =
      p.name.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      p.barcode.toLowerCase().includes(q);
    if (!matchesSearch) return false;
    if (healthFilter === 'all') return true;
    return computeStockHealth(p) === healthFilter;
  });

  const exportInventoryCsv = () => {
    const header = 'SKU,Barcode,Name,Category,Stock,Unit,Buy_INR,Sell_INR,GST_%,Expiry,Supplier';
    const rows = state.products.map((p) =>
      [
        p.sku,
        p.barcode,
        `"${p.name.replace(/"/g, '""')}"`,
        p.category,
        p.quantity,
        p.unit,
        (p.purchasePricePaise / 100).toFixed(2),
        (p.sellingPricePaise / 100).toFixed(2),
        p.gstRatePercent,
        p.expiryDate,
        `"${p.supplierName.replace(/"/g, '""')}"`,
      ].join(',')
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vyaaparaid-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Exported inventory stock sheet to CSV', 'success');
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const sup = state.suppliers[0];
    const ok = await addProduct({
      name: newName.trim(),
      hindiAliases: [newName.trim().toLowerCase()],
      category: newCategory,
      brand: 'Local',
      sku: `SK-${1051 + state.products.length}`,
      barcode: `890105800${200 + state.products.length}`,
      purchasePricePaise: toPaise(Number(newBuyRs) || 0),
      sellingPricePaise: toPaise(Number(newSellRs) || 0),
      gstRatePercent: 5,
      quantity: Number(newQty) || 0,
      unit: newUnit,
      supplierId: sup.id,
      supplierName: sup.name,
      minStockLevel: 10,
      expiryDate: '2027-08-01',
      batchNumber: 'B26-NEW',
    });
    if (ok) {
      setShowAddModal(false);
      setNewName('');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#0C2923]">Inventory &amp; AI Reorder</h2>
          <p className="text-xs text-[#242521]/70">
            {state.products.length} products · Real-time stock health, expiry alerts &amp; velocity forecasts
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={exportInventoryCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#173F35]/20 bg-white px-3.5 py-2.5 text-xs font-semibold text-[#0C2923] hover:bg-[#EEE6D7]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => onTriggerVoiceCommand('10 किलो चीनी स्टॉक में जोड़ दो।')}
            className="inline-flex items-center gap-2 rounded-xl border border-[#173F35]/20 bg-white px-4 py-2.5 text-xs font-semibold text-[#173F35] hover:bg-[#EEE6D7]"
          >
            <Mic className="h-4 w-4 text-[#C65A3A]" aria-hidden="true" />
            Voice Stock Add
          </button>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-[#173F35] px-4 py-2.5 text-xs font-semibold text-[#F8F5EE] hover:bg-[#0C2923]"
          >
            <PackagePlus className="h-4 w-4" aria-hidden="true" />
            Add Product
          </button>
        </div>
      </div>

      {/* Animated Stock Adjustment Panel when a product is selected */}
      {selectedProduct && (
        <StockAdjustmentPanel
          productName={selectedProduct.name}
          unit={selectedProduct.unit}
          currentQuantity={selectedProduct.quantity}
          deltaQuantity={10}
          purchasePricePaise={selectedProduct.purchasePricePaise}
          onCancel={() => setSelectedProduct(null)}
          onConfirm={async (deltaQty, costPaise) => {
            const ok = await adjustStock({
              productId: selectedProduct.id,
              deltaQuantity: deltaQty,
              movementType: deltaQty >= 0 ? 'stock_add' : 'stock_remove',
              reason: 'Manual counter stock adjustment',
              purchasePricePaise: costPaise,
              source: 'Manual Entry',
            });
            if (ok) setSelectedProduct(null);
          }}
        />
      )}

      {/* AI Stock Order Suggestions */}
      {recommendations.length > 0 && (
        <div className="rounded-2xl border border-[#E8A83E]/40 bg-[#EEE6D7]/55 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#173F35]/10 pb-3">
            <div>
              <h3 className="font-display text-xl font-semibold text-[#0C2923]">
                AI Stock Order Suggestions ({recommendations.length})
              </h3>
              <p className="text-xs text-[#242521]/70">
                Predictions derived from actual 30-day sales velocity — orders require your explicit approval
              </p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {recommendations.slice(0, 4).map((rec) => {
              const qty = editedOrderQty[rec.productId] ?? rec.suggestedOrderQty;
              const estCost = Math.round((rec.estimatedCostPaise / rec.suggestedOrderQty) * qty);
              return (
                <div key={rec.productId} className="rounded-xl border border-[#173F35]/12 bg-white p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-[#C65A3A]">
                        {rec.urgency.toUpperCase()} · {rec.supplierName}
                      </p>
                      <h4 className="font-semibold text-[#0C2923]">{rec.productName}</h4>
                    </div>
                    <span className="font-mono text-xs font-semibold text-[#0C2923] tabular-nums">
                      Est. {formatINR(estCost)}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-[#242521]/75">{rec.reason}</p>
                  {rec.expectedStockoutDate && (
                    <p className="mt-1 text-[11px] font-medium text-[#B27614]">
                      Predicted stockout: {rec.expectedStockoutDate} ({rec.daysUntilStockout}d)
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#173F35]/10">
                    <div className="flex items-center gap-2">
                      <label htmlFor={`po-qty-${rec.productId}`} className="text-xs text-[#242521]/70">
                        Order Qty ({rec.unit}):
                      </label>
                      <input
                        id={`po-qty-${rec.productId}`}
                        type="number"
                        min="1"
                        value={qty}
                        onChange={(e) =>
                          setEditedOrderQty((prev) => ({
                            ...prev,
                            [rec.productId]: Math.max(1, Number(e.target.value) || 1),
                          }))
                        }
                        className="w-16 rounded-lg border border-[#173F35]/20 px-2 py-1 font-mono text-xs font-semibold tabular-nums"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setRejectedRecs((prev) => [...prev, rec.productId]);
                          notify(`Dismissed reorder suggestion for ${rec.productName}`, 'info');
                        }}
                        className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#242521]/70 hover:bg-[#EEE6D7]"
                      >
                        Dismiss
                      </button>
                      <button
                        type="button"
                        onClick={() => createPurchaseOrder(rec.supplierId, [{ productId: rec.productId, quantity: qty }], 'Manual Entry')}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#173F35] px-3 py-1.5 text-xs font-semibold text-[#F8F5EE] hover:bg-[#0C2923]"
                      >
                        <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
                        Approve PO
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Search & Health Filter Bar */}
      <div className="rounded-2xl border border-[#173F35]/12 bg-white p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 rounded-xl border border-[#173F35]/15 bg-[#F8F5EE] px-3 py-2 sm:w-80">
            <Search className="h-4 w-4 text-[#242521]/50" aria-hidden="true" />
            <label htmlFor="inv-search" className="sr-only">
              Search inventory products
            </label>
            <input
              id="inv-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, category, SKU..."
              className="w-full bg-transparent text-sm focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-xl bg-[#EEE6D7]/70 p-1">
            {(
              [
                ['all', 'All'],
                ['healthy', 'Healthy'],
                ['low_stock', 'Low Stock'],
                ['out_of_stock', 'Out of Stock'],
                ['expiring_soon', 'Expiring Soon'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setHealthFilter(key)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  healthFilter === key ? 'bg-[#173F35] text-[#F8F5EE]' : 'text-[#242521] hover:bg-white/60'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#173F35]/12 text-xs text-[#242521]/65">
                <th className="py-2.5 pr-4 font-medium">Product</th>
                <th className="py-2.5 pr-4 font-medium">Category</th>
                <th className="py-2.5 pr-4 font-medium">Health</th>
                <th className="py-2.5 pr-4 font-medium text-right">Stock</th>
                <th className="py-2.5 pr-4 font-medium text-right">Buy / Sell</th>
                <th className="py-2.5 pr-4 font-medium text-right">Margin</th>
                <th className="py-2.5 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#173F35]/8">
              {filteredProducts.map((p) => {
                const health = computeStockHealth(p);
                const hs = HEALTH_STYLES[health];
                const marginPct =
                  p.sellingPricePaise > 0
                    ? Math.round(((p.sellingPricePaise - p.purchasePricePaise) / p.sellingPricePaise) * 100)
                    : 0;
                return (
                  <tr key={p.id} className="hover:bg-[#F8F5EE]/70">
                    <td className="py-2.5 pr-4">
                      <p className="font-medium text-[#0C2923]">{p.name}</p>
                      <p className="text-[11px] text-[#242521]/60 font-mono">
                        {p.sku} · Exp {p.expiryDate}
                      </p>
                    </td>
                    <td className="py-2.5 pr-4 text-xs text-[#242521]/75">{p.category}</td>
                    <td className={`py-2.5 pr-4 text-xs font-semibold ${hs.textClass}`}>{hs.label}</td>
                    <td className="py-2.5 pr-4 text-right font-mono text-xs font-semibold text-[#0C2923] tabular-nums">
                      {p.quantity} {p.unit}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono text-xs text-[#242521]/80 tabular-nums">
                      {formatINR(p.purchasePricePaise)} / {formatINR(p.sellingPricePaise)}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono text-xs text-[#173F35] tabular-nums">
                      {marginPct}%
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedProduct(p)}
                        className="rounded-lg border border-[#173F35]/20 px-2.5 py-1 text-xs font-semibold text-[#173F35] hover:bg-[#173F35] hover:text-white transition-colors"
                      >
                        Adjust
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Product Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleCreateProduct} className="w-full max-w-md rounded-2xl bg-[#F8F5EE] p-6 border border-[#173F35]/20 space-y-4">
            <h3 className="font-display text-xl font-semibold text-[#0C2923]">Add New Grocery Product</h3>
            <div>
              <label htmlFor="new-prod-name" className="block text-xs text-[#242521]/70">
                Product Name
              </label>
              <input
                id="new-prod-name"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Organic Jaggery (गुड़)"
                className="mt-1 w-full rounded-xl border border-[#173F35]/20 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="new-prod-cat" className="block text-xs text-[#242521]/70">
                  Category
                </label>
                <input
                  id="new-prod-cat"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#173F35]/20 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="new-prod-unit" className="block text-xs text-[#242521]/70">
                  Unit
                </label>
                <input
                  id="new-prod-unit"
                  value={newUnit}
                  onChange={(e) => setNewUnit(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#173F35]/20 bg-white px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="new-prod-buy" className="block text-xs text-[#242521]/70">
                  Buy ₹
                </label>
                <input
                  id="new-prod-buy"
                  type="number"
                  value={newBuyRs}
                  onChange={(e) => setNewBuyRs(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#173F35]/20 bg-white px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label htmlFor="new-prod-sell" className="block text-xs text-[#242521]/70">
                  Sell ₹
                </label>
                <input
                  id="new-prod-sell"
                  type="number"
                  value={newSellRs}
                  onChange={(e) => setNewSellRs(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#173F35]/20 bg-white px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label htmlFor="new-prod-qty" className="block text-xs text-[#242521]/70">
                  Opening Qty
                </label>
                <input
                  id="new-prod-qty"
                  type="number"
                  value={newQty}
                  onChange={(e) => setNewQty(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#173F35]/20 bg-white px-3 py-2 font-mono text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="rounded-xl border border-[#173F35]/20 px-4 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button type="submit" className="rounded-xl bg-[#173F35] px-4 py-2 text-xs font-semibold text-[#F8F5EE]">
                Save Product
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
