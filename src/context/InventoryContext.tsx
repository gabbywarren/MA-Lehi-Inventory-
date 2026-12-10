import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import seedSnapshotRaw from '../data/seedSnapshot.json';
import { db, isFirebaseConfigured } from '../lib/firebase';
import { slugify } from '../lib/excelParser';
import { computeSubtraction, getItemVisualStatus, getStatusLabel } from '../lib/status';
import type {
  CampusSettings,
  CourseDoc,
  InventoryItem,
  InventoryTransaction,
  PreferredVendor,
  SeedSnapshot,
  SpecialOrderRequest,
  StaffMember,
  TransactionType,
} from '../types/inventory';
import { useAuth } from './AuthContext';

const seedSnapshot = seedSnapshotRaw as SeedSnapshot;

const LOCAL_STORAGE_KEY = 'lehi_ma_inventory_state_v1';
const BROADCAST_CHANNEL_NAME = 'lehi-ma-inventory-sync-v1';

interface LocalDbState {
  courses: CourseDoc[];
  items: InventoryItem[];
  specialRequests: SpecialOrderRequest[];
  transactions: InventoryTransaction[];
  settings: CampusSettings;
}

export interface TakeResult {
  item: InventoryItem;
  transaction: InventoryTransaction;
  wasClamped: boolean;
  wasUncounted: boolean;
}

interface InventoryContextValue {
  courses: CourseDoc[];
  items: InventoryItem[];
  specialRequests: SpecialOrderRequest[];
  transactions: InventoryTransaction[];
  settings: CampusSettings;
  loading: boolean;
  syncError: string | null;
  isCoordinator: boolean;
  needsFirestoreSeed: boolean;
  takeSupplies: (itemId: string, takenQty: number) => Promise<TakeResult>;
  undoTake: (tx: InventoryTransaction) => Promise<void>;
  toggleFlagOrder: (itemId: string, nextFlag: boolean) => Promise<void>;
  toggleUrgent: (itemId: string, nextUrgent: boolean) => Promise<void>;
  markOrdered: (itemId: string) => Promise<void>;
  clearOrderStatus: (itemId: string) => Promise<void>;
  receiveShipment: (itemId: string, arrivedQty: number, note?: string) => Promise<void>;
  updateItemDetails: (
    itemId: string,
    updates: {
      name?: string;
      amountOnHand?: number | null;
      minimumNeeded?: number | null;
      packageNotes?: string;
      vendor?: PreferredVendor;
      vendorSku?: string;
      vendorUrl?: string;
    },
  ) => Promise<void>;
  addNewItem: (input: {
    courseId: string;
    name: string;
    amountOnHand: number | null;
    minimumNeeded: number | null;
    packageNotes: string;
    vendor?: PreferredVendor;
    vendorSku?: string;
    vendorUrl?: string;
    barcodes?: string[];
  }) => Promise<InventoryItem>;
  archiveItem: (itemId: string) => Promise<void>;
  linkBarcode: (itemId: string, rawBarcode: string) => Promise<void>;
  removeBarcode: (itemId: string, barcode: string) => Promise<void>;
  addInstructorNote: (itemId: string, text: string) => Promise<void>;
  deleteInstructorNote: (itemId: string, noteId: string) => Promise<void>;
  addSpecialRequest: (input: {
    itemName: string;
    quantityNeeded: string;
    reason: string;
    brandOrLinkNotes: string;
    preferredVendor?: PreferredVendor;
    isUrgent: boolean;
  }) => Promise<SpecialOrderRequest>;
  toggleSpecialRequestUrgent: (requestId: string, nextUrgent: boolean) => Promise<void>;
  markSpecialRequestOrdered: (requestId: string) => Promise<void>;
  markSpecialRequestReceived: (requestId: string) => Promise<void>;
  reopenSpecialRequest: (requestId: string) => Promise<void>;
  deleteSpecialRequest: (requestId: string) => Promise<void>;
  updateSettings: (nextSettings: CampusSettings) => Promise<void>;
  seedFirestoreFromSnapshot: () => Promise<void>;
  resetLocalDemoData: () => void;
  importParsedData: (courses: CourseDoc[], items: InventoryItem[]) => Promise<void>;
}

const InventoryContext = createContext<InventoryContextValue | null>(null);

function createInitialLocalState(): LocalDbState {
  return {
    courses: seedSnapshot.courses,
    items: seedSnapshot.items,
    specialRequests: [],
    transactions: [],
    settings: seedSnapshot.defaultSettings,
  };
}

function loadLocalState(): LocalDbState {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return createInitialLocalState();
    const parsed = JSON.parse(raw) as LocalDbState;
    if (!Array.isArray(parsed.courses) || !Array.isArray(parsed.items)) {
      return createInitialLocalState();
    }
    return {
      courses: parsed.courses,
      items: parsed.items,
      specialRequests: Array.isArray(parsed.specialRequests)
        ? parsed.specialRequests
        : [],
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
      settings: parsed.settings ?? seedSnapshot.defaultSettings,
    };
  } catch {
    return createInitialLocalState();
  }
}

