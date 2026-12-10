import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Check,
  Plus,
  Save,
  ScanBarcode,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useInventory } from '../context/InventoryContext';
import type { InventoryItem, PreferredVendor } from '../types/inventory';
import { BarcodeScannerModal } from './BarcodeScannerModal';

interface ParEditViewProps {
  initialCourseId?: string;
  initialMissingMinOnly?: boolean;
  onToast: (message: string) => void;
}

interface DraftRow {
  name: string;
  amountOnHand: string;
  minimumNeeded: string;
  packageNotes: string;
  vendor: PreferredVendor;
  vendorSku: string;
  vendorUrl: string;
}

function toInputStr(n: number | null): string {
  return n === null ? '' : String(n);
}

function parseFieldNum(str: string): number | null {
  const trimmed = str.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

export function ParEditView({
  initialCourseId,
  initialMissingMinOnly = false,
  onToast,
}: ParEditViewProps) {
  const { courses, items, updateItemDetails, addNewItem, archiveItem, linkBarcode } =
    useInventory();

  const [courseFilter, setCourseFilter] = useState<string>(initialCourseId ?? 'all');
  const [vendorFilter, setVendorFilter] = useState<'all' | 'mckesson' | 'amazon' | 'unassigned'>(
    'all',
  );
  const [missingMinOnly, setMissingMinOnly] = useState<boolean>(initialMissingMinOnly);
  const [uncountedOnly, setUncountedOnly] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [drafts, setDrafts] = useState<Record<string, DraftRow>>({});
  const [savingIds, setSavingIds] = useState<Record<string, boolean>>({});
  const [showAddModal, setShowAddModal] = useState(false);

  // Add New Item modal state
  const [newCourseId, setNewCourseId] = useState(
    initialCourseId && initialCourseId !== 'all' ? initialCourseId : 'tema-1020',
  );
  const [newName, setNewName] = useState('');
  const [newAoh, setNewAoh] = useState('');
  const [newMin, setNewMin] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [newVendor, setNewVendor] = useState<PreferredVendor>('');
  const [newVendorSku, setNewVendorSku] = useState('');
  const [newVendorUrl, setNewVendorUrl] = useState('');
  const [newBarcode, setNewBarcode] = useState('');
  const [adding, setAdding] = useState(false);
  const [scanTarget, setScanTarget] = useState<
    { kind: 'existing'; item: InventoryItem } | { kind: 'new' } | null
  >(null);

  useEffect(() => {
    if (initialCourseId) {
      setCourseFilter(initialCourseId);
      if (initialCourseId !== 'all') setNewCourseId(initialCourseId);
    }
  }, [initialCourseId]);

  useEffect(() => {
    setMissingMinOnly(initialMissingMinOnly);
  }, [initialMissingMinOnly]);

  const activeItems = useMemo(() => items.filter((i) => !i.archived), [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeItems.filter((item) => {
      if (courseFilter !== 'all' && item.courseId !== courseFilter) return false;
      if (vendorFilter === 'mckesson' && item.vendor !== 'mckesson') return false;
      if (vendorFilter === 'amazon' && item.vendor !== 'amazon') return false;
      if (vendorFilter === 'unassigned' && (item.vendor === 'mckesson' || item.vendor === 'amazon'))
        return false;
      if (missingMinOnly && item.minimumNeeded !== null) return false;
      if (uncountedOnly && item.amountOnHand !== null) return false;
      if (q) {
        const hay =
          `${item.name} ${item.courseName} ${item.packageNotes} ${item.vendorSku ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeItems, courseFilter, missingMinOnly, searchQuery, uncountedOnly, vendorFilter]);

  const getRowValues = (item: InventoryItem): DraftRow => {
    return (
      drafts[item.id] ?? {
        name: item.name,
        amountOnHand: toInputStr(item.amountOnHand),
        minimumNeeded: toInputStr(item.minimumNeeded),
        packageNotes: item.packageNotes,
        vendor: item.vendor ?? '',
        vendorSku: item.vendorSku ?? '',
        vendorUrl: item.vendorUrl ?? '',
      }
    );
  };

  const isRowDirty = (item: InventoryItem): boolean => {
    const d = drafts[item.id];
    if (!d) return false;
    return (
      d.name.trim() !== item.name ||
      parseFieldNum(d.amountOnHand) !== item.amountOnHand ||
      parseFieldNum(d.minimumNeeded) !== item.minimumNeeded ||
      d.packageNotes.trim() !== item.packageNotes ||
      d.vendor !== (item.vendor ?? '') ||
      d.vendorSku.trim() !== (item.vendorSku ?? '') ||
      d.vendorUrl.trim() !== (item.vendorUrl ?? '')
    );
  };

  const dirtyItems = useMemo(
    () => activeItems.filter((item) => isRowDirty(item)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeItems, drafts],
  );

  const updateDraft = <K extends keyof DraftRow>(
    item: InventoryItem,
    field: K,
    value: DraftRow[K],
  ) => {
    setDrafts((prev) => {
      const current = prev[item.id] ?? {
        name: item.name,
        amountOnHand: toInputStr(item.amountOnHand),
        minimumNeeded: toInputStr(item.minimumNeeded),
        packageNotes: item.packageNotes,
        vendor: item.vendor ?? '',
        vendorSku: item.vendorSku ?? '',
        vendorUrl: item.vendorUrl ?? '',
      };
      return {
        ...prev,
        [item.id]: { ...current, [field]: value },
      };
    });
  };

  const saveSingleRow = async (item: InventoryItem) => {
    const d = drafts[item.id];
    if (!d || !isRowDirty(item)) return;
    setSavingIds((prev) => ({ ...prev, [item.id]: true }));
    try {
      await updateItemDetails(item.id, {
        name: d.name,
        amountOnHand: parseFieldNum(d.amountOnHand),
        minimumNeeded: parseFieldNum(d.minimumNeeded),
        packageNotes: d.packageNotes,
        vendor: d.vendor,
        vendorSku: d.vendorSku,
        vendorUrl: d.vendorUrl,
      });
      setDrafts((prev) => {
        const copy = { ...prev };
        delete copy[item.id];
        return copy;
      });
      onToast(`Saved par/stock updates for "${d.name.trim() || item.name}".`);
    } finally {
      setSavingIds((prev) => ({ ...prev, [item.id]: false }));
    }
  };

  const saveAllDirty = async () => {
    for (const item of dirtyItems) {
      await saveSingleRow(item);
    }
    onToast(`Saved changes to ${dirtyItems.length} items.`);
  };

  const handleOpenAddModal = () => {
    if (courseFilter !== 'all') {
      setNewCourseId(courseFilter);
    }
    setNewName('');
    setNewAoh('');
    setNewMin('');
    setNewNotes('');
    setNewVendor('');
    setNewVendorSku('');
    setNewVendorUrl('');
    setNewBarcode('');
    setShowAddModal(true);
  };

  const handleAddItemSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setAdding(true);
    try {
      const created = await addNewItem({
        courseId: newCourseId,
        name: newName,
        amountOnHand: parseFieldNum(newAoh),
        minimumNeeded: parseFieldNum(newMin),
        packageNotes: newNotes,
        vendor: newVendor,
        vendorSku: newVendorSku,
        vendorUrl: newVendorUrl,
        barcodes: newBarcode.trim() ? [newBarcode.trim()] : [],
      });
      setShowAddModal(false);
      onToast(`Added "${created.name}" to ${created.courseName}.`);
    } finally {
      setAdding(false);
    }
  };

  const handleArchive = async (item: InventoryItem) => {
    if (
      !window.confirm(
        `Archive "${item.name}" from ${item.courseName}? It will be hidden from active lists while preserving audit history.`,
      )
    ) {
      return;
    }
    await archiveItem(item.id);
    onToast(`Archived "${item.name}".`);
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
            <SlidersHorizontal className="w-5 h-5 text-mtech" />
            <span>Edit Par Levels &amp; Add Items</span>
          </h2>
          <p className="text-sm text-slate-500">
            Fill in missing Minimum Needed counts (e.g. TEMA 1040-1140 &amp; TEMA 1520), update physical stock counts, or populate TEMA 1020.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {dirtyItems.length > 0 && (
            <button
              type="button"
              onClick={() => void saveAllDirty()}
              className="min-h-[46px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>Save All ({dirtyItems.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleOpenAddModal}
            className="min-h-[46px] px-4 rounded-xl bg-mtech hover:bg-mtech-dark text-white text-sm font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Item</span>
          </button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white rounded-2xl border border-silver-1/80 p-3 space-y-2.5">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter items to edit…"
              className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-slate-50 border border-silver-1 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-mtech"
            />
          </div>

          <select
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            aria-label="Filter par editor by course"
            className="min-h-[44px] px-3.5 rounded-xl bg-slate-50 border border-silver-1 text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-mtech"
          >
            <option value="all">All Categories ({activeItems.length})</option>
            {courses.map((c) => {
              const count = activeItems.filter((i) => i.courseId === c.id).length;
              return (
                <option key={c.id} value={c.id}>
                  {c.name} ({count})
                </option>
              );
            })}
          </select>
        </div>

        {/* Wrapped 1-Tap Course Pills — all 10 categories visible without hunting */}
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={() => setCourseFilter('all')}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              courseFilter === 'all'
                ? 'bg-mtech text-white'
                : 'bg-[#F2F2F3] text-slate-700 hover:bg-silver-2'
            }`}
          >
            All ({activeItems.length})
          </button>
          {courses.map((c) => {
            const count = activeItems.filter((i) => i.courseId === c.id).length;
            const active = courseFilter === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setCourseFilter(c.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  active
                    ? 'bg-mtech text-white'
                    : count === 0
                      ? 'bg-amber-50 border border-amber-200 text-amber-900 hover:bg-amber-100'
                      : 'bg-[#F2F2F3] text-slate-700 hover:bg-silver-2'
                }`}
              >
                {c.name} ({count})
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-silver-2">
          <button
            type="button"
            onClick={() => setMissingMinOnly((v) => !v)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
              missingMinOnly
                ? 'bg-mtech border-mtech text-white'
                : 'bg-slate-50 border-silver-2 text-slate-600 hover:border-mtech'
            }`}
          >
            Missing Min Needed ({activeItems.filter((i) => i.minimumNeeded === null).length})
          </button>

          <button
            type="button"
            onClick={() => setUncountedOnly((v) => !v)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
              uncountedOnly
                ? 'bg-mtech border-mtech text-white'
                : 'bg-slate-50 border-silver-2 text-slate-600 hover:border-mtech'
            }`}
          >
            Uncounted On Hand ({activeItems.filter((i) => i.amountOnHand === null).length})
          </button>

          <select
            value={vendorFilter}
            onChange={(e) =>
              setVendorFilter(e.target.value as 'all' | 'mckesson' | 'amazon' | 'unassigned')
            }
            aria-label="Filter by vendor"
            className="px-3 py-1.5 rounded-xl bg-slate-50 border border-silver-2 text-xs font-bold text-slate-700 cursor-pointer"
          >
            <option value="all">All Vendors</option>
            <option value="mckesson">
              McKesson ({activeItems.filter((i) => i.vendor === 'mckesson').length})
            </option>
            <option value="amazon">
              Amazon ({activeItems.filter((i) => i.vendor === 'amazon').length})
            </option>
            <option value="unassigned">
              No Vendor Yet (
              {
                activeItems.filter((i) => i.vendor !== 'mckesson' && i.vendor !== 'amazon')
                  .length
              }
              )
            </option>
          </select>

          <span className="text-xs text-slate-500 ml-auto font-medium">
            {filteredItems.length} rows
          </span>
        </div>
      </div>

      {/* Editable Rows */}
      {filteredItems.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-3">
          <p className="text-base font-bold text-slate-800">
            No items in this view yet.
          </p>
          <p className="text-sm text-slate-500">
            Tap &ldquo;Add Item&rdquo; to populate supplies for this course tab.
          </p>
          <button
            type="button"
            onClick={handleOpenAddModal}
            className="min-h-[46px] px-5 rounded-xl bg-mtech hover:bg-mtech-dark text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add First Item
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredItems.map((item) => {
            const row = getRowValues(item);
            const dirty = isRowDirty(item);
            const isSaving = Boolean(savingIds[item.id]);

            return (
              <div
                key={item.id}
                className={`rounded-2xl border p-3.5 transition ${
                  dirty
                    ? 'bg-mtech-soft/75 border-mtech-border shadow-xs'
                    : 'bg-white border-silver-1/70'
                }`}
              >
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-end">
                  {/* Course + Item Name */}
                  <div className="lg:col-span-4 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        {item.courseName}
                      </span>
                      {dirty && (
                        <span className="text-[11px] font-bold text-mtech">
                          Unsaved changes
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      value={row.name}
                      onChange={(e) => updateDraft(item, 'name', e.target.value)}
                      aria-label="Item name"
                      className="w-full min-h-[44px] px-3 rounded-xl bg-white border border-silver-1 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-mtech"
                    />
                  </div>

                  {/* Amount on Hand */}
                  <div className="grid grid-cols-2 lg:col-span-3 gap-2">
                    <div className="space-y-1">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        On Hand
                      </label>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="0"
                        value={row.amountOnHand}
                        onChange={(e) => updateDraft(item, 'amountOnHand', e.target.value)}
                        placeholder="Blank"
                        className="w-full min-h-[44px] px-3 rounded-xl bg-white border border-silver-1 text-sm font-bold text-center text-slate-900 focus:outline-none focus:ring-2 focus:ring-mtech"
                      />
                    </div>

                    {/* Minimum Needed */}
                    <div className="space-y-1">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Min Needed
                      </label>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="0"
                        value={row.minimumNeeded}
                        onChange={(e) => updateDraft(item, 'minimumNeeded', e.target.value)}
                        placeholder="Set par"
                        className="w-full min-h-[44px] px-3 rounded-xl bg-white border border-silver-1 text-sm font-bold text-center text-slate-900 focus:outline-none focus:ring-2 focus:ring-mtech"
                      />
                    </div>
                  </div>

                  {/* Package / Ordering Notes */}
                  <div className="lg:col-span-3 space-y-1">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Package / Ordering Notes
                    </label>
                    <input
                      type="text"
                      value={row.packageNotes}
                      onChange={(e) => updateDraft(item, 'packageNotes', e.target.value)}
                      placeholder="e.g., 200/box, ordered by case"
                      className="w-full min-h-[44px] px-3 rounded-xl bg-white border border-silver-1 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-mtech"
                    />
                  </div>

                  {/* Save + Scan Barcode + Archive Buttons */}
                  <div className="lg:col-span-2 flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setScanTarget({ kind: 'existing', item })}
                      className={`h-11 px-2.5 rounded-xl border text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer transition ${
                        (item.barcodes?.length ?? 0) > 0
                          ? 'bg-mtech-soft border-mtech-border text-mtech'
                          : 'bg-white border-silver-1 text-slate-600 hover:border-mtech hover:text-mtech'
                      }`}
                      title="Scan & link barcode to this supply"
                      aria-label={`Scan barcode for ${item.name}`}
                    >
                      <ScanBarcode className="w-4 h-4" />
                      {(item.barcodes?.length ?? 0) > 0 && (
                        <span>{item.barcodes!.length}</span>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={!dirty || isSaving}
                      onClick={() => void saveSingleRow(item)}
                      className={`flex-1 lg:flex-none min-h-[44px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition cursor-pointer ${
                        dirty
                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'
                          : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      <Check className="w-4 h-4" />
                      <span>{isSaving ? 'Saving' : 'Save'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleArchive(item)}
                      className="w-10 h-11 rounded-xl border border-slate-200 hover:border-rose-300 hover:bg-rose-50 text-slate-400 hover:text-rose-600 flex items-center justify-center shrink-0 cursor-pointer"
                      title="Archive item"
                      aria-label={`Archive ${item.name}`}
                    >
                      <Archive className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Vendor, McKesson Item # / ASIN, and Product Link sub-row */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 mt-2.5 pt-2.5 border-t border-silver-2/80">
                  <div className="sm:col-span-3">
                    <select
                      value={row.vendor}
                      onChange={(e) =>
                        updateDraft(item, 'vendor', e.target.value as PreferredVendor)
                      }
                      aria-label={`Vendor for ${item.name}`}
                      className="w-full min-h-[38px] px-2.5 rounded-lg bg-white border border-silver-1 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-mtech"
                    >
                      <option value="">Vendor: Unassigned</option>
                      <option value="mckesson">McKesson</option>
                      <option value="amazon">Amazon</option>
                      <option value="other">Other Vendor</option>
                    </select>
                  </div>

                  <div className="sm:col-span-4">
                    <input
                      type="text"
                      value={row.vendorSku}
                      onChange={(e) => updateDraft(item, 'vendorSku', e.target.value)}
                      placeholder="McKesson Item # or Amazon ASIN"
                      aria-label={`Vendor SKU for ${item.name}`}
                      className="w-full min-h-[38px] px-2.5 rounded-lg bg-white border border-silver-1 text-xs font-mono font-medium text-slate-800 placeholder:font-sans focus:outline-none focus:ring-2 focus:ring-mtech"
                    />
                  </div>

                  <div className="sm:col-span-5">
                    <input
                      type="url"
                      value={row.vendorUrl}
                      onChange={(e) => updateDraft(item, 'vendorUrl', e.target.value)}
                      placeholder="Direct product URL (optional — mms.mckesson.com or amazon.com)"
                      aria-label={`Product URL for ${item.name}`}
                      className="w-full min-h-[38px] px-2.5 rounded-lg bg-white border border-silver-1 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-mtech"
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add New Item Modal */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Add New Supply Item"
        >
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 bg-mtech text-white flex items-center justify-between border-b-2 border-silver-1/40">
              <h3 className="text-base font-bold">Add New Lab Supply Item</h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="w-9 h-9 rounded-xl hover:bg-white/15 flex items-center justify-center cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddItemSubmit} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Course / Category
                </label>
                <select
                  value={newCourseId}
                  onChange={(e) => setNewCourseId(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-silver-1 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-mtech"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Item Name *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g., Sterile dressing tray"
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-silver-1 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-mtech"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Amount on Hand
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    value={newAoh}
                    onChange={(e) => setNewAoh(e.target.value)}
                    placeholder="Optional"
                    className="w-full min-h-[46px] px-3.5 rounded-xl border border-silver-1 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-mtech"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Minimum Needed
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    value={newMin}
                    onChange={(e) => setNewMin(e.target.value)}
                    placeholder="Par level"
                    className="w-full min-h-[46px] px-3.5 rounded-xl border border-silver-1 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-mtech"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Package / Ordering Notes
                </label>
                <input
                  type="text"
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  placeholder="e.g., 50 per vial, ordered by case, vendor SKU"
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-silver-1 text-sm focus:outline-none focus:ring-2 focus:ring-mtech"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Preferred Vendor
                  </label>
                  <select
                    value={newVendor}
                    onChange={(e) => setNewVendor(e.target.value as PreferredVendor)}
                    className="w-full min-h-[46px] px-3 rounded-xl border border-silver-1 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-mtech"
                  >
                    <option value="">Unassigned</option>
                    <option value="mckesson">McKesson</option>
                    <option value="amazon">Amazon</option>
                    <option value="other">Other Vendor</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Item # / ASIN
                  </label>
                  <input
                    type="text"
                    value={newVendorSku}
                    onChange={(e) => setNewVendorSku(e.target.value)}
                    placeholder="e.g., 1145689"
                    className="w-full min-h-[46px] px-3 rounded-xl border border-silver-1 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-mtech"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Direct Product Link (Optional)
                </label>
                <input
                  type="url"
                  value={newVendorUrl}
                  onChange={(e) => setNewVendorUrl(e.target.value)}
                  placeholder="https://mms.mckesson.com/... or https://amazon.com/..."
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-silver-1 text-sm focus:outline-none focus:ring-2 focus:ring-mtech"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Barcode (Optional)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newBarcode}
                    onChange={(e) => setNewBarcode(e.target.value)}
                    placeholder="Scan or type box barcode"
                    className="flex-1 min-h-[46px] px-3.5 rounded-xl border border-silver-1 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-mtech"
                  />
                  <button
                    type="button"
                    onClick={() => setScanTarget({ kind: 'new' })}
                    className="min-h-[46px] px-3.5 rounded-xl bg-mtech-soft hover:bg-mtech-tint border border-mtech-border text-mtech text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <ScanBarcode className="w-4 h-4" />
                    <span>Scan</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="flex-1 min-h-[48px] rounded-xl border border-silver-1 text-slate-700 font-semibold text-sm cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!newName.trim() || adding}
                  className="flex-[1.4] min-h-[48px] rounded-xl bg-mtech hover:bg-mtech-dark text-white font-bold text-sm cursor-pointer disabled:opacity-50"
                >
                  {adding ? 'Adding…' : 'Add to Inventory'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <BarcodeScannerModal
        open={Boolean(scanTarget)}
        mode="capture"
        targetItemName={
          scanTarget?.kind === 'existing' ? scanTarget.item.name : newName || 'New Item'
        }
        onClose={() => setScanTarget(null)}
        onCaptureCode={async (code) => {
          if (!scanTarget) return;
          if (scanTarget.kind === 'new') {
            setNewBarcode(code);
            onToast(`Captured barcode ${code}.`);
          } else {
            await linkBarcode(scanTarget.item.id, code);
            onToast(`Linked barcode ${code} to ${scanTarget.item.name}.`);
          }
        }}
      />
    </div>
  );
}
