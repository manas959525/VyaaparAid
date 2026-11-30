import React, { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, MessageSquare, Mic, Search } from 'lucide-react';
import { useStore } from '../lib/StoreContext';
import { calculateTotalReceivablesPaise, formatINR, toPaise } from '../shared/finance';
import type { Customer } from '../shared/types';

export const KhataView: React.FC<{ onTriggerVoiceCommand: (cmd?: string) => void }> = ({
  onTriggerVoiceCommand,
}) => {
  const { state, recordCreditEntry, notify } = useStore();
  const [search, setSearch] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [entryType, setEntryType] = useState<'credit_given' | 'repayment'>('credit_given');
  const [amountRs, setAmountRs] = useState('');
  const [note, setNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'upi'>('cash');
  const [newCustomerName, setNewCustomerName] = useState('');
  const [showReminderPreview, setShowReminderPreview] = useState(false);

  if (!state) return null;

  const totalReceivablesPaise = calculateTotalReceivablesPaise(state.customers);
  const filteredCustomers = state.customers.filter((c) =>
    c.name.toLowerCase().includes(search.toLowerCase())
  );

  const activeCustomer =
    (selectedCustomer ? state.customers.find((c) => c.id === selectedCustomer.id) : null) ||
    filteredCustomers[0] ||
    null;

  const customerEntries = activeCustomer
    ? state.creditEntries.filter((e) => e.customerId === activeCustomer.id)
    : [];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = toPaise(Number(amountRs) || 0);
    const targetName = newCustomerName.trim() || activeCustomer?.name || '';
    if (!targetName || amt <= 0) return;

    const ok = await recordCreditEntry({
      customerId: newCustomerName.trim() ? undefined : activeCustomer?.id,
      customerName: targetName,
      type: entryType,
      amountPaise: amt,
      paymentMethod: entryType === 'repayment' ? paymentMethod : undefined,
      note: note.trim() || (entryType === 'credit_given' ? 'Khata udhar' : 'Khata repayment'),
      source: 'Manual Entry',
    });
    if (ok) {
      setAmountRs('');
      setNote('');
      setNewCustomerName('');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#0C2923]">Digital Khata &amp; Udhar</h2>
          <p className="text-xs text-[#242521]/70">
            Total Outstanding Receivables:{' '}
            <strong className="font-mono text-[#C65A3A] tabular-nums">{formatINR(totalReceivablesPaise)}</strong> across{' '}
            {state.customers.length} customers
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onTriggerVoiceCommand('रमेश को 500 रुपये उधार दिए।')}
            className="inline-flex items-center gap-2 rounded-xl bg-[#173F35] px-4 py-2.5 text-xs font-semibold text-[#F8F5EE] hover:bg-[#0C2923]"
          >
            <Mic className="h-4 w-4 text-[#E8A83E]" aria-hidden="true" />
            Voice Udhar Demo
          </button>
          <button
            type="button"
            onClick={() => onTriggerVoiceCommand('रमेश ने 200 रुपये वापस कर दिए।')}
            className="inline-flex items-center gap-2 rounded-xl border border-[#173F35]/20 bg-white px-4 py-2.5 text-xs font-semibold text-[#173F35] hover:bg-[#EEE6D7]"
          >
            Voice Repayment Demo
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Customer Directory */}
        <div className="rounded-2xl border border-[#173F35]/12 bg-white p-5 lg:col-span-5">
          <div className="flex items-center gap-2 rounded-xl border border-[#173F35]/15 bg-[#F8F5EE] px-3 py-2">
            <Search className="h-4 w-4 text-[#242521]/50" aria-hidden="true" />
            <label htmlFor="khata-search" className="sr-only">
              Search customers
            </label>
            <input
              id="khata-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer name..."
              className="w-full bg-transparent text-sm focus:outline-none"
            />
          </div>

          <div className="mt-4 divide-y divide-[#173F35]/8 max-h-[520px] overflow-y-auto">
            {filteredCustomers.map((c) => {
              const isSelected = activeCustomer?.id === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSelectedCustomer(c);
                    setShowReminderPreview(false);
                  }}
                  className={`w-full flex items-center justify-between py-3 px-2.5 rounded-xl text-left transition-colors ${
                    isSelected ? 'bg-[#EEE6D7]' : 'hover:bg-[#F8F5EE]'
                  }`}
                >
                  <div>
                    <p className="text-sm font-semibold text-[#0C2923]">{c.name}</p>
                    <p className="text-[11px] text-[#242521]/60">
                      {c.phone || 'No phone'} · {c.loyaltyPoints} pts
                    </p>
                  </div>
                  <div className="text-right">
                    <p
                      className={`font-mono text-sm font-semibold tabular-nums ${
                        c.balancePaise > 0 ? 'text-[#C65A3A]' : 'text-[#173F35]'
                      }`}
                    >
                      {formatINR(c.balancePaise)}
                    </p>
                    <p className="text-[11px] text-[#242521]/55">
                      {c.balancePaise > 0 ? 'Due' : 'Settled'}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Customer Profile & Entry Form */}
        <div className="lg:col-span-7 space-y-5">
          {activeCustomer && (
            <div className="rounded-2xl border border-[#173F35]/15 bg-[#F8F5EE] p-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#173F35]/10 pb-4">
                <div>
                  <p className="text-xs text-[#242521]/65">Customer Khata Profile</p>
                  <h3 className="font-display text-2xl font-semibold text-[#0C2923]">{activeCustomer.name}</h3>
                  <p className="mt-0.5 text-xs text-[#242521]/70">
                    {activeCustomer.phone || 'No phone recorded'} · Credit Limit {formatINR(activeCustomer.creditLimitPaise)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-[#242521]/65">Outstanding Balance</p>
                  <p className="font-mono text-2xl font-bold text-[#C65A3A] tabular-nums">
                    {formatINR(activeCustomer.balancePaise)}
                  </p>
                </div>
              </div>

              {/* Explicit Approval Payment Reminder Draft */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-[#242521]/70">
                  Note: Credit given is never counted as cash received until repaid.
                </p>
                {activeCustomer.balancePaise > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowReminderPreview(!showReminderPreview)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#173F35]/20 bg-white px-3 py-1.5 text-xs font-semibold text-[#173F35]"
                  >
                    <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                    Prepare Payment Reminder
                  </button>
                )}
              </div>

              {showReminderPreview && (
                <div className="mt-3 rounded-xl border border-[#173F35]/15 bg-white p-3.5 text-xs">
                  <p className="font-semibold text-[#0C2923]">Draft Message (Requires Your Approval):</p>
                  <p className="mt-1 text-[#242521]/80">
                    Namaste {activeCustomer.name} ji, {state.shop.name} se aapka khata balance{' '}
                    {formatINR(activeCustomer.balancePaise)} pending hai. Kripya suvidha anusar UPI ya cash jama kar dein.
                    Dhanyavaad!
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(
                        `Namaste ${activeCustomer.name} ji, ${state.shop.name} se aapka khata balance ${formatINR(activeCustomer.balancePaise)} pending hai. Dhanyavaad!`
                      );
                      notify('Reminder message copied to clipboard for WhatsApp', 'success');
                      setShowReminderPreview(false);
                    }}
                    className="mt-2.5 rounded-lg bg-[#173F35] px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Approve &amp; Copy Message
                  </button>
                </div>
              )}

              {/* Record Credit or Repayment Form */}
              <form onSubmit={handleSubmit} className="mt-5 rounded-xl bg-white p-4 border border-[#173F35]/10 space-y-3">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setEntryType('credit_given')}
                    className={`flex-1 flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-colors ${
                      entryType === 'credit_given'
                        ? 'bg-[#C65A3A] text-white'
                        : 'bg-[#F8F5EE] text-[#242521]'
                    }`}
                  >
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    Give Credit (उधार दें)
                  </button>
                  <button
                    type="button"
                    onClick={() => setEntryType('repayment')}
                    className={`flex-1 flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-colors ${
                      entryType === 'repayment'
                        ? 'bg-[#173F35] text-white'
                        : 'bg-[#F8F5EE] text-[#242521]'
                    }`}
                  >
                    <ArrowDownLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    Receive Repayment (वापसी)
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label htmlFor="khata-form-amt" className="block text-xs text-[#242521]/65">
                      Amount (₹)
                    </label>
                    <input
                      id="khata-form-amt"
                      type="number"
                      min="1"
                      required
                      value={amountRs}
                      onChange={(e) => setAmountRs(e.target.value)}
                      placeholder="500"
                      className="mt-1 w-full rounded-xl border border-[#173F35]/15 px-3 py-2 font-mono text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="khata-form-note" className="block text-xs text-[#242521]/65">
                      Note
                    </label>
                    <input
                      id="khata-form-note"
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Rice & Dal / Partial payment"
                      className="mt-1 w-full rounded-xl border border-[#173F35]/15 px-3 py-2 text-sm"
                    />
                  </div>
                  {entryType === 'repayment' ? (
                    <div>
                      <label htmlFor="khata-form-mode" className="block text-xs text-[#242521]/65">
                        Received Via
                      </label>
                      <select
                        id="khata-form-mode"
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value as 'cash' | 'upi')}
                        className="mt-1 w-full rounded-xl border border-[#173F35]/15 px-3 py-2 text-sm"
                      >
                        <option value="cash">Cash (adds to Galla)</option>
                        <option value="upi">UPI</option>
                      </select>
                    </div>
                  ) : (
                    <div>
                      <label htmlFor="khata-new-cust" className="block text-xs text-[#242521]/65">
                        Or New Customer Name
                      </label>
                      <input
                        id="khata-new-cust"
                        type="text"
                        value={newCustomerName}
                        onChange={(e) => setNewCustomerName(e.target.value)}
                        placeholder={activeCustomer.name}
                        className="mt-1 w-full rounded-xl border border-[#173F35]/15 px-3 py-2 text-sm"
                      />
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  className="w-full rounded-xl bg-[#173F35] py-2.5 text-xs font-semibold text-[#F8F5EE] hover:bg-[#0C2923]"
                >
                  Save Khata Entry
                </button>
              </form>
            </div>
          )}

          {/* Customer Timeline */}
          <div className="rounded-2xl border border-[#173F35]/12 bg-white p-5">
            <h4 className="font-display text-lg font-semibold text-[#0C2923]">
              {activeCustomer ? `${activeCustomer.name} — Credit & Repayment Timeline` : 'Recent Khata Entries'}
            </h4>
            <div className="mt-3 divide-y divide-[#173F35]/8">
              {(customerEntries.length > 0 ? customerEntries : state.creditEntries.slice(0, 6)).map((ce) => (
                <div key={ce.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <p className="font-semibold text-[#0C2923]">
                      {ce.type === 'credit_given' ? 'Credit Given' : ce.type === 'repayment' ? 'Repayment' : 'Adjustment'}{' '}
                      · {ce.customerName}
                    </p>
                    <p className="text-[#242521]/65">
                      {ce.note} · {ce.source} · {new Date(ce.timestamp).toLocaleDateString('en-IN')}
                    </p>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <p className={ce.type === 'credit_given' ? 'font-semibold text-[#C65A3A]' : 'font-semibold text-[#173F35]'}>
                      {ce.type === 'credit_given' ? '+' : '-'}
                      {formatINR(ce.amountPaise)}
                    </p>
                    <p className="text-[11px] text-[#242521]/55">Bal: {formatINR(ce.balanceAfterPaise)}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
