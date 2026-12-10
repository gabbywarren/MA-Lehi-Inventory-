import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  PackageCheck,
  PlusCircle,
  RotateCcw,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { useInventory } from '../context/InventoryContext';
import {
  buildVendorUrl,
  getVendorBadgeClasses,
  getVendorLabel,
} from '../lib/vendors';
import type { PreferredVendor, SpecialOrderRequest } from '../types/inventory';

interface SpecialRequestsSectionProps {
  onToast: (message: string) => void;
}

export function SpecialRequestsSection({ onToast }: SpecialRequestsSectionProps) {
  const {
    specialRequests,
    isCoordinator,
    addSpecialRequest,
    toggleSpecialRequestUrgent,
    markSpecialRequestOrdered,
    markSpecialRequestReceived,
    reopenSpecialRequest,
    deleteSpecialRequest,
  } = useInventory();

  const [itemName, setItemName] = useState('');
  const [quantityNeeded, setQuantityNeeded] = useState('');
  const [reason, setReason] = useState('');
  const [brandOrLinkNotes, setBrandOrLinkNotes] = useState('');
  const [preferredVendor, setPreferredVendor] = useState<PreferredVendor>('');
  const [isUrgent, setIsUrgent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showReceived, setShowReceived] = useState(false);

  const activeRequests = useMemo(() => {
    return specialRequests
      .filter((r) => r.status !== 'received')
      .sort((a, b) => {
        const rank = (r: SpecialOrderRequest) => {
          if (r.status === 'requested' && r.isUrgent) return 0;
          if (r.status === 'requested') return 1;
          return 2;
        };
        const diff = rank(a) - rank(b);
        if (diff !== 0) return diff;
        return b.requestedAt.localeCompare(a.requestedAt);
      });
  }, [specialRequests]);

  const receivedRequests = useMemo(
    () =>
      specialRequests
        .filter((r) => r.status === 'received')
        .sort((a, b) => (b.receivedAt ?? b.updatedAt).localeCompare(a.receivedAt ?? a.updatedAt)),
    [specialRequests],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemName.trim() || !reason.trim()) return;
    setSubmitting(true);
    try {
      const created = await addSpecialRequest({
        itemName,
        quantityNeeded,
        reason,
        brandOrLinkNotes,
        preferredVendor,
        isUrgent,
      });
      setItemName('');
      setQuantityNeeded('');
      setReason('');
      setBrandOrLinkNotes('');
      setPreferredVendor('');
      setIsUrgent(false);
      onToast(`Requested "${created.itemName}" — added to Gabby's Order Summary.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to submit request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Request Anything Not in General/Lab Supplies Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-3xl border border-silver-1 shadow-2xs overflow-hidden"
      >
        <div className="px-5 py-3.5 bg-mtech text-white border-b-2 border-silver-1/40 flex items-center gap-2.5">
          <ShoppingBag className="w-5 h-5 text-silver-2 shrink-0" />
          <div>
            <h2 className="text-base font-extrabold leading-tight">
              Request Non-Lab / Other Items to Order
            </h2>
            <p className="text-xs text-silver-2/90">
              Need something outside our standard lab inventory (office, classroom, special brand, or one-off supplies)? Submit it directly to Gabby&apos;s order queue.
            </p>
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-6 space-y-1">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                What needs to be ordered? *
              </label>
              <input
                type="text"
                required
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="e.g., Expo dry-erase markers, AA batteries, clipboards"
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-white border border-silver-1 text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-mtech"
              />
            </div>

            <div className="sm:col-span-3 space-y-1">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                Quantity Needed
              </label>
              <input
                type="text"
                value={quantityNeeded}
                onChange={(e) => setQuantityNeeded(e.target.value)}
                placeholder="e.g., 2 packs"
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-white border border-silver-1 text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-mtech"
              />
            </div>

            <div className="sm:col-span-3 space-y-1">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                Vendor (Optional)
              </label>
              <select
                value={preferredVendor}
                onChange={(e) => setPreferredVendor(e.target.value as PreferredVendor)}
                className="w-full min-h-[46px] px-3 rounded-xl bg-white border border-silver-1 text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-mtech"
              >
                <option value="">Any / Unsure</option>
                <option value="amazon">Amazon</option>
                <option value="mckesson">McKesson</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
              Reason / Why is this needed? *
            </label>
            <textarea
              rows={2}
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Current whiteboard markers in Lab 2 are dried out; needed for skills checkoffs next week"
              className="w-full p-3 rounded-xl bg-white border border-silver-1 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-mtech resize-none"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
              Specific Brand, Type, Vendor Link, or Notes (Optional)
            </label>
            <textarea
              rows={2}
              value={brandOrLinkNotes}
              onChange={(e) => setBrandOrLinkNotes(e.target.value)}
              placeholder="e.g., Fine-tip black & blue preferred, or paste Amazon / vendor link"
              className="w-full p-3 rounded-xl bg-white border border-silver-1 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-mtech resize-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label
              className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 select-none cursor-pointer transition border ${
                isUrgent
                  ? 'bg-amber-500 border-amber-600 text-white shadow-xs'
                  : 'bg-[#F6F6F7] border-silver-1 text-slate-700 hover:border-amber-400'
              }`}
            >
              <input
                type="checkbox"
                checked={isUrgent}
                onChange={(e) => setIsUrgent(e.target.checked)}
                className="w-4 h-4 accent-amber-600 rounded cursor-pointer"
              />
              <AlertTriangle className="w-4 h-4" />
              <span>Urgent / Need Immediately</span>
            </label>

            <button
              type="submit"
              disabled={!itemName.trim() || !reason.trim() || submitting}
              className="min-h-[48px] px-5 rounded-xl bg-mtech hover:bg-mtech-dark active:scale-[0.98] text-white text-sm font-bold flex items-center gap-2 shadow-sm transition cursor-pointer disabled:opacity-40"
            >
              <PlusCircle className="w-4 h-4" />
              <span>{submitting ? 'Submitting…' : 'Submit Order Request'}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Active Open Requests */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
            Active Non-Lab Requests ({activeRequests.length})
          </h3>
          <span className="text-xs text-slate-400">
            Visible in Gabby&apos;s Order Summary
          </span>
        </div>

        {activeRequests.length === 0 ? (
          <div className="bg-white rounded-2xl border border-silver-2 p-8 text-center space-y-1.5">
            <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
            <p className="text-sm font-bold text-slate-800">
              No open non-lab order requests right now.
            </p>
            <p className="text-xs text-slate-500">
              Use the form above anytime you need an item that isn&apos;t in the regular lab inventory.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {activeRequests.map((req) => {
              const isOrdered = req.status === 'ordered';
              const isAmber = !isOrdered && req.isUrgent;

              const cardClasses = isOrdered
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
                  className={`relative rounded-2xl border ${cardClasses} shadow-2xs overflow-hidden`}
                >
                  <div className={`absolute inset-y-0 left-0 w-1.5 ${leftBar}`} />
                  <div className="pl-4 pr-3.5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-md bg-mtech text-white text-[10px] font-bold">
                          Other / Special Request
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                            isOrdered
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                              : isAmber
                                ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                : 'bg-rose-100 text-rose-800 border border-rose-200'
                          }`}
                        >
                          {isOrdered ? 'Ordered' : isAmber ? 'Urgent' : 'Needs Order'}
                        </span>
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

                      <h4 className="text-base font-extrabold text-slate-900 break-words">
                        {req.itemName}
                      </h4>

                      {(req.preferredVendor === 'amazon' || req.preferredVendor === 'mckesson') && (
                        <a
                          href={
                            buildVendorUrl({
                              vendor: req.preferredVendor,
                              itemName: req.itemName,
                            }) ?? '#'
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                            req.preferredVendor === 'mckesson'
                              ? 'bg-blue-600 hover:bg-blue-700 text-white'
                              : 'bg-slate-900 hover:bg-slate-800 text-amber-300'
                          }`}
                        >
                          <span>Search {getVendorLabel(req.preferredVendor)}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}

                      {req.reason && (
                        <p className="text-xs font-medium text-slate-900 bg-mtech-soft/80 border border-mtech-border rounded-lg px-2.5 py-1.5 break-words">
                          <span className="font-extrabold uppercase tracking-wider text-[10px] text-mtech mr-1.5">
                            Reason:
                          </span>
                          {req.reason}
                        </p>
                      )}

                      {req.brandOrLinkNotes && (
                        <p className="text-xs font-medium text-slate-800 bg-white/90 border border-silver-1 rounded-lg px-2.5 py-1.5 inline-block break-words">
                          <span className="font-bold uppercase tracking-wider text-[10px] text-slate-500 mr-1.5">
                            Brand / Notes:
                          </span>
                          {req.brandOrLinkNotes}
                        </p>
                      )}

                      <p className="text-xs text-slate-500">
                        Requested by <strong className="text-slate-700">{req.requestedBy}</strong> (
                        {req.requestedByGroup}) · {new Date(req.requestedAt).toLocaleDateString()}
                        {req.orderedBy ? ` · Ordered by ${req.orderedBy}` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {!isOrdered && (
                        <button
                          type="button"
                          onClick={() => void toggleSpecialRequestUrgent(req.id, !req.isUrgent)}
                          className={`min-h-[40px] px-3 rounded-xl border text-xs font-bold flex items-center gap-1 cursor-pointer ${
                            req.isUrgent
                              ? 'bg-amber-100 border-amber-400 text-amber-900'
                              : 'bg-white border-silver-1 text-slate-700 hover:border-amber-400'
                          }`}
                        >
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>{req.isUrgent ? 'Urgent ✓' : 'Urgent'}</span>
                        </button>
                      )}

                      {isCoordinator && !isOrdered && (
                        <button
                          type="button"
                          onClick={async () => {
                            await markSpecialRequestOrdered(req.id);
                            onToast(`Marked "${req.itemName}" as Ordered.`);
                          }}
                          className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <ClipboardCheck className="w-4 h-4" />
                          <span>Mark Ordered</span>
                        </button>
                      )}

                      {isCoordinator && isOrdered && (
                        <button
                          type="button"
                          onClick={async () => {
                            await markSpecialRequestReceived(req.id);
                            onToast(`Marked "${req.itemName}" as Received.`);
                          }}
                          className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <PackageCheck className="w-4 h-4" />
                          <span>Mark Received</span>
                        </button>
                      )}

                      {isCoordinator && (
                        <button
                          type="button"
                          onClick={async () => {
                            if (
                              window.confirm(`Remove special request "${req.itemName}"?`)
                            ) {
                              await deleteSpecialRequest(req.id);
                              onToast(`Removed request "${req.itemName}".`);
                            }
                          }}
                          className="w-10 h-10 rounded-xl bg-white border border-silver-2 hover:border-rose-300 hover:bg-rose-50 text-slate-400 hover:text-rose-600 flex items-center justify-center cursor-pointer"
                          title="Delete request"
                          aria-label={`Delete request ${req.itemName}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Recently Received Non-Lab Requests */}
      {receivedRequests.length > 0 && (
        <section className="space-y-2">
          <button
            type="button"
            onClick={() => setShowReceived((v) => !v)}
            className="text-xs font-bold text-slate-500 hover:text-mtech cursor-pointer"
          >
            {showReceived ? '▾' : '▸'} Recently Received Non-Lab Items ({receivedRequests.length})
          </button>

          {showReceived && (
            <div className="space-y-2">
              {receivedRequests.slice(0, 15).map((req) => (
                <div
                  key={req.id}
                  className="bg-white rounded-xl border border-silver-2 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-slate-800 truncate">
                      {req.itemName}
                      {req.quantityNeeded ? ` (${req.quantityNeeded})` : ''}
                    </p>
                    <p className="text-slate-500">
                      Requested by {req.requestedBy} · Received by {req.receivedBy ?? 'Coordinator'} on{' '}
                      {new Date(req.receivedAt ?? req.updatedAt).toLocaleDateString()}
                    </p>
                  </div>
                  {isCoordinator && (
                    <button
                      type="button"
                      onClick={async () => {
                        await reopenSpecialRequest(req.id);
                        onToast(`Re-opened "${req.itemName}" in To Order.`);
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-silver-1 hover:border-mtech text-slate-600 font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Order Again</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
