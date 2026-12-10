import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Clock,
  ClipboardCheck,
  Flag,
  History,
  MessageSquare,
  PlusCircle,
  ScanBarcode,
  Search,
  ShoppingBag,
  SlidersHorizontal,
} from 'lucide-react';
import { useInventory } from '../context/InventoryContext';
import type { InventoryTransaction, TransactionType } from '../types/inventory';

function getActionMeta(tx: InventoryTransaction): {
  label: string;
  pillClass: string;
  Icon: typeof Clock;
} {
  switch (tx.type) {
    case 'taken':
      return {
        label: `Taken ${tx.quantityDelta ?? ''}`,
        pillClass: 'bg-rose-100 text-rose-800 border border-rose-200',
        Icon: ArrowDownRight,
      };
    case 'received':
      return {
        label: `Received +${tx.quantityDelta ?? ''}`,
        pillClass: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
        Icon: ArrowUpRight,
      };
    case 'mark_ordered':
      return {
        label: 'Marked Ordered',
        pillClass: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
        Icon: ClipboardCheck,
      };
    case 'flag_urgent':
      return {
        label: 'Urgent Flag',
        pillClass: 'bg-amber-100 text-amber-900 border border-amber-300',
        Icon: AlertTriangle,
      };
    case 'flag_order':
      return {
        label: 'Flagged Order',
        pillClass: 'bg-rose-100 text-rose-800 border border-rose-200',
        Icon: Flag,
      };
    case 'par_edit':
      return {
        label: 'Par Level Edit',
        pillClass: 'bg-sky-100 text-sky-800 border border-sky-200',
        Icon: SlidersHorizontal,
      };
    case 'item_added':
      return {
        label: 'Item Added',
        pillClass: 'bg-mtech-soft text-mtech border border-mtech-border',
        Icon: PlusCircle,
      };
    case 'barcode_linked':
    case 'barcode_removed':
      return {
        label: tx.type === 'barcode_linked' ? 'Barcode Linked' : 'Barcode Removed',
        pillClass: 'bg-[#F2F2F3] text-slate-800 border border-silver-1',
        Icon: ScanBarcode,
      };
    case 'note_added':
    case 'note_deleted':
      return {
        label: tx.type === 'note_added' ? 'Brand/Type Note' : 'Note Removed',
        pillClass: 'bg-amber-50 text-amber-900 border border-amber-200',
        Icon: MessageSquare,
      };
    case 'special_requested':
    case 'special_ordered':
    case 'special_received':
    case 'special_deleted':
      return {
        label:
          tx.type === 'special_requested'
            ? 'Other Item Requested'
            : tx.type === 'special_ordered'
              ? 'Other Item Ordered'
              : tx.type === 'special_received'
                ? 'Other Item Received'
                : 'Request Removed',
        pillClass:
          tx.type === 'special_received' || tx.type === 'special_ordered'
            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
            : 'bg-mtech-soft text-mtech border border-mtech-border',
        Icon: ShoppingBag,
      };
    default:
      return {
        label: tx.type.replace(/_/g, ' '),
        pillClass: 'bg-slate-100 text-slate-700 border border-slate-200',
        Icon: Clock,
      };
  }
}

export function ActivityView() {
  const { courses, transactions, settings } = useInventory();

  const [searchQuery, setSearchQuery] = useState('');
  const [courseFilter, setCourseFilter] = useState('all');
  const [staffFilter, setStaffFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');

  const staffNames = useMemo(() => {
    const names = new Set<string>(settings.staffMembers.map((m) => m.name));
    transactions.forEach((t) => names.add(t.staffName));
    return Array.from(names).sort();
  }, [settings.staffMembers, transactions]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (courseFilter !== 'all' && tx.courseId !== courseFilter) return false;
      if (staffFilter !== 'all' && tx.staffName !== staffFilter) return false;
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
      if (q) {
        const hay = `${tx.itemName} ${tx.courseName} ${tx.staffName} ${tx.note ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [courseFilter, searchQuery, staffFilter, transactions, typeFilter]);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
          <History className="w-5 h-5 text-mtech" />
          <span>Activity &amp; Audit History</span>
        </h2>
        <p className="text-sm text-slate-500">
          Every subtraction, restock receipt, order status change, and par-level edit recorded with staff name and timestamp.
        </p>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search item or note…"
            className="w-full min-h-[44px] pl-9 pr-3 rounded-xl bg-slate-50 border border-silver-1 text-sm focus:outline-none focus:ring-2 focus:ring-mtech"
          />
        </div>

        <select
          value={courseFilter}
          onChange={(e) => setCourseFilter(e.target.value)}
          className="min-h-[44px] px-3 rounded-xl bg-slate-50 border border-slate-300 text-xs font-bold text-slate-700"
        >
          <option value="all">All Courses</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          value={staffFilter}
          onChange={(e) => setStaffFilter(e.target.value)}
          className="min-h-[44px] px-3 rounded-xl bg-slate-50 border border-slate-300 text-xs font-bold text-slate-700"
        >
          <option value="all">All Staff</option>
          {staffNames.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as 'all' | TransactionType)}
          className="min-h-[44px] px-3 rounded-xl bg-slate-50 border border-slate-300 text-xs font-bold text-slate-700"
        >
          <option value="all">All Action Types</option>
          <option value="taken">Taken (Subtractions)</option>
          <option value="received">Received Shipments</option>
          <option value="mark_ordered">Marked Ordered</option>
          <option value="flag_order">Flagged to Order</option>
          <option value="flag_urgent">Urgent Flags</option>
          <option value="par_edit">Par Level Edits</option>
          <option value="item_added">New Items Added</option>
          <option value="note_added">Brand / Type Notes</option>
          <option value="barcode_linked">Barcodes Linked</option>
          <option value="special_requested">Other / Non-Lab Requests</option>
        </select>
      </div>

      {/* Feed */}
      {filtered.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center space-y-2">
          <History className="w-9 h-9 text-slate-300 mx-auto" />
          <p className="text-base font-bold text-slate-800">
            {transactions.length === 0
              ? 'No transactions logged yet'
              : 'No activity matches your filters'}
          </p>
          <p className="text-sm text-slate-500">
            Log supply usage on the Take Supplies tab or mark/receive an order to see real-time audit entries here.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((tx) => {
            const { label, pillClass, Icon } = getActionMeta(tx);
            const dateObj = new Date(tx.createdAt);

            return (
              <div
                key={tx.id}
                className="bg-white rounded-2xl border border-slate-200 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`px-2.5 py-0.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 ${pillClass}`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {label}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-bold">
                      {tx.courseName}
                    </span>
                    <span className="text-xs font-bold text-slate-900 truncate">
                      {tx.itemName}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-600">
                    <span>
                      By <strong className="text-slate-900">{tx.staffName}</strong> ({tx.staffGroup})
                    </span>
                    {(tx.previousAmount !== null || tx.newAmount !== null) &&
                      tx.previousAmount !== tx.newAmount && (
                        <span>
                          Stock:{' '}
                          <strong>{tx.previousAmount ?? 'blank'}</strong> →{' '}
                          <strong className="text-slate-900">
                            {tx.newAmount ?? 'blank'}
                          </strong>
                        </span>
                      )}
                    {tx.note && <span className="text-slate-500">· {tx.note}</span>}
                  </div>
                </div>

                <div className="text-xs text-slate-400 font-medium shrink-0 sm:text-right">
                  {dateObj.toLocaleDateString()} ·{' '}
                  {dateObj.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
