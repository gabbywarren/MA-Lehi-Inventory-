import React, { useState } from 'react';
import {
  MessageSquarePlus,
  ScanBarcode,
  Send,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import type { InventoryItem } from '../types/inventory';

interface ItemNotesModalProps {
  item: InventoryItem | null;
  onClose: () => void;
  onAddNote: (itemId: string, text: string) => Promise<void>;
  onDeleteNote: (itemId: string, noteId: string) => Promise<void>;
  onRequestScanBarcode: (item: InventoryItem) => void;
  onRemoveBarcode: (itemId: string, barcode: string) => Promise<void>;
}

const QUICK_PROMPTS = [
  'Prefer specific brand: ',
  'Need specific size/gauge: ',
  'Need latex-free version',
  'Running low in Lab ',
];

export function ItemNotesModal({
  item,
  onClose,
  onAddNote,
  onDeleteNote,
  onRequestScanBarcode,
  onRemoveBarcode,
}: ItemNotesModalProps) {
  const [noteText, setNoteText] = useState('');
  const [saving, setSaving] = useState(false);

  if (!item) return null;

  const notes = item.instructorNotes ?? [];
  const barcodes = item.barcodes ?? [];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    setSaving(true);
    try {
      await onAddNote(item.id, noteText);
      setNoteText('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Supply Notes and Barcodes"
    >
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-silver-1 overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 bg-mtech text-white flex items-center justify-between border-b-2 border-silver-1/40">
          <div className="flex items-center gap-2.5 min-w-0">
            <StickyNote className="w-5 h-5 text-silver-2 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base font-bold truncate">{item.name}</h2>
              <p className="text-xs text-silver-2/90 truncate">
                {item.courseName} · Instructor Brand/Type Notes &amp; Barcodes
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-xl hover:bg-white/15 flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Close notes"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          {/* Existing Pack / Vendor Notes from Excel */}
          {item.packageNotes && (
            <div className="rounded-xl bg-[#F2F2F3] border border-silver-1 px-3.5 py-2.5 text-xs text-slate-800">
              <span className="font-bold uppercase tracking-wider text-mtech mr-1.5">
                Pack / Ordering Info:
              </span>
              <span className="font-semibold">{item.packageNotes}</span>
            </div>
          )}

          {/* Add New Instructor Note Form */}
          <form onSubmit={handleSubmit} className="space-y-2.5">
            <label className="text-xs font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
              <MessageSquarePlus className="w-4 h-4 text-mtech" />
              <span>Add Instructor Note (Brand, Type, or Request)</span>
            </label>

            {/* Quick tap starters for iPads */}
            <div className="flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((starter) => (
                <button
                  key={starter}
                  type="button"
                  onClick={() => setNoteText((prev) => (prev ? `${prev} ${starter}` : starter))}
                  className="px-2.5 py-1 rounded-lg bg-[#F2F2F3] hover:bg-mtech-soft hover:text-mtech border border-silver-2 text-[11px] font-semibold text-slate-700 transition cursor-pointer"
                >
                  + {starter.trim()}
                </button>
              ))}
            </div>

            <textarea
              rows={3}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder='e.g., "Please order BD Insyte 22G winged catheters — McKesson brand leaks"'
              className="w-full p-3 rounded-xl border border-silver-1 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-mtech resize-none"
            />

            <button
              type="submit"
              disabled={!noteText.trim() || saving}
              className="w-full min-h-[46px] rounded-xl bg-mtech hover:bg-mtech-dark text-white text-sm font-bold flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-40"
            >
              <Send className="w-4 h-4" />
              <span>{saving ? 'Saving Note…' : 'Save Instructor Note'}</span>
            </button>
          </form>

          {/* Saved Notes List */}
          <section className="space-y-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
              Saved Instructor Notes ({notes.length})
            </h3>
            {notes.length === 0 ? (
              <p className="text-xs text-slate-400 italic bg-[#F6F6F7] border border-silver-2 rounded-xl p-3.5 text-center">
                No instructor brand/type notes yet for this supply.
              </p>
            ) : (
              <div className="space-y-2">
                {notes.map((n) => (
                  <div
                    key={n.id}
                    className="rounded-xl bg-amber-50/70 border border-amber-200 p-3 flex items-start justify-between gap-2.5"
                  >
                    <div className="space-y-1 min-w-0">
                      <p className="text-sm font-medium text-slate-900 break-words">
                        {n.text}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        <strong className="text-slate-700">{n.authorName}</strong> ({n.authorGroup}) ·{' '}
                        {new Date(n.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onDeleteNote(item.id, n.id)}
                      className="w-8 h-8 rounded-lg hover:bg-red-100 text-slate-400 hover:text-red-600 flex items-center justify-center shrink-0 cursor-pointer"
                      title="Delete note"
                      aria-label="Delete note"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Linked Barcodes Section */}
          <section className="pt-3 border-t border-silver-2 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <ScanBarcode className="w-4 h-4 text-mtech" />
                <span>Linked Barcodes ({barcodes.length})</span>
              </h3>
              <button
                type="button"
                onClick={() => onRequestScanBarcode(item)}
                className="px-3 py-1.5 rounded-xl bg-mtech-soft hover:bg-mtech-tint border border-mtech-border text-mtech text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <ScanBarcode className="w-3.5 h-3.5" />
                <span>Scan / Link Barcode</span>
              </button>
            </div>

            {barcodes.length === 0 ? (
              <p className="text-xs text-slate-400 italic">
                No barcodes linked yet. Tap &ldquo;Scan / Link Barcode&rdquo; to attach this box&apos;s barcode for instant scanning.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {barcodes.map((code) => (
                  <span
                    key={code}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F2F2F3] border border-silver-1 text-xs font-mono font-bold text-slate-800"
                  >
                    <span>{code}</span>
                    <button
                      type="button"
                      onClick={() => void onRemoveBarcode(item.id, code)}
                      className="text-slate-400 hover:text-red-600 cursor-pointer"
                      aria-label={`Remove barcode ${code}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
