import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from './firebase';
import {
  type CloudStorageStats,
  checkStoreExistsInFirestore,
  computeCloudStorageStats,
  saveFullStoreToFirestore,
  subscribeToFirestoreStore,
  syncDiffToFirestore,
} from './firestoreStore';
import {
  enqueueOfflineTx,
  generateClientTxId,
  listOfflineQueue,
  loadCachedStoreState,
  removeOfflineTx,
  saveCachedStoreState,
} from './offlineDb';
import { useOnlineStatus } from './useOnlineStatus';
import { speakConfirmation } from './audio';
import { formatINR } from '../shared/finance';
import type {
  ActivitySource,
  LanguagePreference,
  OfflineQueueItem,
  ParsedVoiceIntent,
  PaymentBreakdown,
  PaymentMethod,
  Product,
  Reminder,
  StoreState,
} from '../shared/types';

export type AppTab =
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

export interface GuidedDemoStep {
  step: number;
  title: string;
  instruction: string;
  suggestedCommand?: string;
  targetTab: AppTab;
}

export const GUIDED_DEMO_STEPS: GuidedDemoStep[] = [
  {
    step: 1,
    title: 'Speak a Split Hindi Sale',
    instruction: 'Run or speak this Hindi transaction with Cash + UPI split payment.',
    suggestedCommand: 'आज 1200 रुपये की बिक्री हुई, 800 रुपये नकद मिले और 400 रुपये यूपीआई से आए।',
    targetTab: 'voice',
  },
  {
    step: 2,
    title: 'Add Stock via Voice',
    instruction: 'Watch the animated stock adjustment panel calculate updated inventory value.',
    suggestedCommand: '10 किलो चीनी स्टॉक में जोड़ दो।',
    targetTab: 'voice',
  },
  {
    step: 3,
    title: 'Record Customer Khata',
    instruction: 'Record ₹500 credit for Ramesh and see receivables update without inflating cash.',
    suggestedCommand: 'रमेश को 500 रुपये उधार दिए।',
    targetTab: 'khata',
  },
  {
    step: 4,
    title: 'Ask Today’s Profit',
    instruction: 'Get deterministic integer-paise revenue, gross profit, and net operating profit.',
    suggestedCommand: 'आज कितना मुनाफा हुआ?',
    targetTab: 'reports',
  },
  {
    step: 5,
    title: 'Approve AI Stock Order',
    instruction: 'Review velocity-based reorder recommendation and approve a Purchase Order.',
    targetTab: 'inventory',
  },
];

