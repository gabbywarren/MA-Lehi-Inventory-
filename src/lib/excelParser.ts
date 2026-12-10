import * as XLSX from 'xlsx';
import type {
  CampusSettings,
  CourseDoc,
  InventoryItem,
  OrderStatus,
} from '../types/inventory';
import { getItemVisualStatus } from './status';

export interface ParsedDuplicate {
  courseName: string;
  itemName: string;
  keptRow: number;
  mergedRow: number;
}

export interface ExcelParseReport {
  totalSheetsRead: number;
  skippedSheets: string[];
  courseCounts: Record<string, number>;
  totalItems: number;
  statusBreakdown: {
    urgent: number;
    needs_order: number;
    ordered: number;
    in_stock: number;
  };
  mergedDuplicates: ParsedDuplicate[];
}

export interface ParsedWorkbookResult {
  courses: CourseDoc[];
  items: InventoryItem[];
  report: ExcelParseReport;
}

interface CanonicalCourseDef {
  id: string;
  name: string;
  sortOrder: number;
  isGeneral: boolean;
  matchers: RegExp[];
}

export const CANONICAL_COURSES: CanonicalCourseDef[] = [
  {
    id: 'general-supplies',
    name: 'General Supplies',
    sortOrder: 1,
    isGeneral: true,
    matchers: [/^general\s+supplies$/i],
  },
  {
    id: 'extra-supplies',
    name: 'Extra Supplies',
    sortOrder: 2,
    isGeneral: true,
    matchers: [/^extra\s+supplies$/i],
  },
  {
    id: 'tema-1010',
    name: 'TEMA 1010',
    sortOrder: 3,
    isGeneral: false,
    matchers: [/^tema\s*1010$/i],
  },
  {
    id: 'tema-1020',
    name: 'TEMA 1020',
    sortOrder: 4,
    isGeneral: false,
    matchers: [/^tema\s*1020$/i],
  },
  {
    id: 'tema-1040-1140',
    name: 'TEMA 1040-1140',
    sortOrder: 5,
    isGeneral: false,
    matchers: [/^tema\s*1040[\s,\-/]+1140$/i],
  },
  {
    id: 'tema-1050',
    name: 'TEMA 1050',
    sortOrder: 6,
    isGeneral: false,
    matchers: [/^tema\s*1050$/i],
  },
  {
    id: 'tema-1060',
    name: 'TEMA 1060',
    sortOrder: 7,
    isGeneral: false,
    matchers: [/^tema\s*1060$/i],
  },
  {
    id: 'tema-1130',
    name: 'TEMA 1130',
    sortOrder: 8,
    isGeneral: false,
    matchers: [/^tema\s*1130$/i],
  },
  {
    id: 'tema-1520',
    name: 'TEMA 1520',
    sortOrder: 9,
    isGeneral: false,
    matchers: [/^tema\s*1520$/i],
  },
  {
    id: 'tema-1530',
    name: 'TEMA 1530',
    sortOrder: 10,
    isGeneral: false,
    matchers: [/^tema\s*1530$/i],
  },
];

const SKIP_SHEET_PATTERNS = [/^how to use/i, /^order\s+summary$/i, /^instructions$/i];

export function cleanWhitespace(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).trim().replace(/\s+/g, ' ');
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/½/g, 'half')
    .replace(/⅝/g, 'five-eighths')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function parseNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  const str = cleanWhitespace(value);
  if (!str) return null;
  const parsed = Number(str.replace(/,/g, ''));
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseOrderStatus(value: unknown): OrderStatus {
  const str = cleanWhitespace(value).toLowerCase();
  if (str === 'ordered') return 'ordered';
  if (str === 'order' || str === 'order more' || str === 'yes') return 'order';
  return 'none';
}

export function getDefaultCampusSettings(): CampusSettings {
  return {
    campusName: 'MTECH Lehi Campus — Medical Assistant Lab',
    coordinatorEmails: ['gabby@mtec.edu'],
    allowSharedDeviceCoordinator: true,
    staffMembers: [
      { id: 'staff-gabby', name: 'Gabby', group: 'Coordinator', email: 'gabby@mtec.edu', active: true },
      { id: 'staff-inst-1', name: 'Instructor 1', group: 'Instructor', active: true },
      { id: 'staff-inst-2', name: 'Instructor 2', group: 'Instructor', active: true },
      { id: 'staff-inst-3', name: 'Instructor 3', group: 'Instructor', active: true },
      { id: 'staff-lab-1', name: 'Lab Instructor 1', group: 'Lab Instructor', active: true },
      { id: 'staff-lab-2', name: 'Lab Instructor 2', group: 'Lab Instructor', active: true },
      { id: 'staff-lab-3', name: 'Lab Instructor 3', group: 'Lab Instructor', active: true },
    ],
  };
}

function resolveCourseDef(sheetName: string, fallbackOrder: number): CourseDoc {
  const trimmed = cleanWhitespace(sheetName);
  const found = CANONICAL_COURSES.find((c) => c.matchers.some((rx) => rx.test(trimmed)));
  if (found) {
    return {
      id: found.id,
      name: found.name,
      sourceSheetName: sheetName,
      sortOrder: found.sortOrder,
      isGeneral: found.isGeneral,
    };
  }
  return {
    id: slugify(trimmed) || `sheet-${fallbackOrder}`,
    name: trimmed,
    sourceSheetName: sheetName,
    sortOrder: 50 + fallbackOrder,
    isGeneral: false,
  };
}

