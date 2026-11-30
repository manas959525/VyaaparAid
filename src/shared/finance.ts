import type {
  CashClosingRecord,
  Customer,
  Expense,
  Product,
  PurchaseOrder,
  Sale,
  SaleItem,
  StockHealthStatus,
  StoreState,
} from './types.ts';

export function toPaise(rupees: number): number {
  if (!Number.isFinite(rupees)) return 0;
  return Math.round(rupees * 100);
}

export function fromPaise(paise: number): number {
  return Math.round(paise) / 100;
}

export function formatINR(paise: number, showDecimals = false): string {
  const safe = Math.round(paise || 0);
  const negative = safe < 0;
  const abs = Math.abs(safe);
  const rupees = abs / 100;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: showDecimals ? 2 : abs % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rupees);
  return `${negative ? '-' : ''}₹${formatted}`;
}

export function sumPaise(values: number[]): number {
  let total = 0;
  for (const v of values) {
    total += Math.round(v || 0);
  }
  return total;
}

export function calculateGSTBreakdown(
  totalInclusiveOrTaxablePaise: number,
  gstRatePercent: number,
  options: { inclusive?: boolean; isInterstate?: boolean } = {}
): {
  taxableValuePaise: number;
  totalTaxPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  grossTotalPaise: number;
} {
  const rate = Math.max(0, gstRatePercent);
  const inclusive = options.inclusive ?? true;
  const isInterstate = options.isInterstate ?? false;

  let taxableValuePaise = 0;
  let totalTaxPaise = 0;

  if (rate === 0) {
    taxableValuePaise = Math.round(totalInclusiveOrTaxablePaise);
    totalTaxPaise = 0;
  } else if (inclusive) {
    const gross = Math.round(totalInclusiveOrTaxablePaise);
    taxableValuePaise = Math.round((gross * 100) / (100 + rate));
    totalTaxPaise = gross - taxableValuePaise;
  } else {
    taxableValuePaise = Math.round(totalInclusiveOrTaxablePaise);
    totalTaxPaise = Math.round((taxableValuePaise * rate) / 100);
  }

  let cgstPaise = 0;
  let sgstPaise = 0;
  let igstPaise = 0;

  if (isInterstate) {
    igstPaise = totalTaxPaise;
  } else {
    cgstPaise = Math.floor(totalTaxPaise / 2);
    sgstPaise = totalTaxPaise - cgstPaise;
  }

  return {
    taxableValuePaise,
    totalTaxPaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
    grossTotalPaise: taxableValuePaise + totalTaxPaise,
  };
}

export function calculateSaleTotals(
  items: SaleItem[],
  discountPaise = 0,
  gstEnabled = true
): {
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  totalPaise: number;
  cogsPaise: number;
} {
  const subtotalPaise = sumPaise(items.map((i) => i.lineTotalPaise));
  const safeDiscount = Math.min(Math.max(0, Math.round(discountPaise)), subtotalPaise);
  const totalPaise = subtotalPaise - safeDiscount;
  const cogsPaise = sumPaise(items.map((i) => i.cogsPaise));

  let taxPaise = 0;
  if (gstEnabled && subtotalPaise > 0) {
    for (const item of items) {
      const share = Math.round((item.lineTotalPaise * totalPaise) / subtotalPaise);
      const gst = calculateGSTBreakdown(share, item.gstRatePercent, { inclusive: true });
      taxPaise += gst.totalTaxPaise;
    }
  }

  return {
    subtotalPaise,
    discountPaise: safeDiscount,
    taxPaise,
    totalPaise,
    cogsPaise,
  };
}

export interface ProfitMetrics {
  revenuePaise: number;
  cogsPaise: number;
  grossProfitPaise: number;
  expensesPaise: number;
  netOperatingProfitPaise: number;
  grossMarginPercent: number;
  netMarginPercent: number;
  averageOrderValuePaise: number;
  saleCount: number;
  cashSalesPaise: number;
  upiSalesPaise: number;
  cardSalesPaise: number;
  bankSalesPaise: number;
  creditSalesPaise: number;
}

