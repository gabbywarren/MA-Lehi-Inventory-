import type {
  InventoryItem,
  PreferredVendor,
  SpecialOrderRequest,
} from '../types/inventory';

export function getVendorLabel(vendor?: PreferredVendor): string {
  switch (vendor) {
    case 'mckesson':
      return 'McKesson';
    case 'amazon':
      return 'Amazon';
    case 'other':
      return 'Other Vendor';
    default:
      return 'Unassigned';
  }
}

export function getVendorBadgeClasses(vendor?: PreferredVendor): string {
  switch (vendor) {
    case 'mckesson':
      return 'bg-blue-100 text-blue-900 border border-blue-200';
    case 'amazon':
      return 'bg-slate-900 text-amber-300 border border-slate-700';
    case 'other':
      return 'bg-[#F2F2F3] text-slate-700 border border-silver-1';
    default:
      return 'bg-slate-100 text-slate-500 border border-slate-200';
  }
}

export function normalizeUrl(raw?: string): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

/**
 * Returns the best direct product or search URL for McKesson SupplyManager or Amazon.
 */
export function buildVendorUrl(params: {
  vendor: PreferredVendor;
  vendorSku?: string;
  vendorUrl?: string;
  itemName: string;
}): string | null {
  const direct = normalizeUrl(params.vendorUrl);
  if (direct) return direct;

  const sku = (params.vendorSku ?? '').trim();
  const query = encodeURIComponent(sku || params.itemName.trim());

  if (params.vendor === 'mckesson') {
    return `https://mms.mckesson.com/catalog?query=${query}`;
  }
  if (params.vendor === 'amazon') {
    // Standard 10-character Amazon ASIN opens the exact product page directly
    if (/^[A-Z0-9]{10}$/i.test(sku)) {
      return `https://www.amazon.com/dp/${sku.toUpperCase()}`;
    }
    return `https://www.amazon.com/s?k=${query}`;
  }
  return null;
}

/**
 * Formats McKesson-assigned items into a clean paste-ready block for McKesson SupplyManager Quick Add.
 */
export function formatMcKessonQuickAdd(
  items: InventoryItem[],
  specialRequests: SpecialOrderRequest[] = [],
): { text: string; count: number } {
  const mckItems = items.filter((i) => i.vendor === 'mckesson');
  const mckSpecial = specialRequests.filter((r) => r.preferredVendor === 'mckesson');

  const lines: string[] = [];
  for (const item of mckItems) {
    const sku = item.vendorSku?.trim() || 'NO-ITEM-#';
    const suggestedQty =
      item.minimumNeeded !== null && item.amountOnHand !== null
        ? Math.max(1, item.minimumNeeded - item.amountOnHand)
        : 1;
    const notes = item.packageNotes ? ` (${item.packageNotes})` : '';
    lines.push(`${sku}\t${suggestedQty}\t${item.name}${notes} [${item.courseName}]`);
  }
  for (const req of mckSpecial) {
    const qty = req.quantityNeeded || '1';
    const notes = req.brandOrLinkNotes ? ` — ${req.brandOrLinkNotes}` : '';
    lines.push(`SPECIAL\t${qty}\t${req.itemName}${notes}`);
  }

  return {
    text: lines.join('\n'),
    count: mckItems.length + mckSpecial.length,
  };
}
