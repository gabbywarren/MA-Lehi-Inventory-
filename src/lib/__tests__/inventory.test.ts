import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  cleanWhitespace,
  parseInventoryWorkbook,
} from '../excelParser';
import {
  computeSubtraction,
  getItemVisualStatus,
  isItemOnOrder,
  isItemToOrder,
} from '../status';
import { buildVendorUrl, formatMcKessonQuickAdd } from '../vendors';

describe('getItemVisualStatus & order queue logic', () => {
  it('returns GREEN (ordered) with highest precedence, even if stock is 0 or urgent', () => {
    expect(
      getItemVisualStatus({
        amountOnHand: 0,
        minimumNeeded: 5,
        orderStatus: 'ordered',
        isUrgent: true,
      }),
    ).toBe('ordered');
    expect(
      isItemOnOrder({
        orderStatus: 'ordered',
        archived: false,
      }),
    ).toBe(true);
    expect(
      isItemToOrder({
        amountOnHand: 0,
        minimumNeeded: 5,
        orderStatus: 'ordered',
        isUrgent: true,
        archived: false,
      }),
    ).toBe(false);
  });

  it('returns AMBER (urgent) when marked urgent and not yet ordered', () => {
    expect(
      getItemVisualStatus({
        amountOnHand: 100,
        minimumNeeded: 10,
        orderStatus: 'none',
        isUrgent: true,
      }),
    ).toBe('urgent');
    expect(
      isItemToOrder({
        amountOnHand: null,
        minimumNeeded: null,
        orderStatus: 'order',
        isUrgent: true,
        archived: false,
      }),
    ).toBe(true);
  });

  it('returns RED (needs_order) when amount <= minimum, explicitly 0, or manually flagged', () => {
    expect(
      getItemVisualStatus({
        amountOnHand: 4,
        minimumNeeded: 5,
        orderStatus: 'none',
        isUrgent: false,
      }),
    ).toBe('needs_order');

    expect(
      getItemVisualStatus({
        amountOnHand: 5,
        minimumNeeded: 5,
        orderStatus: 'none',
        isUrgent: false,
      }),
    ).toBe('needs_order');

    expect(
      getItemVisualStatus({
        amountOnHand: 0,
        minimumNeeded: null,
        orderStatus: 'none',
        isUrgent: false,
      }),
    ).toBe('needs_order');

    // Blank stock & blank min, manually flagged (e.g., ½ inch pt needle)
    expect(
      getItemVisualStatus({
        amountOnHand: null,
        minimumNeeded: null,
        orderStatus: 'order',
        isUrgent: false,
      }),
    ).toBe('needs_order');
  });

  it('returns NEUTRAL (in_stock) when above minimum or uncounted and not flagged', () => {
    expect(
      getItemVisualStatus({
        amountOnHand: 36,
        minimumNeeded: 1,
        orderStatus: 'none',
        isUrgent: false,
      }),
    ).toBe('in_stock');

    expect(
      getItemVisualStatus({
        amountOnHand: null,
        minimumNeeded: 110,
        orderStatus: 'none',
        isUrgent: false,
      }),
    ).toBe('in_stock');
  });
});

describe('computeSubtraction (no negative counts)', () => {
  it('subtracts cleanly when stock is sufficient', () => {
    expect(computeSubtraction(36, 10)).toEqual({
      newAmount: 26,
      effectiveDelta: -10,
      wasClamped: false,
      wasUncounted: false,
    });
  });

  it('clamps at 0 to prevent negative stock', () => {
    expect(computeSubtraction(6, 100)).toEqual({
      newAmount: 0,
      effectiveDelta: -6,
      wasClamped: true,
      wasUncounted: false,
    });
  });

  it('handles uncounted (null) starting stock safely at 0', () => {
    expect(computeSubtraction(null, 5)).toEqual({
      newAmount: 0,
      effectiveDelta: -5,
      wasClamped: true,
      wasUncounted: true,
    });
  });
});

