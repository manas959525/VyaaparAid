import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateCashClosing,
  calculateGSTBreakdown,
  calculateProfitMetrics,
  calculateSaleTotals,
  computeReorderRecommendations,
  computeStockHealth,
  formatINR,
  toPaise,
} from './finance';
import type { Expense, Product, Sale } from './types';

test('toPaise and formatINR handle exact Indian currency formatting', () => {
  assert.equal(toPaise(1200.5), 120050);
  assert.equal(formatINR(120000), '₹1,200');
  assert.equal(formatINR(120050), '₹1,200.50');
  assert.equal(formatINR(-30000), '-₹300');
});

test('calculateGSTBreakdown splits CGST + SGST accurately without floating point drift', () => {
  const intra = calculateGSTBreakdown(10500, 5, { inclusive: true, isInterstate: false });
  assert.equal(intra.taxableValuePaise, 10000);
  assert.equal(intra.totalTaxPaise, 500);
  assert.equal(intra.cgstPaise + intra.sgstPaise, 500);
  assert.equal(intra.igstPaise, 0);

  const inter = calculateGSTBreakdown(10000, 18, { inclusive: false, isInterstate: true });
  assert.equal(inter.totalTaxPaise, 1800);
  assert.equal(inter.igstPaise, 1800);
  assert.equal(inter.grossTotalPaise, 11800);
});

test('calculateProfitMetrics distinguishes revenue, gross profit, and net operating profit', () => {
  const sales: Sale[] = [
    {
      id: 's1',
      invoiceNumber: 'INV-1',
      timestamp: new Date().toISOString(),
      items: [
        {
          productId: 'p1',
          productName: 'Rice',
          quantity: 2,
          unit: 'kg',
          unitPricePaise: 10000,
          purchasePricePaise: 8000,
          gstRatePercent: 5,
          lineTotalPaise: 20000,
          cogsPaise: 16000,
        },
      ],
      subtotalPaise: 20000,
      discountPaise: 0,
      taxPaise: 952,
      totalPaise: 20000,
      cogsPaise: 16000,
      paymentMethod: 'split',
      paymentBreakdown: { cashPaise: 12000, upiPaise: 8000, cardPaise: 0, bankTransferPaise: 0, creditPaise: 0 },
      paymentVerified: false,
      source: 'Voice',
    },
  ];
  const expenses: Expense[] = [
    {
      id: 'e1',
      timestamp: new Date().toISOString(),
      category: 'Transport',
      description: 'Auto fare',
      amountPaise: 1500,
      paymentMethod: 'cash',
      source: 'Voice',
    },
  ];

  const metrics = calculateProfitMetrics(sales, expenses);
  assert.equal(metrics.revenuePaise, 20000);
  assert.equal(metrics.cogsPaise, 16000);
  assert.equal(metrics.grossProfitPaise, 4000);
  assert.equal(metrics.expensesPaise, 1500);
  assert.equal(metrics.netOperatingProfitPaise, 2500);
  assert.equal(metrics.cashSalesPaise, 12000);
  assert.equal(metrics.upiSalesPaise, 8000);
});

test('calculateSaleTotals respects discounts and non-GST mode', () => {
  const totalsGst = calculateSaleTotals(
    [
      {
        productId: 'p1',
        productName: 'Sugar',
        quantity: 2,
        unit: 'kg',
        unitPricePaise: 5000,
        purchasePricePaise: 4000,
        gstRatePercent: 5,
        lineTotalPaise: 10000,
        cogsPaise: 8000,
      },
    ],
    1000,
    true
  );
  assert.equal(totalsGst.totalPaise, 9000);
  assert.ok(totalsGst.taxPaise > 0);

  const totalsNonGst = calculateSaleTotals(
    [
      {
        productId: 'p1',
        productName: 'Sugar',
        quantity: 2,
        unit: 'kg',
        unitPricePaise: 5000,
        purchasePricePaise: 4000,
        gstRatePercent: 5,
        lineTotalPaise: 10000,
        cogsPaise: 8000,
      },
    ],
    0,
    false
  );
  assert.equal(totalsNonGst.taxPaise, 0);
});

test('calculateCashClosing reports shortage and surplus accurately', () => {
  const shortage = calculateCashClosing(50000, 47000);
  assert.equal(shortage.differencePaise, -3000);
  assert.equal(shortage.status, 'shortage');

  const matched = calculateCashClosing(50000, 50000);
  assert.equal(matched.differencePaise, 0);
  assert.equal(matched.status, 'matched');
});

test('computeStockHealth and computeReorderRecommendations flag low stock accurately', () => {
  const now = new Date('2026-11-28T10:00:00Z');
  const product: Product = {
    id: 'p-sugar',
    name: 'Refined Sugar',
    hindiAliases: ['चीनी'],
    category: 'Staples',
    brand: 'Uttam',
    sku: 'SK-1',
    barcode: '123',
    purchasePricePaise: 4100,
    sellingPricePaise: 4800,
    gstRatePercent: 5,
    quantity: 10,
    unit: 'kg',
    supplierId: 'sup-1',
    supplierName: 'Mahalaxmi',
    minStockLevel: 15,
    expiryDate: '2027-06-01',
    batchNumber: 'B1',
  };
  assert.equal(computeStockHealth(product, now), 'low_stock');

  const recs = computeReorderRecommendations([product], [], now);
  assert.equal(recs.length, 1);
  assert.equal(recs[0].productId, 'p-sugar');
  assert.ok(recs[0].suggestedOrderQty >= 20);
});
