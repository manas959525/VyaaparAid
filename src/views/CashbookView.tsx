import React, { useState } from 'react';
import { Calculator, Mic, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { useStore } from '../lib/StoreContext';
import { calculateCashClosing, calculateCashInHandPaise, formatINR, sumPaise, toPaise } from '../shared/finance';

export const CashbookView: React.FC<{ onTriggerVoiceCommand: (cmd?: string) => void }> = ({
  onTriggerVoiceCommand,
}) => {
  const {
    state,
    effectiveOnline,
    simulatedOffline,
    setSimulatedOffline,
    pendingQueue,
    syncing,
    syncNow,
    recordCashMovement,
    recordCashClosing,
    recordExpense,
  } = useStore();

  const [actualCashRs, setActualCashRs] = useState('');
  const [closingNote, setClosingNote] = useState('');
  const [movType, setMovType] = useState<'cash_expense' | 'withdrawal' | 'deposit'>('cash_expense');
  const [movAmountRs, setMovAmountRs] = useState('');
  const [movDesc, setMovDesc] = useState('');

  if (!state) return null;

  const expectedCashPaise = calculateCashInHandPaise(state);
  const totalInPaise = sumPaise(state.cashbook.filter((c) => c.direction === 'in').map((c) => c.amountPaise));
  const totalOutPaise = sumPaise(state.cashbook.filter((c) => c.direction === 'out').map((c) => c.amountPaise));

  const actualPaisePreview = actualCashRs ? toPaise(Number(actualCashRs) || 0) : expectedCashPaise;
  const closingPreview = calculateCashClosing(expectedCashPaise, actualPaisePreview);

  const handleClosingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = toPaise(Number(actualCashRs || expectedCashPaise / 100));
    await recordCashClosing(amt, closingNote.trim() || 'End-of-day counter closing', 'Manual Entry');
    setActualCashRs('');
    setClosingNote('');
  };

  const handleCashMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = toPaise(Number(movAmountRs) || 0);
    if (amt <= 0 || !movDesc.trim()) return;
    if (movType === 'cash_expense') {
      await recordExpense({
        category: 'Counter Cash Expense',
        description: movDesc.trim(),
        amountPaise: amt,
        paymentMethod: 'cash',
        source: 'Manual Entry',
      });
    } else {
      await recordCashMovement({
        type: movType,
        amountPaise: amt,
        description: movDesc.trim(),
        source: 'Manual Entry',
      });
    }
    setMovAmountRs('');
    setMovDesc('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#0C2923]">Cashbook &amp; Offline Ledger</h2>
          <p className="text-xs text-[#242521]/70">
            Galla cash tracking, offline IndexedDB queue, and honest end-of-day cash closing
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSimulatedOffline(!simulatedOffline)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
              simulatedOffline
                ? 'border-[#C65A3A] bg-[#C65A3A] text-white'
                : 'border-[#173F35]/20 bg-white text-[#173F35]'
            }`}
          >
            {simulatedOffline ? <WifiOff className="h-3.5 w-3.5" /> : <Wifi className="h-3.5 w-3.5" />}
            {simulatedOffline ? 'Simulated Offline (Click to Reconnect)' : 'Simulate Offline Mode'}
          </button>
          <button
            type="button"
            onClick={() => onTriggerVoiceCommand('आज का cash closing कर दो।')}
            className="inline-flex items-center gap-2 rounded-xl bg-[#173F35] px-4 py-2 text-xs font-semibold text-[#F8F5EE]"
          >
            <Mic className="h-4 w-4 text-[#E8A83E]" aria-hidden="true" />
            Voice Cash Closing
          </button>
        </div>
      </div>

      {/* Offline Sync Queue Banner */}
      <div className="rounded-2xl border border-[#173F35]/15 bg-[#EEE6D7]/70 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[#0C2923]">
            Connectivity: {effectiveOnline ? 'Online & Synced' : 'Offline Mode Active — Local IndexedDB Queue'}
          </p>
          <p className="text-xs text-[#242521]/75">
            {pendingQueue.length === 0
              ? 'No pending offline transactions waiting to sync.'
              : `${pendingQueue.length} offline transaction(s) safely stored locally with unique idempotent IDs.`}
          </p>
        </div>
        {pendingQueue.length > 0 && (
          <button
            type="button"
            disabled={!effectiveOnline || syncing}
            onClick={() => syncNow()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#173F35] px-4 py-2 text-xs font-semibold text-[#F8F5EE] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing...' : `Sync ${pendingQueue.length} Queued`}
          </button>
        )}
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#173F35]/12 bg-white p-4">
          <p className="text-xs text-[#242521]/65">Total Cash Inflows</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#173F35] tabular-nums">{formatINR(totalInPaise)}</p>
        </div>
        <div className="rounded-2xl border border-[#173F35]/12 bg-white p-4">
          <p className="text-xs text-[#242521]/65">Total Cash Outflows</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#C65A3A] tabular-nums">
            {formatINR(totalOutPaise)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#173F35]/15 bg-[#173F35] p-4 text-[#F8F5EE]">
          <p className="text-xs text-[#D8E8D8]">Expected Drawer Cash (Closing)</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">{formatINR(expectedCashPaise)}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Cash Closing Calculator */}
        <form onSubmit={handleClosingSubmit} className="rounded-2xl border border-[#173F35]/15 bg-[#F8F5EE] p-5 lg:col-span-6 space-y-4">
          <div className="flex items-center gap-2">
            <Calculator className="h-5 w-5 text-[#173F35]" aria-hidden="true" />
            <h3 className="font-display text-xl font-semibold text-[#0C2923]">Daily Cash Closing</h3>
          </div>
          <p className="text-xs text-[#242521]/70">
            Count physical cash in the galla. Any difference is logged transparently without silently altering history.
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-white p-3 border border-[#173F35]/10">
              <p className="text-xs text-[#242521]/65">Expected Cash</p>
              <p className="mt-1 font-mono text-lg font-semibold text-[#0C2923] tabular-nums">
                {formatINR(expectedCashPaise)}
              </p>
            </div>
            <div className="rounded-xl bg-white p-3 border border-[#173F35]/20">
              <label htmlFor="actual-cash-input" className="block text-xs text-[#242521]/65">
                Actual Counted Cash (₹)
              </label>
              <input
                id="actual-cash-input"
                type="number"
                required
                value={actualCashRs}
                onChange={(e) => setActualCashRs(e.target.value)}
                placeholder={String(Math.round(expectedCashPaise / 100))}
                className="mt-1 w-full font-mono text-lg font-semibold text-[#173F35] tabular-nums focus:outline-none"
              />
            </div>
          </div>

          {actualCashRs !== '' && (
            <div className="rounded-xl border border-[#173F35]/15 bg-white p-3 text-xs">
              <span className="font-semibold">Cash Difference: </span>
              <span
                className={`font-mono font-bold tabular-nums ${
                  closingPreview.differencePaise === 0
                    ? 'text-[#173F35]'
                    : closingPreview.differencePaise < 0
                      ? 'text-[#C65A3A]'
                      : 'text-[#B27614]'
                }`}
              >
                {formatINR(closingPreview.differencePaise)} ({closingPreview.status.toUpperCase()})
              </span>
            </div>
          )}

          <div>
            <label htmlFor="closing-note" className="block text-xs text-[#242521]/70">
              Explanation / Note (if difference exists)
            </label>
            <input
              id="closing-note"
              type="text"
              value={closingNote}
              onChange={(e) => setClosingNote(e.target.value)}
              placeholder="e.g. Loose coin rounding or unrecorded tea expense"
              className="mt-1 w-full rounded-xl border border-[#173F35]/15 bg-white px-3 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            className="w-full rounded-xl bg-[#173F35] py-2.5 text-xs font-semibold text-[#F8F5EE] hover:bg-[#0C2923]"
          >
            Save End-of-Day Cash Closing
          </button>

          {state.cashClosings.length > 0 && (
            <div className="pt-3 border-t border-[#173F35]/10 space-y-2">
              <p className="text-xs font-semibold text-[#0C2923]">Recent Closings</p>
              {state.cashClosings.slice(0, 3).map((cc) => (
                <div key={cc.id} className="flex justify-between text-xs font-mono tabular-nums">
                  <span>{cc.date}</span>
                  <span>
                    Actual {formatINR(cc.actualCashPaise)} (Diff {formatINR(cc.differencePaise)})
                  </span>
                </div>
              ))}
            </div>
          )}
        </form>

        {/* Quick Cash Expense / Withdrawal / Deposit */}
        <form onSubmit={handleCashMovement} className="rounded-2xl border border-[#173F35]/12 bg-white p-5 lg:col-span-6 space-y-4">
          <h3 className="font-display text-xl font-semibold text-[#0C2923]">Record Cash Expense or Drawer Entry</h3>
          <div className="flex gap-2">
            {(
              [
                ['cash_expense', 'Cash Expense'],
                ['withdrawal', 'Owner Withdrawal'],
                ['deposit', 'Cash Deposit'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setMovType(k)}
                className={`flex-1 rounded-xl py-2 text-xs font-semibold ${
                  movType === k ? 'bg-[#173F35] text-white' : 'bg-[#F8F5EE] text-[#242521]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="mov-amt" className="block text-xs text-[#242521]/65">
                Amount (₹)
              </label>
              <input
                id="mov-amt"
                type="number"
                min="1"
                required
                value={movAmountRs}
                onChange={(e) => setMovAmountRs(e.target.value)}
                placeholder="200"
                className="mt-1 w-full rounded-xl border border-[#173F35]/15 px-3 py-2 font-mono text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="mov-desc" className="block text-xs text-[#242521]/65">
                Description
              </label>
              <input
                id="mov-desc"
                type="text"
                required
                value={movDesc}
                onChange={(e) => setMovDesc(e.target.value)}
                placeholder="Electricity bill / Home draw"
                className="mt-1 w-full rounded-xl border border-[#173F35]/15 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <button
            type="submit"
            className="w-full rounded-xl bg-[#173F35] py-2.5 text-xs font-semibold text-[#F8F5EE] hover:bg-[#0C2923]"
          >
            Save Cashbook Entry
          </button>

          <div className="pt-3 border-t border-[#173F35]/10 max-h-56 overflow-y-auto divide-y divide-[#173F35]/8">
            {state.cashbook
              .slice()
              .reverse()
              .slice(0, 12)
              .map((entry) => (
                <div key={entry.id} className="flex items-center justify-between py-2 text-xs">
                  <div className="min-w-0 pr-3">
                    <p className="truncate font-medium text-[#0C2923]">{entry.description}</p>
                    <p className="text-[11px] text-[#242521]/55">
                      {entry.type.replace('_', ' ')} · {entry.source}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 font-mono font-semibold tabular-nums ${
                      entry.direction === 'in' ? 'text-[#173F35]' : 'text-[#C65A3A]'
                    }`}
                  >
                    {entry.direction === 'in' ? '+' : '-'}
                    {formatINR(entry.amountPaise)}
                  </span>
                </div>
              ))}
          </div>
        </form>
      </div>
    </div>
  );
};