export function calculateProfitMetrics(
  sales: Sale[],
  expenses: Expense[],
  filterFn?: (isoDate: string) => boolean
): ProfitMetrics {
  const activeSales = sales.filter((s) => !s.isReversed && (!filterFn || filterFn(s.timestamp)));
  const activeExpenses = expenses.filter((e) => !e.isReversed && (!filterFn || filterFn(e.timestamp)));

  const revenuePaise = sumPaise(activeSales.map((s) => s.totalPaise));
  const cogsPaise = sumPaise(activeSales.map((s) => s.cogsPaise));
  const grossProfitPaise = revenuePaise - cogsPaise;
  const expensesPaise = sumPaise(activeExpenses.map((e) => e.amountPaise));
  const netOperatingProfitPaise = grossProfitPaise - expensesPaise;

  const grossMarginPercent = revenuePaise > 0 ? Math.round((grossProfitPaise / revenuePaise) * 1000) / 10 : 0;
  const netMarginPercent = revenuePaise > 0 ? Math.round((netOperatingProfitPaise / revenuePaise) * 1000) / 10 : 0;
  const averageOrderValuePaise = activeSales.length > 0 ? Math.round(revenuePaise / activeSales.length) : 0;

  return {
    revenuePaise,
    cogsPaise,
    grossProfitPaise,
    expensesPaise,
    netOperatingProfitPaise,
    grossMarginPercent,
    netMarginPercent,
    averageOrderValuePaise,
    saleCount: activeSales.length,
    cashSalesPaise: sumPaise(activeSales.map((s) => s.paymentBreakdown.cashPaise)),
    upiSalesPaise: sumPaise(activeSales.map((s) => s.paymentBreakdown.upiPaise)),
    cardSalesPaise: sumPaise(activeSales.map((s) => s.paymentBreakdown.cardPaise)),
    bankSalesPaise: sumPaise(activeSales.map((s) => s.paymentBreakdown.bankTransferPaise)),
    creditSalesPaise: sumPaise(activeSales.map((s) => s.paymentBreakdown.creditPaise)),
  };
}

export function calculateCashInHandPaise(state: Pick<StoreState, 'cashbook'>): number {
  let balance = 0;
  for (const entry of state.cashbook) {
    if (entry.direction === 'in') {
      balance += Math.round(entry.amountPaise);
    } else {
      balance -= Math.round(entry.amountPaise);
    }
  }
  return balance;
}

export function calculateCashClosing(
  expectedCashPaise: number,
  actualCashPaise: number
): {
  expectedCashPaise: number;
  actualCashPaise: number;
  differencePaise: number;
  status: 'matched' | 'shortage' | 'surplus';
} {
  const expected = Math.round(expectedCashPaise);
  const actual = Math.round(actualCashPaise);
  const diff = actual - expected;
  return {
    expectedCashPaise: expected,
    actualCashPaise: actual,
    differencePaise: diff,
    status: diff === 0 ? 'matched' : diff < 0 ? 'shortage' : 'surplus',
  };
}

export function computeStockHealth(product: Product, referenceDate = new Date()): StockHealthStatus {
  if (product.quantity <= 0) return 'out_of_stock';
  if (product.quantity <= product.minStockLevel) return 'low_stock';
  if (product.expiryDate) {
    const exp = new Date(product.expiryDate);
    const diffDays = (exp.getTime() - referenceDate.getTime()) / (1000 * 60 * 60 * 24);
    if (diffDays <= 21) return 'expiring_soon';
  }
  return 'healthy';
}

export function calculateInventoryValuePaise(products: Product[]): number {
  return sumPaise(products.map((p) => Math.round(p.quantity * p.purchasePricePaise)));
}

