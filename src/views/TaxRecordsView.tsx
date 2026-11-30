import React from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import { useStore } from '../lib/StoreContext';
import { calculateGSTInputOutputSummary, formatINR, sumPaise } from '../shared/finance';

export const TaxRecordsView: React.FC = () => {
  const { state, updateSettings, notify } = useStore();
  if (!state) return null;

  const gstSummary = calculateGSTInputOutputSummary(state.taxRecords);
  const totalCgst = sumPaise(state.taxRecords.map((t) => t.cgstPaise));
  const totalSgst = sumPaise(state.taxRecords.map((t) => t.sgstPaise));

  const slabRates = [0, 5, 12, 18];
  const slabBreakdown = slabRates.map((rate) => {
    const matching = state.taxRecords.filter((t) => t.gstRatePercent === rate);
    return {
      rate,
      count: matching.length,
      taxablePaise: sumPaise(matching.map((m) => m.taxableValuePaise)),
      taxPaise: sumPaise(matching.map((m) => m.cgstPaise + m.sgstPaise + m.igstPaise)),
    };
  });

  const downloadAccountantCsv = () => {
    const header = [
      'Date',
      'Invoice',
      'Type',
      'Party',
      'Taxable_INR',
      'GST_Rate_%',
      'CGST_INR',
      'SGST_INR',
      'IGST_INR',
      'Total_INR',
    ].join(',');
    const rows = state.taxRecords.map((t) =>
      [
        t.timestamp.slice(0, 10),
        t.invoiceNumber,
        t.type,
        `"${t.partyName}"`,
        (t.taxableValuePaise / 100).toFixed(2),
        t.gstRatePercent,
        (t.cgstPaise / 100).toFixed(2),
        (t.sgstPaise / 100).toFixed(2),
        (t.igstPaise / 100).toFixed(2),
        (t.totalInvoicePaise / 100).toFixed(2),
      ].join(',')
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vyaaparaid-gst-bookkeeping-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Downloaded GST bookkeeping CSV for accountant review', 'success');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#0C2923]">Tax &amp; GST Bookkeeping Records</h2>
          <p className="text-xs text-[#242521]/70">
            Output GST vs Input Tax Credit (ITC) ledger for CA / accountant review (internal bookkeeping register)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => updateSettings({ gstEnabled: !state.shop.gstEnabled })}
            className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
              state.shop.gstEnabled
                ? 'border-[#173F35] bg-[#173F35] text-white'
                : 'border-[#173F35]/20 bg-white text-[#242521]'
            }`}
          >
            {state.shop.gstEnabled ? 'GST Mode: Active' : 'Non-GST Mode: Active'}
          </button>
          <button
            type="button"
            onClick={downloadAccountantCsv}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#173F35] px-4 py-2 text-xs font-semibold text-[#F8F5EE] hover:bg-[#0C2923]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export Accountant CSV
          </button>
        </div>
      </div>

      {/* GST Input vs Output Reconciliation */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#173F35]/12 bg-white p-4">
          <p className="text-xs text-[#242521]/65">Output GST (Sales)</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#0C2923] tabular-nums">
            {formatINR(gstSummary.outputTaxPaise)}
          </p>
          <p className="mt-1 text-[11px] text-[#242521]/65">
            Taxable sales: {formatINR(gstSummary.salesTaxablePaise)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#173F35]/12 bg-white p-4">
          <p className="text-xs text-[#242521]/65">Input Tax Credit (Purchases)</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#173F35] tabular-nums">
            {formatINR(gstSummary.inputItcPaise)}
          </p>
          <p className="mt-1 text-[11px] text-[#242521]/65">
            Eligible purchase tax: {formatINR(gstSummary.purchaseTaxablePaise)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#173F35]/15 bg-[#EEE6D7]/70 p-4">
          <p className="text-xs font-medium text-[#0C2923]">Net GST Payable</p>
          <p
            className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
              gstSummary.netPayablePaise >= 0 ? 'text-[#C65A3A]' : 'text-[#173F35]'
            }`}
          >
            {formatINR(Math.max(0, gstSummary.netPayablePaise))}
          </p>
          <p className="mt-1 text-[11px] text-[#242521]/70">
            {gstSummary.netPayablePaise < 0
              ? `ITC credit carry-forward: ${formatINR(Math.abs(gstSummary.netPayablePaise))}`
              : 'Output GST minus Input ITC'}
          </p>
        </div>
        <div className="rounded-2xl border border-[#173F35]/12 bg-white p-4">
          <p className="text-xs text-[#242521]/65">Shop GSTIN · Split</p>
          <p className="mt-1 font-mono text-xs font-semibold text-[#0C2923]">
            {state.shop.gstEnabled ? state.shop.gstin : 'Non-GST Registered'}
          </p>
          <p className="mt-2 font-mono text-xs text-[#173F35] tabular-nums">
            CGST {formatINR(totalCgst)} · SGST {formatINR(totalSgst)}
          </p>
        </div>
      </div>

      {/* GST Slab Summary */}
      <div className="rounded-2xl border border-[#173F35]/12 bg-[#F8F5EE] p-5">
        <h3 className="font-display text-lg font-semibold text-[#0C2923]">GST Slab Summary</h3>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {slabBreakdown.map((slab) => (
            <div key={slab.rate} className="rounded-xl border border-[#173F35]/12 bg-white p-3">
              <p className="font-mono text-xs font-semibold text-[#C65A3A]">{slab.rate}% Slab</p>
              <p className="mt-1 font-mono text-base font-semibold text-[#0C2923] tabular-nums">
                {formatINR(slab.taxPaise)}
              </p>
              <p className="text-[11px] text-[#242521]/65">
                {slab.count} invoices · Taxable {formatINR(slab.taxablePaise)}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-[#173F35]/12 bg-white p-5">
        <div className="flex items-center gap-2 border-b border-[#173F35]/10 pb-3">
          <FileSpreadsheet className="h-4 w-4 text-[#173F35]" aria-hidden="true" />
          <h3 className="font-display text-xl font-semibold text-[#0C2923]">Invoice Tax Register</h3>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#173F35]/12 text-xs text-[#242521]/65">
                <th className="py-2 pr-4 font-medium">Invoice</th>
                <th className="py-2 pr-4 font-medium">Type</th>
                <th className="py-2 pr-4 font-medium">Party</th>
                <th className="py-2 pr-4 font-medium text-right">Taxable</th>
                <th className="py-2 pr-4 font-medium text-right">CGST</th>
                <th className="py-2 pr-4 font-medium text-right">SGST</th>
                <th className="py-2 font-medium text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#173F35]/8 font-mono text-xs tabular-nums">
              {state.taxRecords.slice(0, 20).map((t) => (
                <tr key={t.id}>
                  <td className="py-2.5 pr-4 font-semibold text-[#0C2923]">{t.invoiceNumber}</td>
                  <td className="py-2.5 pr-4 font-sans text-[#242521]/75">
                    {t.type === 'sales_invoice' ? 'Sales' : 'Purchase'}
                  </td>
                  <td className="py-2.5 pr-4 font-sans text-[#0C2923]">{t.partyName}</td>
                  <td className="py-2.5 pr-4 text-right">{formatINR(t.taxableValuePaise)}</td>
                  <td className="py-2.5 pr-4 text-right">{formatINR(t.cgstPaise)}</td>
                  <td className="py-2.5 pr-4 text-right">{formatINR(t.sgstPaise)}</td>
                  <td className="py-2.5 text-right font-semibold text-[#0C2923]">{formatINR(t.totalInvoicePaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
