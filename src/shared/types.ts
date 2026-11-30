export type LanguagePreference = 'hi' | 'en';

export type ActivitySource =
  | 'Voice'
  | 'Offline Voice Entry'
  | 'Imported Record'
  | 'Manual Entry'
  | 'Correction';

export type PaymentMethod = 'cash' | 'upi' | 'card' | 'bank_transfer' | 'credit' | 'split';

export type StockHealthStatus = 'healthy' | 'low_stock' | 'out_of_stock' | 'expiring_soon';

export interface ShopProfile {
  id: string;
  name: string;
  hindiName: string;
  ownerName: string;
  phone: string;
  address: string;
  city: string;
  gstin: string;
  gstEnabled: boolean;
  language: LanguagePreference;
  isDemo: boolean;
  openingCashPaise: number;
  avatarUrl: string;
}

export interface Product {
  id: string;
  name: string;
  hindiAliases: string[];
  category: string;
  brand: string;
  sku: string;
  barcode: string;
  purchasePricePaise: number;
  sellingPricePaise: number;
  gstRatePercent: number;
  quantity: number;
  unit: string;
  supplierId: string;
  supplierName: string;
  minStockLevel: number;
  expiryDate: string; // ISO date YYYY-MM-DD
  batchNumber: string;
  imageUrl?: string;
}

export interface InventoryMovement {
  id: string;
  timestamp: string;
  productId: string;
  productName: string;
  type: 'sale' | 'purchase' | 'stock_add' | 'stock_remove' | 'correction' | 'damaged' | 'expired' | 'return';
  deltaQuantity: number;
  previousQuantity: number;
  newQuantity: number;
  unitCostPaise: number;
  reason: string;
  source: ActivitySource;
}

export interface Customer {
  id: string;
  name: string;
  phone?: string;
  balancePaise: number; // Positive = customer owes shopkeeper (udhar)
  creditLimitPaise: number;
  loyaltyPoints: number;
  lastActivityAt: string;
  dueDate?: string;
  notes?: string;
}

export interface CustomerCreditEntry {
  id: string;
  customerId: string;
  customerName: string;
  timestamp: string;
  type: 'credit_given' | 'repayment' | 'adjustment';
  amountPaise: number;
  paymentMethod?: 'cash' | 'upi' | 'bank_transfer';
  note: string;
  source: ActivitySource;
  balanceAfterPaise: number;
}

export interface Supplier {
  id: string;
  name: string;
  category: string;
  city: string;
  phone: string;
  leadTimeDays: number;
  minOrderPaise: number;
  rating: number;
  reliabilityPercent: number;
  isDemoMarketplace: boolean;
  catalogProductIds: string[];
}

export interface SaleItem {
  productId: string;
  productName: string;
  quantity: number;
  unit: string;
  unitPricePaise: number;
  purchasePricePaise: number;
  gstRatePercent: number;
  lineTotalPaise: number;
  cogsPaise: number;
}

export interface PaymentBreakdown {
  cashPaise: number;
  upiPaise: number;
  cardPaise: number;
  bankTransferPaise: number;
  creditPaise: number;
}

export interface Sale {
  id: string;
  clientTxId?: string;
  invoiceNumber: string;
  timestamp: string;
  customerId?: string;
  customerName?: string;
  items: SaleItem[];
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  totalPaise: number;
  cogsPaise: number;
  paymentMethod: PaymentMethod;
  paymentBreakdown: PaymentBreakdown;
  paymentVerified: boolean;
  source: ActivitySource;
  isReversed?: boolean;
  reversalOfId?: string;
  note?: string;
}

export interface Expense {
  id: string;
  clientTxId?: string;
  timestamp: string;
  category: string;
  description: string;
  amountPaise: number;
  paymentMethod: 'cash' | 'upi' | 'bank_transfer';
  source: ActivitySource;
  isReversed?: boolean;
}