interface StoreContextValue {
  state: StoreState | null;
  loading: boolean;
  error: string | null;
  isOnline: boolean;
  simulatedOffline: boolean;
  setSimulatedOffline: (v: boolean) => void;
  effectiveOnline: boolean;
  pendingQueue: OfflineQueueItem[];
  syncing: boolean;
  syncNow: () => Promise<{ synced: number; failed: number }>;
  firebaseUser: User | null;
  authReady: boolean;
  cloudSynced: boolean;
  cloudSyncing: boolean;
  cloudStats: CloudStorageStats | null;
  signInWithGoogle: () => Promise<void>;
  signOutCloud: () => Promise<void>;
  syncToCloudNow: () => Promise<void>;
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  showLanding: boolean;
  enterApp: (startTour?: boolean) => void;
  exitToLanding: () => void;
  voiceMuted: boolean;
  setVoiceMuted: (m: boolean) => void;
  demoTourActive: boolean;
  demoStepIndex: number;
  setDemoStepIndex: (i: number) => void;
  setDemoTourActive: (v: boolean) => void;
  toast: { message: string; tone: 'success' | 'info' | 'error' } | null;
  notify: (message: string, tone?: 'success' | 'info' | 'error') => void;
  refreshState: () => Promise<void>;
  commitParsedIntent: (parsed: ParsedVoiceIntent, originalTranscript: string) => Promise<{ ok: boolean; message: string }>;
  recordSale: (input: {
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
  }) => Promise<boolean>;
  adjustStock: (input: {
    productId: string;
    deltaQuantity: number;
    movementType: 'stock_add' | 'stock_remove' | 'damaged' | 'expired' | 'correction' | 'return';
    reason: string;
    purchasePricePaise?: number;
    source: ActivitySource;
  }) => Promise<boolean>;
  addProduct: (input: Omit<Product, 'id'>) => Promise<boolean>;
  recordExpense: (input: {
    category: string;
    description: string;
    amountPaise: number;
    paymentMethod: 'cash' | 'upi' | 'bank_transfer';
    source: ActivitySource;
  }) => Promise<boolean>;
  addCustomer: (input: {
    name: string;
    phone?: string;
    creditLimitPaise?: number;
    source: ActivitySource;
  }) => Promise<boolean>;
  recordCreditEntry: (input: {
    customerId?: string;
    customerName: string;
    phone?: string;
    type: 'credit_given' | 'repayment';
    amountPaise: number;
    paymentMethod?: 'cash' | 'upi' | 'bank_transfer';
    note: string;
    dueDate?: string;
    source: ActivitySource;
  }) => Promise<boolean>;
  recordCashMovement: (input: {
    type: 'withdrawal' | 'deposit' | 'cash_paid' | 'cash_received';
    amountPaise: number;
    description: string;
    source: ActivitySource;
  }) => Promise<boolean>;
  recordCashClosing: (actualCashPaise: number, note: string, source: ActivitySource) => Promise<boolean>;
  createPurchaseOrder: (supplierId: string, items: Array<{ productId: string; quantity: number }>, source: ActivitySource) => Promise<boolean>;
  receivePurchaseOrder: (poId: string) => Promise<boolean>;
  createReminder: (input: {
    title: string;
    category: Reminder['category'];
    dueAt: string;
    recurring?: Reminder['recurring'];
    relatedName?: string;
    amountPaise?: number;
    source: ActivitySource;
  }) => Promise<boolean>;
  updateReminderStatus: (id: string, status: Reminder['status'], dueAt?: string) => Promise<boolean>;
  reverseSale: (saleId: string, reason: string) => Promise<boolean>;
  updateSettings: (patch: {
    name?: string;
    ownerName?: string;
    phone?: string;
    address?: string;
    city?: string;
    gstin?: string;
    gstEnabled?: boolean;
    language?: LanguagePreference;
  }) => Promise<boolean>;
  resetDemo: () => Promise<boolean>;
  startBlankStore: (shopName?: string, ownerName?: string) => Promise<boolean>;
  clearVoiceHistory: () => Promise<boolean>;
}

