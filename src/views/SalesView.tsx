import React, { useState } from 'react';
import { Award, Check, Copy, Mic, Plus, Printer, Receipt, Search, Trash2, X } from 'lucide-react';
import { useStore } from '../lib/StoreContext';
import { calculateSaleTotals, formatINR, toPaise } from '../shared/finance';
import type { PaymentMethod, Sale, SaleItem } from '../shared/types';

export const SalesView: React.FC<{ onTriggerVoiceCommand: (cmd?: string) => void }> = ({
  onTriggerVoiceCommand,
}) => {
  const { state, recordSale, notify } = useStore();
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<Array<{ productId: string; quantity: number }>>([]);
  const [discountRs, setDiscountRs] = useState('0');
  const [redeemPoints, setRedeemPoints] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [cashRs, setCashRs] = useState('');
  const [upiRs, setUpiRs] = useState('');
  const [creditRs, setCreditRs] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [quickSaleRs, setQuickSaleRs] = useState('');
  const [selectedReceipt, setSelectedReceipt] = useState<Sale | null>(null);
  const [busy, setBusy] = useState(false);

  if (!state) return null;

  const selectedCustomer = state.customers.find((c) => c.id === customerId);
  const canRedeemLoyalty = Boolean(selectedCustomer && selectedCustomer.loyaltyPoints >= 100);
  const loyaltyDiscountPaise = redeemPoints && canRedeemLoyalty ? 2500 : 0; // 100 pts = ₹25
  const effectiveDiscountPaise = toPaise(Number(discountRs) || 0) + loyaltyDiscountPaise;

  const filteredProducts = state.products
    .filter((p) => p.name.toLowerCase().includes(search.toLowerCase()) || p.sku.toLowerCase().includes(search.toLowerCase()))
    .slice(0, 12);

  const saleItems: SaleItem[] = cart
    .map((c) => {
      const p = state.products.find((pr) => pr.id === c.productId);
      if (!p) return null;
      return {
        productId: p.id,
        productName: p.name,
        quantity: c.quantity,
        unit: p.unit,
        unitPricePaise: p.sellingPricePaise,
        purchasePricePaise: p.purchasePricePaise,
        gstRatePercent: p.gstRatePercent,
        lineTotalPaise: Math.round(c.quantity * p.sellingPricePaise),
        cogsPaise: Math.round(c.quantity * p.purchasePricePaise),
      };
    })
    .filter((x): x is SaleItem => Boolean(x));

  const totals =
    saleItems.length > 0
      ? calculateSaleTotals(saleItems, effectiveDiscountPaise, state.shop.gstEnabled)
      : {
          subtotalPaise: toPaise(Number(quickSaleRs) || 0),
          discountPaise: effectiveDiscountPaise,
          taxPaise: 0,
          totalPaise: Math.max(0, toPaise(Number(quickSaleRs) || 0) - effectiveDiscountPaise),
          cogsPaise: 0,
        };

  const addToCart = (productId: string) => {
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === productId);
      if (existing) return prev.map((i) => (i.productId === productId ? { ...i, quantity: i.quantity + 1 } : i));
      return [...prev, { productId, quantity: 1 }];
    });
  };

  const setCartItemQuantity = (productId: string, quantity: number) => {
    setCart((prev) => prev.map((i) => (i.productId === productId ? { ...i, quantity: Math.max(0.25, quantity) } : i)));
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (totals.totalPaise <= 0) return;
    setBusy(true);
    try {
      const customer = state.customers.find((c) => c.id === customerId);
      const breakdown =
        paymentMethod === 'split'
          ? {
              cashPaise: toPaise(Number(cashRs) || 0),
              upiPaise: toPaise(Number(upiRs) || 0),
              cardPaise: 0,
              bankTransferPaise: 0,
              creditPaise: toPaise(Number(creditRs) || 0),
            }
          : {
              cashPaise: paymentMethod === 'cash' ? totals.totalPaise : 0,
              upiPaise: paymentMethod === 'upi' ? totals.totalPaise : 0,
              cardPaise: paymentMethod === 'card' ? totals.totalPaise : 0,
              bankTransferPaise: paymentMethod === 'bank_transfer' ? totals.totalPaise : 0,
              creditPaise: paymentMethod === 'credit' ? totals.totalPaise : 0,
            };

      const ok = await recordSale({
        customerId: customer?.id,
        customerName: customer?.name,
        items: saleItems.map((i) => ({
          productId: i.productId,
          productName: i.productName,
          quantity: i.quantity,
          unitPricePaise: i.unitPricePaise,
        })),
        quickTotalPaise: saleItems.length === 0 ? toPaise(Number(quickSaleRs) || 0) : undefined,
        discountPaise: toPaise(Number(discountRs) || 0),
        redeemLoyaltyPoints: redeemPoints && canRedeemLoyalty ? 100 : 0,
        paymentMethod,
        paymentBreakdown: breakdown,
        source: 'Manual Entry',
      });
      if (ok) {
        setCart([]);
        setQuickSaleRs('');
        setDiscountRs('0');
        setRedeemPoints(false);
        setCashRs('');
        setUpiRs('');
        setCreditRs('');
      }
    } finally {
      setBusy(false);
    }
  };

  const formatReceiptLines = (sale: Sale) =>
    [
      `${state.shop.name} (${state.shop.address})`,
      state.shop.gstEnabled ? `GSTIN: ${state.shop.gstin}` : 'Non-GST Bill',
      `Invoice: ${sale.invoiceNumber} | Date: ${new Date(sale.timestamp).toLocaleString('en-IN')}`,
      `Customer: ${sale.customerName || 'Walk-in Customer'}`,
      '----------------------------------------',
      ...sale.items.map(
        (i) => `${i.productName} x ${i.quantity} ${i.unit} = ${formatINR(i.lineTotalPaise)}`
      ),
      sale.items.length === 0 ? `Counter Sale = ${formatINR(sale.subtotalPaise)}` : '',
      '----------------------------------------',
      `Subtotal: ${formatINR(sale.subtotalPaise)}`,
      `Discount: ${formatINR(sale.discountPaise)}`,
      `GST Included: ${formatINR(sale.taxPaise)}`,
      `Total: ${formatINR(sale.totalPaise)}`,
      `Payment: Cash ${formatINR(sale.paymentBreakdown.cashPaise)} | UPI ${formatINR(sale.paymentBreakdown.upiPaise)} | Udhar ${formatINR(sale.paymentBreakdown.creditPaise)}`,
      state.shop.language === 'hi'
        ? `${state.shop.hindiName} से खरीदारी के लिए धन्यवाद!`
        : `Thank you for shopping at ${state.shop.name}!`,
    ].filter(Boolean);

  const downloadReceipt = (sale: Sale) => {
    const lines = formatReceiptLines(sale);
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sale.invoiceNumber}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyWhatsAppReceipt = (sale: Sale) => {
    const isHindi = state.shop.language === 'hi';
    const itemsText =
      sale.items.length > 0
        ? sale.items.map((i) => `• ${i.productName} (${i.quantity} ${i.unit}) — ${formatINR(i.lineTotalPaise)}`).join('\n')
        : `• ${isHindi ? 'काउंटर बिक्री' : 'Counter Sale'} — ${formatINR(sale.subtotalPaise)}`;

    const msg = isHindi
      ? `🧾 *${state.shop.hindiName}* (${sale.invoiceNumber})\nग्राहक: ${sale.customerName || 'नकद ग्राहक'}\n${itemsText}\nकुल राशि: *${formatINR(sale.totalPaise)}*\nखरीदारी के लिए धन्यवाद!`
      : `🧾 *${state.shop.name}* (${sale.invoiceNumber})\nCustomer: ${sale.customerName || 'Walk-in'}\n${itemsText}\nTotal Paid: *${formatINR(sale.totalPaise)}*\nThank you for shopping with us!`;

    navigator.clipboard?.writeText(msg);
    notify(isHindi ? 'WhatsApp बिल कॉपी हो गया' : 'WhatsApp receipt copied to clipboard', 'success');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#0C2923]">Sales &amp; Digital Billing</h2>
          <p className="text-xs text-[#242521]/70">
            Itemized counter POS, loose-weight presets, loyalty redemption, split Cash/UPI/Credit &amp; WhatsApp receipts
          </p>
        </div>
        <button
          type="button"
          onClick={() => onTriggerVoiceCommand('दो किलो चावल और एक किलो दाल बेची।')}
          className="inline-flex items-center gap-2 rounded-xl bg-[#173F35] px-4 py-2.5 text-xs font-semibold text-[#F8F5EE] hover:bg-[#0C2923]"
        >
          <Mic className="h-4 w-4 text-[#E8A83E]" aria-hidden="true" />
          Voice Sale Demo
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Product Quick Picker */}
        <div className="rounded-2xl border border-[#173F35]/12 bg-white p-5 lg:col-span-7">
          <div className="flex items-center gap-2 rounded-xl border border-[#173F35]/15 bg-[#F8F5EE] px-3 py-2">
            <Search className="h-4 w-4 text-[#242521]/50" aria-hidden="true" />
            <label htmlFor="pos-search" className="sr-only">
              Search products to add to bill
            </label>
            <input
              id="pos-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search rice, dal, biscuits, milk, SKU..."
              className="w-full bg-transparent text-sm focus:outline-none"
            />
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {filteredProducts.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => addToCart(p.id)}
                className="flex items-center justify-between rounded-xl border border-[#173F35]/10 bg-[#F8F5EE]/70 p-3 text-left hover:border-[#173F35]/35 hover:bg-[#EEE6D7]/55 transition-colors"
              >
                <div className="min-w-0 pr-2">
                  <p className="truncate text-sm font-medium text-[#0C2923]">{p.name}</p>
                  <p className="text-xs text-[#242521]/65 font-mono tabular-nums">
                    {p.quantity} {p.unit} left · {formatINR(p.sellingPricePaise)}/{p.unit}
                  </p>
                </div>
                <Plus className="h-4 w-4 shrink-0 text-[#173F35]" aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>

        {/* Active Bill Checkout */}
        <form onSubmit={handleCheckout} className="rounded-2xl border border-[#173F35]/15 bg-[#F8F5EE] p-5 lg:col-span-5 space-y-4">
          <h3 className="font-display text-xl font-semibold text-[#0C2923]">Current Counter Bill</h3>

          {cart.length === 0 ? (
            <div className="rounded-xl border border-[#173F35]/12 bg-white p-4">
              <label htmlFor="quick-sale-rs" className="block text-xs font-medium text-[#242521]/70">
                Or enter Quick Counter Sale Amount (₹)
              </label>
              <input
                id="quick-sale-rs"
                type="number"
                min="0"
                value={quickSaleRs}
                onChange={(e) => setQuickSaleRs(e.target.value)}
                placeholder="e.g. 1200"
                className="mt-1.5 w-full rounded-lg border border-[#173F35]/15 px-3 py-2 font-mono text-lg font-semibold text-[#0C2923] tabular-nums"
              />
            </div>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {saleItems.map((item) => {
                const isWeightOrVolume = item.unit === 'kg' || item.unit === 'L';
                return (
                  <div
                    key={item.productId}
                    className="rounded-xl bg-white p-2.5 border border-[#173F35]/10 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#0C2923]">{item.productName}</p>
                        <p className="font-mono text-[11px] text-[#242521]/65 tabular-nums">
                          {formatINR(item.unitPricePaise)} × {item.quantity} {item.unit}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-xs font-semibold text-[#0C2923] tabular-nums">
                          {formatINR(item.lineTotalPaise)}
                        </span>
                        <button
                          type="button"
                          aria-label={`Remove ${item.productName}`}
                          onClick={() => setCart((prev) => prev.filter((c) => c.productId !== item.productId))}
                          className="p-1 text-[#C65A3A] hover:bg-[#EEE6D7] rounded"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {isWeightOrVolume && (
                      <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-[#173F35]/8">
                        {[
                          { label: item.unit === 'kg' ? '250g' : '250ml', val: 0.25 },
                          { label: item.unit === 'kg' ? '500g' : '500ml', val: 0.5 },
                          { label: `1${item.unit}`, val: 1 },
                          { label: `2${item.unit}`, val: 2 },
                          { label: `5${item.unit}`, val: 5 },
                        ].map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => setCartItemQuantity(item.productId, preset.val)}
                            className={`rounded-md px-2 py-0.5 text-[10px] font-mono font-semibold transition-colors ${
                              item.quantity === preset.val
                                ? 'bg-[#173F35] text-white'
                                : 'bg-[#F8F5EE] text-[#242521]/80 hover:bg-[#EEE6D7]'
                            }`}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="bill-discount" className="block text-xs text-[#242521]/70">
                Discount (₹)
              </label>
              <input
                id="bill-discount"
                type="number"
                min="0"
                value={discountRs}
                onChange={(e) => setDiscountRs(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#173F35]/15 bg-white px-3 py-2 font-mono text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="bill-customer" className="block text-xs text-[#242521]/70">
                Customer (Optional)
              </label>
              <select
                id="bill-customer"
                value={customerId}
                onChange={(e) => {
                  setCustomerId(e.target.value);
                  setRedeemPoints(false);
                }}
                className="mt-1 w-full rounded-xl border border-[#173F35]/15 bg-white px-3 py-2 text-xs"
              >
                <option value="">Walk-in Customer</option>
                {state.customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.loyaltyPoints} pts)
                  </option>
                ))}
              </select>
            </div>
          </div>

          {canRedeemLoyalty && selectedCustomer && (
            <label className="flex items-center justify-between gap-2 rounded-xl border border-[#E8A83E]/50 bg-white px-3 py-2 text-xs">
              <span className="flex items-center gap-1.5 font-medium text-[#0C2923]">
                <Award className="h-3.5 w-3.5 text-[#E8A83E]" aria-hidden="true" />
                Redeem 100 pts (₹25 off · {selectedCustomer.loyaltyPoints} pts available)
              </span>
              <input
                type="checkbox"
                checked={redeemPoints}
                onChange={(e) => setRedeemPoints(e.target.checked)}
                className="h-4 w-4 accent-[#173F35]"
              />
            </label>
          )}

          <div>
            <p className="text-xs font-medium text-[#242521]/70 mb-1.5">Payment Mode</p>
            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
              {(['cash', 'upi', 'card', 'bank_transfer', 'credit', 'split'] as PaymentMethod[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPaymentMethod(m)}
                  className={`rounded-lg px-2 py-2 text-[11px] font-semibold capitalize transition-colors ${
                    paymentMethod === m
                      ? 'bg-[#173F35] text-[#F8F5EE]'
                      : 'bg-white border border-[#173F35]/15 text-[#242521]'
                  }`}
                >
                  {m === 'bank_transfer' ? 'Bank' : m === 'credit' ? 'Udhar' : m.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          {paymentMethod === 'split' && (
            <div className="grid grid-cols-3 gap-2">
              <input
                type="number"
                placeholder="Cash ₹"
                value={cashRs}
                onChange={(e) => setCashRs(e.target.value)}
                className="rounded-xl border border-[#173F35]/15 bg-white px-2.5 py-2 font-mono text-xs tabular-nums"
              />
              <input
                type="number"
                placeholder="UPI ₹"
                value={upiRs}
                onChange={(e) => setUpiRs(e.target.value)}
                className="rounded-xl border border-[#173F35]/15 bg-white px-2.5 py-2 font-mono text-xs tabular-nums"
              />
              <input
                type="number"
                placeholder="Udhar ₹"
                value={creditRs}
                onChange={(e) => setCreditRs(e.target.value)}
                className="rounded-xl border border-[#173F35]/15 bg-white px-2.5 py-2 font-mono text-xs tabular-nums"
              />
            </div>
          )}

          <div className="border-t border-[#173F35]/15 pt-3 space-y-1 font-mono text-xs tabular-nums">
            <div className="flex justify-between text-[#242521]/70">
              <span>Estimated COGS</span>
              <span>{formatINR(totals.cogsPaise)}</span>
            </div>
            {state.shop.gstEnabled && (
              <div className="flex justify-between text-[#242521]/70">
                <span>Included GST</span>
                <span>{formatINR(totals.taxPaise)}</span>
              </div>
            )}
            <div className="flex justify-between text-base font-bold text-[#0C2923] pt-1">
              <span>Payable Total</span>
              <span>{formatINR(totals.totalPaise)}</span>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy || totals.totalPaise <= 0}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#173F35] py-3 text-sm font-semibold text-[#F8F5EE] hover:bg-[#0C2923] disabled:opacity-50"
          >
            <Check className="h-4 w-4" aria-hidden="true" />
            Record Sale &amp; Generate Receipt
          </button>
        </form>
      </div>

      {/* Recent Sales Table */}
      <div className="rounded-2xl border border-[#173F35]/12 bg-white p-5">
        <h3 className="font-display text-xl font-semibold text-[#0C2923]">Recent Sales &amp; Receipts</h3>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#173F35]/12 text-xs text-[#242521]/65">
                <th className="py-2.5 pr-4 font-medium">Invoice</th>
                <th className="py-2.5 pr-4 font-medium">Customer</th>
                <th className="py-2.5 pr-4 font-medium">Payment</th>
                <th className="py-2.5 pr-4 font-medium">Source</th>
                <th className="py-2.5 pr-4 font-medium text-right">Amount</th>
                <th className="py-2.5 font-medium text-right">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#173F35]/8">
              {state.sales.slice(0, 15).map((sale) => (
                <tr key={sale.id} className={sale.isReversed ? 'opacity-50 line-through' : 'hover:bg-[#F8F5EE]/70'}>
                  <td className="py-2.5 pr-4 font-mono text-xs font-semibold text-[#0C2923]">{sale.invoiceNumber}</td>
                  <td className="py-2.5 pr-4 text-xs text-[#242521]">{sale.customerName || 'Walk-in'}</td>
                  <td className="py-2.5 pr-4 text-xs text-[#242521]/75 capitalize">
                    {sale.paymentMethod.replace('_', ' ')}
                    {!sale.paymentVerified && sale.paymentMethod === 'upi' ? ' (Unverified)' : ''}
                  </td>
                  <td className="py-2.5 pr-4 text-xs text-[#242521]/65">{sale.source}</td>
                  <td className="py-2.5 pr-4 text-right font-mono text-xs font-semibold text-[#0C2923] tabular-nums">
                    {formatINR(sale.totalPaise)}
                  </td>
                  <td className="py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => setSelectedReceipt(sale)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#173F35] hover:underline"
                    >
                      <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                      View
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Digital Receipt Modal */}
      {selectedReceipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-2xl bg-[#F8F5EE] p-6 border border-[#173F35]/20 shadow-xl">
            <div className="flex items-start justify-between border-b border-[#173F35]/15 pb-3">
              <div>
                <h4 className="font-display text-xl font-semibold text-[#0C2923]">{state.shop.name}</h4>
                <p className="text-xs text-[#242521]/70">
                  {state.shop.address} · {state.shop.gstEnabled ? `GSTIN ${state.shop.gstin}` : 'Non-GST Receipt'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close receipt"
                onClick={() => setSelectedReceipt(null)}
                className="p-1.5 rounded-lg hover:bg-[#EEE6D7]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2 text-xs">
              <div className="flex justify-between font-mono">
                <span>{selectedReceipt.invoiceNumber}</span>
                <span>{new Date(selectedReceipt.timestamp).toLocaleString('en-IN')}</span>
              </div>
              <p>Customer: {selectedReceipt.customerName || 'Walk-in Customer'}</p>
              <div className="border-y border-dashed border-[#173F35]/25 py-3 space-y-1.5">
                {selectedReceipt.items.length > 0 ? (
                  selectedReceipt.items.map((item, idx) => (
                    <div key={idx} className="flex justify-between font-mono tabular-nums">
                      <span>
                        {item.productName} ({item.quantity} {item.unit})
                      </span>
                      <span>{formatINR(item.lineTotalPaise)}</span>
                    </div>
                  ))
                ) : (
                  <div className="flex justify-between font-mono tabular-nums">
                    <span>Counter Quick Sale</span>
                    <span>{formatINR(selectedReceipt.subtotalPaise)}</span>
                  </div>
                )}
              </div>
              <div className="flex justify-between font-mono text-sm font-bold text-[#0C2923] pt-1 tabular-nums">
                <span>Total Paid</span>
                <span>{formatINR(selectedReceipt.totalPaise)}</span>
              </div>
              <p className="text-[11px] text-[#242521]/65">
                Breakdown: Cash {formatINR(selectedReceipt.paymentBreakdown.cashPaise)} · UPI{' '}
                {formatINR(selectedReceipt.paymentBreakdown.upiPaise)} · Credit{' '}
                {formatINR(selectedReceipt.paymentBreakdown.creditPaise)}
              </p>
            </div>

            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => copyWhatsAppReceipt(selectedReceipt)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#173F35]/20 bg-white px-3.5 py-2 text-xs font-semibold text-[#173F35]"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                Copy WhatsApp Bill
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#173F35]/20 bg-white px-3.5 py-2 text-xs font-semibold text-[#0C2923]"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                Print
              </button>
              <button
                type="button"
                onClick={() => downloadReceipt(selectedReceipt)}
                className="rounded-xl bg-[#173F35] px-4 py-2 text-xs font-semibold text-[#F8F5EE]"
              >
                Download Receipt
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
