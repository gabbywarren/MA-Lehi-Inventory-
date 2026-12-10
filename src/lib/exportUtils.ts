import * as XLSX from 'xlsx';
import type {
  CourseDoc,
  InventoryItem,
  InventoryTransaction,
  SpecialOrderRequest,
} from '../types/inventory';
import { getItemVisualStatus, getStatusLabel, isItemToOrder, sortOrderQueue } from './status';
import { getVendorLabel } from './vendors';

function dateStamp(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatInstructorNotes(item: InventoryItem): string {
  const notes = item.instructorNotes ?? [];
  if (notes.length === 0) return '';
  return notes.map((n) => `${n.authorName}: ${n.text}`).join(' | ');
}

function formatBarcodes(item: InventoryItem): string {
  return (item.barcodes ?? []).join(', ');
}

/**
 * Exports the Coordinator's active Order List (To Order or On Order) as a vendor-ready CSV.
 */
export function exportOrderListCsv(
  items: InventoryItem[],
  listLabel: 'to-order' | 'on-order' = 'to-order',
  specialRequests: SpecialOrderRequest[] = [],
  vendorSuffix = '',
): void {
  const sorted = [...items].sort(sortOrderQueue);
  const headers = [
    'Vendor',
    'Vendor Item # / ASIN',
    'Course / Category',
    'Item',
    'Amount on Hand',
    'Minimum Needed',
    'Package / Ordering Notes',
    'Instructor Brand / Type Notes',
    'Product Link',
    'Barcodes',
    'Urgent',
    'Status',
    'Flagged By',
    'Ordered By',
  ];

  const itemRows = sorted.map((item) => {
    const status = getItemVisualStatus(item);
    return [
      getVendorLabel(item.vendor),
      item.vendorSku ?? '',
      item.courseName,
      item.name,
      item.amountOnHand ?? '',
      item.minimumNeeded ?? '',
      item.packageNotes,
      formatInstructorNotes(item),
      item.vendorUrl ?? '',
      formatBarcodes(item),
      item.isUrgent ? 'YES - URGENT' : 'No',
      getStatusLabel(status),
      item.flaggedBy ?? '',
      item.orderedBy ?? '',
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  const specialRows = specialRequests.map((req) =>
    [
      getVendorLabel(req.preferredVendor),
      '',
      'Other / Special Request',
      req.itemName,
      '',
      req.quantityNeeded ? `Qty: ${req.quantityNeeded}` : '',
      req.reason ? `Reason: ${req.reason}` : '',
      req.brandOrLinkNotes,
      '',
      '',
      req.isUrgent ? 'YES - URGENT' : 'No',
      req.status === 'ordered' ? 'Ordered' : req.isUrgent ? 'Urgent' : 'Needs Order',
      req.requestedBy,
      req.orderedBy ?? '',
    ]
      .map(escapeCsvCell)
      .join(','),
  );

  const csvContent = [
    headers.map(escapeCsvCell).join(','),
    ...specialRows,
    ...itemRows,
  ].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const suffix = vendorSuffix ? `-${vendorSuffix}` : '';
  triggerDownload(blob, `Lehi-MA-Order-List-${listLabel}${suffix}-${dateStamp()}.csv`);
}

/**
 * Exports the entire live inventory across all 10 categories as a flat CSV backup.
 */
export function exportFullInventoryCsv(items: InventoryItem[]): void {
  const active = items.filter((i) => !i.archived);
  const headers = [
    'Course / Category',
    'Item',
    'Amount on Hand',
    'Minimum Needed',
    'Order Status',
    'Urgent',
    'Visual Status',
    'Package / Ordering Notes',
    'Instructor Brand / Type Notes',
    'Barcodes',
    'Last Updated By',
    'Last Updated At',
  ];

  const rows = active.map((item) =>
    [
      item.courseName,
      item.name,
      item.amountOnHand ?? '',
      item.minimumNeeded ?? '',
      item.orderStatus === 'ordered'
        ? 'Ordered'
        : item.orderStatus === 'order'
          ? 'Order'
          : '',
      item.isUrgent ? 'Yes' : 'No',
      getStatusLabel(getItemVisualStatus(item)),
      item.packageNotes,
      formatInstructorNotes(item),
      formatBarcodes(item),
      item.updatedBy,
      item.updatedAt,
    ]
      .map(escapeCsvCell)
      .join(','),
  );

  const csvContent = [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, `Lehi-MA-Full-Inventory-Backup-${dateStamp()}.csv`);
}

/**
 * Exports a complete multi-tab .xlsx backup matching the Lehi campus workbook structure
 * (Order Summary + all 10 supply category tabs + Activity Log).
 */
export function exportFullInventoryXlsx(
  courses: CourseDoc[],
  items: InventoryItem[],
  transactions: InventoryTransaction[],
  specialRequests: SpecialOrderRequest[] = [],
): void {
  const wb = XLSX.utils.book_new();
  const activeItems = items.filter((i) => !i.archived);

  // 1. Unified Order Summary tab (includes ALL categories, not just TEMA)
  const orderQueue = activeItems.filter(isItemToOrder).sort(sortOrderQueue);
  const onOrderQueue = activeItems
    .filter((i) => i.orderStatus === 'ordered')
    .sort(sortOrderQueue);

  const summaryRows: Array<Array<string | number | boolean>> = [
    [
      'Course',
      'Item',
      'Amount on hand',
      'Minimum needed',
      'Urgent',
      'Status',
      'Package / Ordering Notes',
      'Vendor',
      'Vendor Item # / ASIN',
      'Product Link',
      'Instructor Brand / Type Notes',
      'Barcodes',
    ],
    ...[...orderQueue, ...onOrderQueue].map((item) => [
      item.courseName,
      item.name,
      item.amountOnHand ?? '',
      item.minimumNeeded ?? '',
      item.isUrgent ? 'TRUE' : 'FALSE',
      getStatusLabel(getItemVisualStatus(item)),
      item.packageNotes,
      getVendorLabel(item.vendor),
      item.vendorSku ?? '',
      item.vendorUrl ?? '',
      formatInstructorNotes(item),
      formatBarcodes(item),
    ]),
  ];
  const summarySheet = XLSX.utils.aoa_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Order Summary');

  // 2. All 10 Supply Category tabs
  const sortedCourses = [...courses].sort((a, b) => a.sortOrder - b.sortOrder);
  for (const course of sortedCourses) {
    const courseItems = activeItems
      .filter((i) => i.courseId === course.id)
      .sort((a, b) => a.sortOrder - b.sortOrder);

    const rows: Array<Array<string | number>> = [
      [
        'Item',
        'Amount on hand',
        'Minimum needed',
        'Taken today',
        'Order more',
        'Package / Ordering Notes',
        'Vendor',
        'Vendor Item # / ASIN',
        'Product Link',
        'Instructor Brand / Type Notes',
        'Barcodes',
        'Urgent',
      ],
      ...courseItems.map((item) => [
        item.name,
        item.amountOnHand ?? '',
        item.minimumNeeded ?? '',
        '',
        item.orderStatus === 'ordered'
          ? 'Ordered'
          : item.orderStatus === 'order'
            ? 'Order'
            : '',
        item.packageNotes,
        getVendorLabel(item.vendor),
        item.vendorSku ?? '',
        item.vendorUrl ?? '',
        formatInstructorNotes(item),
        formatBarcodes(item),
        item.isUrgent ? 'Urgent' : '',
      ]),
    ];

    const sheet = XLSX.utils.aoa_to_sheet(rows);
    // Excel tab names max 31 chars, no []:*?/\
    const safeTabName = (course.sourceSheetName || course.name)
      .replace(/[\\/*?:[\]]/g, '-')
      .slice(0, 31);
    XLSX.utils.book_append_sheet(wb, sheet, safeTabName);
  }

  // 3. Special / Other Order Requests tab
  const specialSheetRows: Array<Array<string | number>> = [
    [
      'Item Requested',
      'Quantity Needed',
      'Vendor',
      'Reason Needed',
      'Brand / Type / Vendor Notes',
      'Urgent',
      'Status',
      'Requested By',
      'Requested At',
      'Ordered By',
    ],
    ...specialRequests.map((req) => [
      req.itemName,
      req.quantityNeeded,
      getVendorLabel(req.preferredVendor),
      req.reason ?? '',
      req.brandOrLinkNotes,
      req.isUrgent ? 'YES' : 'No',
      req.status,
      req.requestedBy,
      new Date(req.requestedAt).toLocaleString(),
      req.orderedBy ?? '',
    ]),
  ];
  const specialSheet = XLSX.utils.aoa_to_sheet(specialSheetRows);
  XLSX.utils.book_append_sheet(wb, specialSheet, 'Other Requests');

  // 4. Activity Audit Log tab
  const txRows: Array<Array<string | number>> = [
    [
      'Timestamp',
      'Staff Name',
      'Group',
      'Action',
      'Course',
      'Item',
      'Qty Delta',
      'Previous On Hand',
      'New On Hand',
      'Note',
    ],
    ...transactions.slice(0, 2000).map((tx) => [
      new Date(tx.createdAt).toLocaleString(),
      tx.staffName,
      tx.staffGroup,
      tx.type,
      tx.courseName,
      tx.itemName,
      tx.quantityDelta ?? '',
      tx.previousAmount ?? '',
      tx.newAmount ?? '',
      tx.note ?? '',
    ]),
  ];
  const txSheet = XLSX.utils.aoa_to_sheet(txRows);
  XLSX.utils.book_append_sheet(wb, txSheet, 'Activity Log');

  const arrayBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([arrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, `Lehi-MA-Supply-Inventory-Backup-${dateStamp()}.xlsx`);
}