const StoreContext = createContext<StoreContextValue | null>(null);

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const browserOnline = useOnlineStatus();
  const [simulatedOffline, setSimulatedOffline] = useState(false);
  const effectiveOnline = browserOnline && !simulatedOffline;

  const [state, setState] = useState<StoreState | null>(null);
  const stateRef = useRef<StoreState | null>(null);
  stateRef.current = state;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingQueue, setPendingQueue] = useState<OfflineQueueItem[]>([]);
  const [syncing, setSyncing] = useState(false);

  // Firebase Auth + Firestore state
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudSynced, setCloudSynced] = useState(false);
  const [cloudSyncing, setCloudSyncing] = useState(false);

  const initialParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const autostart = initialParams?.get('autostart') === '1' || initialParams?.get('demo') === '1';

  const [showLanding, setShowLanding] = useState(!autostart);
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [demoTourActive, setDemoTourActive] = useState(false);
  const [demoStepIndex, setDemoStepIndex] = useState(0);
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'info' | 'error' } | null>(null);
  const toastTimer = useRef<number | null>(null);

  const notify = useCallback((message: string, tone: 'success' | 'info' | 'error' = 'success') => {
    setToast({ message, tone });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4200);
  }, []);

  const refreshQueue = useCallback(async () => {
    const q = await listOfflineQueue();
    setPendingQueue(q);
    return q;
  }, []);

  const refreshState = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch('/api/store');
      if (!res.ok) throw new Error('Unable to load store state');
      const data = (await res.json()) as StoreState;
      setState(data);
      await saveCachedStoreState(data);
    } catch (err) {
      const cached = await loadCachedStoreState();
      if (cached) {
        setState(cached);
      } else {
        setError(err instanceof Error ? err.message : 'Network error loading shop');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshState();
    refreshQueue();
  }, [refreshState, refreshQueue]);

  // Listen to Firebase Auth state cleanly
  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setCloudSynced(false);
      }
    });
    return () => unsubAuth();
  }, []);

  // Attach real-time Firestore listener ONLY when authReady && verified user
  useEffect(() => {
    if (!authReady || !firebaseUser || !firebaseUser.emailVerified) return;

    let active = true;
    let unsubFirestore: (() => void) | undefined;

    (async () => {
      try {
        setCloudSyncing(true);
        const exists = await checkStoreExistsInFirestore(firebaseUser.uid);
        if (!active) return;

        if (!exists && stateRef.current) {
          const initial = structuredClone(stateRef.current);
          initial.shop.id = firebaseUser.uid;
          if (firebaseUser.displayName && initial.shop.isDemo) {
            initial.shop.ownerName = firebaseUser.displayName;
          }
          await saveFullStoreToFirestore(firebaseUser.uid, initial, false);
        }

        if (!active) return;
        unsubFirestore = subscribeToFirestoreStore(
          firebaseUser.uid,
          (cloudState) => {
            if (!active) return;
            setState(cloudState);
            saveCachedStoreState(cloudState);
            setCloudSynced(true);
            setCloudSyncing(false);
          },
          () => {
            if (active) setCloudSynced(false);
          }
        );
      } catch (err) {
        setCloudSyncing(false);
        notify(err instanceof Error ? err.message : 'Cloud sync initialization failed', 'error');
      }
    })();

    return () => {
      active = false;
      unsubFirestore?.();
    };
  }, [authReady, firebaseUser, notify]);

  const signInWithGoogle = useCallback(async () => {
    try {
      setCloudSyncing(true);
      const cred = await signInWithPopup(auth, googleProvider);
      notify(`Connected to Firebase Firestore as ${cred.user.email}`, 'success');
    } catch (err) {
      setCloudSyncing(false);
      notify(err instanceof Error ? err.message : 'Google sign-in cancelled', 'error');
    }
  }, [notify]);

  const signOutCloud = useCallback(async () => {
    await signOut(auth);
    setCloudSynced(false);
    notify('Signed out of cloud sync — switched to local mode.', 'info');
    await refreshState();
  }, [notify, refreshState]);

  const syncToCloudNow = useCallback(async () => {
    if (!firebaseUser || !firebaseUser.emailVerified || !stateRef.current) {
      notify('Sign in with Google first to sync to Firestore.', 'info');
      return;
    }
    setCloudSyncing(true);
    try {
      await saveFullStoreToFirestore(firebaseUser.uid, stateRef.current, true);
      setCloudSynced(true);
      notify('Store state synced to Firebase Firestore (1 GiB Free Tier).', 'success');
    } finally {
      setCloudSyncing(false);
    }
  }, [firebaseUser, notify]);

  const syncNow = useCallback(async () => {
    const queue = await listOfflineQueue();
    if (queue.length === 0) return { synced: 0, failed: 0 };
    if (!effectiveOnline) {
      notify('Cannot sync while offline. Queued items remain safe locally.', 'info');
      return { synced: 0, failed: queue.length };
    }
    setSyncing(true);
    try {
      const prevSnapshot = stateRef.current;
      const res = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: queue }),
      });
      if (!res.ok) throw new Error('Sync request failed');
      const data = (await res.json()) as {
        syncedIds: string[];
        errors: Array<{ clientTxId: string; error: string }>;
        state: StoreState;
      };
      for (const id of data.syncedIds) {
        await removeOfflineTx(id);
      }
      setState(data.state);
      await saveCachedStoreState(data.state);
      await refreshQueue();
      if (firebaseUser && firebaseUser.emailVerified && prevSnapshot) {
        syncDiffToFirestore(firebaseUser.uid, prevSnapshot, data.state).catch(() => undefined);
      }
      if (data.syncedIds.length > 0) {
        notify(`Synced ${data.syncedIds.length} offline transaction${data.syncedIds.length > 1 ? 's' : ''} cleanly.`, 'success');
      }
      return { synced: data.syncedIds.length, failed: data.errors.length };
    } catch {
      notify('Sync paused — will retry automatically when connection stabilizes.', 'error');
      return { synced: 0, failed: queue.length };
    } finally {
      setSyncing(false);
    }
  }, [effectiveOnline, firebaseUser, notify, refreshQueue]);

  useEffect(() => {
    if (effectiveOnline && pendingQueue.length > 0 && !syncing) {
      syncNow();
    }
  }, [effectiveOnline, pendingQueue.length, syncing, syncNow]);

  const queueOffline = useCallback(
    async (
      actionType: OfflineQueueItem['actionType'],
      payload: Record<string, unknown>,
      summary: string,
      amountPaise?: number,
      optimisticUpdate?: (prev: StoreState) => StoreState
    ) => {
      const item: OfflineQueueItem = {
        clientTxId: generateClientTxId(),
        createdAt: new Date().toISOString(),
        actionType,
        payload: { ...payload, source: 'Offline Voice Entry' },
        summary,
        amountPaise,
        status: 'pending',
      };
      await enqueueOfflineTx(item);
      await refreshQueue();
      if (optimisticUpdate) {
        setState((prev) => {
          if (!prev) return prev;
          const next = optimisticUpdate(prev);
          saveCachedStoreState(next);
          return next;
        });
      }
      notify(`Saved offline: ${summary} (queued for sync)`, 'info');
      return true;
    },
    [notify, refreshQueue]
  );

  const postAndUpdate = useCallback(
    async (url: string, body: unknown, successMessage?: string, fullReplaceInCloud = false): Promise<boolean> => {
      try {
        const prevSnapshot = stateRef.current;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Operation failed');
        const nextState: StoreState = data.state ? data.state : data;
        setState(nextState);
        await saveCachedStoreState(nextState);

        if (firebaseUser && firebaseUser.emailVerified && effectiveOnline) {
          if (fullReplaceInCloud || !prevSnapshot) {
            await saveFullStoreToFirestore(firebaseUser.uid, nextState, true);
          } else {
            await syncDiffToFirestore(firebaseUser.uid, prevSnapshot, nextState);
          }
        }

        if (successMessage) notify(successMessage, 'success');
        return true;
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Request failed', 'error');
        return false;
      }
    },
    [effectiveOnline, firebaseUser, notify]
  );

  const recordSale: StoreContextValue['recordSale'] = useCallback(
    async (input) => {
      const clientTxId = generateClientTxId();
      const total =
        input.quickTotalPaise ||
        input.paymentBreakdown.cashPaise +
          input.paymentBreakdown.upiPaise +
          input.paymentBreakdown.cardPaise +
          input.paymentBreakdown.bankTransferPaise +
          input.paymentBreakdown.creditPaise;

      if (!effectiveOnline) {
        return queueOffline(
          'record_sale',
          input,
          `Offline Sale (${formatINR(total)})`,
          total,
          (prev) => {
            const next = structuredClone(prev);
            next.activityLogs.unshift({
              id: clientTxId,
              timestamp: new Date().toISOString(),
              type: 'sale',
              description: `Offline Sale (${formatINR(total)}) — queued for sync`,
              amountPaise: total,
              source: 'Offline Voice Entry',
              relatedIds: [],
            });
            if (input.paymentBreakdown.cashPaise > 0) {
              next.cashbook.push({
                id: `cb-${clientTxId}`,
                timestamp: new Date().toISOString(),
                type: 'cash_sale',
                direction: 'in',
                amountPaise: input.paymentBreakdown.cashPaise,
                description: 'Offline cash sale (pending sync)',
                source: 'Offline Voice Entry',
              });
            }
            return next;
          }
        );
      }

      return postAndUpdate('/api/sales', { ...input, clientTxId }, `Sale recorded (${formatINR(total)})`);
    },
    [effectiveOnline, postAndUpdate, queueOffline]
  );

  const adjustStock: StoreContextValue['adjustStock'] = useCallback(
    async (input) => {
      const clientTxId = generateClientTxId();
      if (!effectiveOnline) {
        const prodName = state?.products.find((p) => p.id === input.productId)?.name || 'Product';
        return queueOffline(
          'stock_adjust',
          input,
          `Stock ${input.deltaQuantity >= 0 ? '+' : ''}${input.deltaQuantity} ${prodName}`,
          undefined,
          (prev) => {
            const next = structuredClone(prev);
            const p = next.products.find((pr) => pr.id === input.productId);
            if (p) p.quantity = Math.max(0, p.quantity + input.deltaQuantity);
            return next;
          }
        );
      }
      return postAndUpdate('/api/inventory/adjust', { ...input, clientTxId }, 'Inventory updated');
    },
    [effectiveOnline, postAndUpdate, queueOffline, state?.products]
  );

  const addProduct: StoreContextValue['addProduct'] = useCallback(
    async (input) => postAndUpdate('/api/inventory/products', input, `Added ${input.name} to inventory`),
    [postAndUpdate]
  );

  const recordExpense: StoreContextValue['recordExpense'] = useCallback(
    async (input) => {
      const clientTxId = generateClientTxId();
      if (!effectiveOnline) {
        return queueOffline(
          'record_expense',
          input,
          `Expense: ${input.description} (${formatINR(input.amountPaise)})`,
          input.amountPaise
        );
      }
      return postAndUpdate('/api/expenses', { ...input, clientTxId }, `Expense recorded (${formatINR(input.amountPaise)})`);
    },
    [effectiveOnline, postAndUpdate, queueOffline]
  );

  const addCustomer: StoreContextValue['addCustomer'] = useCallback(
    async (input) => postAndUpdate('/api/customers', input, `Added customer ${input.name}`),
    [postAndUpdate]
  );

  const recordCreditEntry: StoreContextValue['recordCreditEntry'] = useCallback(
    async (input) => {
      const clientTxId = generateClientTxId();
      if (!effectiveOnline) {
        return queueOffline(
          'credit_entry',
          input,
          `${input.type === 'credit_given' ? 'Udhar' : 'Repayment'}: ${input.customerName} (${formatINR(input.amountPaise)})`,
          input.amountPaise,
          (prev) => {
            const next = structuredClone(prev);
            const cust = next.customers.find(
              (c) => c.id === input.customerId || c.name.toLowerCase() === input.customerName.toLowerCase()
            );
            if (cust) {
              cust.balancePaise =
                input.type === 'credit_given'
                  ? cust.balancePaise + input.amountPaise
                  : Math.max(0, cust.balancePaise - input.amountPaise);
            }
            return next;
          }
        );
      }
      return postAndUpdate(
        '/api/khata',
        { ...input, clientTxId },
        input.type === 'credit_given'
          ? `Credit recorded for ${input.customerName}`
          : `Repayment received from ${input.customerName}`
      );
    },
    [effectiveOnline, postAndUpdate, queueOffline]
  );

  const recordCashMovement: StoreContextValue['recordCashMovement'] = useCallback(
    async (input) =>
      postAndUpdate('/api/cashbook/movement', { ...input, clientTxId: generateClientTxId() }, 'Cashbook entry recorded'),
    [postAndUpdate]
  );

  const recordCashClosing: StoreContextValue['recordCashClosing'] = useCallback(
    async (actualCashPaise, note, source) => {
      const clientTxId = generateClientTxId();
      if (!effectiveOnline) {
        return queueOffline('cash_closing', { actualCashPaise, note, source }, `Cash Closing (${formatINR(actualCashPaise)})`, actualCashPaise);
      }
      return postAndUpdate('/api/cashbook/closing', { actualCashPaise, note, source, clientTxId }, 'Daily cash closing saved');
    },
    [effectiveOnline, postAndUpdate, queueOffline]
  );

  const createPurchaseOrder: StoreContextValue['createPurchaseOrder'] = useCallback(
    async (supplierId, items, source) =>
      postAndUpdate('/api/purchase-orders', { supplierId, items, source }, 'Purchase Order created'),
    [postAndUpdate]
  );

  const receivePurchaseOrder: StoreContextValue['receivePurchaseOrder'] = useCallback(
    async (poId) => postAndUpdate(`/api/purchase-orders/${poId}/receive`, {}, 'Purchase order stock received'),
    [postAndUpdate]
  );

  const createReminder: StoreContextValue['createReminder'] = useCallback(
    async (input) => postAndUpdate('/api/reminders', input, 'Reminder scheduled'),
    [postAndUpdate]
  );

  const updateReminderStatus: StoreContextValue['updateReminderStatus'] = useCallback(
    async (id, status, dueAt) => {
      try {
        const prevSnapshot = stateRef.current;
        const res = await fetch(`/api/reminders/${id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status, dueAt }),
        });
        if (!res.ok) throw new Error('Failed to update reminder');
        const nextState = (await res.json()) as StoreState;
        setState(nextState);
        await saveCachedStoreState(nextState);
        if (firebaseUser && firebaseUser.emailVerified && prevSnapshot && effectiveOnline) {
          syncDiffToFirestore(firebaseUser.uid, prevSnapshot, nextState).catch(() => undefined);
        }
        notify(`Reminder marked ${status}`, 'success');
        return true;
      } catch {
        return false;
      }
    },
    [effectiveOnline, firebaseUser, notify]
  );

  const reverseSale: StoreContextValue['reverseSale'] = useCallback(
    async (saleId, reason) =>
      postAndUpdate(`/api/sales/${saleId}/reverse`, { reason }, 'Auditable reversal entry recorded'),
    [postAndUpdate]
  );

  const updateSettings: StoreContextValue['updateSettings'] = useCallback(
    async (patch) => postAndUpdate('/api/settings', patch, 'Shop settings saved'),
    [postAndUpdate]
  );

  const resetDemo: StoreContextValue['resetDemo'] = useCallback(
    async () => postAndUpdate('/api/demo/reset', {}, 'Starter sample store restored cleanly', true),
    [postAndUpdate]
  );

  const startBlankStore: StoreContextValue['startBlankStore'] = useCallback(
    async (shopName?: string, ownerName?: string) =>
      postAndUpdate('/api/store/blank', { shopName, ownerName }, 'Started fresh blank store ledger', true),
    [postAndUpdate]
  );

  const clearVoiceHistory: StoreContextValue['clearVoiceHistory'] = useCallback(
    async () => postAndUpdate('/api/privacy/clear-voice', {}, 'Voice transcript history cleared', true),
    [postAndUpdate]
  );

  const commitParsedIntent: StoreContextValue['commitParsedIntent'] = useCallback(
    async (parsed, originalTranscript) => {
      const source: ActivitySource = effectiveOnline ? 'Voice' : 'Offline Voice Entry';
      const lang: LanguagePreference = parsed.detectedLanguage === 'en' ? 'en' : state?.shop.language || 'hi';

      let ok = false;
      let confirmMsg = parsed.spokenResponse;

      if (parsed.intent === 'record_sale' && parsed.sale) {
        ok = await recordSale({
          customerName: parsed.sale.customerName,
          items: parsed.sale.items.map((i) => ({
            productId: i.productId,
            productName: i.productName,
            quantity: i.quantity,
            unitPricePaise: i.unitPricePaise,
          })),
          quickTotalPaise: parsed.sale.items.length === 0 ? parsed.sale.totalPaise : undefined,
          paymentMethod: parsed.sale.paymentMethod,
          paymentBreakdown: {
            cashPaise: parsed.sale.cashPaise,
            upiPaise: parsed.sale.upiPaise,
            cardPaise: 0,
            bankTransferPaise: 0,
            creditPaise: parsed.sale.creditPaise,
          },
          source,
          note: originalTranscript,
        });
        confirmMsg =
          lang === 'en'
            ? `Sale of ${formatINR(parsed.sale.totalPaise || 0)} recorded and cashbook updated.`
            : `${formatINR(parsed.sale.totalPaise || 0)} की बिक्री सफलतापूर्वक दर्ज हो गई और खाता अपडेट हो गया।`;
      } else if ((parsed.intent === 'stock_add' || parsed.intent === 'stock_remove') && parsed.stock?.productId) {
        const delta = parsed.intent === 'stock_remove' ? -parsed.stock.quantity : parsed.stock.quantity;
        ok = await adjustStock({
          productId: parsed.stock.productId,
          deltaQuantity: delta,
          movementType: parsed.intent === 'stock_remove' ? 'stock_remove' : 'stock_add',
          reason: originalTranscript,
          purchasePricePaise: parsed.stock.purchasePricePaise,
          source,
        });
        confirmMsg =
          lang === 'en'
            ? `Updated ${parsed.stock.productName} stock to ${parsed.stock.updatedQuantity} ${parsed.stock.unit}.`
            : `${parsed.stock.productName} का स्टॉक अपडेट होकर ${parsed.stock.updatedQuantity} ${parsed.stock.unit} हो गया है।`;
      } else if (parsed.intent === 'record_expense' && parsed.expense) {
        ok = await recordExpense({
          ...parsed.expense,
          source,
        });
        confirmMsg =
          lang === 'en'
            ? `Expense of ${formatINR(parsed.expense.amountPaise)} recorded.`
            : `${formatINR(parsed.expense.amountPaise)} का खर्च दर्ज हो गया है।`;
      } else if ((parsed.intent === 'credit_given' || parsed.intent === 'credit_repayment') && parsed.credit) {
        ok = await recordCreditEntry({
          customerId: parsed.credit.customerId,
          customerName: parsed.credit.customerName,
          type: parsed.intent === 'credit_repayment' ? 'repayment' : 'credit_given',
          amountPaise: parsed.credit.amountPaise,
          paymentMethod: parsed.credit.paymentMethod,
          note: originalTranscript,
          source,
        });
        confirmMsg =
          lang === 'en'
            ? `Updated ${parsed.credit.customerName}'s khata balance to ${formatINR(parsed.credit.outstandingAfterPaise || 0)}.`
            : `${parsed.credit.customerName} का खाता अपडेट हो गया, अब बकाया ${formatINR(parsed.credit.outstandingAfterPaise || 0)} है।`;
      } else if (parsed.intent === 'create_reminder' && parsed.reminder) {
        ok = await createReminder({
          ...parsed.reminder,
          source,
        });
        confirmMsg =
          lang === 'en'
            ? `Reminder scheduled: ${parsed.reminder.title}.`
            : `रिमाइंडर सेट हो गया है: ${parsed.reminder.title}।`;
      } else if (parsed.intent === 'cash_movement' && parsed.cashMovement) {
        ok = await recordCashMovement({
          ...parsed.cashMovement,
          source,
        });
        const actionWord = parsed.cashMovement.type === 'withdrawal' || parsed.cashMovement.type === 'cash_paid'
          ? (lang === 'en' ? 'withdrawal' : 'निकासी')
          : (lang === 'en' ? 'deposit' : 'जमा');
        confirmMsg =
          lang === 'en'
            ? `Cash drawer ${actionWord} of ${formatINR(parsed.cashMovement.amountPaise)} recorded.`
            : `गल्ले से ${formatINR(parsed.cashMovement.amountPaise)} की ${actionWord} दर्ज हो गई है।`;
      } else if (parsed.intent === 'create_po' && parsed.purchaseOrder) {
        ok = await createPurchaseOrder(
          parsed.purchaseOrder.supplierId,
          [{ productId: parsed.purchaseOrder.productId, quantity: parsed.purchaseOrder.quantity }],
          source
        );
        confirmMsg =
          lang === 'en'
            ? `Purchase order created for ${parsed.purchaseOrder.quantity} ${parsed.purchaseOrder.unit} of ${parsed.purchaseOrder.productName}.`
            : `${parsed.purchaseOrder.productName} के ${parsed.purchaseOrder.quantity} ${parsed.purchaseOrder.unit} का सप्लायर ऑर्डर बन गया है।`;
      } else if (parsed.intent === 'add_customer' && parsed.customerCreate) {
        ok = await addCustomer({
          ...parsed.customerCreate,
          source,
        });
        confirmMsg =
          lang === 'en'
            ? `Added customer ${parsed.customerCreate.name} to your Khata.`
            : `नया ग्राहक ${parsed.customerCreate.name} खाते में जोड़ दिया गया है।`;
      }

      if (ok && effectiveOnline) {
        fetch('/api/voice/history', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            transcript: originalTranscript,
            detectedLanguage: lang,
            intent: parsed.intent,
            summary: parsed.summaryTitle,
            confirmed: true,
            responseText: confirmMsg,
          }),
        }).catch(() => undefined);
      }

      if (ok) {
        speakConfirmation(confirmMsg, lang, { isOnline: effectiveOnline, muted: voiceMuted }).catch(() => undefined);
      }

      return { ok, message: confirmMsg };
    },
    [
      addCustomer,
      adjustStock,
      createPurchaseOrder,
      createReminder,
      effectiveOnline,
      recordCashMovement,
      recordCreditEntry,
      recordExpense,
      recordSale,
      state?.shop.language,
      voiceMuted,
    ]
  );

  const cloudStats = useMemo(() => (state ? computeCloudStorageStats(state) : null), [state]);

  const enterApp = useCallback((startTour = false) => {
    setShowLanding(false);
    if (startTour) {
      setDemoTourActive(true);
      setDemoStepIndex(0);
      setActiveTab('voice');
    }
  }, []);

  const exitToLanding = useCallback(() => {
    setShowLanding(true);
  }, []);

  return (
    <StoreContext.Provider
      value={{
        state,
        loading,
        error,
        isOnline: browserOnline,
        simulatedOffline,
        setSimulatedOffline,
        effectiveOnline,
        pendingQueue,
        syncing,
        syncNow,
        firebaseUser,
        authReady,
        cloudSynced,
        cloudSyncing,
        cloudStats,
        signInWithGoogle,
        signOutCloud,
        syncToCloudNow,
        activeTab,
        setActiveTab,
        showLanding,
        enterApp,
        exitToLanding,
        voiceMuted,
        setVoiceMuted,
        demoTourActive,
        demoStepIndex,
        setDemoStepIndex,
        setDemoTourActive,
        toast,
        notify,
        refreshState,
        commitParsedIntent,
        recordSale,
        adjustStock,
        addProduct,
        recordExpense,
        addCustomer,
        recordCreditEntry,
        recordCashMovement,
        recordCashClosing,
        createPurchaseOrder,
        receivePurchaseOrder,
        createReminder,
        updateReminderStatus,
        reverseSale,
        updateSettings,
        resetDemo,
        startBlankStore,
        clearVoiceHistory,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
};

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
