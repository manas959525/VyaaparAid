import React, { useState } from 'react';
import { Download, Mic, RotateCcw, Search } from 'lucide-react';
import { useStore } from '../lib/StoreContext';
import { formatINR } from '../shared/finance';

export const DailyLogView: React.FC<{ onTriggerVoiceCommand: (cmd?: string) => void }> = ({
  onTriggerVoiceCommand,
}) => {
  const { state, reverseSale, notify } = useStore();
  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState('');

  if (!state) return null;

  const filtered = state.activityLogs.filter((l) => {
    const matchesText =
      l.description.toLowerCase().includes(search.toLowerCase()) ||
      l.id.toLowerCase().includes(search.toLowerCase()) ||
      l.type.toLowerCase().includes(search.toLowerCase());
    if (!matchesText) return false;
    if (dateFilter && !l.timestamp.startsWith(dateFilter)) return false;
    return true;
  });

  const exportLogsCsv = () => {
    const header = 'ActivityID,Timestamp,Type,Source,Description,AmountINR,Previous,Updated';
    const rows = filtered.map((l) =>
      [
        l.id,
        l.timestamp,
        l.type,
        l.source,
        `"${l.description.replace(/"/g, '""')}"`,
        l.amountPaise !== undefined ? (l.amountPaise / 100).toFixed(2) : '',
        `"${l.previousValue || ''}"`,
        `"${l.updatedValue || ''}"`,
      ].join(',')
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vyaaparaid-activity-log.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Activity journal exported to CSV', 'success');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#0C2923]">Daily Business Journal</h2>
          <p className="text-xs text-[#242521]/70">
            Auditable append-only activity log — corrections create reversal entries without erasing history
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onTriggerVoiceCommand('आज दुकान में क्या-क्या हुआ?')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#173F35] px-4 py-2 text-xs font-semibold text-[#F8F5EE]"
          >
            <Mic className="h-3.5 w-3.5 text-[#E8A83E]" aria-hidden="true" />
            Narrate Today&apos;s Log
          </button>
          <button
            type="button"
            onClick={exportLogsCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#173F35]/20 bg-white px-3.5 py-2 text-xs font-semibold text-[#0C2923]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export CSV
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-[#173F35]/12 bg-white p-5">
        <div className="flex flex-wrap items-center gap-3 pb-4 border-b border-[#173F35]/10">
          <div className="flex flex-1 min-w-[220px] items-center gap-2 rounded-xl border border-[#173F35]/15 bg-[#F8F5EE] px-3 py-2">
            <Search className="h-4 w-4 text-[#242521]/50" aria-hidden="true" />
            <label htmlFor="log-search" className="sr-only">
              Search activity history
            </label>
            <input
              id="log-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search activity ID, type, item, customer..."
              className="w-full bg-transparent text-sm focus:outline-none"
            />
          </div>
          <input
            type="date"
            aria-label="Filter by date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="rounded-xl border border-[#173F35]/15 bg-[#F8F5EE] px-3 py-2 text-xs"
          />
          {dateFilter && (
            <button
              type="button"
              onClick={() => setDateFilter('')}
              className="text-xs font-semibold text-[#C65A3A] hover:underline"
            >
              Clear Date
            </button>
          )}
        </div>

        <div className="mt-3 divide-y divide-[#173F35]/8">
          {filtered.slice(0, 40).map((log) => {
            const relatedSaleId = log.type === 'sale' ? log.relatedIds[0] : undefined;
            const saleObj = relatedSaleId ? state.sales.find((s) => s.id === relatedSaleId) : undefined;
            return (
              <div key={log.id} className="flex flex-wrap items-start justify-between gap-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-[#0C2923]">{log.description}</p>
                  <p className="mt-0.5 font-mono text-[11px] text-[#242521]/60">
                    {log.id} · {log.type.toUpperCase()} · {log.source} ·{' '}
                    {new Date(log.timestamp).toLocaleString('en-IN')}
                  </p>
                  {(log.previousValue || log.updatedValue) && (
                    <p className="mt-1 text-xs text-[#173F35]">
                      {log.previousValue} → {log.updatedValue}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  {log.amountPaise !== undefined && (
                    <span className="font-mono text-sm font-semibold text-[#0C2923] tabular-nums">
                      {formatINR(log.amountPaise)}
                    </span>
                  )}
                  {saleObj && !saleObj.isReversed && (
                    <button
                      type="button"
                      onClick={() => reverseSale(saleObj.id, 'Shopkeeper audit reversal')}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#C65A3A]/30 px-2.5 py-1 text-xs font-medium text-[#C65A3A] hover:bg-[#C65A3A]/10"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      Reverse
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
