import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from './firebase';
import type {
  ActivityLog,
  CashClosingRecord,
  CashbookEntry,
  Customer,
  CustomerCreditEntry,
  Expense,
  InventoryMovement,
  Product,
  PurchaseOrder,
  Reminder,
  Sale,
  ShopProfile,
  StoreState,
  Supplier,
  TaxRecord,
  VoiceSessionEntry,
} from '../shared/types';

type RecordKind =
  | 'expense'
  | 'credit_entry'
  | 'cashbook'
  | 'cash_closing'
  | 'purchase_order'
  | 'reminder'
  | 'tax_record'
  | 'activity_log'
  | 'voice_history'
  | 'inventory_movement'
  | 'supplier';

function sanitizeId(raw: string, fallbackPrefix = 'doc'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  return cleaned || `${fallbackPrefix}-${Date.now().toString(36)}`;
}

function clampStr(val: string | undefined, maxLen: number): string {
  return (val || '').slice(0, maxLen);
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

function buildShopPayload(uid: string, shop: ShopProfile, isCreate: boolean): Record<string, unknown> {
  const base = stripUndefined({
    id: sanitizeId(uid, 'store'),
    ownerUid: uid,
    name: clampStr(shop.name || 'My Digital Store', 120),
    hindiName: clampStr(shop.hindiName, 120),
    ownerName: clampStr(shop.ownerName || 'Store Owner', 100),
    phone: clampStr(shop.phone, 30),
    address: clampStr(shop.address, 240),
    city: clampStr(shop.city, 80),
    gstin: clampStr(shop.gstin, 20),
    gstEnabled: Boolean(shop.gstEnabled),
    language: shop.language === 'en' ? 'en' : 'hi',
    isDemo: Boolean(shop.isDemo),
    openingCashPaise: Math.max(0, Math.round(shop.openingCashPaise || 0)),
    avatarUrl: clampStr(shop.avatarUrl, 500),
    updatedAt: serverTimestamp(),
  });
  if (isCreate) {
    base.createdAt = serverTimestamp();
  }
  return base;
}

function buildProductPayload(uid: string, p: Product, isCreate: boolean): Record<string, unknown> {
  const pid = sanitizeId(p.id, 'prod');
  const base = stripUndefined({
    id: pid,
    ownerUid: uid,
    name: clampStr(p.name, 140),
    hindiAliases: (p.hindiAliases || [])
      .map((a) => clampStr(a, 80))
      .filter((a) => a.length > 0)
      .slice(0, 16),
    category: clampStr(p.category || 'General', 80),
    brand: clampStr(p.brand, 80),
    sku: clampStr(p.sku || pid.toUpperCase(), 60),
    barcode: clampStr(p.barcode, 64),
    purchasePricePaise: Math.max(0, Math.round(p.purchasePricePaise || 0)),
    sellingPricePaise: Math.max(0, Math.round(p.sellingPricePaise || 0)),
    gstRatePercent: Math.min(28, Math.max(0, Number(p.gstRatePercent) || 0)),
    quantity: Math.max(0, Number(p.quantity) || 0),
    unit: clampStr(p.unit || 'unit', 30),
    supplierId: clampStr(p.supplierId, 128),
    supplierName: clampStr(p.supplierName, 120),
    minStockLevel: Math.max(0, Number(p.minStockLevel) || 0),
    expiryDate: clampStr(p.expiryDate, 30),
    batchNumber: clampStr(p.batchNumber, 60),
    updatedAt: serverTimestamp(),
  });
  if (isCreate) {
    base.createdAt = serverTimestamp();
  }
  return base;
}

function buildCustomerPayload(uid: string, c: Customer, isCreate: boolean): Record<string, unknown> {
  const cid = sanitizeId(c.id, 'cust');
  const base = stripUndefined({
    id: cid,
    ownerUid: uid,
    name: clampStr(c.name, 120),
    phone: clampStr(c.phone, 30),
    balancePaise: Math.max(0, Math.round(c.balancePaise || 0)),
    creditLimitPaise: Math.max(0, Math.round(c.creditLimitPaise || 0)),
    loyaltyPoints: Math.max(0, Math.round(c.loyaltyPoints || 0)),
    lastActivityAt: clampStr(c.lastActivityAt || new Date().toISOString(), 60),
    dueDate: clampStr(c.dueDate, 30),
    notes: clampStr(c.notes, 300),
    updatedAt: serverTimestamp(),
  });
  if (isCreate) {
    base.createdAt = serverTimestamp();
  }
  return base;
}

function buildSalePayload(uid: string, s: Sale, isCreate: boolean): Record<string, unknown> {
  const sid = sanitizeId(s.id, 'sale');
  const base = stripUndefined({
    id: sid,
    ownerUid: uid,
    clientTxId: s.clientTxId ? clampStr(s.clientTxId, 128) : undefined,
    invoiceNumber: clampStr(s.invoiceNumber, 64),
    timestamp: clampStr(s.timestamp || new Date().toISOString(), 60),
    customerId: s.customerId ? clampStr(s.customerId, 128) : undefined,
    customerName: s.customerName ? clampStr(s.customerName, 120) : undefined,
    items: (s.items || []).slice(0, 100),
    subtotalPaise: Math.round(s.subtotalPaise || 0),
    discountPaise: Math.round(s.discountPaise || 0),
    taxPaise: Math.round(s.taxPaise || 0),
    totalPaise: Math.round(s.totalPaise || 0),
    cogsPaise: Math.round(s.cogsPaise || 0),
    paymentMethod: s.paymentMethod,
    paymentBreakdown: s.paymentBreakdown,
    paymentVerified: Boolean(s.paymentVerified),
    source: s.source,
    isReversed: Boolean(s.isReversed),
    reversalOfId: s.reversalOfId ? clampStr(s.reversalOfId, 128) : undefined,
    note: s.note ? clampStr(s.note, 400) : undefined,
    updatedAt: serverTimestamp(),
  });
  if (isCreate) {
    base.createdAt = serverTimestamp();
  }
  return base;
}

function buildRecordPayload(
  uid: string,
  id: string,
  kind: RecordKind,
  payload: Record<string, unknown>,
  isCreate: boolean
): Record<string, unknown> {
  const rid = sanitizeId(id, kind);
  const base: Record<string, unknown> = {
    id: rid,
    ownerUid: uid,
    kind,
    payload: stripUndefined(payload),
    updatedAt: serverTimestamp(),
  };
  if (isCreate) {
    base.createdAt = serverTimestamp();
  }
  return base;
}

export async function checkStoreExistsInFirestore(uid: string): Promise<boolean> {
  const storePath = `stores/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'stores', uid));
    return snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, storePath);
  }
}

async function clearSubcollection(uid: string, subName: 'products' | 'customers' | 'sales' | 'records') {
  const colPath = `stores/${uid}/${subName}`;
  try {
    const snap = await getDocs(query(collection(db, colPath), where('ownerUid', '==', uid)));
    const docs = snap.docs;
    for (let i = 0; i < docs.length; i += 350) {
      const batch = writeBatch(db);
      for (const d of docs.slice(i, i + 350)) {
        batch.delete(d.ref);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, colPath);
  }
}

/**
 * Persists a complete StoreState cleanly into partitioned Firestore collections.
 * Creates `/stores/{uid}` first so Master Gate `storeExistsForOwner` succeeds for subcollections.
 */
export async function saveFullStoreToFirestore(uid: string, state: StoreState, replaceExisting = false): Promise<void> {
  const storePath = `stores/${uid}`;
  try {
    const existingSnap = await getDoc(doc(db, 'stores', uid));
    if (existingSnap.exists()) {
      const updateBody = buildShopPayload(uid, state.shop, false);
      delete updateBody.id;
      delete updateBody.ownerUid;
      await updateDoc(doc(db, 'stores', uid), updateBody);
      if (replaceExisting) {
        await Promise.all([
          clearSubcollection(uid, 'products'),
          clearSubcollection(uid, 'customers'),
          clearSubcollection(uid, 'sales'),
          clearSubcollection(uid, 'records'),
        ]);
      }
    } else {
      await setDoc(doc(db, 'stores', uid), buildShopPayload(uid, state.shop, true));
    }

    // Collect all subcollection writes and commit in 350-op batches
    const ops: Array<{ path: string; id: string; data: Record<string, unknown> }> = [];

    for (const p of state.products) {
      const pid = sanitizeId(p.id, 'prod');
      ops.push({ path: `stores/${uid}/products`, id: pid, data: buildProductPayload(uid, p, true) });
    }
    for (const c of state.customers) {
      const cid = sanitizeId(c.id, 'cust');
      ops.push({ path: `stores/${uid}/customers`, id: cid, data: buildCustomerPayload(uid, c, true) });
    }
    for (const s of state.sales) {
      const sid = sanitizeId(s.id, 'sale');
      ops.push({ path: `stores/${uid}/sales`, id: sid, data: buildSalePayload(uid, s, true) });
    }

    const pushRecords = <T extends { id: string }>(kind: RecordKind, list: T[]) => {
      for (const item of list) {
        const rid = sanitizeId(`${kind}-${item.id}`, kind);
        ops.push({
          path: `stores/${uid}/records`,
          id: rid,
          data: buildRecordPayload(uid, rid, kind, item as unknown as Record<string, unknown>, true),
        });
      }
    };

    pushRecords('supplier', state.suppliers);
    pushRecords('expense', state.expenses);
    pushRecords('credit_entry', state.creditEntries);
    pushRecords('cashbook', state.cashbook);
    pushRecords('cash_closing', state.cashClosings);
    pushRecords('purchase_order', state.purchaseOrders);
    pushRecords('reminder', state.reminders);
    pushRecords('tax_record', state.taxRecords);
    pushRecords('activity_log', state.activityLogs.slice(0, 120));
    pushRecords('voice_history', state.voiceHistory.slice(0, 60));
    pushRecords('inventory_movement', state.inventoryMovements.slice(0, 120));

    for (let i = 0; i < ops.length; i += 350) {
      const batch = writeBatch(db);
      for (const op of ops.slice(i, i + 350)) {
        batch.set(doc(db, op.path, op.id), op.data);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, storePath);
  }
}

/**
 * Syncs incremental changes from a next StoreState into Firestore efficiently
 * (only creates/updates/deletes changed documents instead of rewriting everything).
 */
export async function syncDiffToFirestore(uid: string, prev: StoreState, next: StoreState): Promise<void> {
  const storePath = `stores/${uid}`;
  try {
    if (JSON.stringify(prev.shop) !== JSON.stringify(next.shop)) {
      const updateBody = buildShopPayload(uid, next.shop, false);
      delete updateBody.id;
      delete updateBody.ownerUid;
      await updateDoc(doc(db, 'stores', uid), updateBody);
    }

    const prevProdMap = new Map(prev.products.map((p) => [p.id, p]));
    for (const p of next.products) {
      const old = prevProdMap.get(p.id);
      const pid = sanitizeId(p.id, 'prod');
      if (!old) {
        await setDoc(doc(db, `stores/${uid}/products`, pid), buildProductPayload(uid, p, true));
      } else if (JSON.stringify(old) !== JSON.stringify(p)) {
        const updateBody = buildProductPayload(uid, p, false);
        delete updateBody.id;
        delete updateBody.ownerUid;
        await updateDoc(doc(db, `stores/${uid}/products`, pid), updateBody);
      }
    }

    const prevCustMap = new Map(prev.customers.map((c) => [c.id, c]));
    for (const c of next.customers) {
      const old = prevCustMap.get(c.id);
      const cid = sanitizeId(c.id, 'cust');
      if (!old) {
        await setDoc(doc(db, `stores/${uid}/customers`, cid), buildCustomerPayload(uid, c, true));
      } else if (JSON.stringify(old) !== JSON.stringify(c)) {
        const updateBody = buildCustomerPayload(uid, c, false);
        delete updateBody.id;
        delete updateBody.ownerUid;
        await updateDoc(doc(db, `stores/${uid}/customers`, cid), updateBody);
      }
    }

    const prevSaleMap = new Map(prev.sales.map((s) => [s.id, s]));
    for (const s of next.sales) {
      const old = prevSaleMap.get(s.id);
      const sid = sanitizeId(s.id, 'sale');
      if (!old) {
        await setDoc(doc(db, `stores/${uid}/sales`, sid), buildSalePayload(uid, s, true));
      } else if (Boolean(old.isReversed) !== Boolean(s.isReversed)) {
        await updateDoc(doc(db, `stores/${uid}/sales`, sid), {
          isReversed: Boolean(s.isReversed),
          updatedAt: serverTimestamp(),
        });
      }
    }

    const syncRecords = async <T extends { id: string }>(kind: RecordKind, prevList: T[], nextList: T[]) => {
      const prevMap = new Map(prevList.map((i) => [i.id, i]));
      const nextMap = new Map(nextList.map((i) => [i.id, i]));

      for (const item of nextList) {
        const rid = sanitizeId(`${kind}-${item.id}`, kind);
        const old = prevMap.get(item.id);
        if (!old) {
          await setDoc(
            doc(db, `stores/${uid}/records`, rid),
            buildRecordPayload(uid, rid, kind, item as unknown as Record<string, unknown>, true)
          );
        } else if (JSON.stringify(old) !== JSON.stringify(item)) {
          await updateDoc(doc(db, `stores/${uid}/records`, rid), {
            payload: stripUndefined(item as unknown as Record<string, unknown>),
            updatedAt: serverTimestamp(),
          });
        }
      }

      for (const old of prevList) {
        if (!nextMap.has(old.id)) {
          const rid = sanitizeId(`${kind}-${old.id}`, kind);
          await deleteDoc(doc(db, `stores/${uid}/records`, rid));
        }
      }
    };

    await syncRecords('expense', prev.expenses, next.expenses);
    await syncRecords('credit_entry', prev.creditEntries, next.creditEntries);
    await syncRecords('cashbook', prev.cashbook, next.cashbook);
    await syncRecords('cash_closing', prev.cashClosings, next.cashClosings);
    await syncRecords('purchase_order', prev.purchaseOrders, next.purchaseOrders);
    await syncRecords('reminder', prev.reminders, next.reminders);
    await syncRecords('tax_record', prev.taxRecords, next.taxRecords);
    await syncRecords('activity_log', prev.activityLogs.slice(0, 120), next.activityLogs.slice(0, 120));
    await syncRecords('voice_history', prev.voiceHistory.slice(0, 60), next.voiceHistory.slice(0, 60));
    await syncRecords('inventory_movement', prev.inventoryMovements.slice(0, 120), next.inventoryMovements.slice(0, 120));
    await syncRecords('supplier', prev.suppliers, next.suppliers);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, storePath);
  }
}

export function subscribeToFirestoreStore(
  uid: string,
  onStoreState: (state: StoreState) => void,
  onStoreMissing: () => void
): Unsubscribe {
  let latestShop: ShopProfile | null = null;
  let latestProducts: Product[] = [];
  let latestCustomers: Customer[] = [];
  let latestSales: Sale[] = [];
  let latestRecords: Array<{ kind: RecordKind; payload: Record<string, unknown> }> = [];
  let shopLoaded = false;

  const emitIfReady = () => {
    if (!shopLoaded || !latestShop) return;
    const byKind = <T>(kind: RecordKind): T[] =>
      latestRecords.filter((r) => r.kind === kind).map((r) => r.payload as unknown as T);

    const sortByTimeDesc = <T extends { timestamp?: string }>(arr: T[]): T[] =>
      [...arr].sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime());

    onStoreState({
      shop: latestShop,
      products: [...latestProducts].sort((a, b) => a.id.localeCompare(b.id)),
      customers: [...latestCustomers].sort((a, b) => a.id.localeCompare(b.id)),
      sales: sortByTimeDesc(latestSales),
      suppliers: byKind<Supplier>('supplier'),
      expenses: sortByTimeDesc(byKind<Expense>('expense')),
      creditEntries: sortByTimeDesc(byKind<CustomerCreditEntry>('credit_entry')),
      cashbook: byKind<CashbookEntry>('cashbook').sort(
        (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
      ),
      cashClosings: sortByTimeDesc(byKind<CashClosingRecord>('cash_closing')),
      purchaseOrders: sortByTimeDesc(byKind<PurchaseOrder>('purchase_order')),
      reminders: byKind<Reminder>('reminder'),
      taxRecords: sortByTimeDesc(byKind<TaxRecord>('tax_record')),
      activityLogs: sortByTimeDesc(byKind<ActivityLog>('activity_log')),
      voiceHistory: sortByTimeDesc(byKind<VoiceSessionEntry>('voice_history')),
      inventoryMovements: sortByTimeDesc(byKind<InventoryMovement>('inventory_movement')),
    });
  };

  const unsubShop = onSnapshot(
    doc(db, 'stores', uid),
    (snap) => {
      shopLoaded = true;
      if (!snap.exists()) {
        latestShop = null;
        onStoreMissing();
        return;
      }
      const d = snap.data();
      latestShop = {
        id: String(d.id || uid),
        name: String(d.name || 'My Digital Store'),
        hindiName: String(d.hindiName || ''),
        ownerName: String(d.ownerName || 'Store Owner'),
        phone: String(d.phone || ''),
        address: String(d.address || ''),
        city: String(d.city || ''),
        gstin: String(d.gstin || ''),
        gstEnabled: Boolean(d.gstEnabled),
        language: d.language === 'en' ? 'en' : 'hi',
        isDemo: Boolean(d.isDemo),
        openingCashPaise: Number(d.openingCashPaise) || 0,
        avatarUrl: String(d.avatarUrl || '/src/assets/images/store_owner_avatar.jpg'),
      };
      emitIfReady();
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, `stores/${uid}`);
    }
  );

  const unsubProducts = onSnapshot(
    query(collection(db, `stores/${uid}/products`), where('ownerUid', '==', uid)),
    (snap) => {
      latestProducts = snap.docs.map((d) => d.data() as Product);
      emitIfReady();
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, `stores/${uid}/products`);
    }
  );

  const unsubCustomers = onSnapshot(
    query(collection(db, `stores/${uid}/customers`), where('ownerUid', '==', uid)),
    (snap) => {
      latestCustomers = snap.docs.map((d) => d.data() as Customer);
      emitIfReady();
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, `stores/${uid}/customers`);
    }
  );

  const unsubSales = onSnapshot(
    query(collection(db, `stores/${uid}/sales`), where('ownerUid', '==', uid)),
    (snap) => {
      latestSales = snap.docs.map((d) => d.data() as Sale);
      emitIfReady();
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, `stores/${uid}/sales`);
    }
  );

  const unsubRecords = onSnapshot(
    query(collection(db, `stores/${uid}/records`), where('ownerUid', '==', uid)),
    (snap) => {
      latestRecords = snap.docs.map((d) => d.data() as { kind: RecordKind; payload: Record<string, unknown> });
      emitIfReady();
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, `stores/${uid}/records`);
    }
  );

  return () => {
    unsubShop();
    unsubProducts();
    unsubCustomers();
    unsubSales();
    unsubRecords();
  };
}

export interface CloudStorageStats {
  totalDocuments: number;
  estimatedBytes: number;
  freeTierMaxBytes: number;
  usagePercent: number;
}

export function computeCloudStorageStats(state: StoreState): CloudStorageStats {
  const totalDocuments =
    1 +
    state.products.length +
    state.customers.length +
    state.sales.length +
    state.suppliers.length +
    state.expenses.length +
    state.creditEntries.length +
    state.cashbook.length +
    state.cashClosings.length +
    state.purchaseOrders.length +
    state.reminders.length +
    state.taxRecords.length +
    Math.min(120, state.activityLogs.length) +
    Math.min(60, state.voiceHistory.length) +
    Math.min(120, state.inventoryMovements.length);

  const estimatedBytes = new Blob([JSON.stringify(state)]).size + totalDocuments * 128;
  const freeTierMaxBytes = 1024 * 1024 * 1024; // 1 GiB Spark free tier
  return {
    totalDocuments,
    estimatedBytes,
    freeTierMaxBytes,
    usagePercent: Number(((estimatedBytes / freeTierMaxBytes) * 100).toFixed(4)),
  };
}
