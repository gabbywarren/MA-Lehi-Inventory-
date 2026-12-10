import React, { useEffect, useState } from 'react';
import { PackageCheck, PackagePlus, X } from 'lucide-react';
import type { InventoryItem } from '../types/inventory';

interface ReceiveModalProps {
  item: InventoryItem | null;
  onClose: () => void;
  onConfirm: (itemId: string, arrivedQty: number, note?: string) => Promise<void>;
}

const PRESETS = [1, 5, 10, 25, 50, 100, 200];

export function ReceiveModal({ item, onClose, onConfirm }: ReceiveModalProps) {
  const [qtyStr, setQtyStr] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (item) {
      setQtyStr('');
      setNote('');
      setError(null);
      setSubmitting(false);
    }
  }, [item]);

  if (!item) return null;

  const parsedQty = Number(qtyStr);
  const isValid = Number.isFinite(parsedQty) && parsedQty > 0;
  const currentBase = item.amountOnHand ?? 0;
  const projectedTotal = isValid ? currentBase + Math.floor(parsedQty) : currentBase;

  const handleAddPreset = (amount: number) => {
    const current = Number(qtyStr) || 0;
    setQtyStr(String(current + amount));
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid) {
      setError('Please enter how many units arrived (at least 1).');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onConfirm(item.id, Math.floor(parsedQty), note);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record shipment.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Receive Shipment"
    >
      <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 bg-emerald-700 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <PackageCheck className="w-6 h-6 text-emerald-100" />
            <div>
              <h2 className="text-base font-bold">Receive Shipment</h2>
              <p className="text-xs text-emerald-100">
                Adds stock &amp; clears Ordered / Urgent status
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-xl hover:bg-white/15 flex items-center justify-center cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 space-y-1.5">
            <span className="inline-block px-2 py-0.5 rounded-md bg-slate-200/80 text-slate-700 text-[11px] font-bold uppercase tracking-wide">
              {item.courseName}
            </span>
            <h3 className="text-base font-bold text-slate-900">{item.name}</h3>
            {item.packageNotes && (
              <p className="text-xs font-semibold text-slate-800 bg-[#F2F2F3] border border-silver-1 rounded-lg px-2.5 py-1.5">
                Pack / Ordering Note: {item.packageNotes}
              </p>
            )}
            <div className="flex items-center gap-4 pt-1 text-xs text-slate-600">
              <span>
                Current On Hand:{' '}
                <strong className="text-slate-900">
                  {item.amountOnHand ?? 'Uncounted (0)'}
                </strong>
              </span>
              <span>
                Min Needed:{' '}
                <strong className="text-slate-900">
                  {item.minimumNeeded ?? 'Not set'}
                </strong>
              </span>
            </div>
          </div>

          <div>
            <label className="block text-sm font-bold text-slate-800 mb-1.5">
              How many units arrived?
            </label>
            <input
              type="number"
              inputMode="numeric"
              min="1"
              step="1"
              autoFocus
              value={qtyStr}
              onChange={(e) => {
                setQtyStr(e.target.value);
                setError(null);
              }}
              placeholder="e.g., 200"
              className="w-full min-h-[54px] px-4 rounded-2xl border-2 border-slate-300 focus:border-emerald-600 focus:outline-none text-2xl font-extrabold text-slate-900 text-center"
            />
            {/* Quick-add preset buttons for iPads */}
            <div className="flex flex-wrap gap-1.5 mt-2.5">
              {PRESETS.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => handleAddPreset(n)}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-emerald-100 hover:text-emerald-900 text-slate-700 text-xs font-bold transition cursor-pointer"
                >
                  +{n}
                </button>
              ))}
              {qtyStr && (
                <button
                  type="button"
                  onClick={() => setQtyStr('')}
                  className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition cursor-pointer ml-auto"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Live Stock Preview */}
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 flex items-center justify-between text-sm">
            <span className="text-emerald-900 font-medium">New Amount on Hand:</span>
            <span className="font-extrabold text-emerald-900 text-base">
              {item.amountOnHand ?? 0} + {isValid ? Math.floor(parsedQty) : 0} ={' '}
              {projectedTotal}
            </span>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Optional Shipment Note (vendor / PO / lot)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g., Henry Schein box arrived"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {error && <p className="text-xs font-semibold text-rose-600">{error}</p>}

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[50px] rounded-2xl border border-slate-300 text-slate-700 font-semibold text-sm hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isValid || submitting}
              className="flex-[1.6] min-h-[50px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-md shadow-emerald-900/15 flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
            >
              <PackagePlus className="w-5 h-5" />
              <span>{submitting ? 'Saving…' : 'Receive & Restock'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