function makeTxId(): string {
  return `tx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function InventoryProvider({ children }: { children: React.ReactNode }) {
  const { session, selectedStaff } = useAuth();

  const [courses, setCourses] = useState<CourseDoc[]>(() =>
    isFirebaseConfigured ? [] : loadLocalState().courses,
  );
  const [items, setItems] = useState<InventoryItem[]>(() =>
    isFirebaseConfigured ? [] : loadLocalState().items,
  );
  const [specialRequests, setSpecialRequests] = useState<SpecialOrderRequest[]>(() =>
    isFirebaseConfigured ? [] : loadLocalState().specialRequests,
  );
  const [transactions, setTransactions] = useState<InventoryTransaction[]>(() =>
    isFirebaseConfigured ? [] : loadLocalState().transactions,
  );
  const [settings, setSettings] = useState<CampusSettings>(() =>
    isFirebaseConfigured ? seedSnapshot.defaultSettings : loadLocalState().settings,
  );
  const [loading, setLoading] = useState<boolean>(isFirebaseConfigured);
  const [syncError, setSyncError] = useState<string | null>(null);

  const channelRef = useRef<BroadcastChannel | null>(null);

  // Sync local mode across open tabs on the same device
  useEffect(() => {
    if (isFirebaseConfigured) return;

    const persist = (state: LocalDbState) => {
      try {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state));
      } catch {
        // Ignore quota errors
      }
    };

    // Ensure initial seed is saved on first visit
    if (!localStorage.getItem(LOCAL_STORAGE_KEY)) {
      persist(loadLocalState());
    }

    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      channelRef.current = channel;
      channel.onmessage = (event) => {
        const next = event.data as LocalDbState | undefined;
        if (!next) return;
        setCourses(next.courses);
        setItems(next.items);
        setSpecialRequests(next.specialRequests ?? []);
        setTransactions(next.transactions);
        setSettings(next.settings);
      };
      return () => {
        channel.close();
        channelRef.current = null;
      };
    }
  }, []);

  const commitLocalMutation = useCallback(
    (updater: (prev: LocalDbState) => LocalDbState) => {
      const current = loadLocalState();
      const next = updater(current);
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(next));
      setCourses(next.courses);
      setItems(next.items);
      setSpecialRequests(next.specialRequests);
      setTransactions(next.transactions);
      setSettings(next.settings);
      channelRef.current?.postMessage(next);
      return next;
    },
    [],
  );

  // Real-time Firestore listeners when Firebase is configured and user is signed in
  useEffect(() => {
    if (!isFirebaseConfigured || !db || !session) {
      if (!isFirebaseConfigured) setLoading(false);
      return;
    }

    setLoading(true);
    setSyncError(null);

    let coursesReady = false;
    let itemsReady = false;
    const markReady = () => {
      if (coursesReady && itemsReady) setLoading(false);
    };

    const unsubCourses = onSnapshot(
      query(collection(db, 'courses'), orderBy('sortOrder', 'asc')),
      (snap) => {
        setCourses(snap.docs.map((d) => d.data() as CourseDoc));
        coursesReady = true;
        markReady();
      },
      (err) => {
        setSyncError(err.message);
        setLoading(false);
      },
    );

    const unsubItems = onSnapshot(
      collection(db, 'items'),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as InventoryItem);
        list.sort((a, b) => a.sortOrder - b.sortOrder);
        setItems(list);
        itemsReady = true;
        markReady();
      },
      (err) => {
        setSyncError(err.message);
        setLoading(false);
      },
    );

    const unsubSpecial = onSnapshot(
      query(collection(db, 'specialRequests'), orderBy('requestedAt', 'desc')),
      (snap) => {
        setSpecialRequests(snap.docs.map((d) => d.data() as SpecialOrderRequest));
      },
      (err) => setSyncError(err.message),
    );

    const unsubTx = onSnapshot(
      query(collection(db, 'transactions'), orderBy('createdAt', 'desc'), limit(250)),
      (snap) => {
        setTransactions(snap.docs.map((d) => d.data() as InventoryTransaction));
      },
      (err) => setSyncError(err.message),
    );

    const unsubSettings = onSnapshot(
      doc(db, 'settings', 'campus'),
      (snap) => {
        if (snap.exists()) {
          setSettings(snap.data() as CampusSettings);
        }
      },
      (err) => setSyncError(err.message),
    );

    return () => {
      unsubCourses();
      unsubItems();
      unsubSpecial();
      unsubTx();
      unsubSettings();
    };
  }, [session]);

  const getActor = useCallback((): {
    staffName: string;
    staffGroup: StaffMember['group'];
    authEmail: string;
  } => {
    return {
      staffName: selectedStaff?.name ?? session?.displayName ?? 'Lab Staff',
      staffGroup: selectedStaff?.group ?? 'Instructor',
      authEmail: session?.email ?? 'lehi-malab@mtec.edu',
    };
  }, [selectedStaff, session]);

  const isCoordinator = useMemo(() => {
    if (selectedStaff?.group === 'Coordinator') return true;
    const email = session?.email?.toLowerCase() ?? '';
    if (!email) return false;
    const envCoords = (import.meta.env.VITE_COORDINATOR_EMAILS || '')
      .split(',')
      .map((s: string) => s.trim().toLowerCase())
      .filter(Boolean);
    const allowed = new Set([
      ...settings.coordinatorEmails.map((e) => e.toLowerCase()),
      ...envCoords,
    ]);
    return allowed.has(email) || settings.allowSharedDeviceCoordinator;
  }, [selectedStaff, session, settings]);

  const needsFirestoreSeed = isFirebaseConfigured && !loading && items.length === 0;

  const buildTransaction = useCallback(
    (
      type: TransactionType,
      item: InventoryItem,
      fields: Partial<
        Pick<
          InventoryTransaction,
          | 'quantityDelta'
          | 'previousAmount'
          | 'newAmount'
          | 'previousMinimum'
          | 'newMinimum'
          | 'previousStatus'
          | 'newStatus'
          | 'note'
        >
      >,
      createdAt: string,
    ): InventoryTransaction => {
      const actor = getActor();
      return {
        id: makeTxId(),
        type,
        itemId: item.id,
        itemName: item.name,
        courseId: item.courseId,
        courseName: item.courseName,
        quantityDelta: fields.quantityDelta ?? null,
        previousAmount: fields.previousAmount ?? item.amountOnHand,
        newAmount: fields.newAmount ?? item.amountOnHand,
        previousMinimum: fields.previousMinimum ?? null,
        newMinimum: fields.newMinimum ?? null,
        previousStatus: fields.previousStatus ?? null,
        newStatus: fields.newStatus ?? null,
        staffName: actor.staffName,
        staffGroup: actor.staffGroup,
        authEmail: actor.authEmail,
        note: fields.note ?? null,
        createdAt,
      };
    },
    [getActor],
  );

  const takeSupplies = useCallback(
    async (itemId: string, takenQty: number): Promise<TakeResult> => {
      const cleanQty = Math.floor(takenQty);
      if (!Number.isFinite(cleanQty) || cleanQty <= 0) {
        throw new Error('Enter a quantity greater than 0.');
      }
      const now = new Date().toISOString();
      const actor = getActor();

      if (isFirebaseConfigured && db) {
        let result!: TakeResult;
        await runTransaction(db, async (trx) => {
          const itemRef = doc(db!, 'items', itemId);
          const snap = await trx.get(itemRef);
          if (!snap.exists()) throw new Error('Item not found.');
          const current = snap.data() as InventoryItem;
          const prevVisual = getStatusLabel(getItemVisualStatus(current));
          const { newAmount, effectiveDelta, wasClamped, wasUncounted } = computeSubtraction(
            current.amountOnHand,
            cleanQty,
          );

          const updated: InventoryItem = {
            ...current,
            amountOnHand: newAmount,
            lastTakenAt: now,
            lastTakenBy: actor.staffName,
            updatedAt: now,
            updatedBy: actor.staffName,
          };
          const nextVisual = getStatusLabel(getItemVisualStatus(updated));
          const tx = buildTransaction(
            'taken',
            updated,
            {
              quantityDelta: -cleanQty,
              previousAmount: current.amountOnHand,
              newAmount,
              previousStatus: prevVisual,
              newStatus: nextVisual,
              note: wasUncounted
                ? `Taken ${cleanQty} (stock was uncounted; set to 0)`
                : wasClamped
                  ? `Taken ${cleanQty} (clamped at 0; actual stock reduced by ${Math.abs(effectiveDelta)})`
                  : null,
            },
            now,
          );

          trx.set(itemRef, updated);
          trx.set(doc(db!, 'transactions', tx.id), tx);
          result = { item: updated, transaction: tx, wasClamped, wasUncounted };
        });
        return result;
      }

      // Local Mode
      let result!: TakeResult;
      commitLocalMutation((prev) => {
        const idx = prev.items.findIndex((i) => i.id === itemId);
        if (idx === -1) throw new Error('Item not found.');
        const current = prev.items[idx];
        const prevVisual = getStatusLabel(getItemVisualStatus(current));
        const { newAmount, effectiveDelta, wasClamped, wasUncounted } = computeSubtraction(
          current.amountOnHand,
          cleanQty,
        );

        const updated: InventoryItem = {
          ...current,
          amountOnHand: newAmount,
          lastTakenAt: now,
          lastTakenBy: actor.staffName,
          updatedAt: now,
          updatedBy: actor.staffName,
        };
        const nextVisual = getStatusLabel(getItemVisualStatus(updated));
        const tx = buildTransaction(
          'taken',
          updated,
          {
            quantityDelta: -cleanQty,
            previousAmount: current.amountOnHand,
            newAmount,
            previousStatus: prevVisual,
            newStatus: nextVisual,
            note: wasUncounted
              ? `Taken ${cleanQty} (stock was uncounted; set to 0)`
              : wasClamped
                ? `Taken ${cleanQty} (clamped at 0; actual stock reduced by ${Math.abs(effectiveDelta)})`
                : null,
          },
          now,
        );

        const nextItems = [...prev.items];
        nextItems[idx] = updated;
        result = { item: updated, transaction: tx, wasClamped, wasUncounted };
        return {
          ...prev,
          items: nextItems,
          transactions: [tx, ...prev.transactions],
        };
      });
      return result;
    },
    [buildTransaction, commitLocalMutation, getActor],
  );

  const undoTake = useCallback(
    async (originalTx: InventoryTransaction) => {
      const now = new Date().toISOString();
      const actor = getActor();

      const apply = (current: InventoryItem) => {
        const restoredAmount = originalTx.previousAmount;
        const updated: InventoryItem = {
          ...current,
          amountOnHand: restoredAmount,
          updatedAt: now,
          updatedBy: actor.staffName,
        };
        const undoTx = buildTransaction(
          'stock_edit',
          updated,
          {
            quantityDelta:
              restoredAmount !== null && current.amountOnHand !== null
                ? restoredAmount - current.amountOnHand
                : null,
            previousAmount: current.amountOnHand,
            newAmount: restoredAmount,
            note: `Undo taken entry (${Math.abs(originalTx.quantityDelta ?? 0)} units)`,
          },
          now,
        );
        return { updated, undoTx };
      };

      if (isFirebaseConfigured && db) {
        await runTransaction(db, async (trx) => {
          const itemRef = doc(db!, 'items', originalTx.itemId);
          const snap = await trx.get(itemRef);
          if (!snap.exists()) return;
          const { updated, undoTx } = apply(snap.data() as InventoryItem);
          trx.set(itemRef, updated);
          trx.set(doc(db!, 'transactions', undoTx.id), undoTx);
        });
        return;
      }

      commitLocalMutation((prev) => {
        const idx = prev.items.findIndex((i) => i.id === originalTx.itemId);
        if (idx === -1) return prev;
        const { updated, undoTx } = apply(prev.items[idx]);
        const nextItems = [...prev.items];
        nextItems[idx] = updated;
        return {
          ...prev,
          items: nextItems,
          transactions: [undoTx, ...prev.transactions],
        };
      });
    },
    [buildTransaction, commitLocalMutation, getActor],
  );

  const mutateSingleItem = useCallback(
    async (
      itemId: string,
      mutator: (
        current: InventoryItem,
        now: string,
        actor: ReturnType<typeof getActor>,
      ) => { updated: InventoryItem; tx: InventoryTransaction },
    ) => {
      const now = new Date().toISOString();
      const actor = getActor();

      if (isFirebaseConfigured && db) {
        await runTransaction(db, async (trx) => {
          const itemRef = doc(db!, 'items', itemId);
          const snap = await trx.get(itemRef);
          if (!snap.exists()) throw new Error('Item not found.');
          const { updated, tx } = mutator(snap.data() as InventoryItem, now, actor);
          trx.set(itemRef, updated);
          trx.set(doc(db!, 'transactions', tx.id), tx);
        });
        return;
      }

      commitLocalMutation((prev) => {
        const idx = prev.items.findIndex((i) => i.id === itemId);
        if (idx === -1) throw new Error('Item not found.');
        const { updated, tx } = mutator(prev.items[idx], now, actor);
        const nextItems = [...prev.items];
        nextItems[idx] = updated;
        return {
          ...prev,
          items: nextItems,
          transactions: [tx, ...prev.transactions],
        };
      });
    },
    [commitLocalMutation, getActor],
  );

  const toggleFlagOrder = useCallback(
    async (itemId: string, nextFlag: boolean) => {
      await mutateSingleItem(itemId, (current, now, actor) => {
        const prevVisual = getStatusLabel(getItemVisualStatus(current));
        const nextOrderStatus = nextFlag ? 'order' : 'none';
        const updated: InventoryItem = {
          ...current,
          orderStatus: nextOrderStatus,
          isUrgent: nextFlag ? current.isUrgent : false,
          flaggedBy: nextFlag ? actor.staffName : null,
          flaggedAt: nextFlag ? now : null,
          updatedAt: now,
          updatedBy: actor.staffName,
        };
        const nextVisual = getStatusLabel(getItemVisualStatus(updated));
        const tx = buildTransaction(
          nextFlag ? 'flag_order' : 'clear_status',
          updated,
          {
            previousStatus: prevVisual,
            newStatus: nextVisual,
            note: nextFlag ? 'Flagged to Order' : 'Cleared order flag',
          },
          now,
        );
        return { updated, tx };
      });
    },
    [buildTransaction, mutateSingleItem],
  );

  const toggleUrgent = useCallback(
    async (itemId: string, nextUrgent: boolean) => {
      await mutateSingleItem(itemId, (current, now, actor) => {
        const prevVisual = getStatusLabel(getItemVisualStatus(current));
        const updated: InventoryItem = {
          ...current,
          isUrgent: nextUrgent,
          // Marking urgent ensures item is also flagged if it wasn't already ordered
          orderStatus:
            nextUrgent && current.orderStatus === 'none' ? 'order' : current.orderStatus,
          flaggedBy: nextUrgent ? actor.staffName : current.flaggedBy,
          flaggedAt: nextUrgent ? now : current.flaggedAt,
          updatedAt: now,
          updatedBy: actor.staffName,
        };
        const nextVisual = getStatusLabel(getItemVisualStatus(updated));
        const tx = buildTransaction(
          'flag_urgent',
          updated,
          {
            previousStatus: prevVisual,
            newStatus: nextVisual,
            note: nextUrgent ? 'Marked Urgent / Need Immediately' : 'Removed Urgent flag',
          },
          now,
        );
        return { updated, tx };
      });
    },
    [buildTransaction, mutateSingleItem],
  );

  const markOrdered = useCallback(
    async (itemId: string) => {
      await mutateSingleItem(itemId, (current, now, actor) => {
        const prevVisual = getStatusLabel(getItemVisualStatus(current));
        const updated: InventoryItem = {
          ...current,
          orderStatus: 'ordered',
          orderedBy: actor.staffName,
          orderedAt: now,
          updatedAt: now,
          updatedBy: actor.staffName,
        };
        const nextVisual = getStatusLabel(getItemVisualStatus(updated));
        const tx = buildTransaction(
          'mark_ordered',
          updated,
          {
            previousStatus: prevVisual,
            newStatus: nextVisual,
            note: 'Marked Ordered — moved to On Order / Awaiting Delivery',
          },
          now,
        );
        return { updated, tx };
      });
    },
    [buildTransaction, mutateSingleItem],
  );

  const clearOrderStatus = useCallback(
    async (itemId: string) => {
      await mutateSingleItem(itemId, (current, now, actor) => {
        const prevVisual = getStatusLabel(getItemVisualStatus(current));
        const updated: InventoryItem = {
          ...current,
          orderStatus: 'none',
          isUrgent: false,
          orderedBy: null,
          orderedAt: null,
          flaggedBy: null,
          flaggedAt: null,
          updatedAt: now,
          updatedBy: actor.staffName,
        };
        const nextVisual = getStatusLabel(getItemVisualStatus(updated));
        const tx = buildTransaction(
          'clear_status',
          updated,
          {
            previousStatus: prevVisual,
            newStatus: nextVisual,
            note: 'Returned to active status',
          },
          now,
        );
        return { updated, tx };
      });
    },
    [buildTransaction, mutateSingleItem],
  );

  const receiveShipment = useCallback(
    async (itemId: string, arrivedQty: number, note?: string) => {
      const cleanQty = Math.floor(arrivedQty);
      if (!Number.isFinite(cleanQty) || cleanQty <= 0) {
        throw new Error('Enter the number of units that arrived (greater than 0).');
      }
      await mutateSingleItem(itemId, (current, now, actor) => {
        const prevVisual = getStatusLabel(getItemVisualStatus(current));
        const base = current.amountOnHand ?? 0;
        const newAmount = base + cleanQty;
        const updated: InventoryItem = {
          ...current,
          amountOnHand: newAmount,
          orderStatus: 'none',
          isUrgent: false,
          orderedBy: null,
          orderedAt: null,
          flaggedBy: null,
          flaggedAt: null,
          updatedAt: now,
          updatedBy: actor.staffName,
        };
        const nextVisual = getStatusLabel(getItemVisualStatus(updated));
        const tx = buildTransaction(
          'received',
          updated,
          {
            quantityDelta: cleanQty,
            previousAmount: current.amountOnHand,
            newAmount,
            previousStatus: prevVisual,
            newStatus: nextVisual,
            note: note?.trim() || `Received shipment (+${cleanQty} units)`,
          },
          now,
        );
        return { updated, tx };
      });
    },
    [buildTransaction, mutateSingleItem],
  );

  const updateItemDetails = useCallback(
    async (
      itemId: string,
      updates: {
        name?: string;
        amountOnHand?: number | null;
        minimumNeeded?: number | null;
        packageNotes?: string;
        vendor?: PreferredVendor;
        vendorSku?: string;
        vendorUrl?: string;
      },
    ) => {
      await mutateSingleItem(itemId, (current, now, actor) => {
        const prevVisual = getStatusLabel(getItemVisualStatus(current));
        const nextName =
          updates.name !== undefined
            ? updates.name.trim().replace(/\s+/g, ' ') || current.name
            : current.name;
        const nextAoh =
          updates.amountOnHand !== undefined ? updates.amountOnHand : current.amountOnHand;
        const nextMin =
          updates.minimumNeeded !== undefined ? updates.minimumNeeded : current.minimumNeeded;
        const nextNotes =
          updates.packageNotes !== undefined ? updates.packageNotes.trim() : current.packageNotes;
        const nextVendor =
          updates.vendor !== undefined ? updates.vendor : (current.vendor ?? '');
        const nextVendorSku =
          updates.vendorSku !== undefined
            ? updates.vendorSku.trim()
            : (current.vendorSku ?? '');
        const nextVendorUrl =
          updates.vendorUrl !== undefined
            ? updates.vendorUrl.trim()
            : (current.vendorUrl ?? '');

        const updated: InventoryItem = {
          ...current,
          name: nextName,
          amountOnHand: nextAoh,
          minimumNeeded: nextMin,
          packageNotes: nextNotes,
          vendor: nextVendor,
          vendorSku: nextVendorSku,
          vendorUrl: nextVendorUrl,
          updatedAt: now,
          updatedBy: actor.staffName,
        };
        const nextVisual = getStatusLabel(getItemVisualStatus(updated));

        const notesList: string[] = [];
        if (nextMin !== current.minimumNeeded) {
          notesList.push(`Min ${current.minimumNeeded ?? 'blank'} → ${nextMin ?? 'blank'}`);
        }
        if (nextAoh !== current.amountOnHand) {
          notesList.push(`On hand ${current.amountOnHand ?? 'blank'} → ${nextAoh ?? 'blank'}`);
        }
        if (nextNotes !== current.packageNotes) {
          notesList.push('Updated package/ordering notes');
        }
        if (nextVendor !== (current.vendor ?? '')) {
          notesList.push(`Vendor → ${nextVendor || 'Unassigned'}`);
        }
        if (nextVendorSku !== (current.vendorSku ?? '')) {
          notesList.push(`SKU/Item # → ${nextVendorSku || 'cleared'}`);
        }
        if (nextVendorUrl !== (current.vendorUrl ?? '')) {
          notesList.push('Updated product link');
        }
        if (nextName !== current.name) {
          notesList.push(`Renamed from "${current.name}"`);
        }

        const type: TransactionType =
          nextMin !== current.minimumNeeded ? 'par_edit' : 'stock_edit';
        const delta =
          nextAoh !== current.amountOnHand && nextAoh !== null
            ? nextAoh - (current.amountOnHand ?? 0)
            : null;

        const tx = buildTransaction(
          type,
          updated,
          {
            quantityDelta: delta,
            previousAmount: current.amountOnHand,
            newAmount: nextAoh,
            previousMinimum: current.minimumNeeded,
            newMinimum: nextMin,
            previousStatus: prevVisual,
            newStatus: nextVisual,
            note: notesList.join(' · ') || 'Updated item details',
          },
          now,
        );
        return { updated, tx };
      });
    },
    [buildTransaction, mutateSingleItem],
  );

  const addNewItem = useCallback(
    async (input: {
      courseId: string;
      name: string;
      amountOnHand: number | null;
      minimumNeeded: number | null;
      packageNotes: string;
      vendor?: PreferredVendor;
      vendorSku?: string;
      vendorUrl?: string;
      barcodes?: string[];
    }): Promise<InventoryItem> => {
      const cleanName = input.name.trim().replace(/\s+/g, ' ');
      if (!cleanName) throw new Error('Item name is required.');
      const course = courses.find((c) => c.id === input.courseId);
      if (!course) throw new Error('Please choose a valid course/category.');

      const now = new Date().toISOString();
      const actor = getActor();
      const courseItems = items.filter((i) => i.courseId === course.id);
      const maxSort = courseItems.reduce((m, i) => Math.max(m, i.sortOrder), 0);
      const docId = `${course.id}__${slugify(cleanName) || 'item'}_${Date.now().toString(36)}`;
      const cleanBarcodes = Array.from(
        new Set((input.barcodes ?? []).map((b) => b.trim()).filter(Boolean)),
      );

      const newItem: InventoryItem = {
        id: docId,
        courseId: course.id,
        courseName: course.name,
        name: cleanName,
        amountOnHand: input.amountOnHand,
        minimumNeeded: input.minimumNeeded,
        packageNotes: input.packageNotes.trim(),
        vendor: input.vendor ?? '',
        vendorSku: input.vendorSku?.trim() ?? '',
        vendorUrl: input.vendorUrl?.trim() ?? '',
        barcodes: cleanBarcodes,
        instructorNotes: [],
        orderStatus: 'none',
        isUrgent: false,
        flaggedBy: null,
        flaggedAt: null,
        orderedBy: null,
        orderedAt: null,
        lastTakenAt: null,
        lastTakenBy: null,
        sortOrder: maxSort + 1,
        archived: false,
        updatedAt: now,
        updatedBy: actor.staffName,
      };

      const tx = buildTransaction(
        'item_added',
        newItem,
        {
          quantityDelta: newItem.amountOnHand,
          previousAmount: null,
          newAmount: newItem.amountOnHand,
          previousMinimum: null,
          newMinimum: newItem.minimumNeeded,
          newStatus: getStatusLabel(getItemVisualStatus(newItem)),
          note: `Added new item to ${course.name}`,
        },
        now,
      );

      if (isFirebaseConfigured && db) {
        const batch = writeBatch(db);
        batch.set(doc(db, 'items', newItem.id), newItem);
        batch.set(doc(db, 'transactions', tx.id), tx);
        await batch.commit();
        return newItem;
      }

      commitLocalMutation((prev) => ({
        ...prev,
        items: [...prev.items, newItem],
        transactions: [tx, ...prev.transactions],
      }));
      return newItem;
    },
    [buildTransaction, commitLocalMutation, courses, getActor, items],
  );

  const archiveItem = useCallback(
    async (itemId: string) => {
      await mutateSingleItem(itemId, (current, now, actor) => {
        const updated: InventoryItem = {
          ...current,
          archived: true,
          updatedAt: now,
          updatedBy: actor.staffName,
        };
        const tx = buildTransaction(
          'item_archived',
          updated,
          {
            note: 'Archived item from active lab list',
          },
          now,
        );
        return { updated, tx };
      });
    },
    [buildTransaction, mutateSingleItem],
  );

  const linkBarcode = useCallback(
    async (itemId: string, rawBarcode: string) => {
      const cleanCode = rawBarcode.trim();
      if (!cleanCode) throw new Error('Barcode cannot be empty.');
      await mutateSingleItem(itemId, (current, now, actor) => {
        const existing = current.barcodes ?? [];
        const nextBarcodes = existing.includes(cleanCode)
          ? existing
          : [...existing, cleanCode];
        const updated: InventoryItem = {
          ...current,
          barcodes: nextBarcodes,
          updatedAt: now,
          updatedBy: actor.staffName,
        };
        const tx = buildTransaction(
          'barcode_linked',
          updated,
          {
            note: `Linked barcode ${cleanCode}`,
          },
          now,
        );
        return { updated, tx };
      });
    },
    [buildTransaction, mutateSingleItem],
  );

  const removeBarcode = useCallback(
    async (itemId: string, barcode: string) => {
      await mutateSingleItem(itemId, (current, now, actor) => {
        const nextBarcodes = (current.barcodes ?? []).filter((b) => b !== barcode);
        const updated: InventoryItem = {
          ...current,
          barcodes: nextBarcodes,
          updatedAt: now,
          updatedBy: actor.staffName,
        };
        const tx = buildTransaction(
          'barcode_removed',
          updated,
          {
            note: `Removed barcode ${barcode}`,
          },
          now,
        );
        return { updated, tx };
      });
    },
    [buildTransaction, mutateSingleItem],
  );

  const addInstructorNote = useCallback(
    async (itemId: string, text: string) => {
      const cleanText = text.trim();
      if (!cleanText) throw new Error('Please enter a note before saving.');
      await mutateSingleItem(itemId, (current, now, actor) => {
        const nextNote = {
          id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          text: cleanText,
          authorName: actor.staffName,
          authorGroup: actor.staffGroup,
          createdAt: now,
        };
        const updated: InventoryItem = {
          ...current,
          instructorNotes: [nextNote, ...(current.instructorNotes ?? [])],
          updatedAt: now,
          updatedBy: actor.staffName,
        };
        const tx = buildTransaction(
          'note_added',
          updated,
          {
            note: `Brand/type note: "${cleanText}"`,
          },
          now,
        );
        return { updated, tx };
      });
    },
    [buildTransaction, mutateSingleItem],
  );

  const deleteInstructorNote = useCallback(
    async (itemId: string, noteId: string) => {
      await mutateSingleItem(itemId, (current, now, actor) => {
        const removed = (current.instructorNotes ?? []).find((n) => n.id === noteId);
        const updated: InventoryItem = {
          ...current,
          instructorNotes: (current.instructorNotes ?? []).filter((n) => n.id !== noteId),
          updatedAt: now,
          updatedBy: actor.staffName,
        };
        const tx = buildTransaction(
          'note_deleted',
          updated,
          {
            note: removed ? `Removed note: "${removed.text}"` : 'Removed instructor note',
          },
          now,
        );
        return { updated, tx };
      });
    },
    [buildTransaction, mutateSingleItem],
  );

  const addSpecialRequest = useCallback(
    async (input: {
      itemName: string;
      quantityNeeded: string;
      reason: string;
      brandOrLinkNotes: string;
      preferredVendor?: PreferredVendor;
      isUrgent: boolean;
    }): Promise<SpecialOrderRequest> => {
      const cleanName = input.itemName.trim().replace(/\s+/g, ' ');
      if (!cleanName) throw new Error('Please enter what you need ordered.');
      const cleanReason = input.reason.trim();
      if (!cleanReason) throw new Error('Please enter the reason this item is needed.');
      const now = new Date().toISOString();
      const actor = getActor();
      const req: SpecialOrderRequest = {
        id: `sreq_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        itemName: cleanName,
        quantityNeeded: input.quantityNeeded.trim(),
        reason: cleanReason,
        brandOrLinkNotes: input.brandOrLinkNotes.trim(),
        preferredVendor: input.preferredVendor ?? '',
        isUrgent: input.isUrgent,
        status: 'requested',
        requestedBy: actor.staffName,
        requestedByGroup: actor.staffGroup,
        requestedAt: now,
        orderedBy: null,
        orderedAt: null,
        receivedBy: null,
        receivedAt: null,
        updatedAt: now,
      };
      const tx: InventoryTransaction = {
        id: makeTxId(),
        type: 'special_requested',
        itemId: req.id,
        itemName: req.itemName,
        courseId: 'special-requests',
        courseName: 'Other / Special Request',
        quantityDelta: null,
        previousAmount: null,
        newAmount: null,
        previousMinimum: null,
        newMinimum: null,
        previousStatus: null,
        newStatus: req.isUrgent ? 'Urgent' : 'Needs Order',
        staffName: actor.staffName,
        staffGroup: actor.staffGroup,
        authEmail: actor.authEmail,
        note: [
          req.quantityNeeded ? `Qty: ${req.quantityNeeded}` : '',
          `Reason: ${cleanReason}`,
          req.brandOrLinkNotes,
        ]
          .filter(Boolean)
          .join(' · '),
        createdAt: now,
      };

      if (isFirebaseConfigured && db) {
        const batch = writeBatch(db);
        batch.set(doc(db, 'specialRequests', req.id), req);
        batch.set(doc(db, 'transactions', tx.id), tx);
        await batch.commit();
        return req;
      }

      commitLocalMutation((prev) => ({
        ...prev,
        specialRequests: [req, ...prev.specialRequests],
        transactions: [tx, ...prev.transactions],
      }));
      return req;
    },
    [commitLocalMutation, getActor],
  );

  const mutateSpecialRequest = useCallback(
    async (
      requestId: string,
      mutator: (
        current: SpecialOrderRequest,
        now: string,
        actor: ReturnType<typeof getActor>,
      ) => { updated: SpecialOrderRequest; tx: InventoryTransaction },
    ) => {
      const now = new Date().toISOString();
      const actor = getActor();

      if (isFirebaseConfigured && db) {
        await runTransaction(db, async (trx) => {
          const ref = doc(db!, 'specialRequests', requestId);
          const snap = await trx.get(ref);
          if (!snap.exists()) throw new Error('Request not found.');
          const { updated, tx } = mutator(snap.data() as SpecialOrderRequest, now, actor);
          trx.set(ref, updated);
          trx.set(doc(db!, 'transactions', tx.id), tx);
        });
        return;
      }

      commitLocalMutation((prev) => {
        const idx = prev.specialRequests.findIndex((r) => r.id === requestId);
        if (idx === -1) throw new Error('Request not found.');
        const { updated, tx } = mutator(prev.specialRequests[idx], now, actor);
        const nextList = [...prev.specialRequests];
        nextList[idx] = updated;
        return {
          ...prev,
          specialRequests: nextList,
          transactions: [tx, ...prev.transactions],
        };
      });
    },
    [commitLocalMutation, getActor],
  );

  const buildSpecialTx = (
    type: TransactionType,
    req: SpecialOrderRequest,
    actor: ReturnType<typeof getActor>,
    now: string,
    note: string,
    newStatus: string,
  ): InventoryTransaction => ({
    id: makeTxId(),
    type,
    itemId: req.id,
    itemName: req.itemName,
    courseId: 'special-requests',
    courseName: 'Other / Special Request',
    quantityDelta: null,
    previousAmount: null,
    newAmount: null,
    previousMinimum: null,
    newMinimum: null,
    previousStatus: null,
    newStatus,
    staffName: actor.staffName,
    staffGroup: actor.staffGroup,
    authEmail: actor.authEmail,
    note,
    createdAt: now,
  });

  const toggleSpecialRequestUrgent = useCallback(
    async (requestId: string, nextUrgent: boolean) => {
      await mutateSpecialRequest(requestId, (current, now, actor) => {
        const updated: SpecialOrderRequest = {
          ...current,
          isUrgent: nextUrgent,
          updatedAt: now,
        };
        const tx = buildSpecialTx(
          'flag_urgent',
          updated,
          actor,
          now,
          nextUrgent ? 'Marked special request Urgent' : 'Removed Urgent flag',
          nextUrgent ? 'Urgent' : 'Needs Order',
        );
        return { updated, tx };
      });
    },
    [mutateSpecialRequest],
  );

  const markSpecialRequestOrdered = useCallback(
    async (requestId: string) => {
      await mutateSpecialRequest(requestId, (current, now, actor) => {
        const updated: SpecialOrderRequest = {
          ...current,
          status: 'ordered',
          orderedBy: actor.staffName,
          orderedAt: now,
          updatedAt: now,
        };
        const tx = buildSpecialTx(
          'special_ordered',
          updated,
          actor,
          now,
          'Marked special request Ordered',
          'Ordered',
        );
        return { updated, tx };
      });
    },
    [mutateSpecialRequest],
  );

  const markSpecialRequestReceived = useCallback(
    async (requestId: string) => {
      await mutateSpecialRequest(requestId, (current, now, actor) => {
        const updated: SpecialOrderRequest = {
          ...current,
          status: 'received',
          isUrgent: false,
          receivedBy: actor.staffName,
          receivedAt: now,
          updatedAt: now,
        };
        const tx = buildSpecialTx(
          'special_received',
          updated,
          actor,
          now,
          'Marked special request Received / Completed',
          'Received',
        );
        return { updated, tx };
      });
    },
    [mutateSpecialRequest],
  );

  const reopenSpecialRequest = useCallback(
    async (requestId: string) => {
      await mutateSpecialRequest(requestId, (current, now, actor) => {
        const updated: SpecialOrderRequest = {
          ...current,
          status: 'requested',
          orderedBy: null,
          orderedAt: null,
          receivedBy: null,
          receivedAt: null,
          updatedAt: now,
        };
        const tx = buildSpecialTx(
          'clear_status',
          updated,
          actor,
          now,
          'Returned special request to To Order',
          'Needs Order',
        );
        return { updated, tx };
      });
    },
    [mutateSpecialRequest],
  );

  const deleteSpecialRequest = useCallback(
    async (requestId: string) => {
      const now = new Date().toISOString();
      const actor = getActor();
      const target = specialRequests.find((r) => r.id === requestId);
      const tx = target
        ? buildSpecialTx(
            'special_deleted',
            target,
            actor,
            now,
            'Removed special order request',
            'Removed',
          )
        : null;

      if (isFirebaseConfigured && db) {
        await deleteDoc(doc(db, 'specialRequests', requestId));
        if (tx) await setDoc(doc(db, 'transactions', tx.id), tx);
        return;
      }

      commitLocalMutation((prev) => ({
        ...prev,
        specialRequests: prev.specialRequests.filter((r) => r.id !== requestId),
        transactions: tx ? [tx, ...prev.transactions] : prev.transactions,
      }));
    },
    [commitLocalMutation, getActor, specialRequests],
  );

  const updateSettings = useCallback(
    async (nextSettings: CampusSettings) => {
      if (isFirebaseConfigured && db) {
        await setDoc(doc(db, 'settings', 'campus'), nextSettings);
        return;
      }
      commitLocalMutation((prev) => ({
        ...prev,
        settings: nextSettings,
      }));
    },
    [commitLocalMutation],
  );

  const importParsedData = useCallback(
    async (newCourses: CourseDoc[], newItems: InventoryItem[]) => {
      if (isFirebaseConfigured && db) {
        const cBatch = writeBatch(db);
        for (const c of newCourses) {
          cBatch.set(doc(db, 'courses', c.id), c, { merge: true });
        }
        await cBatch.commit();

        for (let i = 0; i < newItems.length; i += 400) {
          const chunk = newItems.slice(i, i + 400);
          const batch = writeBatch(db);
          for (const item of chunk) {
            batch.set(doc(db, 'items', item.id), item, { merge: true });
          }
          await batch.commit();
        }
        return;
      }

      commitLocalMutation((prev) => ({
        ...prev,
        courses: newCourses,
        items: newItems,
      }));
    },
    [commitLocalMutation],
  );

  const seedFirestoreFromSnapshot = useCallback(async () => {
    if (!isFirebaseConfigured || !db) return;
    await importParsedData(seedSnapshot.courses, seedSnapshot.items);
    await setDoc(doc(db, 'settings', 'campus'), seedSnapshot.defaultSettings, { merge: true });
  }, [importParsedData]);

  const resetLocalDemoData = useCallback(() => {
    if (isFirebaseConfigured) return;
    const fresh = createInitialLocalState();
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(fresh));
    setCourses(fresh.courses);
    setItems(fresh.items);
    setSpecialRequests(fresh.specialRequests);
    setTransactions(fresh.transactions);
    setSettings(fresh.settings);
    channelRef.current?.postMessage(fresh);
  }, []);

  const value = useMemo<InventoryContextValue>(
    () => ({
      courses,
      items,
      specialRequests,
      transactions,
      settings,
      loading,
      syncError,
      isCoordinator,
      needsFirestoreSeed,
      takeSupplies,
      undoTake,
      toggleFlagOrder,
      toggleUrgent,
      markOrdered,
      clearOrderStatus,
      receiveShipment,
      updateItemDetails,
      addNewItem,
      archiveItem,
      linkBarcode,
      removeBarcode,
      addInstructorNote,
      deleteInstructorNote,
      addSpecialRequest,
      toggleSpecialRequestUrgent,
      markSpecialRequestOrdered,
      markSpecialRequestReceived,
      reopenSpecialRequest,
      deleteSpecialRequest,
      updateSettings,
      seedFirestoreFromSnapshot,
      resetLocalDemoData,
      importParsedData,
    }),
    [
      courses,
      items,
      specialRequests,
      transactions,
      settings,
      loading,
      syncError,
      isCoordinator,
      needsFirestoreSeed,
      takeSupplies,
      undoTake,
      toggleFlagOrder,
      toggleUrgent,
      markOrdered,
      clearOrderStatus,
      receiveShipment,
      updateItemDetails,
      addNewItem,
      archiveItem,
      linkBarcode,
      removeBarcode,
      addInstructorNote,
      deleteInstructorNote,
      addSpecialRequest,
      toggleSpecialRequestUrgent,
      markSpecialRequestOrdered,
      markSpecialRequestReceived,
      reopenSpecialRequest,
      deleteSpecialRequest,
      updateSettings,
      seedFirestoreFromSnapshot,
      resetLocalDemoData,
      importParsedData,
    ],
  );

  return <InventoryContext.Provider value={value}>{children}</InventoryContext.Provider>;
}

export function useInventory(): InventoryContextValue {
  const ctx = useContext(InventoryContext);
  if (!ctx) throw new Error('useInventory must be used inside InventoryProvider');
  return ctx;
}
