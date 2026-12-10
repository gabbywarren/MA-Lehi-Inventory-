import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Keyboard,
  Link2,
  ScanBarcode,
  Search,
  X,
} from 'lucide-react';
import type { InventoryItem } from '../types/inventory';

interface BarcodeScannerModalProps {
  open: boolean;
  /** 'lookup' scans to find or link any supply; 'capture' returns the raw scanned code for a specific item */
  mode: 'lookup' | 'capture';
  targetItemName?: string;
  items?: InventoryItem[];
  onClose: () => void;
  onCaptureCode?: (barcode: string) => void | Promise<void>;
  onLookupMatched?: (matchedItems: InventoryItem[], barcode: string) => void;
  onLinkNewBarcode?: (itemId: string, barcode: string) => Promise<void>;
}

const SCANNER_ELEMENT_ID = 'mtech-html5-barcode-reader';

export function BarcodeScannerModal({
  open,
  mode,
  targetItemName,
  items = [],
  onClose,
  onCaptureCode,
  onLookupMatched,
  onLinkNewBarcode,
}: BarcodeScannerModalProps) {
  const [cameraState, setCameraState] = useState<'idle' | 'starting' | 'active' | 'error'>(
    'idle',
  );
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [unmatchedCode, setUnmatchedCode] = useState<string | null>(null);
  const [linkSearch, setLinkSearch] = useState('');
  const [linkingId, setLinkingId] = useState<string | null>(null);

  const scannerRef = useRef<{
    stop: () => Promise<void>;
    clear: () => void;
  } | null>(null);
  const handledCodeRef = useRef<boolean>(false);

  const stopScanner = async () => {
    const instance = scannerRef.current;
    scannerRef.current = null;
    if (!instance) return;
    try {
      await instance.stop();
    } catch {
      // Scanner may already be stopped
    }
    try {
      instance.clear();
    } catch {
      // Ignore cleanup errors
    }
  };

  const handleDetectedCode = async (rawCode: string) => {
    const clean = rawCode.trim();
    if (!clean) return;
    await stopScanner();
    setCameraState('idle');

    if (mode === 'capture') {
      await onCaptureCode?.(clean);
      onClose();
      return;
    }

    // Lookup mode: find active supplies containing this barcode
    const active = items.filter((i) => !i.archived);
    const matches = active.filter((i) =>
      (i.barcodes ?? []).some((b) => b.toLowerCase() === clean.toLowerCase()),
    );

    if (matches.length > 0) {
      onLookupMatched?.(matches, clean);
      onClose();
    } else {
      setUnmatchedCode(clean);
      setLinkSearch('');
    }
  };

  // Start camera automatically when modal opens (unless currently in unmatched-linking step)
  useEffect(() => {
    if (!open) {
      void stopScanner();
      setCameraState('idle');
      setCameraError(null);
      setManualCode('');
      setUnmatchedCode(null);
      setLinkSearch('');
      handledCodeRef.current = false;
      return;
    }

    if (unmatchedCode) return;

    let cancelled = false;
    handledCodeRef.current = false;

    const startCamera = async () => {
      setCameraState('starting');
      setCameraError(null);

      try {
        const mod = await import('html5-qrcode');
        if (cancelled) return;

        const { Html5Qrcode, Html5QrcodeSupportedFormats } = mod;
        const container = document.getElementById(SCANNER_ELEMENT_ID);
        if (!container) return;

        const formatsToSupport = [
          Html5QrcodeSupportedFormats.UPC_A,
          Html5QrcodeSupportedFormats.UPC_E,
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.EAN_8,
          Html5QrcodeSupportedFormats.CODE_128,
          Html5QrcodeSupportedFormats.CODE_39,
          Html5QrcodeSupportedFormats.ITF,
          Html5QrcodeSupportedFormats.DATA_MATRIX,
          Html5QrcodeSupportedFormats.QR_CODE,
        ];

        const html5QrCode = new Html5Qrcode(SCANNER_ELEMENT_ID, {
          formatsToSupport,
          verbose: false,
        });
        scannerRef.current = html5QrCode;

        await html5QrCode.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: { width: 260, height: 150 },
            aspectRatio: 1.5,
          },
          (decodedText: string) => {
            if (handledCodeRef.current) return;
            handledCodeRef.current = true;
            void handleDetectedCode(decodedText);
          },
          () => {
            // Ignore per-frame decode misses
          },
        );

        if (!cancelled) {
          setCameraState('active');
        }
      } catch (err) {
        if (cancelled) return;
        setCameraState('error');
        const message =
          err instanceof Error
            ? err.message
            : 'Camera access was blocked or no camera was detected.';
        setCameraError(message);
      }
    };

    const timer = window.setTimeout(() => {
      void startCamera();
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      void stopScanner();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, unmatchedCode]);

  const linkCandidates = useMemo(() => {
    if (!unmatchedCode) return [];
    const active = items.filter((i) => !i.archived);
    const q = linkSearch.trim().toLowerCase();
    const list = q
      ? active.filter((i) =>
          `${i.name} ${i.courseName} ${i.packageNotes}`.toLowerCase().includes(q),
        )
      : active;
    return list.slice(0, 40);
  }, [items, linkSearch, unmatchedCode]);

  if (!open) return null;

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    await handleDetectedCode(manualCode);
  };

  const handleLinkToItem = async (item: InventoryItem) => {
    if (!unmatchedCode || !onLinkNewBarcode) return;
    setLinkingId(item.id);
    try {
      await onLinkNewBarcode(item.id, unmatchedCode);
      onLookupMatched?.(
        [{ ...item, barcodes: [...(item.barcodes ?? []), unmatchedCode] }],
        unmatchedCode,
      );
      onClose();
    } finally {
      setLinkingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Scan Supply Barcode"
    >
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-silver-1 overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 bg-mtech text-white flex items-center justify-between border-b-2 border-silver-1/40">
          <div className="flex items-center gap-2.5 min-w-0">
            <ScanBarcode className="w-6 h-6 text-silver-2 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base font-bold truncate">
                {mode === 'capture'
                  ? `Scan Barcode for ${targetItemName ?? 'Supply'}`
                  : unmatchedCode
                    ? 'Link Scanned Barcode'
                    : 'Scan Supply Barcode'}
              </h2>
              <p className="text-xs text-silver-2/90 truncate">
                {mode === 'capture'
                  ? 'Point camera at box barcode or use a USB scanner'
                  : unmatchedCode
                    ? 'Pick the lab supply that matches this box'
                    : 'Scan a box to jump straight to that supply or link a new barcode'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              void stopScanner();
              onClose();
            }}
            className="w-10 h-10 rounded-xl hover:bg-white/15 flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Close scanner"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {unmatchedCode ? (
            /* Step 2 (Unmatched barcode): Link to any of the 238 existing supplies */
            <div className="space-y-3.5">
              <div className="rounded-2xl bg-mtech-soft border border-mtech-border p-3.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-mtech">
                    Scanned Barcode (Not Linked Yet)
                  </p>
                  <p className="text-base font-mono font-extrabold text-slate-900 break-all">
                    {unmatchedCode}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setUnmatchedCode(null)}
                  className="px-3 py-1.5 rounded-xl bg-white border border-silver-1 text-xs font-bold text-slate-700 hover:border-mtech shrink-0 cursor-pointer"
                >
                  Scan Again
                </button>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Choose which supply this barcode belongs to:
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    autoFocus
                    value={linkSearch}
                    onChange={(e) => setLinkSearch(e.target.value)}
                    placeholder="Search supply name or course (e.g. Alcohol wipes, gloves)…"
                    className="w-full min-h-[46px] pl-10 pr-4 rounded-xl border border-silver-1 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-mtech"
                  />
                </div>
              </div>

              <div className="max-h-[300px] overflow-y-auto space-y-1.5 pr-0.5">
                {linkCandidates.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={linkingId === item.id}
                    onClick={() => void handleLinkToItem(item)}
                    className="w-full min-h-[54px] px-3.5 py-2.5 rounded-xl bg-[#F6F6F7] hover:bg-mtech-soft border border-silver-2 hover:border-mtech text-left flex items-center justify-between gap-3 transition cursor-pointer disabled:opacity-50"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {item.name}
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        {item.courseName}
                        {item.packageNotes ? ` · ${item.packageNotes}` : ''}
                      </p>
                    </div>
                    <span className="px-2.5 py-1.5 rounded-lg bg-mtech text-white text-xs font-bold flex items-center gap-1 shrink-0">
                      <Link2 className="w-3.5 h-3.5" />
                      <span>{linkingId === item.id ? 'Linking…' : 'Link'}</span>
                    </span>
                  </button>
                ))}
                {linkCandidates.length === 0 && (
                  <p className="text-xs text-slate-500 text-center py-6">
                    No supplies match &ldquo;{linkSearch}&rdquo;.
                  </p>
                )}
              </div>
            </div>
          ) : (
            /* Step 1: Live Camera Viewfinder + USB/Manual Input */
            <>
              <div className="relative rounded-2xl overflow-hidden bg-slate-950 border border-silver-1 min-h-[220px] flex flex-col items-center justify-center">
                <div id={SCANNER_ELEMENT_ID} className="w-full" />

                {cameraState === 'starting' && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/90 bg-slate-950/90 p-4 text-center">
                    <Camera className="w-7 h-7 animate-pulse text-silver-2" />
                    <p className="text-xs font-semibold">Starting camera…</p>
                  </div>
                )}

                {cameraState === 'error' && (
                  <div className="p-5 text-center space-y-2 text-slate-200">
                    <CameraOff className="w-8 h-8 text-silver-1 mx-auto" />
                    <p className="text-sm font-bold text-white">
                      Camera scanner unavailable on this device/browser
                    </p>
                    <p className="text-xs text-slate-300 max-w-sm mx-auto leading-relaxed">
                      {cameraError}
                    </p>
                    <p className="text-xs text-silver-2 pt-1">
                      You can still use a USB/Bluetooth barcode scanner or type the barcode numbers below.
                    </p>
                  </div>
                )}
              </div>

              {cameraState === 'active' && (
                <p className="text-xs text-center text-slate-500 font-medium flex items-center justify-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  Hold the box barcode steady inside the frame (UPC, EAN, Code-128, or QR)
                </p>
              )}

              {/* USB/Bluetooth Scanner or Manual Entry Fallback */}
              <form
                onSubmit={handleManualSubmit}
                className="rounded-2xl bg-[#F6F6F7] border border-silver-2 p-3.5 space-y-2"
              >
                <label className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <Keyboard className="w-4 h-4 text-mtech" />
                  <span>USB / Bluetooth Scanner or Type Barcode</span>
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={manualCode}
                    onChange={(e) => setManualCode(e.target.value)}
                    placeholder="Scan with gun or enter barcode digits…"
                    className="flex-1 min-h-[46px] px-3.5 rounded-xl bg-white border border-silver-1 text-sm font-mono font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-mtech"
                  />
                  <button
                    type="submit"
                    disabled={!manualCode.trim()}
                    className="min-h-[46px] px-4 rounded-xl bg-mtech hover:bg-mtech-dark text-white text-xs font-bold shrink-0 cursor-pointer disabled:opacity-40"
                  >
                    {mode === 'capture' ? 'Attach' : 'Find'}
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
