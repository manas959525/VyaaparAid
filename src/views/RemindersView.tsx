import React, { useState } from 'react';
import { Bell, Check, Clock, Mic, Volume2 } from 'lucide-react';
import { useStore } from '../lib/StoreContext';
import { formatINR, toPaise } from '../shared/finance';
import type { Reminder } from '../shared/types';

export const RemindersView: React.FC<{ onTriggerVoiceCommand: (cmd?: string) => void }> = ({
  onTriggerVoiceCommand,
}) => {
  const { state, createReminder, updateReminderStatus, notify } = useStore();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<Reminder['category']>('supplier_payment');
  const [dueAt, setDueAt] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 16));
  const [recurring, setRecurring] = useState<Reminder['recurring']>('none');
  const [amountRs, setAmountRs] = useState('');

  if (!state) return null;

  const playChime = () => {
    try {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.45);
      notify('Active-app audio reminder chime played', 'info');
    } catch {
      notify('Audio chime unavailable in current browser context', 'info');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const ok = await createReminder({
      title: title.trim(),
      category,
      dueAt: new Date(dueAt).toISOString(),
      recurring,
      amountPaise: amountRs ? toPaise(Number(amountRs) || 0) : undefined,
      source: 'Manual Entry',
    });
    if (ok) {
      setTitle('');
      setAmountRs('');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#0C2923]">Reminders &amp; Shop Automation</h2>
          <p className="text-xs text-[#242521]/70">
            Supplier payments, overdue khata follow-ups, expiry checks, and daily cash closing alerts
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={playChime}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#173F35]/20 bg-white px-3.5 py-2 text-xs font-semibold text-[#173F35]"
          >
            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            Test Audio Alert
          </button>
          <button
            type="button"
            onClick={() => onTriggerVoiceCommand('कल सुबह 10 बजे supplier को payment की reminder देना।')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#173F35] px-4 py-2 text-xs font-semibold text-[#F8F5EE]"
          >
            <Mic className="h-3.5 w-3.5 text-[#E8A83E]" aria-hidden="true" />
            Voice Reminder
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form onSubmit={handleSubmit} className="rounded-2xl border border-[#173F35]/15 bg-[#F8F5EE] p-5 lg:col-span-5 space-y-3">
          <h3 className="font-display text-xl font-semibold text-[#0C2923]">Schedule New Reminder</h3>
          <div>
            <label htmlFor="rem-title" className="block text-xs text-[#242521]/70">
              Reminder Description
            </label>
            <input
              id="rem-title"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Pay Mahalaxmi Mandi ₹2,500"
              className="mt-1 w-full rounded-xl border border-[#173F35]/15 bg-white px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="rem-cat" className="block text-xs text-[#242521]/70">
                Category
              </label>
              <select
                id="rem-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as Reminder['category'])}
                className="mt-1 w-full rounded-xl border border-[#173F35]/15 bg-white px-3 py-2 text-xs"
              >
                <option value="customer_credit_due">Customer Credit Due</option>
                <option value="supplier_payment">Supplier Payment</option>
                <option value="low_stock">Low Stock</option>
                <option value="product_expiry">Product Expiry</option>
                <option value="po_followup">PO Follow-up</option>
                <option value="cash_closing">Cash Closing</option>
                <option value="daily_report">Daily Report</option>
                <option value="weekly_summary">Weekly Summary</option>
                <option value="pending_transaction">Pending Transaction</option>
                <option value="payment_reconciliation">Payment Reconciliation</option>
              </select>
            </div>
            <div>
              <label htmlFor="rem-rec" className="block text-xs text-[#242521]/70">
                Recurrence
              </label>
              <select
                id="rem-rec"
                value={recurring}
                onChange={(e) => setRecurring(e.target.value as Reminder['recurring'])}
                className="mt-1 w-full rounded-xl border border-[#173F35]/15 bg-white px-3 py-2 text-xs"
              >
                <option value="none">One-time</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="rem-due" className="block text-xs text-[#242521]/70">
                Due Date &amp; Time
              </label>
              <input
                id="rem-due"
                type="datetime-local"
                value={dueAt}
                onChange={(e) => setDueAt(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#173F35]/15 bg-white px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label htmlFor="rem-amt" className="block text-xs text-[#242521]/70">
                Amount (Optional ₹)
              </label>
              <input
                id="rem-amt"
                type="number"
                value={amountRs}
                onChange={(e) => setAmountRs(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#173F35]/15 bg-white px-3 py-2 font-mono text-xs"
              />
            </div>
          </div>
          <button
            type="submit"
            className="w-full rounded-xl bg-[#173F35] py-2.5 text-xs font-semibold text-[#F8F5EE] hover:bg-[#0C2923]"
          >
            Save Reminder
          </button>
        </form>

        <div className="rounded-2xl border border-[#173F35]/12 bg-white p-5 lg:col-span-7">
          <div className="flex items-center gap-2 border-b border-[#173F35]/10 pb-3">
            <Bell className="h-4 w-4 text-[#C65A3A]" aria-hidden="true" />
            <h3 className="font-display text-xl font-semibold text-[#0C2923]">Active &amp; Completed Reminders</h3>
          </div>
          <div className="mt-3 divide-y divide-[#173F35]/8">
            {state.reminders.map((rem) => (
              <div key={rem.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p
                    className={`text-sm font-medium ${
                      rem.status === 'completed' ? 'line-through text-[#242521]/45' : 'text-[#0C2923]'
                    }`}
                  >
                    {rem.title}
                  </p>
                  <p className="mt-0.5 text-xs text-[#242521]/65">
                    {rem.category.replace(/_/g, ' ')} · Due {new Date(rem.dueAt).toLocaleString('en-IN')} ·{' '}
                    {rem.status.toUpperCase()}
                    {rem.amountPaise ? ` · ${formatINR(rem.amountPaise)}` : ''}
                  </p>
                </div>

                {rem.status !== 'completed' && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        updateReminderStatus(
                          rem.id,
                          'snoozed',
                          new Date(Date.now() + 3 * 3600000).toISOString()
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-[#173F35]/20 px-2.5 py-1.5 text-xs font-medium text-[#242521] hover:bg-[#EEE6D7]"
                    >
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      Snooze 3h
                    </button>
                    <button
                      type="button"
                      onClick={() => updateReminderStatus(rem.id, 'completed')}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#173F35] px-2.5 py-1.5 text-xs font-semibold text-white"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      Done
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