export function calculateTotalReceivablesPaise(customers: Customer[]): number {
  return sumPaise(customers.map((c) => Math.max(0, c.balancePaise)));
}

export function calculatePendingPaymentsPaise(purchaseOrders: PurchaseOrder[]): number {
  return sumPaise(
    purchaseOrders
      .filter((po) => po.status !== 'cancelled' && po.paymentStatus !== 'paid')
      .map((po) => po.totalPaise)
  );
}

export interface ReorderRecommendation {
  productId: string;
  productName: string;
  unit: string;
  currentQuantity: number;
  minStockLevel: number;
  avgDailySales: number;
  daysUntilStockout: number | null;
  expectedStockoutDate: string | null;
  suggestedOrderQty: number;
  estimatedCostPaise: number;
  supplierId: string;
  supplierName: string;
  reason: string;
  urgency: 'critical' | 'high' | 'moderate';
}

export function computeReorderRecommendations(
  products: Product[],
  sales: Sale[],
  referenceDate = new Date()
): ReorderRecommendation[] {
  const thirtyDaysAgo = new Date(referenceDate.getTime() - 30 * 24 * 60 * 60 * 1000);
  const soldQtyByProduct = new Map<string, number>();

  for (const sale of sales) {
    if (sale.isReversed) continue;
    const saleDate = new Date(sale.timestamp);
    if (saleDate < thirtyDaysAgo) continue;
    for (const item of sale.items) {
      soldQtyByProduct.set(item.productId, (soldQtyByProduct.get(item.productId) || 0) + item.quantity);
    }
  }

  const recommendations: ReorderRecommendation[] = [];

  for (const p of products) {
    const totalSold30d = soldQtyByProduct.get(p.id) || 0;
    const avgDailySales = Math.round((totalSold30d / 30) * 10) / 10;
    const daysUntilStockout = avgDailySales > 0 ? Math.max(0, Math.floor(p.quantity / avgDailySales)) : null;

    const needsReorder =
      p.quantity <= p.minStockLevel || (daysUntilStockout !== null && daysUntilStockout <= 5);

    if (!needsReorder) continue;

    // Suggest enough for 14 days of demand or at least 2x minStockLevel
    const targetStock = Math.max(Math.ceil(avgDailySales * 14), p.minStockLevel * 2);
    const suggestedOrderQty = Math.max(5, Math.ceil(targetStock - p.quantity));
    const estimatedCostPaise = Math.round(suggestedOrderQty * p.purchasePricePaise);

    const stockoutDate =
      daysUntilStockout !== null
        ? new Date(referenceDate.getTime() + daysUntilStockout * 24 * 60 * 60 * 1000)
            .toISOString()
            .slice(0, 10)
        : null;

    const urgency: ReorderRecommendation['urgency'] =
      p.quantity <= 0 || (daysUntilStockout !== null && daysUntilStockout <= 2)
        ? 'critical'
        : p.quantity <= p.minStockLevel
          ? 'high'
          : 'moderate';

    const velocityText =
      avgDailySales > 0
        ? `Actual avg sales ~${avgDailySales} ${p.unit}/day (${totalSold30d} ${p.unit} in 30d); ${p.quantity} ${p.unit} remaining.`
        : `Current stock (${p.quantity} ${p.unit}) is at or below minimum threshold (${p.minStockLevel} ${p.unit}).`;

    recommendations.push({
      productId: p.id,
      productName: p.name,
      unit: p.unit,
      currentQuantity: p.quantity,
      minStockLevel: p.minStockLevel,
      avgDailySales,
      daysUntilStockout,
      expectedStockoutDate: stockoutDate,
      suggestedOrderQty,
      estimatedCostPaise,
      supplierId: p.supplierId,
      supplierName: p.supplierName,
      reason: `${velocityText} Suggested reorder: ${suggestedOrderQty} ${p.unit}.`,
      urgency,
    });
  }

  return recommendations.sort((a, b) => {
    const rank = { critical: 0, high: 1, moderate: 2 };
    return rank[a.urgency] - rank[b.urgency];
  });
}

