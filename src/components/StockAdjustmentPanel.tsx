import React, { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Check, Package, X } from 'lucide-react';
import { formatINR, toPaise } from '../shared/finance';

export interface StockAdjustmentPanelProps {
  productName: string;
  unit: string;
  currentQuantity: number;
  deltaQuantity: number;
  purchasePricePaise: number;
  isRemoval?: boolean;
  onConfirm: (adjustedQty: number, adjustedPurchasePaise: number) => void;
  onCancel: () => void;
  busy?: boolean;
}

export const StockAdjustmentPanel: React.FC<StockAdjustmentPanelProps> = ({
  productName,
  unit,
  currentQuantity,
  deltaQuantity,
  purchasePricePaise,
  isRemoval = false,
  onConfirm,
  onCancel,
  busy = false,
}) => {
  const [qtyInput, setQtyInput] = useState(String(Math.abs(deltaQuantity)));
  const [costRsInput, setCostRsInput] = useState(String((purchasePricePaise / 100).toFixed(2).replace(/\.00$/, '')));

  const parsedQty = Math.max(0, Number(qtyInput) || 0);
  const parsedCostPaise = toPaise(Number(costRsInput) || 0);
  const updatedQuantity = isRemoval
    ? Math.max(0, Math.round((currentQuantity - parsedQty) * 100) / 100)
    : Math.round((currentQuantity + parsedQty) * 100) / 100;
  const estimatedAddedValuePaise = Math.round(parsedQty * parsedCostPaise);
  const estimatedTotalValuePaise = Math.round(updatedQuantity * parsedCostPaise);

  return (
    <motion.div
      initial={{ opacity: 0.95, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.12, ease: 'easeOut' }}
      className="rounded-2xl border border-[#173F35]/20 bg-[#F8F5EE] p-5"
    >
      <div className="flex items-start justify-between gap-4 border-b border-[#173F35]/10 pb-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#D8E8D8] text-[#173F35]">
            <Package className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-medium text-[#242521]/65">
              {isRemoval ? 'Stock Reduction Confirmation' : 'Stock Addition Confirmation'}
            </p>
            <h4 className="font-display text-xl font-semibold text-[#0C2923]">{productName}</h4>
          </div>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancel stock adjustment"
          className="rounded-lg p-1.5 text-[#242521]/60 hover:bg-[#EEE6D7]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl bg-[#EEE6D7]/70 p-3">
          <p className="text-xs text-[#242521]/65">Current Quantity</p>
          <p className="mt-1 font-mono text-xl font-semibold text-[#242521] tabular-nums">
            {currentQuantity} <span className="text-sm font-normal text-[#242521]/70">{unit}</span>
          </p>
        </div>

        <div className="rounded-xl bg-white p-3 border border-[#173F35]/15">
          <label htmlFor="stock-adj-qty" className="block text-xs text-[#242521]/65">
            {isRemoval ? 'Quantity Removing' : 'Quantity Being Added'} ({unit})
          </label>
          <input
            id="stock-adj-qty"
            type="number"
            min="0.1"
            step="any"
            value={qtyInput}
            onChange={(e) => setQtyInput(e.target.value)}
            className="mt-1 w-full bg-transparent font-mono text-xl font-semibold text-[#173F35] tabular-nums focus:outline-none"
          />
        </div>

        <motion.div
          key={updatedQuantity}
          initial={{ scale: 0.96, opacity: 0.7 }}
          animate={{ scale: 1, opacity: 1 }}
          className="rounded-xl bg-[#173F35] p-3 text-[#F8F5EE]"
        >
          <p className="text-xs text-[#D8E8D8]">Updated Quantity</p>
          <p className="mt-1 flex items-center gap-1.5 font-mono text-xl font-semibold tabular-nums">
            <ArrowRight className="h-4 w-4 text-[#E8A83E]" aria-hidden="true" />
            {updatedQuantity} <span className="text-sm font-normal text-[#D8E8D8]">{unit}</span>
          </p>
        </motion.div>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl bg-white p-3 border border-[#173F35]/10">
          <label htmlFor="stock-adj-cost" className="block text-xs text-[#242521]/65">
            Purchase Cost per {unit} (₹)
          </label>
          <input
            id="stock-adj-cost"
            type="number"
            min="0"
            step="0.5"
            value={costRsInput}
            onChange={(e) => setCostRsInput(e.target.value)}
            className="mt-1 w-full bg-transparent font-mono text-base font-semibold text-[#242521] tabular-nums focus:outline-none"
          />
        </div>

        <div className="rounded-xl bg-[#EEE6D7]/55 p-3">
          <p className="text-xs text-[#242521]/65">Estimated Stock Value</p>
          <p className="mt-1 font-mono text-base font-semibold text-[#0C2923] tabular-nums">
            {formatINR(estimatedTotalValuePaise)}
            <span className="ml-2 text-xs font-normal text-[#242521]/70">
              ({isRemoval ? '-' : '+'}
              {formatINR(estimatedAddedValuePaise)} change)
            </span>
          </p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-xl border border-[#173F35]/20 px-4 py-2.5 text-sm font-medium text-[#242521] hover:bg-[#EEE6D7] transition-colors"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={busy || parsedQty <= 0}
          onClick={() => onConfirm(isRemoval ? -parsedQty : parsedQty, parsedCostPaise)}
          className="flex items-center gap-2 rounded-xl bg-[#173F35] px-5 py-2.5 text-sm font-semibold text-[#F8F5EE] hover:bg-[#0C2923] disabled:opacity-50 transition-colors"
        >
          <Check className="h-4 w-4" aria-hidden="true" />
          Confirm Stock Update
        </button>
      </div>
    </motion.div>
  );
};