export function parseInventoryWorkbook(
  workbook: XLSX.WorkBook,
  timestampIso = new Date().toISOString(),
): ParsedWorkbookResult {
  const courses: CourseDoc[] = [];
  const items: InventoryItem[] = [];
  const skippedSheets: string[] = [];
  const mergedDuplicates: ParsedDuplicate[] = [];
  const courseCounts: Record<string, number> = {};

  workbook.SheetNames.forEach((sheetName, sheetIdx) => {
    const cleanSheet = cleanWhitespace(sheetName);
    if (SKIP_SHEET_PATTERNS.some((rx) => rx.test(cleanSheet))) {
      skippedSheets.push(sheetName);
      return;
    }

    const course = resolveCourseDef(sheetName, sheetIdx);
    courses.push(course);
    courseCounts[course.name] = 0;

    const sheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      raw: true,
      defval: null,
    });

    // Track normalized names per course to merge exact duplicate rows inside the same sheet
    const seenByLowerName = new Map<string, { item: InventoryItem; rowNum: number }>();
    const usedIds = new Set<string>();

    let sortCounter = 1;
    for (let r = 1; r < rows.length; r++) {
      const row = rows[r];
      if (!Array.isArray(row)) continue;

      const rawName = cleanWhitespace(row[0]);
      if (!rawName) continue;
      // Guard against accidental repeated header row
      if (rawName.toLowerCase() === 'item') continue;

      const amountOnHand = parseNullableNumber(row[1]);
      const minimumNeeded = parseNullableNumber(row[2]);
      // row[3] is historical "Taken today" — intentionally not subtracted during seed import
      const orderStatus = parseOrderStatus(row[4]);

      // Extract vendor / pack-size / ordering notes across columns F..Z (indices 5+)
      const noteParts: string[] = [];
      let isUrgent = false;
      for (let c = 5; c < row.length; c++) {
        const cellText = cleanWhitespace(row[c]);
        if (!cellText) continue;
        if (/need\s+immediately|urgent/i.test(cellText)) {
          isUrgent = true;
        }
        if (!noteParts.some((p) => p.toLowerCase() === cellText.toLowerCase())) {
          noteParts.push(cellText);
        }
      }
      const packageNotes = noteParts.join(' · ');

      const key = rawName.toLowerCase();
      const existing = seenByLowerName.get(key);
      if (existing) {
        // Merge non-null values into the first occurrence
        if (existing.item.amountOnHand === null && amountOnHand !== null) {
          existing.item.amountOnHand = amountOnHand;
        }
        if (existing.item.minimumNeeded === null && minimumNeeded !== null) {
          existing.item.minimumNeeded = minimumNeeded;
        }
        if (existing.item.orderStatus === 'none' && orderStatus !== 'none') {
          existing.item.orderStatus = orderStatus;
        }
        if (isUrgent) {
          existing.item.isUrgent = true;
        }
        if (packageNotes && !existing.item.packageNotes.includes(packageNotes)) {
          existing.item.packageNotes = existing.item.packageNotes
            ? `${existing.item.packageNotes} · ${packageNotes}`
            : packageNotes;
        }
        mergedDuplicates.push({
          courseName: course.name,
          itemName: rawName,
          keptRow: existing.rowNum,
          mergedRow: r + 1,
        });
        continue;
      }

      const baseSlug = slugify(rawName) || `item-${sortCounter}`;
      let docId = `${course.id}__${baseSlug}`;
      let suffix = 2;
      while (usedIds.has(docId)) {
        docId = `${course.id}__${baseSlug}-${suffix++}`;
      }
      usedIds.add(docId);

      const item: InventoryItem = {
        id: docId,
        courseId: course.id,
        courseName: course.name,
        name: rawName,
        amountOnHand,
        minimumNeeded,
        packageNotes,
        vendor: '',
        vendorSku: '',
        vendorUrl: '',
        barcodes: [],
        instructorNotes: [],
        orderStatus,
        isUrgent,
        flaggedBy: orderStatus === 'order' || isUrgent ? 'Imported from Excel' : null,
        flaggedAt: orderStatus === 'order' || isUrgent ? timestampIso : null,
        orderedBy: orderStatus === 'ordered' ? 'Gabby (Excel Import)' : null,
        orderedAt: orderStatus === 'ordered' ? timestampIso : null,
        lastTakenAt: null,
        lastTakenBy: null,
        sortOrder: sortCounter++,
        archived: false,
        updatedAt: timestampIso,
        updatedBy: 'Excel Import',
      };

      seenByLowerName.set(key, { item, rowNum: r + 1 });
      items.push(item);
      courseCounts[course.name] = (courseCounts[course.name] ?? 0) + 1;
    }
  });

  // Sort courses into canonical tab order
  courses.sort((a, b) => a.sortOrder - b.sortOrder);

  const statusBreakdown = {
    urgent: 0,
    needs_order: 0,
    ordered: 0,
    in_stock: 0,
  };
  for (const item of items) {
    const status = getItemVisualStatus(item);
    statusBreakdown[status]++;
  }

  return {
    courses,
    items,
    report: {
      totalSheetsRead: workbook.SheetNames.length,
      skippedSheets,
      courseCounts,
      totalItems: items.length,
      statusBreakdown,
      mergedDuplicates,
    },
  };
}