export interface BusinessInsight {
  id: string;
  category: 'stock' | 'credit' | 'cash' | 'growth';
  severity: 'info' | 'warning' | 'alert';
  title: string;
  detail: string;
}

export function computeBusinessInsights(state: StoreState, referenceDate = new Date()): BusinessInsight[] {
  const insights: BusinessInsight[] = [];

  // 1. Low stock / out-of-stock insight
  const reorders = computeReorderRecommendations(state.products, state.sales, referenceDate);
  if (reorders.length > 0) {
    const top = reorders[0];
    insights.push({
      id: `insight-stock-${top.productId}`,
      category: 'stock',
      severity: top.urgency === 'critical' ? 'alert' : 'warning',
      title:
        top.currentQuantity <= 0
          ? `${top.productName} is out of stock`
          : `${top.productName} stock may run out soon`,
      detail: top.reason,
    });
  }

  // 2. Overdue customer credit insight
  const overdueCustomers = state.customers.filter((c) => {
    if (c.balancePaise <= 0 || !c.dueDate) return false;
    return new Date(c.dueDate) < referenceDate;
  });
  if (overdueCustomers.length > 0) {
    const overdueTotal = sumPaise(overdueCustomers.map((c) => c.balancePaise));
    insights.push({
      id: 'insight-credit-overdue',
      category: 'credit',
      severity: 'warning',
      title: `${formatINR(overdueTotal)} in customer khata is overdue`,
      detail: `${overdueCustomers.length} customer${overdueCustomers.length > 1 ? 's' : ''} (${overdueCustomers
        .slice(0, 2)
        .map((c) => c.name)
        .join(', ')}) passed their repayment due date.`,
    });
  }

  // 3. Cash closing discrepancy insight (if any recent closing has difference !== 0)
  const latestClosing: CashClosingRecord | undefined = state.cashClosings[0];
  if (latestClosing && latestClosing.differencePaise !== 0) {
    const diffAbs = formatINR(Math.abs(latestClosing.differencePaise));
    insights.push({
      id: `insight-cash-${latestClosing.id}`,
      category: 'cash',
      severity: 'alert',
      title:
        latestClosing.differencePaise < 0
          ? `Expected cash is ${diffAbs} higher than recorded closing`
          : `Recorded closing is ${diffAbs} higher than expected cash`,
      detail: `From cash closing on ${latestClosing.date}. Review cashbook entries before adjusting.`,
    });
  }

  // 4. Expiring soon insight
  const expiring = state.products.filter((p) => computeStockHealth(p, referenceDate) === 'expiring_soon');
  if (expiring.length > 0) {
    insights.push({
      id: 'insight-expiry',
      category: 'stock',
      severity: 'warning',
      title: `${expiring.length} product${expiring.length > 1 ? 's' : ''} expiring within 21 days`,
      detail: `${expiring
        .slice(0, 2)
        .map((p) => `${p.name} (${p.expiryDate})`)
        .join(', ')} — consider running a quick counter discount.`,
    });
  }

  // 5. Real 7-day product growth comparison
  const sevenDaysAgo = new Date(referenceDate.getTime() - 7 * 24 * 60 * 60 * 1000);
  const fourteenDaysAgo = new Date(referenceDate.getTime() - 14 * 24 * 60 * 60 * 1000);
  const recentQty = new Map<string, { name: string; qty: number }>();
  const priorQty = new Map<string, number>();

  for (const s of state.sales) {
    if (s.isReversed) continue;
    const d = new Date(s.timestamp);
    if (d >= sevenDaysAgo) {
      for (const item of s.items) {
        const cur = recentQty.get(item.productId) || { name: item.productName, qty: 0 };
        cur.qty += item.quantity;
        recentQty.set(item.productId, cur);
      }
    } else if (d >= fourteenDaysAgo) {
      for (const item of s.items) {
        priorQty.set(item.productId, (priorQty.get(item.productId) || 0) + item.quantity);
      }
    }
  }

  let bestGrower: { name: string; pct: number; cur: number; prev: number } | null = null;
  for (const [pid, info] of recentQty.entries()) {
    const prev = priorQty.get(pid) || 0;
    if (prev >= 2 && info.qty > prev) {
      const pct = Math.round(((info.qty - prev) / prev) * 100);
      if (!bestGrower || pct > bestGrower.pct) {
        bestGrower = { name: info.name, pct, cur: info.qty, prev };
      }
    }
  }
  if (bestGrower) {
    insights.push({
      id: 'insight-growth-product',
      category: 'growth',
      severity: 'info',
      title: `${bestGrower.name} sales increased ${bestGrower.pct}% this week`,
      detail: `Sold ${bestGrower.cur} units in the last 7 days vs ${bestGrower.prev} units the prior week.`,
    });
  }

  return insights;
}