describe('Excel import parser against Copy of Lehi MA Supply Inventory & Ordering.xlsx', () => {
  const xlsxPath = path.resolve(
    process.cwd(),
    'Copy of Lehi MA Supply Inventory & Ordering.xlsx',
  );

  it('cleans duplicate and trailing whitespace cleanly', () => {
    expect(cleanWhitespace('  Alcohol   wipes  ')).toBe('Alcohol wipes');
  });

  it('imports all 10 supply categories, preserves notes/flags, and merges exact duplicates', () => {
    const buf = fs.readFileSync(xlsxPath);
    const wb = XLSX.read(buf, { type: 'buffer' });
    const parsed = parseInventoryWorkbook(wb, '2026-11-30T12:00:00.000Z');

    expect(parsed.courses.map((c) => c.name)).toEqual([
      'General Supplies',
      'Extra Supplies',
      'TEMA 1010',
      'TEMA 1020',
      'TEMA 1040-1140',
      'TEMA 1050',
      'TEMA 1060',
      'TEMA 1130',
      'TEMA 1520',
      'TEMA 1530',
    ]);
    expect(parsed.report.skippedSheets).toEqual(['How to use', 'Order Summary']);
    expect(parsed.report.mergedDuplicates).toHaveLength(3);

    // Alcohol wipes merges Col F + Col I notes
    const wipes = parsed.items.find(
      (i) => i.courseId === 'general-supplies' && i.name === 'Alcohol wipes',
    );
    expect(wipes).toBeDefined();
    expect(wipes?.amountOnHand).toBe(6);
    expect(wipes?.minimumNeeded).toBe(1);
    expect(wipes?.packageNotes).toBe('ordered by case · 200/box');

    // Dental Bibs: 0 on hand, Ordered, Need Immediately -> urgent=true
    const bibs = parsed.items.find(
      (i) => i.courseId === 'general-supplies' && i.name === 'Dental Bibs',
    );
    expect(bibs?.amountOnHand).toBe(0);
    expect(bibs?.orderStatus).toBe('ordered');
    expect(bibs?.isUrgent).toBe(true);
    expect(bibs?.packageNotes).toContain('Need Immediately');

    // TEMA 1050 ½ inch pt needle
    const tbNeedle = parsed.items.find(
      (i) => i.courseId === 'tema-1050' && i.name === '½ inch pt needle',
    );
    expect(tbNeedle?.orderStatus).toBe('order');
    expect(tbNeedle?.packageNotes).toBe('27 g 1/2" for TB');

    // TEMA 1520 IV needle/ catheter
    const ivCath = parsed.items.find(
      (i) => i.courseId === 'tema-1520' && i.name === 'IV needle/ catheter',
    );
    expect(ivCath?.amountOnHand).toBe(26);
    expect(ivCath?.orderStatus).toBe('order');
    expect(ivCath?.packageNotes).toContain('BD insyte autoguard');

    // TEMA 1130 Hemoglobin microcuvette 801
    const hgb = parsed.items.find(
      (i) => i.courseId === 'tema-1130' && i.name === 'Hemoglobin microcuvette 801',
    );
    expect(hgb?.amountOnHand).toBe(4);
    expect(hgb?.minimumNeeded).toBe(5);
    expect(hgb?.orderStatus).toBe('ordered');
    expect(hgb?.packageNotes).toBe('comes in 50 per vial');

    // TEMA 1020 starts empty and ready to populate
    expect(parsed.items.filter((i) => i.courseId === 'tema-1020')).toHaveLength(0);
  });
});

describe('McKesson & Amazon vendor helpers', () => {
  it('builds direct Amazon ASIN links, Amazon search links, McKesson search links, and custom URLs', () => {
    expect(
      buildVendorUrl({
        vendor: 'amazon',
        vendorSku: 'B08N5WRWNW',
        itemName: 'Alcohol wipes',
      }),
    ).toBe('https://www.amazon.com/dp/B08N5WRWNW');

    expect(
      buildVendorUrl({
        vendor: 'amazon',
        itemName: 'Alcohol wipes',
      }),
    ).toBe('https://www.amazon.com/s?k=Alcohol%20wipes');

    expect(
      buildVendorUrl({
        vendor: 'mckesson',
        vendorSku: '1145689',
        itemName: 'IV catheter',
      }),
    ).toBe('https://mms.mckesson.com/catalog?query=1145689');

    expect(
      buildVendorUrl({
        vendor: 'mckesson',
        vendorUrl: 'mms.mckesson.com/product/1145689',
        itemName: 'IV catheter',
      }),
    ).toBe('https://mms.mckesson.com/product/1145689');
  });

  it('formats McKesson Quick Add list with item numbers and suggested quantities', () => {
    const out = formatMcKessonQuickAdd([
      {
        id: 'test-1',
        courseId: 'tema-1520',
        courseName: 'TEMA 1520',
        name: 'IV needle/ catheter',
        amountOnHand: 2,
        minimumNeeded: 10,
        packageNotes: '22G 1"',
        vendor: 'mckesson',
        vendorSku: '1145689',
        orderStatus: 'order',
        isUrgent: false,
        flaggedBy: null,
        flaggedAt: null,
        orderedBy: null,
        orderedAt: null,
        lastTakenAt: null,
        lastTakenBy: null,
        sortOrder: 1,
        archived: false,
        updatedAt: '2026-12-01T00:00:00Z',
        updatedBy: 'Gabby',
      },
    ]);
    expect(out.count).toBe(1);
    expect(out.text).toContain('1145689\t8\tIV needle/ catheter (22G 1") [TEMA 1520]');
  });
});
