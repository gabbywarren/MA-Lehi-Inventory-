import fs from 'node:fs';
import path from 'node:path';
import * as XLSX from 'xlsx';
import {
  getDefaultCampusSettings,
  parseInventoryWorkbook,
} from '../src/lib/excelParser';
import type { SeedSnapshot } from '../src/types/inventory';

const DEFAULT_EXCEL_FILE = 'Copy of Lehi MA Supply Inventory & Ordering.xlsx';
const SEED_JSON_OUTPUT = path.resolve(process.cwd(), 'src/data/seedSnapshot.json');

function parseArgs() {
  const args = process.argv.slice(2);
  const fileArg = args.find((a) => a.startsWith('--file='))?.slice('--file='.length);
  return {
    filePath: path.resolve(process.cwd(), fileArg ?? DEFAULT_EXCEL_FILE),
    dryRun: args.includes('--dry-run'),
    outputJson: args.includes('--output-json'),
    writeFirestore: args.includes('--firestore'),
  };
}

async function seedToFirestore(snapshot: SeedSnapshot) {
  const admin = await import('firebase-admin');
  const serviceAccountPath =
    process.env.GOOGLE_APPLICATION_CREDENTIALS ||
    path.resolve(process.cwd(), 'serviceAccountKey.json');

  if (!fs.existsSync(serviceAccountPath)) {
    throw new Error(
      `Missing Firebase service account JSON at "${serviceAccountPath}".\n` +
        `Download it from Firebase Console -> Project Settings -> Service Accounts, save as serviceAccountKey.json (gitignored), or set GOOGLE_APPLICATION_CREDENTIALS.`,
    );
  }

  const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, 'utf-8'));
  if (!admin.default.apps.length) {
    admin.default.initializeApp({
      credential: admin.default.credential.cert(serviceAccount),
    });
  }

  const db = admin.default.firestore();
  const MAX_BATCH = 400;

  // 1. Seed courses
  {
    const batch = db.batch();
    for (const course of snapshot.courses) {
      batch.set(db.collection('courses').doc(course.id), course, { merge: true });
    }
    await batch.commit();
  }

  // 2. Seed items in chunks
  for (let i = 0; i < snapshot.items.length; i += MAX_BATCH) {
    const chunk = snapshot.items.slice(i, i + MAX_BATCH);
    const batch = db.batch();
    for (const item of chunk) {
      batch.set(db.collection('items').doc(item.id), item, { merge: true });
    }
    await batch.commit();
  }

  // 3. Seed settings/campus only if not already present
  const settingsRef = db.collection('settings').doc('campus');
  const existingSettings = await settingsRef.get();
  if (!existingSettings.exists) {
    await settingsRef.set(snapshot.defaultSettings);
  }

  console.log(
    `\nFirestore seed complete: ${snapshot.courses.length} courses, ${snapshot.items.length} items.`,
  );
}

async function main() {
  const opts = parseArgs();
  if (!fs.existsSync(opts.filePath)) {
    console.error(`Excel workbook not found at: ${opts.filePath}`);
    process.exit(1);
  }

  const fileBuffer = fs.readFileSync(opts.filePath);
  const workbook = XLSX.read(fileBuffer, { type: 'buffer' });
  const generatedAt = new Date().toISOString();
  const parsed = parseInventoryWorkbook(workbook, generatedAt);

  console.log('=== Lehi MA Supply Inventory — Excel Import Report ===');
  console.log(`Source file:      ${path.basename(opts.filePath)}`);
  console.log(`Sheets scanned:   ${parsed.report.totalSheetsRead}`);
  console.log(`Skipped sheets:   ${parsed.report.skippedSheets.join(', ') || 'None'}`);
  console.log(`Total items:      ${parsed.report.totalItems}`);
  console.log('\nPer-Category Item Counts:');
  for (const course of parsed.courses) {
    console.log(
      `  ${course.sortOrder.toString().padStart(2, ' ')}. ${course.name.padEnd(18)} (sheet: "${course.sourceSheetName}") -> ${parsed.report.courseCounts[course.name]} items`,
    );
  }

  console.log('\nInitial Status Breakdown:');
  console.log(`  AMBER (Urgent):       ${parsed.report.statusBreakdown.urgent}`);
  console.log(`  RED   (Needs Order):  ${parsed.report.statusBreakdown.needs_order}`);
  console.log(`  GREEN (Ordered):      ${parsed.report.statusBreakdown.ordered}`);
  console.log(`  NEUTRAL (In Stock):   ${parsed.report.statusBreakdown.in_stock}`);

  if (parsed.report.mergedDuplicates.length > 0) {
    console.log('\nMerged Duplicate Rows (Same Course Tab):');
    for (const dup of parsed.report.mergedDuplicates) {
      console.log(
        `  - [${dup.courseName}] "${dup.itemName}" (kept row ${dup.keptRow}, merged row ${dup.mergedRow})`,
      );
    }
  }

  const flaggedItems = parsed.items.filter(
    (i) => i.orderStatus !== 'none' || i.isUrgent || i.packageNotes.length > 0,
  );
  console.log(`\nItems with Notes or Active Order Flags (${flaggedItems.length}):`);
  for (const item of flaggedItems) {
    const flags = [
      item.orderStatus !== 'none' ? `status=${item.orderStatus}` : '',
      item.isUrgent ? 'URGENT' : '',
      item.packageNotes ? `notes="${item.packageNotes}"` : '',
    ]
      .filter(Boolean)
      .join(' | ');
    console.log(
      `  - [${item.courseName}] ${item.name} (AOH=${item.amountOnHand ?? 'blank'}, Min=${item.minimumNeeded ?? 'blank'}) ${flags}`,
    );
  }

  const snapshot: SeedSnapshot = {
    generatedAt,
    sourceFile: path.basename(opts.filePath),
    courses: parsed.courses,
    items: parsed.items,
    defaultSettings: getDefaultCampusSettings(),
  };

  if (opts.outputJson) {
    fs.mkdirSync(path.dirname(SEED_JSON_OUTPUT), { recursive: true });
    fs.writeFileSync(SEED_JSON_OUTPUT, JSON.stringify(snapshot, null, 2), 'utf-8');
    console.log(`\nWrote seed snapshot JSON to: ${SEED_JSON_OUTPUT}`);
  }

  if (opts.writeFirestore && !opts.dryRun) {
    await seedToFirestore(snapshot);
  } else if (opts.dryRun) {
    console.log('\nDry-run complete (no Firestore writes performed).');
  }
}

main().catch((err) => {
  console.error('Import failed:', err);
  process.exit(1);
});
