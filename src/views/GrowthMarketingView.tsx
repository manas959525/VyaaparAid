import React, { useState } from 'react';
import { Award, Check, Copy, Megaphone, PackageOpen, Sparkles } from 'lucide-react';
import { useStore } from '../lib/StoreContext';
import { computeSlowMovingProducts, formatINR } from '../shared/finance';

export const GrowthMarketingView: React.FC = () => {
  const { state, notify } = useStore();

  const isHindi = state?.shop.language === 'hi';
  const defaultTitle = isHindi ? 'साप्ताहिक बचत ऑफर' : 'Weekly Grocery Savings Offer';
  const defaultBody = state
    ? isHindi
      ? `${state.shop.hindiName} में इस सप्ताह 5 किलो बासमती चावल और 1 लीटर सरसों तेल के कॉम्बो पर ₹25 की विशेष बचत! ${state.shop.city} में त्वरित होम डिलीवरी उपलब्ध है।`
      : `Special weekly savings at ${state.shop.name} (${state.shop.city}): Save ₹25 on 5kg Basmati Rice + 1L Mustard Oil combo. Call ${state.shop.phone} for doorstep delivery.`
    : '';

  const [offerTitle, setOfferTitle] = useState(defaultTitle);
  const [offerBody, setOfferBody] = useState(defaultBody);
  const [approvedToShare, setApprovedToShare] = useState(false);

  if (!state) return null;

  const topLoyalCustomers = [...state.customers].sort((a, b) => b.loyaltyPoints - a.loyaltyPoints).slice(0, 6);

  const highMarginProducts = [...state.products]
    .map((p) => ({
      ...p,
      marginPct:
        p.sellingPricePaise > 0
          ? Math.round(((p.sellingPricePaise - p.purchasePricePaise) / p.sellingPricePaise) * 100)
          : 0,
    }))
    .sort((a, b) => b.marginPct - a.marginPct)
    .slice(0, 5);

  const slowMoving = computeSlowMovingProducts(state.products, state.sales);

  const handleCopyCatalog = () => {
    const lines = [
      `🛒 *${state.shop.name}* (${state.shop.city})`,
      `Order via call/WhatsApp: ${state.shop.phone}`,
      '',
      ...state.products.slice(0, 10).map((p) => `• ${p.name} — ${formatINR(p.sellingPricePaise)}/${p.unit}`),
    ];
    navigator.clipboard?.writeText(lines.join('\n'));
    notify('Shareable product catalogue copied to clipboard', 'success');
  };

  const applyClearanceTemplate = (productName: string, qty: number, unit: string) => {
    setApprovedToShare(false);
    if (state.shop.language === 'hi') {
      setOfferTitle(`${productName} स्टॉक क्लीयरेंस ऑफर`);
      setOfferBody(
        `${state.shop.hindiName} में ${productName} (${qty} ${unit} उपलब्ध) पर विशेष 10% छूट! आज ही संपर्क करें: ${state.shop.phone}`
      );
    } else {
      setOfferTitle(`${productName} Counter Offer`);
      setOfferBody(
        `Limited neighborhood offer at ${state.shop.name}: Get 10% off on ${productName} while fresh stock (${qty} ${unit}) lasts. Call ${state.shop.phone}.`
      );
    }
    notify(`Loaded clearance promo template for ${productName}`, 'info');
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-semibold text-[#0C2923]">Customer Growth &amp; Local Marketing</h2>
        <p className="text-xs text-[#242521]/70">
          Loyalty rewards, high-margin insights, slow-moving stock clearance, and shopkeeper-approved Hindi/English promotions
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Loyalty Leaderboard */}
        <div className="rounded-2xl border border-[#173F35]/12 bg-white p-5 lg:col-span-4">
          <div className="flex items-center gap-2 border-b border-[#173F35]/10 pb-3">
            <Award className="h-5 w-5 text-[#E8A83E]" aria-hidden="true" />
            <h3 className="font-display text-xl font-semibold text-[#0C2923]">Customer Loyalty</h3>
          </div>
          <div className="mt-3 divide-y divide-[#173F35]/8">
            {topLoyalCustomers.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#242521]/65">
                Customer loyalty points appear automatically as bills are recorded.
              </p>
            ) : (
              topLoyalCustomers.map((c, idx) => (
                <div key={c.id} className="flex items-center justify-between py-2.5 text-sm">
                  <div className="min-w-0 pr-2">
                    <p className="truncate font-semibold text-[#0C2923]">
                      0{idx + 1}. {c.name}
                    </p>
                    <p className="truncate text-xs text-[#242521]/65">{c.notes || 'Regular customer'}</p>
                  </div>
                  <span className="shrink-0 font-mono text-xs font-semibold text-[#173F35] tabular-nums">
                    {c.loyaltyPoints} pts
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* High-Margin Products to Promote */}
        <div className="rounded-2xl border border-[#173F35]/12 bg-[#F8F5EE] p-5 lg:col-span-4">
          <div className="flex items-center gap-2 border-b border-[#173F35]/10 pb-3">
            <Sparkles className="h-5 w-5 text-[#173F35]" aria-hidden="true" />
            <h3 className="font-display text-xl font-semibold text-[#0C2923]">High-Margin Items</h3>
          </div>
          <div className="mt-3 divide-y divide-[#173F35]/8">
            {highMarginProducts.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#242521]/65">Add products in Inventory to see margin leaders.</p>
            ) : (
              highMarginProducts.map((p) => (
                <div key={p.id} className="flex items-center justify-between py-2.5 text-sm">
                  <div className="min-w-0 pr-2">
                    <p className="truncate font-medium text-[#0C2923]">{p.name}</p>
                    <p className="font-mono text-xs text-[#242521]/65 tabular-nums">
                      Buy {formatINR(p.purchasePricePaise)} · Sell {formatINR(p.sellingPricePaise)}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-sm font-bold text-[#173F35] tabular-nums">{p.marginPct}%</span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Slow-Moving Stock Clearance */}
        <div className="rounded-2xl border border-[#C65A3A]/20 bg-white p-5 lg:col-span-4">
          <div className="flex items-center gap-2 border-b border-[#173F35]/10 pb-3">
            <PackageOpen className="h-5 w-5 text-[#C65A3A]" aria-hidden="true" />
            <h3 className="font-display text-xl font-semibold text-[#0C2923]">Slow-Moving Stock</h3>
          </div>
          <p className="mt-2 text-[11px] text-[#242521]/70">
            Items with ≤1 sale in 14 days — tap to draft a clearance discount offer.
          </p>
          <div className="mt-2 divide-y divide-[#173F35]/8">
            {slowMoving.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#242521]/65">
                All stocked items have active movement right now.
              </p>
            ) : (
              slowMoving.slice(0, 5).map((item) => (
                <div key={item.productId} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#0C2923]">{item.productName}</p>
                    <p className="font-mono text-[11px] text-[#242521]/65 tabular-nums">
                      {item.quantity} {item.unit} · Tied: {formatINR(item.tiedUpCapitalPaise)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => applyClearanceTemplate(item.productName, item.quantity, item.unit)}
                    className="shrink-0 rounded-lg border border-[#C65A3A]/30 px-2.5 py-1 text-[11px] font-semibold text-[#C65A3A] hover:bg-[#C65A3A] hover:text-white transition-colors"
                  >
                    Promo
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Digital Shop Profile & Approved WhatsApp Campaign */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#173F35]/12 bg-white p-5 lg:col-span-5 space-y-4">
          <h3 className="font-display text-xl font-semibold text-[#0C2923]">Digital Shop Catalogue</h3>
          <div className="rounded-xl bg-[#EEE6D7]/60 p-4">
            <p className="font-display text-lg font-semibold text-[#0C2923]">{state.shop.name}</p>
            <p className="text-xs text-[#242521]/75">
              {state.shop.address}, {state.shop.city} · {state.shop.phone}
            </p>
            <p className="mt-2 text-xs text-[#173F35] font-medium">
              {state.products.length} items ready for neighborhood orders
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyCatalog}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#173F35] py-2.5 text-xs font-semibold text-[#F8F5EE]"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            Copy Shareable WhatsApp Catalogue
          </button>
        </div>

        <div className="rounded-2xl border border-[#173F35]/12 bg-white p-5 lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Megaphone className="h-5 w-5 text-[#C65A3A]" aria-hidden="true" />
              <h3 className="font-display text-xl font-semibold text-[#0C2923]">Festival &amp; Clearance Composer</h3>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setApprovedToShare(false);
                  setOfferTitle('साप्ताहिक बचत ऑफर');
                  setOfferBody(
                    `${state.shop.hindiName} में इस सप्ताह 5 किलो बासमती चावल और 1 लीटर सरसों तेल पर ₹25 की विशेष बचत! ऑर्डर के लिए कॉल करें: ${state.shop.phone}`
                  );
                }}
                className="rounded-lg border border-[#173F35]/20 px-2.5 py-1 text-[11px] font-semibold text-[#173F35] hover:bg-[#EEE6D7]"
              >
                हिंदी Template
              </button>
              <button
                type="button"
                onClick={() => {
                  setApprovedToShare(false);
                  setOfferTitle('Weekly Grocery Savings Offer');
                  setOfferBody(
                    `Special weekly savings at ${state.shop.name} (${state.shop.city}): Save ₹25 on 5kg Basmati Rice + 1L Mustard Oil combo. Call ${state.shop.phone}.`
                  );
                }}
                className="rounded-lg border border-[#173F35]/20 px-2.5 py-1 text-[11px] font-semibold text-[#173F35] hover:bg-[#EEE6D7]"
              >
                English Template
              </button>
            </div>
          </div>
          <p className="text-xs text-[#242521]/70">
            VyaaparAid never sends customer messages automatically — review and approve before sharing.
          </p>
          <input
            type="text"
            aria-label="Campaign Title"
            value={offerTitle}
            onChange={(e) => {
              setOfferTitle(e.target.value);
              setApprovedToShare(false);
            }}
            className="w-full rounded-xl border border-[#173F35]/15 px-3 py-2 text-sm font-semibold"
          />
          <textarea
            rows={3}
            aria-label="Campaign Message"
            value={offerBody}
            onChange={(e) => {
              setOfferBody(e.target.value);
              setApprovedToShare(false);
            }}
            className="w-full rounded-xl border border-[#173F35]/15 px-3 py-2 text-sm"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs font-medium text-[#0C2923]">
              <input
                type="checkbox"
                checked={approvedToShare}
                onChange={(e) => setApprovedToShare(e.target.checked)}
                className="h-4 w-4 rounded accent-[#173F35]"
              />
              I approve this promotional message for customer sharing
            </label>
            <button
              type="button"
              disabled={!approvedToShare}
              onClick={() => {
                navigator.clipboard?.writeText(`*${offerTitle}*\n${offerBody}`);
                notify('Approved promotional message copied for WhatsApp broadcast', 'success');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#173F35] px-4 py-2 text-xs font-semibold text-[#F8F5EE] disabled:opacity-40"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Copy Approved Promo
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
