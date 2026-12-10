import type { InventoryItem, VisualStatus } from '../types/inventory';

/**
 * Single source of truth for item status color-coding across the entire app:
 * 1. GREEN  (ordered):     Marked "Ordered" by Coordinator
 * 2. AMBER  (urgent):      Marked "Urgent / Need Immediately" (not yet Ordered)
 * 3. RED    (needs_order): Manually flagged "Order", explicitly 0 on hand,
 *                          or numeric amountOnHand <= numeric minimumNeeded
 * 4. NEUTRAL (in_stock):   Above minimum (or uncounted blank) and not flagged
 */
export function getItemVisualStatus(
  item: Pick<InventoryItem, 'amountOnHand' | 'minimumNeeded' | 'orderStatus' | 'isUrgent'>,
): VisualStatus {
  if (item.orderStatus === 'ordered') {
    return 'ordered';
  }
  if (item.isUrgent) {
    return 'urgent';
  }
  if (item.orderStatus === 'order') {
    return 'needs_order';
  }
  if (item.amountOnHand === 0) {
    return 'needs_order';
  }
  if (
    item.amountOnHand !== null &&
    item.minimumNeeded !== null &&
    item.amountOnHand <= item.minimumNeeded
  ) {
    return 'needs_order';
  }
  return 'in_stock';
}

export function isItemToOrder(
  item: Pick<InventoryItem, 'amountOnHand' | 'minimumNeeded' | 'orderStatus' | 'isUrgent' | 'archived'>,
): boolean {
  if (item.archived) return false;
  const status = getItemVisualStatus(item);
  return status === 'urgent' || status === 'needs_order';
}

export function isItemOnOrder(
  item: Pick<InventoryItem, 'orderStatus' | 'archived'>,
): boolean {
  return !item.archived && item.orderStatus === 'ordered';
}

export function getStatusLabel(status: VisualStatus): string {
  switch (status) {
    case 'ordered':
      return 'Ordered';
    case 'urgent':
      return 'Urgent';
    case 'needs_order':
      return 'Needs Order';
    case 'in_stock':
      return 'In Stock';
  }
}

export function getStatusStyles(status: VisualStatus): {
  cardBorder: string;
  cardBg: string;
  leftBar: string;
  badgeBg: string;
  badgeText: string;
  dot: string;
} {
  switch (status) {
    case 'ordered':
      return {
        cardBorder: 'border-emerald-300',
        cardBg: 'bg-emerald-50/60',
        leftBar: 'bg-emerald-500',
        badgeBg: 'bg-emerald-100 border border-emerald-200',
        badgeText: 'text-emerald-800',
        dot: 'bg-emerald-500',
      };
    case 'urgent':
      return {
        cardBorder: 'border-amber-400',
        cardBg: 'bg-amber-50/75',
        leftBar: 'bg-amber-500',
        badgeBg: 'bg-amber-100 border border-amber-300',
        badgeText: 'text-amber-900',
        dot: 'bg-amber-500',
      };
    case 'needs_order':
      return {
        cardBorder: 'border-rose-300',
        cardBg: 'bg-rose-50/65',
        leftBar: 'bg-rose-600',
        badgeBg: 'bg-rose-100 border border-rose-200',
        badgeText: 'text-rose-800',
        dot: 'bg-rose-600',
      };
    case 'in_stock':
      return {
        cardBorder: 'border-slate-200',
        cardBg: 'bg-white',
        leftBar: 'bg-slate-300',
        badgeBg: 'bg-slate-100 border border-slate-200',
        badgeText: 'text-slate-600',
        dot: 'bg-slate-400',
      };
  }
}

export function computeSubtraction(
  currentAmount: number | null,
  takenQty: number,
): {
  newAmount: number;
  effectiveDelta: number;
  wasClamped: boolean;
  wasUncounted: boolean;
} {
  const safeTaken = Math.max(0, Math.floor(takenQty));
  if (currentAmount === null) {
    return {
      newAmount: 0,
      effectiveDelta: -safeTaken,
      wasClamped: safeTaken > 0,
      wasUncounted: true,
    };
  }
  const raw = currentAmount - safeTaken;
  if (raw < 0) {
    return {
      newAmount: 0,
      effectiveDelta: -currentAmount,
      wasClamped: true,
      wasUncounted: false,
    };
  }
  return {
    newAmount: raw,
    effectiveDelta: -safeTaken,
    wasClamped: false,
    wasUncounted: false,
  };
}

export function sortOrderQueue(a: InventoryItem, b: InventoryItem): number {
  const rank = (item: InventoryItem): number => {
    const status = getItemVisualStatus(item);
    if (status === 'urgent') return 0;
    if (status === 'needs_order') return 1;
    if (status === 'ordered') return item.isUrgent ? 2 : 3;
    return 4;
  };
  const diff = rank(a) - rank(b);
  if (diff !== 0) return diff;
  const courseDiff = a.courseName.localeCompare(b.courseName);
  if (courseDiff !== 0) return courseDiff;
  return a.sortOrder - b.sortOrder;
}