export interface CashbookEntry {
  id: string;
  clientTxId?: string;
  timestamp: string;
  type: 'opening' | 'cash_sale' | 'cash_purchase' | 'cash_expense' | 'cash_received' | 'cash_paid' | 'withdrawal' | 'deposit' | 'adjustment';
  direction: 'in' | 'out';
  amountPaise: number;
  description: string;
  source: ActivitySource;
  relatedId?: string;
}

export interface CashClosingRecord {
  id: string;
  date: string;
  timestamp: string;
  expectedCashPaise: number;
  actualCashPaise: number;
  differencePaise: number;
  note: string;
  source: ActivitySource;
}

export interface PurchaseOrderItem {
  productId: string;
  productName: string;
  quantity: number;
  unit: string;
  unitCostPaise: number;
  lineTotalPaise: number;
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  timestamp: string;
  supplierId: string;
  supplierName: string;
  items: PurchaseOrderItem[];
  totalPaise: number;
  status: 'draft' | 'approved' | 'ordered' | 'received' | 'cancelled';
  expectedDeliveryDate: string;
  paymentStatus: 'pending' | 'partial' | 'paid';
  source: ActivitySource;
}

export interface Reminder {
  id: string;
  title: string;
  category:
    | 'customer_credit_due'
    | 'supplier_payment'
    | 'low_stock'
    | 'product_expiry'
    | 'po_followup'
    | 'cash_closing'
    | 'daily_report'
    | 'weekly_summary'
    | 'pending_transaction'
    | 'payment_reconciliation';
  dueAt: string;
  recurring: 'none' | 'daily' | 'weekly' | 'monthly';
  status: 'pending' | 'completed' | 'snoozed';
  relatedName?: string;
  amountPaise?: number;
  source: ActivitySource;
}

export interface TaxRecord {
  id: string;
  timestamp: string;
  invoiceNumber: string;
  partyName: string;
  type: 'sales_invoice' | 'purchase_invoice';
  taxableValuePaise: number;
  gstRatePercent: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalInvoicePaise: number;
  isInterstate: boolean;
}

export interface ActivityLog {
  id: string;
  timestamp: string;
  type:
    | 'sale'
    | 'purchase'
    | 'expense'
    | 'credit'
    | 'repayment'
    | 'stock'
    | 'order'
    | 'reminder'
    | 'cashbook'
    | 'correction';
  description: string;
  amountPaise?: number;
  source: ActivitySource;
  relatedIds: string[];
  previousValue?: string;
  updatedValue?: string;
}

export interface VoiceSessionEntry {
  id: string;
  timestamp: string;
  transcript: string;
  detectedLanguage: LanguagePreference;
  intent: VoiceIntentType;
  summary: string;
  confirmed: boolean;
  responseText: string;
}

export type VoiceOutputMode = 'auto' | 'hi' | 'en';

export type VoiceTimePeriod =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'this_month'
  | 'previous_month'
  | 'all';

export type AppRouteTab =
  | 'home'
  | 'voice'
  | 'sales'
  | 'inventory'
  | 'khata'
  | 'cashbook'
  | 'purchases'
  | 'marketplace'
  | 'reports'
  | 'reminders'
  | 'tax'
  | 'daily_log'
  | 'growth'
  | 'settings';

export type VoiceIntentType =
  | 'record_sale'
  | 'stock_add'
  | 'stock_remove'
  | 'stock_query'
  | 'price_query'
  | 'expiry_query'
  | 'record_expense'
  | 'credit_given'
  | 'credit_repayment'
  | 'credit_query'
  | 'add_customer'
  | 'profit_query'
  | 'revenue_query'
  | 'gst_query'
  | 'cash_closing'
  | 'cash_movement'
  | 'cash_balance_query'
  | 'online_payment_query'
  | 'create_reminder'
  | 'create_po'
  | 'reorder_query'
  | 'daily_summary'
  | 'top_product_query'
  | 'navigate'
  | 'business_question'
  | 'clarification_needed'
  | 'unknown';

