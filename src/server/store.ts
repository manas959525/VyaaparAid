import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  calculateCashClosing,
  calculateCashInHandPaise,
  calculateGSTBreakdown,
  calculateSaleTotals,
  sumPaise,
} from '../shared/finance.ts';
import type {
  ActivityLog,
  ActivitySource,
  CashClosingRecord,
  Customer,
  CustomerCreditEntry,
  Expense,
  LanguagePreference,
  PaymentBreakdown,
  PaymentMethod,
  Product,
  PurchaseOrder,
  Reminder,
  Sale,
  SaleItem,
  StoreState,
  VoiceSessionEntry,
} from '../shared/types.ts';
import { createBlankStoreSeed, createStarterKiranaSeed } from './seedData.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'vyaaparaid-db.json');

interface PersistedEnvelope {
  state: StoreState;
  processedClientTxIds: string[];
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
}

export class StoreService {
  private envelope: PersistedEnvelope;
  private queue: Promise<unknown> = Promise.resolve();

  constructor() {
    this.envelope = this.loadOrSeed();
  }

  private loadOrSeed(): PersistedEnvelope {
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as PersistedEnvelope;
        if (parsed?.state?.products && parsed?.state?.shop) {
          return {
            state: parsed.state,
            processedClientTxIds: Array.isArray(parsed.processedClientTxIds) ? parsed.processedClientTxIds : [],
          };
        }
      }
    } catch (err) {
      console.error('Failed to read persisted store, re-seeding:', err);
    }
    const fresh: PersistedEnvelope = {
      state: createStarterKiranaSeed(),
      processedClientTxIds: [],
    };
    this.persistSync(fresh);
    return fresh;
  }

  private persistSync(target: PersistedEnvelope = this.envelope): void {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = `${DB_FILE}.tmp.${process.pid}`;
      fs.writeFileSync(tmp, JSON.stringify(target, null, 2), 'utf-8');
      fs.renameSync(tmp, DB_FILE);
    } catch (err) {
      console.warn('Unable to persist local JSON store to disk (continuing in memory):', err);
    }
  }

  private enqueue<T>(fn: () => T): Promise<T> {
    const run = this.queue.then(() => fn());
    this.queue = run.catch(() => undefined);
    return run;
  }

  getState(): StoreState {
    return this.envelope.state;
  }

  hasProcessedTx(clientTxId?: string): boolean {
    if (!clientTxId) return false;
    return this.envelope.processedClientTxIds.includes(clientTxId);
  }

  private markProcessedTx(clientTxId?: string): void {
    if (!clientTxId) return;
    if (!this.envelope.processedClientTxIds.includes(clientTxId)) {
      this.envelope.processedClientTxIds.push(clientTxId);
      if (this.envelope.processedClientTxIds.length > 1000) {
        this.envelope.processedClientTxIds = this.envelope.processedClientTxIds.slice(-1000);
      }
    }
  }

  private addLog(log: Omit<ActivityLog, 'id' | 'timestamp'>): ActivityLog {
    const entry: ActivityLog = {
      id: makeId('act'),
      timestamp: new Date().toISOString(),
      ...log,
    };
    this.envelope.state.activityLogs.unshift(entry);
    return entry;
  }

  async resetDemo(): Promise<StoreState> {
    return this.enqueue(() => {
      this.envelope = {
        state: createStarterKiranaSeed(),
        processedClientTxIds: [],
      };
      this.persistSync();
      return this.envelope.state;
    });
  }

  async startBlankStore(shopName?: string, ownerName?: string): Promise<StoreState> {
    return this.enqueue(() => {
      this.envelope = {
        state: createBlankStoreSeed(shopName, ownerName),
        processedClientTxIds: [],
      };
      this.persistSync();
      return this.envelope.state;
    });
  }

  async clearVoiceHistory(): Promise<StoreState> {
    return this.enqueue(() => {
      this.envelope.state.voiceHistory = [];
      this.persistSync();
      return this.envelope.state;
    });
  }

  async updateSettings(patch: {
    name?: string;
    ownerName?: string;
    phone?: string;
    address?: string;
    city?: string;
    gstin?: string;
    gstEnabled?: boolean;
    language?: LanguagePreference;
  }): Promise<StoreState> {
    return this.enqueue(() => {
      this.envelope.state.shop = {
        ...this.envelope.state.shop,
        ...patch,
      };
      this.persistSync();
      return this.envelope.state;
    });
  }

  async addVoiceSession(entry: Omit<VoiceSessionEntry, 'id' | 'timestamp'>): Promise<VoiceSessionEntry> {
    return this.enqueue(() => {
      const record: VoiceSessionEntry = {
        id: makeId('vh'),
        timestamp: new Date().toISOString(),
        ...entry,
      };
      this.envelope.state.voiceHistory.unshift(record);
      this.envelope.state.voiceHistory = this.envelope.state.voiceHistory.slice(0, 100);
      this.persistSync();
      return record;
    });
  }

  async recordSale(input: {
    clientTxId?: string;
    customerId?: string;
    customerName?: string;
    items: Array<{ productId?: string; productName: string; quantity: number; unitPricePaise?: number }>;
    quickTotalPaise?: number;
    discountPaise?: number;
    redeemLoyaltyPoints?: number;
    paymentMethod: PaymentMethod;
    paymentBreakdown: PaymentBreakdown;
    source: ActivitySource;
    note?: string;
  }): Promise<{ state: StoreState; sale: Sale; duplicate: boolean }> {
    return this.enqueue(() => {
      if (this.hasProcessedTx(input.clientTxId)) {
        const existing = this.envelope.state.sales.find((s) => s.clientTxId === input.clientTxId) || this.envelope.state.sales[0];
        return { state: this.envelope.state, sale: existing, duplicate: true };
      }

      const now = new Date().toISOString();
      const state = this.envelope.state;
      const saleItems: SaleItem[] = [];

      for (const reqItem of input.items) {
        const qty = Math.max(0.01, Number(reqItem.quantity) || 1);
        const product =
          (reqItem.productId ? state.products.find((p) => p.id === reqItem.productId) : undefined) ||
          state.products.find((p) => p.name.toLowerCase() === reqItem.productName.toLowerCase());

        const unitPricePaise = Math.round(reqItem.unitPricePaise ?? product?.sellingPricePaise ?? 0);
        const purchasePricePaise = Math.round(product?.purchasePricePaise ?? Math.round(unitPricePaise * 0.8));
        const lineTotalPaise = Math.round(qty * unitPricePaise);
        const cogsPaise = Math.round(qty * purchasePricePaise);

        saleItems.push({
          productId: product?.id || makeId('custom'),
          productName: product?.name || reqItem.productName,
          quantity: qty,
          unit: product?.unit || 'unit',
          unitPricePaise,
          purchasePricePaise,
          gstRatePercent: product?.gstRatePercent ?? 5,
          lineTotalPaise,
          cogsPaise,
        });

        if (product) {
          const prevQty = product.quantity;
          product.quantity = Math.max(0, Math.round((prevQty - qty) * 100) / 100);
          state.inventoryMovements.unshift({
            id: makeId('mov'),
            timestamp: now,
            productId: product.id,
            productName: product.name,
            type: 'sale',
            deltaQuantity: -qty,
            previousQuantity: prevQty,
            newQuantity: product.quantity,
            unitCostPaise: product.purchasePricePaise,
            reason: `Sold via ${input.source}`,
            source: input.source,
          });
        }
      }

      let customer: Customer | undefined =
        (input.customerId ? state.customers.find((c) => c.id === input.customerId) : undefined) ||
        (input.customerName
          ? state.customers.find((c) => c.name.toLowerCase() === input.customerName?.toLowerCase())
          : undefined);

      const redeemedPoints =
        customer && input.redeemLoyaltyPoints && input.redeemLoyaltyPoints > 0
          ? Math.min(customer.loyaltyPoints, Math.floor(input.redeemLoyaltyPoints))
          : 0;
      const loyaltyDiscountPaise = redeemedPoints * 25; // 100 pts = ₹25 (2500 paise)

      let subtotalPaise = sumPaise(saleItems.map((i) => i.lineTotalPaise));
      let cogsPaise = sumPaise(saleItems.map((i) => i.cogsPaise));
      let taxPaise = 0;
      const discountPaise = Math.max(0, Math.round((input.discountPaise || 0) + loyaltyDiscountPaise));
      let totalPaise = Math.max(0, subtotalPaise - discountPaise);

      if (saleItems.length > 0) {
        const totals = calculateSaleTotals(saleItems, discountPaise, state.shop.gstEnabled);
        subtotalPaise = totals.subtotalPaise;
        taxPaise = totals.taxPaise;
        totalPaise = totals.totalPaise;
        cogsPaise = totals.cogsPaise;
      } else {
        const quick = Math.max(0, Math.round(input.quickTotalPaise || 0));
        subtotalPaise = quick;
        totalPaise = Math.max(0, quick - discountPaise);
        cogsPaise = Math.round(totalPaise * 0.82); // Estimated COGS for lump-sum counter sales
        if (state.shop.gstEnabled) {
          taxPaise = calculateGSTBreakdown(totalPaise, 5, { inclusive: true }).totalTaxPaise;
        }
      }

      const breakdownSum =
        input.paymentBreakdown.cashPaise +
        input.paymentBreakdown.upiPaise +
        input.paymentBreakdown.cardPaise +
        input.paymentBreakdown.bankTransferPaise +
        input.paymentBreakdown.creditPaise;

      const finalBreakdown: PaymentBreakdown =
        breakdownSum > 0
          ? input.paymentBreakdown
          : {
              cashPaise: input.paymentMethod === 'cash' ? totalPaise : 0,
              upiPaise: input.paymentMethod === 'upi' ? totalPaise : 0,
              cardPaise: input.paymentMethod === 'card' ? totalPaise : 0,
              bankTransferPaise: input.paymentMethod === 'bank_transfer' ? totalPaise : 0,
              creditPaise: input.paymentMethod === 'credit' ? totalPaise : 0,
            };

      const invNo = `INV-2026-${1001 + state.sales.length}`;
      const saleId = makeId('sale');

      if (!customer && input.customerName && finalBreakdown.creditPaise > 0) {
        customer = {
          id: makeId('cust'),
          name: input.customerName,
          balancePaise: 0,
          creditLimitPaise: 300000,
          loyaltyPoints: 0,
          lastActivityAt: now,
        };
        state.customers.unshift(customer);
      }

      const sale: Sale = {
        id: saleId,
        clientTxId: input.clientTxId,
        invoiceNumber: invNo,
        timestamp: now,
        customerId: customer?.id,
        customerName: customer?.name || input.customerName || 'Walk-in Customer',
        items: saleItems,
        subtotalPaise,
        discountPaise,
        taxPaise,
        totalPaise,
        cogsPaise,
        paymentMethod: input.paymentMethod,
        paymentBreakdown: finalBreakdown,
        paymentVerified: false,
        source: input.source,
        note: input.note,
      };
      state.sales.unshift(sale);

      // Only cash portion updates cashbook! Never treat credit given as cash received.
      if (finalBreakdown.cashPaise > 0) {
        state.cashbook.push({
          id: makeId('cb'),
          clientTxId: input.clientTxId,
          timestamp: now,
          type: 'cash_sale',
          direction: 'in',
          amountPaise: finalBreakdown.cashPaise,
          description: `Cash received for ${invNo}`,
          source: input.source,
          relatedId: saleId,
        });
      }

      // Update customer khata if credit portion > 0
      if (customer && finalBreakdown.creditPaise > 0) {
        customer.balancePaise += finalBreakdown.creditPaise;
        customer.lastActivityAt = now;
        state.creditEntries.unshift({
          id: makeId('ce'),
          customerId: customer.id,
          customerName: customer.name,
          timestamp: now,
          type: 'credit_given',
          amountPaise: finalBreakdown.creditPaise,
          note: `Credit on ${invNo}`,
          source: input.source,
          balanceAfterPaise: customer.balancePaise,
        });
      }

      // Loyalty points: deduct redeemed points, then earn 1 point per ₹50
      if (customer) {
        customer.loyaltyPoints = Math.max(0, customer.loyaltyPoints - redeemedPoints) + Math.floor(totalPaise / 5000);
        customer.lastActivityAt = now;
      }

      if (state.shop.gstEnabled) {
        const gst = calculateGSTBreakdown(totalPaise, 5, { inclusive: true });
        state.taxRecords.unshift({
          id: makeId('tax'),
          timestamp: now,
          invoiceNumber: invNo,
          partyName: sale.customerName || 'Walk-in Customer',
          type: 'sales_invoice',
          taxableValuePaise: gst.taxableValuePaise,
          gstRatePercent: 5,
          cgstPaise: gst.cgstPaise,
          sgstPaise: gst.sgstPaise,
          igstPaise: 0,
          totalInvoicePaise: totalPaise,
          isInterstate: false,
        });
      }

      const itemSummary =
        saleItems.length > 0
          ? saleItems.map((i) => `${i.quantity} ${i.unit} ${i.productName}`).join(', ')
          : 'Counter quick sale';

      this.addLog({
        type: 'sale',
        description: `Sale ${invNo}: ${itemSummary}`,
        amountPaise: totalPaise,
        source: input.source,
        relatedIds: [saleId],
      });

      this.markProcessedTx(input.clientTxId);
      this.persistSync();
      return { state, sale, duplicate: false };
    });
  }

  async adjustStock(input: {
    clientTxId?: string;
    productId: string;
    deltaQuantity: number;
    movementType: 'stock_add' | 'stock_remove' | 'damaged' | 'expired' | 'correction' | 'return';
    reason: string;
    purchasePricePaise?: number;
    source: ActivitySource;
  }): Promise<{ state: StoreState; product: Product; duplicate: boolean }> {
    return this.enqueue(() => {
      const state = this.envelope.state;
      const product = state.products.find((p) => p.id === input.productId);
      if (!product) throw new Error('Product not found');

      if (this.hasProcessedTx(input.clientTxId)) {
        return { state, product, duplicate: true };
      }

      const now = new Date().toISOString();
      const prevQty = product.quantity;
      const nextQty = Math.max(0, Math.round((prevQty + input.deltaQuantity) * 100) / 100);
      product.quantity = nextQty;
      if (input.purchasePricePaise && input.purchasePricePaise > 0) {
        product.purchasePricePaise = Math.round(input.purchasePricePaise);
      }

      state.inventoryMovements.unshift({
        id: makeId('mov'),
        timestamp: now,
        productId: product.id,
        productName: product.name,
        type: input.movementType,
        deltaQuantity: input.deltaQuantity,
        previousQuantity: prevQty,
        newQuantity: nextQty,
        unitCostPaise: product.purchasePricePaise,
        reason: input.reason,
        source: input.source,
      });

      this.addLog({
        type: 'stock',
        description: `${input.deltaQuantity >= 0 ? 'Added' : 'Removed'} ${Math.abs(input.deltaQuantity)} ${product.unit} of ${product.name} (${input.reason})`,
        amountPaise: Math.round(Math.abs(input.deltaQuantity) * product.purchasePricePaise),
        source: input.source,
        relatedIds: [product.id],
        previousValue: `${prevQty} ${product.unit}`,
        updatedValue: `${nextQty} ${product.unit}`,
      });

      this.markProcessedTx(input.clientTxId);
      this.persistSync();
      return { state, product, duplicate: false };
    });
  }

  async addProduct(input: Omit<Product, 'id'>): Promise<{ state: StoreState; product: Product }> {
    return this.enqueue(() => {
      const product: Product = {
        ...input,
        id: makeId('prod'),
      };
      this.envelope.state.products.unshift(product);
      this.addLog({
        type: 'stock',
        description: `Added new product ${product.name} (${product.quantity} ${product.unit})`,
        source: 'Manual Entry',
        relatedIds: [product.id],
      });
      this.persistSync();
      return { state: this.envelope.state, product };
    });
  }

  async recordExpense(input: {
    clientTxId?: string;
    category: string;
    description: string;
    amountPaise: number;
    paymentMethod: 'cash' | 'upi' | 'bank_transfer';
    source: ActivitySource;
  }): Promise<{ state: StoreState; expense: Expense; duplicate: boolean }> {
    return this.enqueue(() => {
      const state = this.envelope.state;
      if (this.hasProcessedTx(input.clientTxId)) {
        return { state, expense: state.expenses[0], duplicate: true };
      }

      const now = new Date().toISOString();
      const expense: Expense = {
        id: makeId('exp'),
        clientTxId: input.clientTxId,
        timestamp: now,
        category: input.category,
        description: input.description,
        amountPaise: Math.round(input.amountPaise),
        paymentMethod: input.paymentMethod,
        source: input.source,
      };
      state.expenses.unshift(expense);

      if (input.paymentMethod === 'cash') {
        state.cashbook.push({
          id: makeId('cb'),
          clientTxId: input.clientTxId,
          timestamp: now,
          type: 'cash_expense',
          direction: 'out',
          amountPaise: expense.amountPaise,
          description: `Expense: ${expense.description}`,
          source: input.source,
          relatedId: expense.id,
        });
      }

      this.addLog({
        type: 'expense',
        description: `Expense (${expense.category}): ${expense.description}`,
        amountPaise: expense.amountPaise,
        source: input.source,
        relatedIds: [expense.id],
      });

      this.markProcessedTx(input.clientTxId);
      this.persistSync();
      return { state, expense, duplicate: false };
    });
  }

  async addCustomer(input: {
    name: string;
    phone?: string;
    creditLimitPaise?: number;
    source: ActivitySource;
  }): Promise<{ state: StoreState; customer: Customer }> {
    return this.enqueue(() => {
      const state = this.envelope.state;
      const cleanName = input.name.trim();
      if (!cleanName) throw new Error('Customer name is required');
      const existing = state.customers.find((c) => c.name.toLowerCase() === cleanName.toLowerCase());
      if (existing) {
        return { state, customer: existing };
      }
      const now = new Date().toISOString();
      const customer: Customer = {
        id: makeId('cust'),
        name: cleanName,
        phone: input.phone?.trim() || undefined,
        balancePaise: 0,
        creditLimitPaise: Math.max(50000, Math.round(input.creditLimitPaise || 300000)),
        loyaltyPoints: 0,
        lastActivityAt: now,
      };
      state.customers.unshift(customer);
      this.addLog({
        type: 'credit',
        description: `Added customer ${customer.name} to Khata`,
        source: input.source,
        relatedIds: [customer.id],
      });
      this.persistSync();
      return { state, customer };
    });
  }

  async recordCreditEntry(input: {
    clientTxId?: string;
    customerId?: string;
    customerName: string;
    phone?: string;
    type: 'credit_given' | 'repayment';
    amountPaise: number;
    paymentMethod?: 'cash' | 'upi' | 'bank_transfer';
    note: string;
    dueDate?: string;
    source: ActivitySource;
  }): Promise<{ state: StoreState; customer: Customer; entry: CustomerCreditEntry; duplicate: boolean }> {
    return this.enqueue(() => {
      const state = this.envelope.state;
      if (this.hasProcessedTx(input.clientTxId)) {
        return {
          state,
          customer: state.customers[0],
          entry: state.creditEntries[0],
          duplicate: true,
        };
      }

      const now = new Date().toISOString();
      let customer =
        (input.customerId ? state.customers.find((c) => c.id === input.customerId) : undefined) ||
        state.customers.find((c) => c.name.toLowerCase() === input.customerName.toLowerCase());

      if (!customer) {
        customer = {
          id: makeId('cust'),
          name: input.customerName,
          phone: input.phone,
          balancePaise: 0,
          creditLimitPaise: 300000,
          loyaltyPoints: 0,
          lastActivityAt: now,
          dueDate: input.dueDate,
        };
        state.customers.unshift(customer);
      }

      const prevBalance = customer.balancePaise;
      const amt = Math.max(0, Math.round(input.amountPaise));
      if (input.type === 'credit_given') {
        customer.balancePaise = prevBalance + amt;
        if (input.dueDate) customer.dueDate = input.dueDate;
      } else {
        customer.balancePaise = Math.max(0, prevBalance - amt);
      }
      customer.lastActivityAt = now;

      const entry: CustomerCreditEntry = {
        id: makeId('ce'),
        customerId: customer.id,
        customerName: customer.name,
        timestamp: now,
        type: input.type,
        amountPaise: amt,
        paymentMethod: input.paymentMethod,
        note: input.note,
        source: input.source,
        balanceAfterPaise: customer.balancePaise,
      };
      state.creditEntries.unshift(entry);

      // Only cash repayment updates cashbook! Credit given never touches cash.
      if (input.type === 'repayment' && (input.paymentMethod === 'cash' || !input.paymentMethod)) {
        state.cashbook.push({
          id: makeId('cb'),
          clientTxId: input.clientTxId,
          timestamp: now,
          type: 'cash_received',
          direction: 'in',
          amountPaise: amt,
          description: `Khata repayment from ${customer.name}`,
          source: input.source,
          relatedId: entry.id,
        });
      }

      this.addLog({
        type: input.type === 'credit_given' ? 'credit' : 'repayment',
        description:
          input.type === 'credit_given'
            ? `Recorded udhar for ${customer.name}`
            : `Repayment received from ${customer.name} (${input.paymentMethod || 'cash'})`,
        amountPaise: amt,
        source: input.source,
        relatedIds: [customer.id, entry.id],
        previousValue: `₹${(prevBalance / 100).toFixed(0)}`,
        updatedValue: `₹${(customer.balancePaise / 100).toFixed(0)}`,
      });

      this.markProcessedTx(input.clientTxId);
      this.persistSync();
      return { state, customer, entry, duplicate: false };
    });
  }

  async recordCashMovement(input: {
    clientTxId?: string;
    type: 'withdrawal' | 'deposit' | 'cash_paid' | 'cash_received';
    amountPaise: number;
    description: string;
    source: ActivitySource;
  }): Promise<StoreState> {
    return this.enqueue(() => {
      if (this.hasProcessedTx(input.clientTxId)) return this.envelope.state;
      const direction = input.type === 'deposit' || input.type === 'cash_received' ? 'in' : 'out';
      this.envelope.state.cashbook.push({
        id: makeId('cb'),
        clientTxId: input.clientTxId,
        timestamp: new Date().toISOString(),
        type: input.type,
        direction,
        amountPaise: Math.round(input.amountPaise),
        description: input.description,
        source: input.source,
      });
      this.addLog({
        type: 'cashbook',
        description: `${input.type.replace('_', ' ')}: ${input.description}`,
        amountPaise: Math.round(input.amountPaise),
        source: input.source,
        relatedIds: [],
      });
      this.markProcessedTx(input.clientTxId);
      this.persistSync();
      return this.envelope.state;
    });
  }

  async recordCashClosing(input: {
    clientTxId?: string;
    actualCashPaise: number;
    note: string;
    source: ActivitySource;
  }): Promise<{ state: StoreState; closing: CashClosingRecord }> {
    return this.enqueue(() => {
      const state = this.envelope.state;
      const expectedCashPaise = calculateCashInHandPaise(state);
      const result = calculateCashClosing(expectedCashPaise, input.actualCashPaise);
      const now = new Date().toISOString();
      const closing: CashClosingRecord = {
        id: makeId('close'),
        date: now.slice(0, 10),
        timestamp: now,
        expectedCashPaise: result.expectedCashPaise,
        actualCashPaise: result.actualCashPaise,
        differencePaise: result.differencePaise,
        note: input.note || `Status: ${result.status}`,
        source: input.source,
      };
      state.cashClosings.unshift(closing);

      this.addLog({
        type: 'cashbook',
        description: `Cash closing recorded (Expected ₹${(result.expectedCashPaise / 100).toFixed(0)}, Actual ₹${(result.actualCashPaise / 100).toFixed(0)})`,
        amountPaise: result.actualCashPaise,
        source: input.source,
        relatedIds: [closing.id],
        previousValue: `Expected ₹${(result.expectedCashPaise / 100).toFixed(0)}`,
        updatedValue: `Actual ₹${(result.actualCashPaise / 100).toFixed(0)}`,
      });

      this.markProcessedTx(input.clientTxId);
      this.persistSync();
      return { state, closing };
    });
  }

  async createPurchaseOrder(input: {
    supplierId: string;
    items: Array<{ productId: string; quantity: number }>;
    source: ActivitySource;
  }): Promise<{ state: StoreState; po: PurchaseOrder }> {
    return this.enqueue(() => {
      const state = this.envelope.state;
      const supplier = state.suppliers.find((s) => s.id === input.supplierId) || state.suppliers[0];
      const poItems = input.items.map((item) => {
        const p = state.products.find((prod) => prod.id === item.productId);
        if (!p) throw new Error('Product not found for purchase order');
        const qty = Math.max(1, Math.round(item.quantity));
        return {
          productId: p.id,
          productName: p.name,
          quantity: qty,
          unit: p.unit,
          unitCostPaise: p.purchasePricePaise,
          lineTotalPaise: Math.round(qty * p.purchasePricePaise),
        };
      });
      const totalPaise = sumPaise(poItems.map((i) => i.lineTotalPaise));
      const eta = new Date(Date.now() + supplier.leadTimeDays * 86400000).toISOString().slice(0, 10);
      const po: PurchaseOrder = {
        id: makeId('po'),
        poNumber: `PO-2026-${101 + state.purchaseOrders.length}`,
        timestamp: new Date().toISOString(),
        supplierId: supplier.id,
        supplierName: supplier.name,
        items: poItems,
        totalPaise,
        status: 'ordered',
        expectedDeliveryDate: eta,
        paymentStatus: 'pending',
        source: input.source,
      };
      state.purchaseOrders.unshift(po);
      this.addLog({
        type: 'order',
        description: `Created Purchase Order ${po.poNumber} with ${supplier.name}`,
        amountPaise: totalPaise,
        source: input.source,
        relatedIds: [po.id],
      });
      this.persistSync();
      return { state, po };
    });
  }

  async receivePurchaseOrder(poId: string): Promise<StoreState> {
    return this.enqueue(() => {
      const state = this.envelope.state;
      const po = state.purchaseOrders.find((p) => p.id === poId);
      if (!po || po.status === 'received') return state;

      const now = new Date().toISOString();
      po.status = 'received';
      po.paymentStatus = 'paid';

      for (const item of po.items) {
        const prod = state.products.find((p) => p.id === item.productId);
        if (prod) {
          const prev = prod.quantity;
          prod.quantity += item.quantity;
          state.inventoryMovements.unshift({
            id: makeId('mov'),
            timestamp: now,
            productId: prod.id,
            productName: prod.name,
            type: 'purchase',
            deltaQuantity: item.quantity,
            previousQuantity: prev,
            newQuantity: prod.quantity,
            unitCostPaise: item.unitCostPaise,
            reason: `Received ${po.poNumber}`,
            source: 'Manual Entry',
          });
        }
      }

      if (state.shop.gstEnabled) {
        const gst = calculateGSTBreakdown(po.totalPaise, 5, { inclusive: true });
        state.taxRecords.unshift({
          id: makeId('tax'),
          timestamp: now,
          invoiceNumber: po.poNumber,
          partyName: po.supplierName,
          type: 'purchase_invoice',
          taxableValuePaise: gst.taxableValuePaise,
          gstRatePercent: 5,
          cgstPaise: gst.cgstPaise,
          sgstPaise: gst.sgstPaise,
          igstPaise: 0,
          totalInvoicePaise: po.totalPaise,
          isInterstate: false,
        });
      }

      this.addLog({
        type: 'purchase',
        description: `Received stock from ${po.poNumber} (${po.supplierName})`,
        amountPaise: po.totalPaise,
        source: 'Manual Entry',
        relatedIds: [po.id],
      });

      this.persistSync();
      return state;
    });
  }

  async createReminder(input: {
    title: string;
    category: Reminder['category'];
    dueAt: string;
    recurring?: Reminder['recurring'];
    relatedName?: string;
    amountPaise?: number;
    source: ActivitySource;
  }): Promise<{ state: StoreState; reminder: Reminder }> {
    return this.enqueue(() => {
      const reminder: Reminder = {
        id: makeId('rem'),
        title: input.title,
        category: input.category,
        dueAt: input.dueAt,
        recurring: input.recurring || 'none',
        status: 'pending',
        relatedName: input.relatedName,
        amountPaise: input.amountPaise,
        source: input.source,
      };
      this.envelope.state.reminders.unshift(reminder);
      this.addLog({
        type: 'reminder',
        description: `Scheduled reminder: ${reminder.title}`,
        amountPaise: reminder.amountPaise,
        source: input.source,
        relatedIds: [reminder.id],
      });
      this.persistSync();
      return { state: this.envelope.state, reminder };
    });
  }

  async updateReminderStatus(id: string, status: Reminder['status'], dueAt?: string): Promise<StoreState> {
    return this.enqueue(() => {
      const rem = this.envelope.state.reminders.find((r) => r.id === id);
      if (rem) {
        rem.status = status;
        if (dueAt) rem.dueAt = dueAt;
        this.persistSync();
      }
      return this.envelope.state;
    });
  }

  async reverseSale(saleId: string, reason: string): Promise<StoreState> {
    return this.enqueue(() => {
      const state = this.envelope.state;
      const sale = state.sales.find((s) => s.id === saleId);
      if (!sale || sale.isReversed) return state;

      const now = new Date().toISOString();
      sale.isReversed = true;

      // Return items back to stock
      for (const item of sale.items) {
        const prod = state.products.find((p) => p.id === item.productId);
        if (prod) {
          const prev = prod.quantity;
          prod.quantity += item.quantity;
          state.inventoryMovements.unshift({
            id: makeId('mov'),
            timestamp: now,
            productId: prod.id,
            productName: prod.name,
            type: 'return',
            deltaQuantity: item.quantity,
            previousQuantity: prev,
            newQuantity: prod.quantity,
            unitCostPaise: prod.purchasePricePaise,
            reason: `Reversal of ${sale.invoiceNumber}: ${reason}`,
            source: 'Correction',
          });
        }
      }

      // Append-only cashbook reversal entry
      if (sale.paymentBreakdown.cashPaise > 0) {
        state.cashbook.push({
          id: makeId('cb'),
          timestamp: now,
          type: 'adjustment',
          direction: 'out',
          amountPaise: sale.paymentBreakdown.cashPaise,
          description: `Reversal of ${sale.invoiceNumber}: ${reason}`,
          source: 'Correction',
          relatedId: sale.id,
        });
      }

      // Reverse khata credit if applicable
      if (sale.customerId && sale.paymentBreakdown.creditPaise > 0) {
        const cust = state.customers.find((c) => c.id === sale.customerId);
        if (cust) {
          cust.balancePaise = Math.max(0, cust.balancePaise - sale.paymentBreakdown.creditPaise);
          state.creditEntries.unshift({
            id: makeId('ce'),
            customerId: cust.id,
            customerName: cust.name,
            timestamp: now,
            type: 'adjustment',
            amountPaise: sale.paymentBreakdown.creditPaise,
            note: `Reversal of ${sale.invoiceNumber}: ${reason}`,
            source: 'Correction',
            balanceAfterPaise: cust.balancePaise,
          });
        }
      }

      this.addLog({
        type: 'correction',
        description: `Reversed ${sale.invoiceNumber}: ${reason}`,
        amountPaise: sale.totalPaise,
        source: 'Correction',
        relatedIds: [sale.id],
        previousValue: `Active (₹${(sale.totalPaise / 100).toFixed(0)})`,
        updatedValue: 'Reversed (Audit Entry)',
      });

      this.persistSync();
      return state;
    });
  }
}

export const storeService = new StoreService();
