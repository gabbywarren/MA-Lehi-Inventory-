import React, { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Cloud,
  Database,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useInventory } from '../context/InventoryContext';
import { parseInventoryWorkbook } from '../lib/excelParser';
import type { StaffGroup, StaffMember } from '../types/inventory';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  onToast: (message: string) => void;
}

const GROUPS: StaffGroup[] = ['Coordinator', 'Instructor', 'Lab Instructor'];

export function SettingsModal({ open, onClose, onToast }: SettingsModalProps) {
  const { isFirebaseMode, selectedStaff, selectStaff } = useAuth();
  const {
    settings,
    updateSettings,
    resetLocalDemoData,
    importParsedData,
    needsFirestoreSeed,
    seedFirestoreFromSnapshot,
  } = useInventory();

  const [staffList, setStaffList] = useState<StaffMember[]>(settings.staffMembers);
  const [coordinatorEmailsStr, setCoordinatorEmailsStr] = useState(
    settings.coordinatorEmails.join(', '),
  );
  const [saving, setSaving] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setStaffList(settings.staffMembers);
      setCoordinatorEmailsStr(settings.coordinatorEmails.join(', '));
      setImportStatus(null);
    }
  }, [open, settings]);

  if (!open) return null;

  const handleAddStaff = () => {
    setStaffList((prev) => [
      ...prev,
      {
        id: `staff-${Date.now().toString(36)}`,
        name: `Staff ${prev.length + 1}`,
        group: 'Instructor',
        active: true,
      },
    ]);
  };

  const handleUpdateStaff = (
    id: string,
    field: keyof StaffMember,
    value: string | boolean,
  ) => {
    setStaffList((prev) =>
      prev.map((m) => (m.id === id ? { ...m, [field]: value } : m)),
    );
  };

  const handleRemoveStaff = (id: string) => {
    if (staffList.length <= 1) return;
    setStaffList((prev) => prev.filter((m) => m.id !== id));
  };

  const handleSaveSettings = async () => {
    setSaving(true);
    try {
      const cleanedStaff = staffList
        .map((m) => ({ ...m, name: m.name.trim() || 'Unnamed Staff' }))
        .filter((m) => m.active);
      const emails = coordinatorEmailsStr
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const next = {
        ...settings,
        staffMembers: cleanedStaff,
        coordinatorEmails: emails.length > 0 ? emails : ['gabby@mtec.edu'],
      };
      await updateSettings(next);
      // Sync selectedStaff if renamed
      if (selectedStaff) {
        const updatedCurrent = cleanedStaff.find((m) => m.id === selectedStaff.id);
        if (updatedCurrent) selectStaff(updatedCurrent);
      }
      onToast('Saved Lehi staff roster & settings.');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const data = await file.arrayBuffer();
      const wb = XLSX.read(data, { type: 'array' });
      const parsed = parseInventoryWorkbook(wb);
      await importParsedData(parsed.courses, parsed.items);
      setImportStatus(
        `Imported ${parsed.report.totalItems} items across ${parsed.courses.length} categories from "${file.name}".`,
      );
      onToast(`Imported ${parsed.report.totalItems} items from Excel.`);
    } catch (err) {
      setImportStatus(
        `Import failed: ${err instanceof Error ? err.message : 'Invalid Excel file'}`,
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Campus Settings & Staff Roster"
    >
      <div className="w-full sm:max-w-2xl bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 bg-mtech text-white flex items-center justify-between border-b-2 border-silver-1/40">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-silver-2" />
            <div>
              <h2 className="text-base font-bold">MTECH Lehi Campus Settings &amp; Staff Roster</h2>
              <p className="text-xs text-silver-2/90">
                Customize the 7 Lehi staff names, @mtec.edu emails, and Excel/Firebase sync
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

        <div className="p-5 overflow-y-auto space-y-6">
          {/* Staff Roster Editor */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Quick Picker Staff Members ({staffList.length})
              </h3>
              <button
                type="button"
                onClick={handleAddStaff}
                className="px-3 py-1.5 rounded-xl bg-mtech-soft hover:bg-mtech-tint text-mtech border border-mtech-border text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Person
              </button>
            </div>
            <div className="space-y-2">
              {staffList.map((member) => (
                <div
                  key={member.id}
                  className="grid grid-cols-1 sm:grid-cols-12 items-center gap-2 p-2.5 rounded-2xl bg-[#F6F6F7] border border-silver-2"
                >
                  <input
                    type="text"
                    value={member.name}
                    onChange={(e) => handleUpdateStaff(member.id, 'name', e.target.value)}
                    placeholder="Staff name"
                    className="sm:col-span-4 min-h-[42px] px-3 rounded-xl bg-white border border-silver-1 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-mtech"
                  />
                  <input
                    type="email"
                    value={member.email ?? ''}
                    onChange={(e) => handleUpdateStaff(member.id, 'email', e.target.value)}
                    placeholder="name@mtec.edu"
                    className="sm:col-span-4 min-h-[42px] px-3 rounded-xl bg-white border border-silver-1 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-mtech"
                  />
                  <select
                    value={member.group}
                    onChange={(e) =>
                      handleUpdateStaff(member.id, 'group', e.target.value as StaffGroup)
                    }
                    className="sm:col-span-3 min-h-[42px] px-3 rounded-xl bg-white border border-silver-1 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-mtech"
                  >
                    {GROUPS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => handleRemoveStaff(member.id)}
                    disabled={staffList.length <= 1}
                    className="sm:col-span-1 w-10 h-10 rounded-xl hover:bg-rose-100 text-slate-400 hover:text-rose-600 flex items-center justify-center cursor-pointer disabled:opacity-30 justify-self-end"
                    title="Remove staff member"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* Coordinator Emails */}
          <section className="space-y-1.5">
            <label className="block text-sm font-bold text-slate-900">
              Coordinator @mtec.edu Emails (comma-separated)
            </label>
            <input
              type="text"
              value={coordinatorEmailsStr}
              onChange={(e) => setCoordinatorEmailsStr(e.target.value)}
              placeholder="gabby@mtec.edu"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-silver-1 text-sm focus:outline-none focus:ring-2 focus:ring-mtech"
            />
          </section>

          {/* Firebase & Data Sync Status */}
          <section className="rounded-2xl border border-silver-2 bg-[#F6F6F7] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {isFirebaseMode ? (
                  <Cloud className="w-5 h-5 text-emerald-600" />
                ) : (
                  <Database className="w-5 h-5 text-mtech" />
                )}
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    {isFirebaseMode
                      ? 'Firebase Firestore Connected (Real-Time Multi-Device Sync)'
                      : 'Local Campus Preview Mode (Pre-Firebase)'}
                  </p>
                  <p className="text-xs text-slate-500">
                    {isFirebaseMode
                      ? 'All 7 staff devices stay synced in real time with offline caching.'
                      : 'To enable live multi-device syncing later, copy .env.example to .env.local with your Firebase project keys.'}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <label className="px-3.5 py-2.5 rounded-xl bg-white border border-silver-1 hover:border-mtech text-xs font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-4 h-4 text-mtech" />
                <span>Re-Import .xlsx Workbook</span>
                <input
                  type="file"
                  accept=".xlsx,.xls"
                  onChange={handleExcelUpload}
                  className="hidden"
                />
              </label>

              {needsFirestoreSeed && (
                <button
                  type="button"
                  onClick={async () => {
                    await seedFirestoreFromSnapshot();
                    onToast('Seeded Firestore with all 238 Lehi Excel items!');
                  }}
                  className="px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  Seed Empty Firestore from Lehi Excel
                </button>
              )}

              {!isFirebaseMode && (
                <button
                  type="button"
                  onClick={() => {
                    if (
                      window.confirm(
                        'Reset local data back to the original Lehi Excel spreadsheet snapshot? All local test edits will be cleared.',
                      )
                    ) {
                      resetLocalDemoData();
                      onToast('Reset inventory to original Lehi Excel snapshot.');
                      onClose();
                    }
                  }}
                  className="px-3.5 py-2.5 rounded-xl bg-white border border-rose-200 hover:bg-rose-50 text-rose-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset to Original Excel Snapshot</span>
                </button>
              )}
            </div>

            {importStatus && (
              <p className="text-xs font-semibold text-mtech bg-mtech-soft border border-mtech-border rounded-xl px-3 py-2">
                {importStatus}
              </p>
            )}
          </section>
        </div>

        <div className="px-5 py-3.5 border-t border-silver-2 bg-[#F6F6F7] flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[46px] px-4 rounded-xl border border-silver-1 text-slate-700 font-semibold text-sm hover:bg-white cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSaveSettings}
            disabled={saving}
            className="min-h-[46px] px-5 rounded-xl bg-mtech hover:bg-mtech-dark text-white font-bold text-sm flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving…' : 'Save Changes'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
