import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  ChevronRight,
  Flag,
  FolderOpen,
  Layers,
  MessageSquare,
  Minus,
  Package,
  Plus,
  PlusCircle,
  ScanBarcode,
  Search,
  Send,
  ShoppingBag,
  X,
} from 'lucide-react';
import { useInventory } from '../context/InventoryContext';
import {
  getItemVisualStatus,
  getStatusLabel,
  getStatusStyles,
  isItemOnOrder,
  isItemToOrder,
} from '../lib/status';
import type {
  InventoryItem,
  InventoryTransaction,
  VisualStatus,
} from '../types/inventory';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { ItemNotesModal } from './ItemNotesModal';
import { SpecialRequestsSection } from './SpecialRequestsSection';

interface TakeSuppliesViewProps {
  resetHomeSignal: number;
  onToast: (message: string, undoTx?: InventoryTransaction) => void;
  onGoToParEdit: (courseId?: string) => void;
}

type StatusFilter = 'all' | VisualStatus;
type SelectedScope = 'hub' | 'all' | string;

export function TakeSuppliesView({
  resetHomeSignal,
  onToast,
  onGoToParEdit,
}: TakeSuppliesViewProps) {
  const {
    courses,
    items,
    specialRequests,
    takeSupplies,
    toggleFlagOrder,
    toggleUrgent,
    linkBarcode,
    removeBarcode,
    addInstructorNote,
    deleteInstructorNote,
    isCoordinator,
  } = useInventory();

  const [scope, setScope] = useState<SelectedScope>('hub');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [takenInputs, setTakenInputs] = useState<Record<string, string>>({});
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [showBackToTop, setShowBackToTop] = useState(false);

  // Barcode scanner & Instructor Notes modal state
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerMode, setScannerMode] = useState<'lookup' | 'capture'>('lookup');
  const [scannerTargetItem, setScannerTargetItem] = useState<InventoryItem | null>(null);
  const [scannedBarcodeBanner, setScannedBarcodeBanner] = useState<string | null>(null);
  const [notesModalItemId, setNotesModalItemId] = useState<string | null>(null);

  useEffect(() => {
    if (resetHomeSignal > 0) {
      setScope('hub');
      setSearchQuery('');
      setStatusFilter('all');
      setScannedBarcodeBanner(null);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [resetHomeSignal]);

  useEffect(() => {
    const onScroll = () => setShowBackToTop(window.scrollY > 420);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const activeItems = useMemo(() => items.filter((i) => !i.archived), [items]);

  const courseStats = useMemo(() => {
    const map: Record<
      string,
      { total: number; urgent: number; needsOrder: number; ordered: number }
    > = {};
    for (const c of courses) {
      map[c.id] = { total: 0, urgent: 0, needsOrder: 0, ordered: 0 };
    }
    for (const item of activeItems) {
      const bucket = map[item.courseId] ?? {
        total: 0,
        urgent: 0,
        needsOrder: 0,
        ordered: 0,
      };
      bucket.total++;
      const st = getItemVisualStatus(item);
      if (st === 'urgent') bucket.urgent++;
      else if (st === 'needs_order') bucket.needsOrder++;
      else if (st === 'ordered') bucket.ordered++;
      map[item.courseId] = bucket;
    }
    return map;
  }, [activeItems, courses]);

  const globalCounts = useMemo(() => {
    let urgent = 0;
    let needsOrder = 0;
    let ordered = 0;
    for (const item of activeItems) {
      const st = getItemVisualStatus(item);
      if (st === 'urgent') urgent++;
      else if (st === 'needs_order') needsOrder++;
      else if (st === 'ordered') ordered++;
    }
    return {
      total: activeItems.length,
      urgent,
      needsOrder,
      ordered,
      toOrder: activeItems.filter(isItemToOrder).length,
      onOrder: activeItems.filter(isItemOnOrder).length,
    };
  }, [activeItems]);

  const specialCounts = useMemo(() => {
    let urgent = 0;
    let requested = 0;
    let ordered = 0;
    for (const r of specialRequests) {
      if (r.status === 'requested') {
        if (r.isUrgent) urgent++;
        else requested++;
      } else if (r.status === 'ordered') {
        ordered++;
      }
    }
    return { urgent, requested, ordered, active: urgent + requested + ordered };
  }, [specialRequests]);

  const isShowingSpecial = scope === 'special' && searchQuery.trim() === '';
  const isShowingHub =
    scope === 'hub' && searchQuery.trim() === '' && statusFilter === 'all';

  const filteredItems = useMemo(() => {
    if (isShowingHub || isShowingSpecial) return [];
    const q = searchQuery.trim().toLowerCase();
    return activeItems.filter((item) => {
      if (
        scope !== 'hub' &&
        scope !== 'all' &&
        scope !== 'special' &&
        item.courseId !== scope
      ) {
        return false;
      }
      if (statusFilter !== 'all' && getItemVisualStatus(item) !== statusFilter) {
        return false;
      }
      if (q) {
        const notesHay = (item.instructorNotes ?? []).map((n) => n.text).join(' ');
        const barcodeHay = (item.barcodes ?? []).join(' ');
        const hay =
          `${item.name} ${item.courseName} ${item.packageNotes} ${notesHay} ${barcodeHay}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeItems, isShowingHub, scope, searchQuery, statusFilter]);

  const activeNotesModalItem = useMemo(
    () => (notesModalItemId ? activeItems.find((i) => i.id === notesModalItemId) ?? null : null),
    [activeItems, notesModalItemId],
  );

  const selectedCourse =
    scope !== 'hub' && scope !== 'all'
      ? courses.find((c) => c.id === scope) ?? null
      : null;

  const setInputQty = (itemId: string, val: string) => {
    setTakenInputs((prev) => ({ ...prev, [itemId]: val }));
  };

  const stepQty = (itemId: string, delta: number) => {
    const current = Math.max(0, Math.floor(Number(takenInputs[itemId]) || 0));
    const next = Math.max(0, current + delta);
    setInputQty(itemId, next === 0 ? '' : String(next));
  };

  const handleSubmitTaken = async (item: InventoryItem) => {
    const raw = takenInputs[item.id];
    const qty = Math.floor(Number(raw));
    if (!Number.isFinite(qty) || qty <= 0) return;

    setBusyItemId(item.id);
    try {
      const res = await takeSupplies(item.id, qty);
      setInputQty(item.id, '');
      const suffix = res.wasUncounted
        ? ' (stock was blank, now 0)'
        : res.wasClamped
          ? ' (clamped at 0 — stock depleted)'
          : ` · ${res.item.amountOnHand} left`;
      onToast(`Logged −${qty} ${item.name}${suffix}`, res.transaction);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not log usage.');
    } finally {
      setBusyItemId(null);
    }
  };

  const handleToggleFlag = async (item: InventoryItem) => {
    setBusyItemId(item.id);
    try {
      const isCurrentlyFlagged = item.orderStatus === 'order';
      await toggleFlagOrder(item.id, !isCurrentlyFlagged);
      onToast(
        !isCurrentlyFlagged
          ? `Flagged "${item.name}" to Order`
          : `Cleared order flag on "${item.name}"`,
      );
    } finally {
      setBusyItemId(null);
    }
  };

  const handleToggleUrgent = async (item: InventoryItem) => {
    setBusyItemId(item.id);
    try {
      await toggleUrgent(item.id, !item.isUrgent);
      onToast(
        !item.isUrgent
          ? `Marked "${item.name}" URGENT / Need Immediately`
          : `Removed Urgent flag on "${item.name}"`,
      );
    } finally {
      setBusyItemId(null);
    }
  };

  const openCourse = (courseId: SelectedScope) => {
    setScope(courseId);
    setStatusFilter('all');
    setScannedBarcodeBanner(null);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const goBackToHub = () => {
    setScope('hub');
    setSearchQuery('');
    setStatusFilter('all');
    setScannedBarcodeBanner(null);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const openLookupScanner = () => {
    setScannerTargetItem(null);
    setScannerMode('lookup');
    setScannerOpen(true);
  };

  const openCaptureScannerForItem = (item: InventoryItem) => {
    setScannerTargetItem(item);
    setScannerMode('capture');
    setScannerOpen(true);
  };

  return (
    <div className="space-y-4">
      {/* Slim Sticky Search, Scan & Navigation Context Bar */}
      <div className="sticky top-[60px] z-20 -mx-3 sm:-mx-6 px-3 sm:px-6 py-2.5 bg-[#F6F6F7]/95 backdrop-blur border-b border-silver-2 space-y-2">
        <div className="flex items-center gap-2">
          {!isShowingHub && (
            <button
              type="button"
              onClick={goBackToHub}
              className="min-h-[44px] px-3 rounded-xl bg-white border border-silver-1 hover:border-mtech text-slate-800 text-xs sm:text-sm font-bold flex items-center gap-1.5 shrink-0 shadow-2xs cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 text-mtech" />
              <span>Courses</span>
            </button>
          )}

          {/* Global Instant Search */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setScannedBarcodeBanner(null);
              }}
              placeholder={
                selectedCourse
                  ? `Search inside ${selectedCourse.name}…`
                  : 'Search supplies, brand notes, or barcode…'
              }
              className="w-full min-h-[44px] pl-10 pr-9 rounded-xl bg-white border border-silver-1 text-sm font-medium text-slate-900 placeholder:text-slate-400 shadow-2xs focus:outline-none focus:ring-2 focus:ring-mtech focus:border-mtech"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setScannedBarcodeBanner(null);
                }}
                className="w-8 h-8 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 absolute right-1 top-1/2 -translate-y-1/2 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* 1-Tap Barcode Scanner Button */}
          <button
            type="button"
            onClick={openLookupScanner}
            className="min-h-[44px] px-3 sm:px-3.5 rounded-xl bg-mtech hover:bg-mtech-dark active:scale-[0.98] text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-2xs shrink-0 transition cursor-pointer"
            title="Scan supply barcode with camera or USB scanner"
          >
            <ScanBarcode className="w-4 h-4 shrink-0" />
            <span>Scan</span>
          </button>

          {/* 1-Tap Course Switcher Dropdown when viewing items */}
          {!isShowingHub && (
            <select
              value={scope === 'hub' ? 'all' : scope}
              onChange={(e) => setScope(e.target.value)}
              aria-label="Jump to another course"
              className="hidden sm:block h-[44px] shrink-0 px-3 pr-8 rounded-xl bg-white border border-silver-1 text-xs font-bold text-slate-800 shadow-2xs focus:outline-none focus:ring-2 focus:ring-mtech cursor-pointer"
            >
              <option value="all">All Categories ({globalCounts.total})</option>
              <option value="special">
                Other / Non-Lab Requests ({specialCounts.active})
              </option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({courseStats[c.id]?.total ?? 0})
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Scanned Barcode Active Banner */}
        {scannedBarcodeBanner && (
          <div className="rounded-xl bg-mtech-soft border border-mtech-border px-3 py-1.5 flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-mtech flex items-center gap-1.5">
              <ScanBarcode className="w-4 h-4 shrink-0" />
              <span>
                Scanned barcode <code className="font-mono font-bold">{scannedBarcodeBanner}</code>
              </span>
            </span>
            <button
              type="button"
              onClick={() => {
                setScannedBarcodeBanner(null);
                setSearchQuery('');
              }}
              className="text-mtech font-bold underline cursor-pointer"
            >
              Clear
            </button>
          </div>
        )}

        {/* Inside a Course or Search: compact Status Filter Strip */}
        {!isShowingHub && !isShowingSpecial && (
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'urgent', label: 'Urgent' },
                  { id: 'needs_order', label: 'Needs Order' },
                  { id: 'ordered', label: 'Ordered' },
                ] as const
              ).map((pill) => {
                const active = statusFilter === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setStatusFilter(pill.id)}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
                      active
                        ? pill.id === 'urgent'
                          ? 'bg-amber-500 text-white'
                          : pill.id === 'needs_order'
                            ? 'bg-red-600 text-white'
                            : pill.id === 'ordered'
                              ? 'bg-emerald-600 text-white'
                              : 'bg-mtech text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {pill.label}
                  </button>
                );
              })}

              <select
                value={scope === 'hub' ? 'all' : scope}
                onChange={(e) => setScope(e.target.value)}
                aria-label="Switch course"
                className="sm:hidden min-h-[34px] px-2.5 rounded-lg bg-white border border-silver-1 text-xs font-bold text-slate-800"
              >
                <option value="all">All Categories</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <span className="text-xs font-semibold text-slate-500">
              {selectedCourse ? `${selectedCourse.name} · ` : 'All Categories · '}
              <strong className="text-slate-800">{filteredItems.length}</strong>{' '}
              {filteredItems.length === 1 ? 'item' : 'items'}
            </span>
          </div>
        )}
      </div>

      {/* COURSE HUB LANDING VIEW */}
      {isShowingHub ? (
        <div className="space-y-5">
          {/* Quick Status Shortcuts */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <button
              type="button"
              onClick={() => openCourse('all')}
              className="rounded-2xl bg-white border border-silver-1/80 hover:border-mtech p-3.5 text-left flex items-center justify-between gap-2 shadow-2xs transition cursor-pointer"
            >
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Browse All
                </p>
                <p className="text-lg font-extrabold text-slate-900">
                  {globalCounts.total} items
                </p>
              </div>
              <Layers className="w-5 h-5 text-mtech shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => {
                setScope('all');
                setStatusFilter('needs_order');
              }}
              className="rounded-2xl bg-rose-50/80 border border-rose-200 hover:border-rose-400 p-3.5 text-left flex items-center justify-between gap-2 transition cursor-pointer"
            >
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
                  Needs Order
                </p>
                <p className="text-lg font-extrabold text-rose-900">
                  {globalCounts.needsOrder}
                </p>
              </div>
              <Flag className="w-5 h-5 text-rose-600 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => {
                setScope('all');
                setStatusFilter('urgent');
              }}
              className="rounded-2xl bg-amber-50/80 border border-amber-200 hover:border-amber-400 p-3.5 text-left flex items-center justify-between gap-2 transition cursor-pointer"
            >
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                  Urgent
                </p>
                <p className="text-lg font-extrabold text-amber-950">
                  {globalCounts.urgent}
                </p>
              </div>
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => {
                setScope('all');
                setStatusFilter('ordered');
              }}
              className="rounded-2xl bg-emerald-50/80 border border-emerald-200 hover:border-emerald-400 p-3.5 text-left flex items-center justify-between gap-2 transition cursor-pointer"
            >
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                  On Order
                </p>
                <p className="text-lg font-extrabold text-emerald-950">
                  {globalCounts.ordered}
                </p>
              </div>
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            </button>
          </div>

          {/* Lab-Wide Supplies */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                Lab-Wide Supplies
              </h2>
              <span className="text-xs text-slate-400">Tap a category or scan a box</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {courses
                .filter((c) => c.isGeneral)
                .map((course) => {
                  const st = courseStats[course.id] ?? {
                    total: 0,
                    urgent: 0,
                    needsOrder: 0,
                    ordered: 0,
                  };
                  return (
                    <button
                      key={course.id}
                      type="button"
                      onClick={() => openCourse(course.id)}
                      className="group min-h-[76px] rounded-2xl bg-white border border-silver-1/80 hover:border-mtech hover:shadow-sm p-4 text-left flex items-center justify-between gap-3 transition active:scale-[0.99] cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-11 h-11 rounded-xl bg-mtech-soft text-mtech border border-mtech-border/60 flex items-center justify-center shrink-0 group-hover:bg-mtech group-hover:text-white transition">
                          <FolderOpen className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-base font-extrabold text-slate-900 truncate">
                            {course.name}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                            <span className="text-xs font-medium text-slate-500">
                              {st.total} {st.total === 1 ? 'item' : 'items'}
                            </span>
                            {st.urgent > 0 && (
                              <span className="px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-900 text-[11px] font-bold">
                                {st.urgent} Urgent
                              </span>
                            )}
                            {st.needsOrder > 0 && (
                              <span className="px-1.5 py-0.5 rounded-md bg-rose-100 text-rose-800 text-[11px] font-bold">
                                {st.needsOrder} Order
                              </span>
                            )}
                            {st.ordered > 0 && (
                              <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                                {st.ordered} Ordered
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <ChevronRight className="w-5 h-5 text-silver-1 group-hover:text-mtech shrink-0 transition" />
                    </button>
                  );
                })}
            </div>
          </section>

          {/* TEMA Courses Grid */}
          <section className="space-y-2.5">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
              TEMA Courses (8)
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
              {courses
                .filter((c) => !c.isGeneral)
                .map((course) => {
                  const st = courseStats[course.id] ?? {
                    total: 0,
                    urgent: 0,
                    needsOrder: 0,
                    ordered: 0,
                  };
                  const hasAlert = st.urgent > 0 || st.needsOrder > 0;
                  return (
                    <button
                      key={course.id}
                      type="button"
                      onClick={() => openCourse(course.id)}
                      className={`group min-h-[92px] rounded-2xl border p-3.5 text-left flex flex-col justify-between gap-2 transition active:scale-[0.98] cursor-pointer ${
                        hasAlert
                          ? 'bg-rose-50/40 border-rose-200 hover:border-rose-400'
                          : 'bg-white border-silver-1/80 hover:border-mtech hover:shadow-sm'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <p className="text-sm sm:text-base font-extrabold text-slate-900 leading-tight">
                          {course.name}
                        </p>
                        <ChevronRight className="w-4 h-4 text-silver-1 group-hover:text-mtech shrink-0 mt-0.5 transition" />
                      </div>

                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-xs font-semibold text-slate-500">
                          {st.total === 0 ? 'Empty' : `${st.total} items`}
                        </span>
                        {st.urgent > 0 && (
                          <span className="px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-900 text-[10px] font-extrabold">
                            {st.urgent} Urgent
                          </span>
                        )}
                        {st.needsOrder > 0 && (
                          <span className="px-1.5 py-0.5 rounded-md bg-rose-100 text-rose-800 text-[10px] font-extrabold">
                            {st.needsOrder} Order
                          </span>
                        )}
                        {st.ordered > 0 && (
                          <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-extrabold">
                            {st.ordered} Ordered
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
            </div>
          </section>
          {/* Non-Lab / Other Order Requests Section */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                Not in Our Regular Lab Supplies?
              </h2>
              <span className="text-xs text-slate-400">Office, classroom, or special orders</span>
            </div>
            <button
              type="button"
              onClick={() => openCourse('special')}
              className="group w-full min-h-[80px] rounded-2xl bg-mtech-soft/85 hover:bg-mtech-soft border-2 border-mtech-border hover:border-mtech p-4 text-left flex items-center justify-between gap-3 shadow-2xs transition active:scale-[0.99] cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-xl bg-mtech text-white flex items-center justify-center shrink-0 shadow-xs">
                  <ShoppingBag className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <p className="text-base font-extrabold text-slate-950">
                    Other / Non-Lab Order Requests
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Request anything not on the general or TEMA supply lists (markers, office supplies, batteries, special tools…)
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                    {specialCounts.urgent > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 text-[11px] font-bold">
                        {specialCounts.urgent} Urgent
                      </span>
                    )}
                    {specialCounts.requested > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 text-[11px] font-bold">
                        {specialCounts.requested} To Order
                      </span>
                    )}
                    {specialCounts.ordered > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                        {specialCounts.ordered} Ordered
                      </span>
                    )}
                    {specialCounts.active === 0 && (
                      <span className="text-[11px] font-bold text-mtech">
                        + Tap to submit a request
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-mtech shrink-0 group-hover:translate-x-0.5 transition" />
            </button>
          </section>
        </div>
      ) : isShowingSpecial ? (
        <SpecialRequestsSection onToast={(msg) => onToast(msg)} />
      ) : filteredItems.length === 0 ? (
        /* Empty State */
        <div className="bg-white rounded-3xl border border-silver-2 p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
            <Package className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-slate-900">
            {selectedCourse && activeItems.every((i) => i.courseId !== selectedCourse.id)
              ? `${selectedCourse.name} has no items yet`
              : 'No supplies match your filter'}
          </h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            {selectedCourse && activeItems.every((i) => i.courseId !== selectedCourse.id)
              ? `This course tab was empty in the Excel sheet. Tap below to add supplies to ${selectedCourse.name}.`
              : 'Try clearing your search or switching back to Courses.'}
          </p>
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={goBackToHub}
              className="min-h-[44px] px-4 rounded-xl border border-silver-1 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Back to Courses
            </button>
            {isCoordinator && selectedCourse && (
              <button
                type="button"
                onClick={() => onGoToParEdit(selectedCourse.id)}
                className="min-h-[44px] px-4 rounded-xl bg-mtech hover:bg-mtech-dark text-white text-sm font-bold flex items-center gap-2 cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" />
                Populate {selectedCourse.name}
              </button>
            )}
          </div>
        </div>
      ) : (
        /* Compact High-Density Supply Rows */
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
          {filteredItems.map((item) => {
            const status = getItemVisualStatus(item);
            const styles = getStatusStyles(status);
            const inputVal = takenInputs[item.id] ?? '';
            const numericVal = Math.floor(Number(inputVal));
            const canSubmit = Number.isFinite(numericVal) && numericVal > 0;
            const isBusy = busyItemId === item.id;
            const notesCount = item.instructorNotes?.length ?? 0;
            const barcodeCount = item.barcodes?.length ?? 0;

            return (
              <article
                key={item.id}
                className={`relative rounded-2xl border ${styles.cardBorder} ${styles.cardBg} shadow-2xs overflow-hidden transition`}
              >
                <div className={`absolute inset-y-0 left-0 w-1.5 ${styles.leftBar}`} />

                <div className="pl-3.5 pr-3 py-2.5 space-y-2">
                  {/* Line 1: Item Name, Badges, Notes + Compact On Hand / Min */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-[15px] font-bold text-slate-900 leading-snug break-words">
                          {item.name}
                        </h3>
                        {!selectedCourse && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-700 text-[10px] font-bold">
                            {item.courseName}
                          </span>
                        )}
                        {status !== 'in_stock' && (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold inline-flex items-center gap-1 ${styles.badgeBg} ${styles.badgeText}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${styles.dot}`} />
                            {getStatusLabel(status)}
                          </span>
                        )}
                        {status === 'ordered' && item.isUrgent && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-bold">
                            Urgent
                          </span>
                        )}
                      </div>

                      {(item.packageNotes || barcodeCount > 0) && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {item.packageNotes && (
                            <p className="text-[11px] font-medium text-slate-800 bg-[#F2F2F3] border border-silver-1 rounded-md px-2 py-0.5 inline-block">
                              {item.packageNotes}
                            </p>
                          )}
                          {barcodeCount > 0 && (
                            <span className="text-[10px] font-mono font-semibold text-slate-600 bg-white border border-silver-2 rounded-md px-1.5 py-0.5 inline-flex items-center gap-1">
                              <ScanBarcode className="w-3 h-3 text-mtech" />
                              {barcodeCount}
                            </span>
                          )}
                        </div>
                      )}

                      {/* Latest Instructor Brand / Type Note Preview */}
                      {notesCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setNotesModalItemId(item.id)}
                          className="text-left text-[11px] font-medium text-amber-950 bg-amber-50/90 hover:bg-amber-100/80 border border-amber-200 rounded-lg px-2 py-1 flex items-center gap-1.5 max-w-full cursor-pointer"
                        >
                          <MessageSquare className="w-3 h-3 text-amber-700 shrink-0" />
                          <span className="truncate">
                            <strong>{item.instructorNotes![0].authorName}:</strong>{' '}
                            {item.instructorNotes![0].text}
                          </span>
                          {notesCount > 1 && (
                            <span className="text-[10px] font-bold text-amber-800 shrink-0">
                              +{notesCount - 1}
                            </span>
                          )}
                        </button>
                      )}
                    </div>

                    {/* Compact Stock Pill */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      <div className="bg-white/90 border border-slate-200 rounded-lg px-2 py-1 text-center min-w-[54px]">
                        <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400 leading-none">
                          On Hand
                        </p>
                        <p
                          className={`text-sm font-extrabold leading-tight mt-0.5 ${
                            item.amountOnHand === 0 || status === 'needs_order'
                              ? 'text-rose-700'
                              : status === 'urgent'
                                ? 'text-amber-800'
                                : 'text-slate-900'
                          }`}
                        >
                          {item.amountOnHand ?? '—'}
                        </p>
                      </div>
                      <div className="bg-white/70 border border-slate-200/80 rounded-lg px-2 py-1 text-center min-w-[44px]">
                        <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400 leading-none">
                          Min
                        </p>
                        <p className="text-sm font-bold text-slate-600 leading-tight mt-0.5">
                          {item.minimumNeeded ?? '—'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Line 2: Compact Single-Row Action Bar (Take + Submit + Order + Urgent + Notes) */}
                  <div className="flex items-center gap-1.5">
                    <div className="flex items-center flex-1 min-w-[120px] bg-white rounded-xl border border-silver-1 overflow-hidden focus-within:ring-2 focus-within:ring-mtech focus-within:border-mtech">
                      <button
                        type="button"
                        onClick={() => stepQty(item.id, -1)}
                        className="w-8 sm:w-9 h-10 flex items-center justify-center text-slate-600 hover:bg-slate-100 active:bg-slate-200 shrink-0 cursor-pointer"
                        aria-label={`Decrease taken quantity for ${item.name}`}
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="1"
                        step="1"
                        value={inputVal}
                        onChange={(e) => setInputQty(item.id, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && canSubmit) {
                            e.preventDefault();
                            void handleSubmitTaken(item);
                          }
                        }}
                        placeholder="Taken today"
                        aria-label={`Taken today for ${item.name}`}
                        className="w-full h-10 text-center text-sm font-bold text-slate-900 placeholder:text-slate-400 placeholder:font-medium placeholder:text-xs focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => stepQty(item.id, 1)}
                        className="w-8 sm:w-9 h-10 flex items-center justify-center text-slate-600 hover:bg-slate-100 active:bg-slate-200 shrink-0 cursor-pointer"
                        aria-label={`Increase taken quantity for ${item.name}`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={!canSubmit || isBusy}
                      onClick={() => void handleSubmitTaken(item)}
                      className="h-10 px-3 sm:px-3.5 rounded-xl bg-mtech hover:bg-mtech-dark active:scale-[0.98] text-white font-bold text-xs flex items-center gap-1 shadow-2xs transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Submit</span>
                    </button>

                    {item.orderStatus === 'ordered' ? (
                      <span
                        className="h-10 px-2.5 rounded-xl bg-emerald-100 text-emerald-800 text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                        title="Marked Ordered by Coordinator"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Ordered</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleFlag(item)}
                        title={
                          item.orderStatus === 'order'
                            ? 'Flagged to Order — tap to clear'
                            : 'Flag to Order'
                        }
                        aria-label={`Flag ${item.name} to order`}
                        className={`h-10 px-2.5 rounded-xl text-xs font-bold flex items-center gap-1 transition cursor-pointer shrink-0 ${
                          item.orderStatus === 'order'
                            ? 'bg-rose-600 text-white hover:bg-rose-700'
                            : 'bg-white border border-slate-300 text-slate-700 hover:border-rose-400 hover:text-rose-700'
                        }`}
                      >
                        <Flag className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">
                          {item.orderStatus === 'order' ? 'Flagged' : 'Order'}
                        </span>
                      </button>
                    )}

                    <label
                      title="Urgent / Need Immediately"
                      className={`h-10 px-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 select-none cursor-pointer transition border shrink-0 ${
                        item.isUrgent
                          ? 'bg-amber-500 border-amber-600 text-white'
                          : 'bg-white border-slate-300 text-slate-700 hover:border-amber-400'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={item.isUrgent}
                        disabled={isBusy}
                        onChange={() => void handleToggleUrgent(item)}
                        aria-label={`Mark ${item.name} Urgent / Need Immediately`}
                        className="sr-only"
                      />
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Urgent</span>
                    </label>

                    <button
                      type="button"
                      onClick={() => setNotesModalItemId(item.id)}
                      title="Instructor brand/type notes & barcodes"
                      aria-label={`Notes and barcodes for ${item.name}`}
                      className={`h-10 px-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 transition border cursor-pointer shrink-0 ${
                        notesCount > 0
                          ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                          : 'bg-white border-silver-1 text-slate-700 hover:border-mtech hover:text-mtech'
                      }`}
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      {notesCount > 0 && <span>{notesCount}</span>}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Floating Back-to-Top button */}
      {showBackToTop && !isShowingHub && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="fixed right-4 bottom-24 lg:bottom-6 z-20 w-11 h-11 rounded-full bg-slate-900/90 hover:bg-slate-900 text-white shadow-lg flex items-center justify-center cursor-pointer no-print"
          aria-label="Back to top"
          title="Back to top"
        >
          <ArrowUp className="w-5 h-5" />
        </button>
      )}

      {/* Instructor Notes & Barcodes Modal */}
      <ItemNotesModal
        item={activeNotesModalItem}
        onClose={() => setNotesModalItemId(null)}
        onAddNote={async (itemId, text) => {
          await addInstructorNote(itemId, text);
          onToast('Saved instructor brand/type note.');
        }}
        onDeleteNote={async (itemId, noteId) => {
          await deleteInstructorNote(itemId, noteId);
          onToast('Removed instructor note.');
        }}
        onRequestScanBarcode={(target) => {
          openCaptureScannerForItem(target);
        }}
        onRemoveBarcode={async (itemId, code) => {
          await removeBarcode(itemId, code);
          onToast(`Removed barcode ${code}.`);
        }}
      />

      {/* Camera / USB Barcode Scanner Modal */}
      <BarcodeScannerModal
        open={scannerOpen}
        mode={scannerMode}
        targetItemName={scannerTargetItem?.name}
        items={activeItems}
        onClose={() => setScannerOpen(false)}
        onCaptureCode={async (code) => {
          if (!scannerTargetItem) return;
          await linkBarcode(scannerTargetItem.id, code);
          onToast(`Linked barcode ${code} to ${scannerTargetItem.name}.`);
        }}
        onLookupMatched={(matches, code) => {
          setScope('all');
          setStatusFilter('all');
          setSearchQuery(code);
          setScannedBarcodeBanner(code);
          onToast(
            matches.length === 1
              ? `Found ${matches[0].name} (${matches[0].courseName})`
              : `Found ${matches.length} supplies matching barcode ${code}`,
          );
        }}
        onLinkNewBarcode={async (itemId, code) => {
          await linkBarcode(itemId, code);
          const target = activeItems.find((i) => i.id === itemId);
          onToast(`Linked barcode ${code} to ${target?.name ?? 'supply'}.`);
        }}
      />
    </div>
  );
}