export function isSameDayISO(isoTimestamp: string, referenceDate = new Date()): boolean {
  return isoTimestamp.slice(0, 10) === referenceDate.toISOString().slice(0, 10);
}

export interface GSTInputOutputSummary {
  outputTaxPaise: number;
  inputItcPaise: number;
  netPayablePaise: number;
  salesTaxablePaise: number;
  purchaseTaxablePaise: number;
}

export function calculateGSTInputOutputSummary(
  taxRecords: Array<{ type: 'sales_invoice' | 'purchase_invoice'; taxableValuePaise: number; cgstPaise: number; sgstPaise: number; igstPaise: number }>
): GSTInputOutputSummary {
  let outputTaxPaise = 0;
  let inputItcPaise = 0;
  let salesTaxablePaise = 0;
  let purchaseTaxablePaise = 0;

  for (const r of taxRecords) {
    const tax = r.cgstPaise + r.sgstPaise + r.igstPaise;
    if (r.type === 'sales_invoice') {
      outputTaxPaise += tax;
      salesTaxablePaise += r.taxableValuePaise;
    } else {
      inputItcPaise += tax;
      purchaseTaxablePaise += r.taxableValuePaise;
    }
  }

  return {
    outputTaxPaise,
    inputItcPaise,
    netPayablePaise: outputTaxPaise - inputItcPaise,
    salesTaxablePaise,
    purchaseTaxablePaise,
  };
}

export interface SlowMovingProduct {
  productId: string;
  productName: string;
  quantity: number;
  unit: string;
  tiedUpCapitalPaise: number;
  soldLast14Days: number;
  expiryDate: string;
}

export function computeSlowMovingProducts(
  products: Product[],
  sales: Sale[],
  referenceDate = new Date()
): SlowMovingProduct[] {
  const cutoff = new Date(referenceDate.getTime() - 14 * 24 * 60 * 60 * 1000);
  const soldQty = new Map<string, number>();

  for (const s of sales) {
    if (s.isReversed) continue;
    if (new Date(s.timestamp) >= cutoff) {
      for (const item of s.items) {
        soldQty.set(item.productId, (soldQty.get(item.productId) || 0) + item.quantity);
      }
    }
  }

  return products
    .filter((p) => p.quantity > 0 && (soldQty.get(p.id) || 0) <= 1)
    .map((p) => ({
      productId: p.id,
      productName: p.name,
      quantity: p.quantity,
      unit: p.unit,
      tiedUpCapitalPaise: Math.round(p.quantity * p.purchasePricePaise),
      soldLast14Days: soldQty.get(p.id) || 0,
      expiryDate: p.expiryDate,
    }))
    .sort((a, b) => b.tiedUpCapitalPaise - a.tiedUpCapitalPaise)
    .slice(0, 8);
}