export interface VoiceConversationContext {
  lastProductId?: string;
  lastProductName?: string;
  lastCustomerId?: string;
  lastCustomerName?: string;
  lastIntent?: VoiceIntentType;
  lastTimePeriod?: VoiceTimePeriod;
  activeScreen?: AppRouteTab;
  pendingDraft?: ParsedVoiceIntent;
  recentTurns: Array<{
    userText: string;
    assistantText: string;
    intent: VoiceIntentType;
  }>;
}

export interface ParsedVoiceItem {
  productId?: string;
  productName: string;
  quantity: number;
  unit: string;
  unitPricePaise?: number;
}

export interface ParsedVoiceIntent {
  intent: VoiceIntentType;
  detectedLanguage: LanguagePreference;
  detectedLanguageName?: string;
  translatedMeaning?: string;
  timePeriod?: VoiceTimePeriod;
  confidence: number;
  needsClarification: boolean;
  clarificationQuestion?: string;
  summaryTitle: string;
  spokenResponse: string;
  targetTab?: AppRouteTab;
  contextUpdate?: {
    productId?: string;
    productName?: string;
    customerId?: string;
    customerName?: string;
    timePeriod?: VoiceTimePeriod;
  };
  customerCreate?: {
    name: string;
    phone?: string;
    creditLimitPaise?: number;
  };
  sale?: {
    totalPaise?: number;
    items: ParsedVoiceItem[];
    paymentMethod: PaymentMethod;
    cashPaise: number;
    upiPaise: number;
    creditPaise: number;
    customerName?: string;
  };
  stock?: {
    productId?: string;
    productName: string;
    quantity: number;
    unit: string;
    currentQuantity?: number;
    updatedQuantity?: number;
    purchasePricePaise?: number;
    estimatedValuePaise?: number;
  };
  expense?: {
    category: string;
    description: string;
    amountPaise: number;
    paymentMethod: 'cash' | 'upi' | 'bank_transfer';
  };
  credit?: {
    customerId?: string;
    customerName: string;
    amountPaise: number;
    paymentMethod?: 'cash' | 'upi';
    outstandingAfterPaise?: number;
  };
  reminder?: {
    title: string;
    category: Reminder['category'];
    dueAt: string;
    relatedName?: string;
    amountPaise?: number;
  };
  cashMovement?: {
    type: 'withdrawal' | 'deposit' | 'cash_paid' | 'cash_received';
    amountPaise: number;
    description: string;
  };
  purchaseOrder?: {
    supplierId: string;
    supplierName: string;
    productId: string;
    productName: string;
    quantity: number;
    unit: string;
    estimatedTotalPaise: number;
  };
  queryResult?: {
    headline: string;
    valueText: string;
    dateRangeLabel?: string;
    suggestedTab?: AppRouteTab;
    details: string[];
  };
}

export interface StoreState {
  shop: ShopProfile;
  products: Product[];
  inventoryMovements: InventoryMovement[];
  customers: Customer[];
  creditEntries: CustomerCreditEntry[];
  suppliers: Supplier[];
  sales: Sale[];
  expenses: Expense[];
  cashbook: CashbookEntry[];
  cashClosings: CashClosingRecord[];
  purchaseOrders: PurchaseOrder[];
  reminders: Reminder[];
  taxRecords: TaxRecord[];
  activityLogs: ActivityLog[];
  voiceHistory: VoiceSessionEntry[];
}

export interface OfflineQueueItem {
  clientTxId: string;
  createdAt: string;
  actionType: 'commit_voice_intent' | 'record_sale' | 'record_expense' | 'stock_adjust' | 'credit_entry' | 'cash_closing';
  payload: Record<string, unknown>;
  summary: string;
  amountPaise?: number;
  status: 'pending' | 'syncing' | 'failed';
  errorMessage?: string;
}
