import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  MessageSquare,
  PackageCheck,
  Printer,
  RotateCcw,
  ShoppingCart,
  SlidersHorizontal,
  Trash2,
  Truck,
} from 'lucide-react';
import { useInventory } from '../context/InventoryContext';
import {
  exportFullInventoryCsv,
  exportFullInventoryXlsx,
  exportOrderListCsv,
} from '../lib/exportUtils';
import {
  getItemVisualStatus,
  getStatusLabel,
  getStatusStyles,
  isItemOnOrder,
  isItemToOrder,
  sortOrderQueue,
} from '../lib/status';
import {
  buildVendorUrl,
  formatMcKessonQuickAdd,
  getVendorBadgeClasses,
  getVendorLabel,
} from '../lib/vendors';
import type { InventoryItem, PreferredVendor } from '../types/inventory';
import { ReceiveModal } from './ReceiveModal';
import { ItemNotesModal } from './ItemNotesModal';
import { BarcodeScannerModal } from './BarcodeScannerModal';

interface CoordinatorViewProps {
  onToast: (message: string) => void;
  onGoToParEdit: (courseId?: string, onlyMissingMin?: boolean) => void;
}

export function CoordinatorView({ onToast, onGoToParEdit }: CoordinatorViewProps) {
  const {
    courses,
    items,
    specialRequests,
    transactions,
    markOrdered,
    clearOrderStatus,
    receiveShipment,
    toggleUrgent,
    updateItemDetails,
    addInstructorNote,
    deleteInstructorNote,
    linkBarcode,
    removeBarcode,
    toggleSpecialRequestUrgent,
    markSpecialRequestOrdered,
    markSpecialRequestReceived,
    reopenSpecialRequest,
    deleteSpecialRequest,
  } = useInventory();

  const [activeQueueTab, setActiveQueueTab] = useState<'to-order' | 'on-order'>('to-order');
  const [courseFilter, setCourseFilter] = useState<string>('all');
  const [vendorFilter, setVendorFilter] = useState<'all' | 'mckesson' | 'amazon' | 'unassigned'>(
    'all',
  );
  const [receivingItem, setReceivingItem] = useState<InventoryItem | null>(null);
  const [notesModalItemId, setNotesModalItemId] = useState<string | null>(null);
  const [scanTargetItem, setScanTargetItem] = useState<InventoryItem | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const activeItems = useMemo(() => items.filter((i) => !i.archived), [items]);
  const activeNotesItem = useMemo(
    () => (notesModalItemId ? activeItems.find((i) => i.id === notesModalItemId) ?? null : null),
    [activeItems, notesModalItemId],
  );

  const toOrderItems = useMemo(
    () => activeItems.filter(isItemToOrder).sort(sortOrderQueue),
    [activeItems],
  );

  const onOrderItems = useMemo(
    () => activeItems.filter(isItemOnOrder).sort(sortOrderQueue),
    [activeItems],
  );

  const specialToOrder = useMemo(
    () =>
      specialRequests
        .filter((r) => r.status === 'requested')
        .sort((a, b) => Number(b.isUrgent) - Number(a.isUrgent)),
    [specialRequests],
  );

  const specialOnOrder = useMemo(
    () => specialRequests.filter((r) => r.status === 'ordered'),
    [specialRequests],
  );

  const urgentCount = useMemo(
    () =>
      toOrderItems.filter((i) => getItemVisualStatus(i) === 'urgent').length +
      specialToOrder.filter((r) => r.isUrgent).length,
    [specialToOrder, toOrderItems],
  );

  const needsOrderCount = useMemo(
    () =>
      toOrderItems.filter((i) => getItemVisualStatus(i) === 'needs_order').length +
      specialToOrder.filter((r) => !r.isUrgent).length,
    [specialToOrder, toOrderItems],
  );

  const missingMinCount = useMemo(
    () => activeItems.filter((i) => i.minimumNeeded === null).length,
    [activeItems],
  );

  const currentTabBaseItems = activeQueueTab === 'to-order' ? toOrderItems : onOrderItems;
  const currentTabBaseSpecial = activeQueueTab === 'to-order' ? specialToOrder : specialOnOrder;

  const vendorCounts = useMemo(() => {
    let mckesson = 0;
    let amazon = 0;
    let unassigned = 0;
    for (const i of currentTabBaseItems) {
      if (i.vendor === 'mckesson') mckesson++;
      else if (i.vendor === 'amazon') amazon++;
      else unassigned++;
    }
    for (const r of currentTabBaseSpecial) {
      if (r.preferredVendor === 'mckesson') mckesson++;
      else if (r.preferredVendor === 'amazon') amazon++;
      else unassigned++;
    }
    return {
      all: currentTabBaseItems.length + currentTabBaseSpecial.length,
      mckesson,
      amazon,
      unassigned,
    };
  }, [currentTabBaseItems, currentTabBaseSpecial]);

  const matchesVendorFilter = (vendor?: PreferredVendor): boolean => {
    if (vendorFilter === 'all') return true;
    if (vendorFilter === 'mckesson') return vendor === 'mckesson';
    if (vendorFilter === 'amazon') return vendor === 'amazon';
    return vendor !== 'mckesson' && vendor !== 'amazon';
  };

  const displayedList = useMemo(() => {
    if (courseFilter === 'special-requests') return [];
    return currentTabBaseItems.filter((i) => {
      if (courseFilter !== 'all' && i.courseId !== courseFilter) return false;
      return matchesVendorFilter(i.vendor);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseFilter, currentTabBaseItems, vendorFilter]);

  const displayedSpecialList = useMemo(() => {
    if (courseFilter !== 'all' && courseFilter !== 'special-requests') return [];
    return currentTabBaseSpecial.filter((r) => matchesVendorFilter(r.preferredVendor));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseFilter, currentTabBaseSpecial, vendorFilter]);

  const totalDisplayedCount = displayedList.length + displayedSpecialList.length;

  const handleCopyMcKessonQuickAdd = async () => {
    const { text, count } = formatMcKessonQuickAdd(
      currentTabBaseItems,
      currentTabBaseSpecial,
    );
    if (count === 0) {
      onToast(
        'No items in this queue are tagged McKesson yet — pick "McKesson" on any item below first.',
      );
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      onToast(`Copied ${count} McKesson item${count === 1 ? '' : 's'} for SupplyManager Quick Add!`);
    } catch {
      onToast('Unable to copy automatically — try Export Order CSV instead.');
    }
  };

  const handleMarkOrdered = async (item: InventoryItem) => {
    setBusyId(item.id);
    try {
      await markOrdered(item.id);
      onToast(`Marked "${item.name}" as Ordered (moved to On Order / Awaiting Delivery).`);
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReceive = async (itemId: string, qty: number, note?: string) => {
    const target = activeItems.find((i) => i.id === itemId);
    await receiveShipment(itemId, qty, note);
    onToast(
      `Received +${qty} ${target?.name ?? 'units'} — stock updated & cleared back to In Stock.`,
    );
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-5">
      {/* Header + Export / Backup Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 no-print">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900">
            Coordinator Dashboard &amp; Order Summary
          </h2>
          <p className="text-sm text-slate-500">
            Aggregates every urgent &amp; low-stock supply across all 10 categories — including General &amp; Extra Supplies.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyMcKessonQuickAdd()}
            className="min-h-[44px] px-3.5 rounded-xl bg-blue-50 border border-blue-200 hover:border-blue-400 text-blue-900 text-xs font-bold flex items-center gap-1.5 shadow-2xs cursor-pointer"
            title="Copy McKesson Item #s & quantities for SupplyManager Quick Add"
          >
            <Copy className="w-4 h-4 text-blue-700" />
            <span>Copy McKesson Quick Add</span>
          </button>

          <button
            type="button"
            onClick={() => {
              exportOrderListCsv(
                displayedList,
                activeQueueTab,
                displayedSpecialList,
                vendorFilter === 'all' ? '' : vendorFilter,
              );
              onToast(
                `Downloaded ${totalDisplayedCount}-item Order List CSV.`,
              );
            }}
            disabled={totalDisplayedCount === 0}
            className="min-h-[44px] px-3.5 rounded-xl bg-white border border-silver-1 hover:border-mtech text-slate-800 text-xs font-bold flex items-center gap-1.5 shadow-2xs cursor-pointer disabled:opacity-40"
          >
            <Download className="w-4 h-4 text-mtech" />
            <span>Export Order CSV</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            disabled={totalDisplayedCount === 0}
            className="min-h-[44px] px-3.5 rounded-xl bg-white border border-silver-1 hover:border-mtech text-slate-800 text-xs font-bold flex items-center gap-1.5 shadow-2xs cursor-pointer disabled:opacity-40"
          >
            <Printer className="w-4 h-4 text-mtech" />
            <span>Print Order List</span>
          </button>

          <button
            type="button"
            onClick={() => {
              exportFullInventoryXlsx(courses, activeItems, transactions, specialRequests);
              onToast('Downloaded full multi-tab .xlsx lab backup.');
            }}
            className="min-h-[44px] px-3.5 rounded-xl bg-mtech hover:bg-mtech-dark text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Backup .xlsx</span>
          </button>

          <button
            type="button"
            onClick={() => {
              exportFullInventoryCsv(activeItems);
              onToast('Downloaded full inventory .csv backup.');
            }}
            className="min-h-[44px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Backup .csv</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 no-print">
        <button
          type="button"
          onClick={() => setActiveQueueTab('to-order')}
          className="text-left rounded-2xl bg-amber-50 border border-amber-300 p-4 hover:shadow-sm transition cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
              Urgent
            </span>
            <AlertTriangle className="w-5 h-5 text-amber-600" />
          </div>
          <p className="text-3xl font-extrabold text-amber-950 mt-1">{urgentCount}</p>
          <p className="text-xs text-amber-800/80 mt-0.5">Need immediately</p>
        </button>

        <button
          type="button"
          onClick={() => setActiveQueueTab('to-order')}
          className="text-left rounded-2xl bg-rose-50 border border-rose-300 p-4 hover:shadow-sm transition cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-rose-800">
              Needs Order
            </span>
            <ShoppingCart className="w-5 h-5 text-rose-600" />
          </div>
          <p className="text-3xl font-extrabold text-rose-950 mt-1">{needsOrderCount}</p>
          <p className="text-xs text-rose-800/80 mt-0.5">At/below min or flagged</p>
        </button>

        <button
          type="button"
          onClick={() => setActiveQueueTab('on-order')}
          className="text-left rounded-2xl bg-emerald-50 border border-emerald-300 p-4 hover:shadow-sm transition cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-800">
              On Order
            </span>
            <Truck className="w-5 h-5 text-emerald-600" />
          </div>
          <p className="text-3xl font-extrabold text-emerald-950 mt-1">
            {onOrderItems.length + specialOnOrder.length}
          </p>
          <p className="text-xs text-emerald-800/80 mt-0.5">Awaiting delivery</p>
        </button>

        <button
          type="button"
          onClick={() => onGoToParEdit(undefined, true)}
          className="text-left rounded-2xl bg-white border border-silver-1/80 p-4 hover:border-mtech hover:shadow-sm transition cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Missing Par Mins
            </span>
            <SlidersHorizontal className="w-5 h-5 text-mtech" />
          </div>
          <p className="text-3xl font-extrabold text-slate-900 mt-1">{missingMinCount}</p>
          <p className="text-xs text-mtech font-semibold mt-0.5">
            Tap to edit par levels →
          </p>
        </button>
      </div>

      {/* Queue Sub-tabs + Vendor Split + Category Filter */}
      <div className="bg-white p-2.5 rounded-2xl border border-slate-200 space-y-2.5 no-print">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveQueueTab('to-order')}
              className={`min-h-[46px] px-4 rounded-xl text-sm font-bold flex items-center gap-2 transition cursor-pointer ${
                activeQueueTab === 'to-order'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <ShoppingCart className="w-4 h-4" />
              <span>To Order</span>
              <span
                className={`px-2 py-0.5 rounded-full text-xs font-extrabold ${
                  activeQueueTab === 'to-order'
                    ? 'bg-white/20 text-white'
                    : 'bg-rose-100 text-rose-700'
                }`}
              >
                {toOrderItems.length + specialToOrder.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveQueueTab('on-order')}
              className={`min-h-[46px] px-4 rounded-xl text-sm font-bold flex items-center gap-2 transition cursor-pointer ${
                activeQueueTab === 'on-order'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Truck className="w-4 h-4" />
              <span>On Order / Awaiting Delivery</span>
              <span
                className={`px-2 py-0.5 rounded-full text-xs font-extrabold ${
                  activeQueueTab === 'on-order'
                    ? 'bg-white/20 text-white'
                    : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {onOrderItems.length + specialOnOrder.length}
              </span>
            </button>
          </div>

          <select
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            aria-label="Filter order queue by course"
            className="min-h-[44px] px-3.5 rounded-xl bg-slate-50 border border-silver-1 text-xs font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-mtech"
          >
            <option value="all">All Categories + Special Requests</option>
            <option value="special-requests">
              Other / Special Requests ({specialToOrder.length + specialOnOrder.length})
            </option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {/* Vendor Filter Strip: Split McKesson vs. Amazon orders cleanly */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-silver-2">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 mr-1">
            Vendor:
          </span>
          {(
            [
              { id: 'all', label: `All (${vendorCounts.all})` },
              { id: 'mckesson', label: `McKesson (${vendorCounts.mckesson})` },
              { id: 'amazon', label: `Amazon (${vendorCounts.amazon})` },
              { id: 'unassigned', label: `Other / Unassigned (${vendorCounts.unassigned})` },
            ] as const
          ).map((tab) => {
            const active = vendorFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setVendorFilter(tab.id)}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
                  active
                    ? tab.id === 'mckesson'
                      ? 'bg-blue-700 text-white'
                      : tab.id === 'amazon'
                        ? 'bg-slate-900 text-amber-300'
                        : 'bg-mtech text-white'
                    : 'bg-[#F2F2F3] text-slate-700 hover:bg-silver-2'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Print-only Header */}
      <div className="hidden print-only mb-4">
        <h1 className="text-xl font-bold">
          MTECH Lehi Campus — MA Lab Supply{' '}
          {activeQueueTab === 'to-order' ? 'Vendor Order List' : 'On Order / Awaiting Delivery'}
        </h1>
        <p className="text-xs text-slate-600">
          Generated {new Date().toLocaleString()} · {totalDisplayedCount} items
        </p>
      </div>

      {/* Order Queue List */}
      {totalDisplayedCount === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center space-y-2 no-print">
          <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
          <h3 className="text-base font-bold text-slate-900">
            {activeQueueTab === 'to-order'
              ? 'All caught up — no items currently need ordering!'
              : 'No shipments currently awaiting delivery.'}
          </h3>
          <p className="text-sm text-slate-500">
            {activeQueueTab === 'to-order'
              ? 'Any item that drops at or below its Minimum Needed, is flagged, or is submitted as a Special Request appears here immediately.'
              : 'Items you mark as Ordered appear here until you tap Receive Shipment.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Special / Non-Lab Order Requests */}
          {displayedSpecialList.map((req) => {
            const isOrdered = req.status === 'ordered';
            const isAmber = !isOrdered && req.isUrgent;
            const cardBorder = isOrdered
              ? 'border-emerald-300 bg-emerald-50/60'
              : isAmber
                ? 'border-amber-400 bg-amber-50/75'
                : 'border-rose-300 bg-rose-50/65';
            const leftBar = isOrdered
              ? 'bg-emerald-500'
              : isAmber
                ? 'bg-amber-500'
                : 'bg-rose-600';

            return (
              <div
                key={req.id}
                className={`relative rounded-2xl border ${cardBorder} shadow-2xs overflow-hidden print-break-avoid`}
              >
                <div className={`absolute inset-y-0 left-0 w-1.5 ${leftBar}`} />
                <div className="pl-4 pr-4 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2.5 py-0.5 rounded-md bg-mtech text-white text-[11px] font-bold">
                        Other / Special Request
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                          isOrdered
                            ? 'bg-emerald-100 border border-emerald-200 text-emerald-800'
                            : isAmber
                              ? 'bg-amber-100 border border-amber-300 text-amber-900'
                              : 'bg-rose-100 border border-rose-200 text-rose-800'
                        }`}
                      >
                        {isOrdered ? 'Ordered' : isAmber ? 'Urgent' : 'Needs Order'}
                      </span>
                      {req.isUrgent && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-500 text-white text-[11px] font-extrabold inline-flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" />
                          URGENT
                        </span>
                      )}
                      {req.quantityNeeded && (
                        <span className="px-2 py-0.5 rounded-md bg-white border border-silver-1 text-[11px] font-bold text-slate-800">
                          Qty: {req.quantityNeeded}
                        </span>
                      )}
                      {req.preferredVendor && (
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${getVendorBadgeClasses(req.preferredVendor)}`}
                        >
                          {getVendorLabel(req.preferredVendor)}
                        </span>
                      )}
                    </div>

                    <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                      {req.itemName}
                    </h3>

                    {/* 1-Tap McKesson / Amazon Open Links for Special Request */}
                    <div className="flex flex-wrap items-center gap-1.5 no-print">
                      {req.preferredVendor === 'mckesson' || !req.preferredVendor ? (
                        <a
                          href={
                            buildVendorUrl({
                              vendor: 'mckesson',
                              itemName: req.itemName,
                            }) ?? '#'
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-900 text-[11px] font-bold"
                        >
                          <span>Search McKesson</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : null}
                      {req.preferredVendor === 'amazon' || !req.preferredVendor ? (
                        <a
                          href={
                            buildVendorUrl({
                              vendor: 'amazon',
                              itemName: req.itemName,
                            }) ?? '#'
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-amber-300 text-[11px] font-bold"
                        >
                          <span>Search Amazon</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : null}
                    </div>

                    {req.reason && (
                      <div className="text-xs sm:text-sm font-semibold text-slate-900 bg-mtech-soft/80 border border-mtech-border rounded-xl px-3 py-1.5">
                        <span className="text-mtech font-extrabold uppercase text-[10px] tracking-wider mr-1.5">
                          Reason Needed:
                        </span>
                        {req.reason}
                      </div>
                    )}

                    {req.brandOrLinkNotes && (
                      <div className="text-xs sm:text-sm font-semibold text-amber-950 bg-amber-50 border border-amber-300 rounded-xl px-3 py-1.5 inline-block">
                        <span className="text-amber-900 font-bold uppercase text-[10px] tracking-wider mr-1.5">
                          Brand / Type / Details:
                        </span>
                        {req.brandOrLinkNotes}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 pt-0.5">
                      <span>
                        Requested by: <strong className="text-slate-900">{req.requestedBy}</strong> (
                        {req.requestedByGroup})
                      </span>
                      <span>
                        On: <strong>{new Date(req.requestedAt).toLocaleDateString()}</strong>
                      </span>
                      {req.orderedBy && (
                        <span>
                          Ordered by: <strong className="text-emerald-900">{req.orderedBy}</strong>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0 no-print">
                    {activeQueueTab === 'to-order' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void toggleSpecialRequestUrgent(req.id, !req.isUrgent)}
                          className={`min-h-[46px] px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                            req.isUrgent
                              ? 'bg-amber-100 border-amber-400 text-amber-900'
                              : 'bg-white border-silver-1 text-slate-700 hover:border-amber-400'
                          }`}
                        >
                          <AlertTriangle className="w-4 h-4" />
                          <span>{req.isUrgent ? 'Unmark Urgent' : 'Urgent'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={async () => {
                            await markSpecialRequestOrdered(req.id);
                            onToast(`Marked "${req.itemName}" as Ordered.`);
                          }}
                          className="min-h-[48px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center gap-2 shadow-sm cursor-pointer"
                        >
                          <ClipboardCheck className="w-4 h-4" />
                          <span>Mark Ordered</span>
                        </button>

                        <button
                          type="button"
                          onClick={async () => {
                            if (window.confirm(`Remove special request "${req.itemName}"?`)) {
                              await deleteSpecialRequest(req.id);
                              onToast(`Removed request "${req.itemName}".`);
                            }
                          }}
                          className="w-11 h-12 rounded-xl bg-white border border-silver-1 hover:border-rose-300 hover:bg-rose-50 text-slate-400 hover:text-rose-600 flex items-center justify-center cursor-pointer"
                          title="Delete request"
                          aria-label={`Delete ${req.itemName}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={async () => {
                            await markSpecialRequestReceived(req.id);
                            onToast(`Marked "${req.itemName}" as Received & Completed.`);
                          }}
                          className="min-h-[48px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center gap-2 shadow-sm cursor-pointer"
                        >
                          <PackageCheck className="w-5 h-5" />
                          <span>Mark Received</span>
                        </button>

                        <button
                          type="button"
                          onClick={async () => {
                            await reopenSpecialRequest(req.id);
                            onToast(`Moved "${req.itemName}" back to To Order.`);
                          }}
                          className="min-h-[48px] px-3 rounded-xl bg-white border border-silver-1 hover:bg-slate-100 text-slate-600 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <RotateCcw className="w-4 h-4" />
                          <span>Undo</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {displayedList.map((item) => {
            const status = getItemVisualStatus(item);
            const styles = getStatusStyles(status);
            const isBusy = busyId === item.id;

            return (
              <div
                key={item.id}
                className={`relative rounded-2xl border ${styles.cardBorder} ${styles.cardBg} shadow-2xs overflow-hidden print-break-avoid`}
              >
                <div className={`absolute inset-y-0 left-0 w-1.5 ${styles.leftBar}`} />

                <div className="pl-4 pr-4 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  {/* Left: Course, Item, Notes, Flags */}
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2.5 py-0.5 rounded-md bg-slate-900 text-white text-[11px] font-bold">
                        {item.courseName}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-bold inline-flex items-center gap-1 ${styles.badgeBg} ${styles.badgeText}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${styles.dot}`} />
                        {getStatusLabel(status)}
                      </span>
                      {item.isUrgent && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-500 text-white text-[11px] font-extrabold inline-flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" />
                          URGENT / NEED IMMEDIATELY
                        </span>
                      )}
                      {item.vendor && (
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${getVendorBadgeClasses(item.vendor)}`}
                        >
                          {getVendorLabel(item.vendor)}
                          {item.vendorSku ? ` · #${item.vendorSku}` : ''}
                        </span>
                      )}
                    </div>

                    <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                      {item.name}
                    </h3>

                    {/* 1-Tap Vendor Quick-Assign & Direct Open Links */}
                    <div className="flex flex-wrap items-center gap-1.5 no-print">
                      <select
                        value={item.vendor ?? ''}
                        onChange={(e) => {
                          const next = e.target.value as PreferredVendor;
                          void updateItemDetails(item.id, { vendor: next });
                          onToast(
                            `Set vendor for "${item.name}" to ${getVendorLabel(next)}.`,
                          );
                        }}
                        aria-label={`Preferred vendor for ${item.name}`}
                        className="h-7 px-2 rounded-lg bg-white border border-silver-1 text-[11px] font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-mtech cursor-pointer"
                      >
                        <option value="">Vendor: Unassigned</option>
                        <option value="mckesson">Vendor: McKesson</option>
                        <option value="amazon">Vendor: Amazon</option>
                        <option value="other">Vendor: Other</option>
                      </select>

                      {item.vendor === 'mckesson' && (
                        <a
                          href={
                            buildVendorUrl({
                              vendor: 'mckesson',
                              vendorSku: item.vendorSku,
                              vendorUrl: item.vendorUrl,
                              itemName: item.name,
                            }) ?? '#'
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold shadow-2xs"
                        >
                          <span>
                            {item.vendorUrl
                              ? 'Open McKesson Product'
                              : item.vendorSku
                                ? `McKesson #${item.vendorSku}`
                                : 'Open on McKesson'}
                          </span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}

                      {item.vendor === 'amazon' && (
                        <a
                          href={
                            buildVendorUrl({
                              vendor: 'amazon',
                              vendorSku: item.vendorSku,
                              vendorUrl: item.vendorUrl,
                              itemName: item.name,
                            }) ?? '#'
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-amber-300 text-[11px] font-bold shadow-2xs"
                        >
                          <span>
                            {item.vendorUrl || item.vendorSku
                              ? 'Open Amazon Product'
                              : 'Search Amazon'}
                          </span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}

                      {item.vendor === 'other' && item.vendorUrl && (
                        <a
                          href={
                            buildVendorUrl({
                              vendor: 'other',
                              vendorUrl: item.vendorUrl,
                              itemName: item.name,
                            }) ?? '#'
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-silver-1 hover:border-mtech text-slate-800 text-[11px] font-bold"
                        >
                          <span>Open Vendor Link</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}

                      {!item.vendor && (
                        <>
                          <a
                            href={
                              buildVendorUrl({
                                vendor: 'mckesson',
                                itemName: item.name,
                              }) ?? '#'
                            }
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-900 text-[11px] font-bold"
                          >
                            <span>McKesson</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                          <a
                            href={
                              buildVendorUrl({
                                vendor: 'amazon',
                                itemName: item.name,
                              }) ?? '#'
                            }
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-amber-300 text-[11px] font-bold"
                          >
                            <span>Amazon</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </>
                      )}
                    </div>

                    {item.packageNotes ? (
                      <div className="text-xs sm:text-sm font-semibold text-slate-900 bg-[#F2F2F3] border border-silver-1 rounded-xl px-3 py-1.5 inline-block">
                        <span className="text-mtech font-bold uppercase text-[10px] tracking-wider mr-1.5">
                          Pack / Vendor Note:
                        </span>
                        {item.packageNotes}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400 italic">
                        No pack-size / ordering notes set
                      </p>
                    )}

                    {/* Instructor Brand / Type Request Notes */}
                    {(item.instructorNotes?.length ?? 0) > 0 && (
                      <div className="rounded-xl bg-amber-50 border border-amber-300 px-3 py-2 space-y-1">
                        <p className="text-[10px] font-extrabold uppercase tracking-wider text-amber-900 flex items-center gap-1">
                          <MessageSquare className="w-3 h-3" />
                          Instructor Brand / Type Requests ({item.instructorNotes!.length})
                        </p>
                        {item.instructorNotes!.map((note) => (
                          <p key={note.id} className="text-xs text-amber-950 font-medium">
                            <strong>{note.authorName}:</strong> {note.text}
                          </p>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 pt-0.5">
                      <span>
                        On Hand:{' '}
                        <strong className="text-slate-900 text-sm">
                          {item.amountOnHand ?? 'Blank'}
                        </strong>
                      </span>
                      <span>
                        Minimum Needed:{' '}
                        <strong className="text-slate-900 text-sm">
                          {item.minimumNeeded ?? 'Not set'}
                        </strong>
                      </span>
                      {item.flaggedBy && activeQueueTab === 'to-order' && (
                        <span>
                          Flagged by: <strong className="text-slate-800">{item.flaggedBy}</strong>
                        </span>
                      )}
                      {item.orderedBy && activeQueueTab === 'on-order' && (
                        <span>
                          Ordered by:{' '}
                          <strong className="text-emerald-900">{item.orderedBy}</strong>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Right: One-Tap Coordinator Actions */}
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0 no-print">
                    <button
                      type="button"
                      onClick={() => setNotesModalItemId(item.id)}
                      className={`min-h-[46px] px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                        (item.instructorNotes?.length ?? 0) > 0
                          ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                          : 'bg-white border-silver-1 text-slate-700 hover:border-mtech'
                      }`}
                    >
                      <MessageSquare className="w-4 h-4" />
                      <span>
                        Notes
                        {(item.instructorNotes?.length ?? 0) > 0
                          ? ` (${item.instructorNotes!.length})`
                          : ''}
                      </span>
                    </button>

                    {activeQueueTab === 'to-order' ? (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void toggleUrgent(item.id, !item.isUrgent)}
                          className={`min-h-[46px] px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                            item.isUrgent
                              ? 'bg-amber-100 border-amber-400 text-amber-900'
                              : 'bg-white border-slate-300 text-slate-700 hover:border-amber-400'
                          }`}
                        >
                          <AlertTriangle className="w-4 h-4" />
                          <span>{item.isUrgent ? 'Unmark Urgent' : 'Urgent'}</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleMarkOrdered(item)}
                          className="min-h-[48px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white font-bold text-sm flex items-center gap-2 shadow-sm transition cursor-pointer disabled:opacity-50"
                        >
                          <ClipboardCheck className="w-4 h-4" />
                          <span>Mark Ordered</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setReceivingItem(item)}
                          className="min-h-[48px] px-3.5 rounded-xl bg-white border border-slate-300 hover:border-emerald-500 text-slate-800 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
                        >
                          <PackageCheck className="w-4 h-4 text-emerald-700" />
                          <span>Receive</span>
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setReceivingItem(item)}
                          className="min-h-[48px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white font-bold text-sm flex items-center gap-2 shadow-sm transition cursor-pointer"
                        >
                          <PackageCheck className="w-5 h-5" />
                          <span>Receive Shipment</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            setBusyId(item.id);
                            try {
                              await clearOrderStatus(item.id);
                              onToast(`Moved "${item.name}" out of On Order.`);
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          className="min-h-[48px] px-3 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-600 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                          title="Return item to To Order / In Stock"
                        >
                          <RotateCcw className="w-4 h-4" />
                          <span>Undo</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ReceiveModal
        item={receivingItem}
        onClose={() => setReceivingItem(null)}
        onConfirm={handleConfirmReceive}
      />

      <ItemNotesModal
        item={activeNotesItem}
        onClose={() => setNotesModalItemId(null)}
        onAddNote={async (itemId, text) => {
          await addInstructorNote(itemId, text);
          onToast('Saved instructor brand/type note.');
        }}
        onDeleteNote={async (itemId, noteId) => {
          await deleteInstructorNote(itemId, noteId);
          onToast('Removed instructor note.');
        }}
        onRequestScanBarcode={(target) => setScanTargetItem(target)}
        onRemoveBarcode={async (itemId, code) => {
          await removeBarcode(itemId, code);
          onToast(`Removed barcode ${code}.`);
        }}
      />

      <BarcodeScannerModal
        open={Boolean(scanTargetItem)}
        mode="capture"
        targetItemName={scanTargetItem?.name}
        onClose={() => setScanTargetItem(null)}
        onCaptureCode={async (code) => {
          if (!scanTargetItem) return;
          await linkBarcode(scanTargetItem.id, code);
          onToast(`Linked barcode ${code} to ${scanTargetItem.name}.`);
        }}
      />
    </div>
  );
}
