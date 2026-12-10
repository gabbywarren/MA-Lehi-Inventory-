import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ClipboardList,
  Database,
  History,
  LogOut,
  PackageMinus,
  Settings,
  ShoppingCart,
  SlidersHorizontal,
  Undo2,
  UserCircle2,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { InventoryProvider, useInventory } from './context/InventoryContext';
import { isItemToOrder } from './lib/status';
import type { InventoryTransaction } from './types/inventory';
import { ActivityView } from './components/ActivityView';
import { AuthScreen } from './components/AuthScreen';
import { CoordinatorView } from './components/CoordinatorView';
import { ParEditView } from './components/ParEditView';
import { SettingsModal } from './components/SettingsModal';
import { StaffPickerModal } from './components/StaffPickerModal';
import { TakeSuppliesView } from './components/TakeSuppliesView';

type AppTab = 'take' | 'orders' | 'par' | 'activity';

interface ToastState {
  id: number;
  message: string;
  undoTx?: InventoryTransaction;
}

function AuthenticatedShell() {
  const { session, selectedStaff, selectStaff, isFirebaseMode, signOut } = useAuth();
  const {
    items,
    specialRequests,
    settings,
    loading,
    syncError,
    isCoordinator,
    needsFirestoreSeed,
    seedFirestoreFromSnapshot,
    undoTake,
  } = useInventory();

  const [activeTab, setActiveTab] = useState<AppTab>('take');
  const [resetHomeSignal, setResetHomeSignal] = useState<number>(0);
  const [parInitialCourse, setParInitialCourse] = useState<string | undefined>(undefined);
  const [parMissingMinOnly, setParMissingMinOnly] = useState<boolean>(false);
  const [staffPickerOpen, setStaffPickerOpen] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  // Automatically match signed-in @mtec.edu work email to the Staff Roster if configured
  useEffect(() => {
    if (selectedStaff || !session?.email) return;
    const emailLower = session.email.toLowerCase();
    const matched = settings.staffMembers.find(
      (m) => m.active && m.email && m.email.trim().toLowerCase() === emailLower,
    );
    if (matched) {
      selectStaff(matched);
    } else {
      setStaffPickerOpen(true);
    }
  }, [selectedStaff, selectStaff, session, settings.staffMembers]);

  const toOrderCount = useMemo(
    () =>
      items.filter((i) => !i.archived && isItemToOrder(i)).length +
      specialRequests.filter((r) => r.status === 'requested').length,
    [items, specialRequests],
  );

  const showToast = (message: string, undoTx?: InventoryTransaction) => {
    const id = Date.now();
    setToast({ id, message, undoTx });
    window.setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 5500);
  };

  const handleGoToParEdit = (courseId?: string, onlyMissingMin = false) => {
    setParInitialCourse(courseId);
    setParMissingMinOnly(onlyMissingMin);
    setActiveTab('par');
  };

  const handleSelectNavTab = (tabId: AppTab) => {
    if (tabId === 'take' && activeTab === 'take') {
      setResetHomeSignal((n) => n + 1);
    }
    setActiveTab(tabId);
  };

  const navItems: Array<{
    id: AppTab;
    label: string;
    shortLabel: string;
    Icon: typeof PackageMinus;
    badge?: number;
    coordinatorOnly?: boolean;
  }> = [
    { id: 'take', label: 'Supplies', shortLabel: 'Supplies', Icon: PackageMinus },
    {
      id: 'orders',
      label: 'Order Summary',
      shortLabel: 'Orders',
      Icon: ShoppingCart,
      badge: toOrderCount,
    },
    {
      id: 'par',
      label: 'Edit Par & Add',
      shortLabel: 'Edit Par',
      Icon: SlidersHorizontal,
      coordinatorOnly: true,
    },
    { id: 'activity', label: 'Activity Log', shortLabel: 'Activity', Icon: History },
  ];

  const visibleNav = navItems.filter((n) => !n.coordinatorOnly || isCoordinator);

  return (
    <div className="min-h-screen bg-[#F6F6F7] flex flex-col pb-24 lg:pb-10">
      {/* Top Sticky Header — Official MTECH Maroon (#6D0020) + Silver Lining Accent */}
      <header className="sticky top-0 z-30 bg-mtech text-white shadow-md border-b-2 border-silver-1/40 no-print">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-[60px] flex items-center justify-between gap-3">
          {/* Brand — tap anytime to jump back to Course Hub */}
          <button
            type="button"
            onClick={() => {
              setActiveTab('take');
              setResetHomeSignal((n) => n + 1);
            }}
            className="flex items-center gap-2.5 min-w-0 text-left hover:opacity-90 transition cursor-pointer"
            title="Return to Course Home"
          >
            <div className="w-9 h-9 rounded-xl bg-white/15 border border-silver-1/40 flex items-center justify-center shrink-0">
              <ClipboardList className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-extrabold leading-tight truncate tracking-tight">
                MTECH Lehi · MA Lab
              </h1>
              <p className="text-[11px] text-silver-2/90 truncate hidden sm:block">
                {isFirebaseMode ? 'Live Firestore Sync' : 'Local Campus Preview Mode'}
              </p>
            </div>
          </button>

          {/* Desktop / Landscape iPad Navigation Tabs */}
          <nav className="hidden lg:flex items-center gap-1 bg-black/20 p-1 rounded-2xl shrink-0">
            {visibleNav.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSelectNavTab(tab.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition cursor-pointer ${
                    active
                      ? 'bg-white text-mtech shadow-xs'
                      : 'text-silver-2 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <tab.Icon className="w-4 h-4 shrink-0" />
                  <span>{tab.label}</span>
                  {tab.badge !== undefined && tab.badge > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                        active ? 'bg-red-600 text-white' : 'bg-red-500 text-white'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right: Quick Staff Switcher + Settings + Sign Out */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setStaffPickerOpen(true)}
              className="min-h-[40px] pl-2.5 pr-3 rounded-xl bg-white/15 hover:bg-white/25 border border-silver-1/35 flex items-center gap-1.5 text-xs font-bold transition cursor-pointer"
              title="Switch who is logging supplies"
            >
              <UserCircle2 className="w-4 h-4 text-silver-2 shrink-0" />
              <span className="max-w-[100px] sm:max-w-[140px] truncate">
                {selectedStaff?.name ?? 'Pick Name'}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-silver-1 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="w-10 h-10 rounded-xl hover:bg-white/15 flex items-center justify-center text-silver-2 hover:text-white cursor-pointer"
              title="Staff Roster & Settings"
              aria-label="Staff Roster & Settings"
            >
              <Settings className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => void signOut()}
              className="w-10 h-10 rounded-xl hover:bg-white/15 flex items-center justify-center text-silver-2 hover:text-white cursor-pointer"
              title={`Sign out (${session?.email})`}
              aria-label="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 pt-4">
        {syncError && (
          <div className="mb-4 rounded-2xl bg-rose-50 border border-rose-200 p-3.5 text-sm text-rose-800 font-medium no-print">
            Sync warning: {syncError}
          </div>
        )}

        {needsFirestoreSeed && (
          <div className="mb-4 rounded-2xl bg-mtech-soft border border-mtech-border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
            <div className="flex items-start gap-2.5">
              <Database className="w-5 h-5 text-mtech shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-bold text-slate-950">
                  Your new Firestore database is empty!
                </p>
                <p className="text-xs text-slate-700">
                  Tap once to seed all 238 Lehi MA supplies across all 10 categories directly from your Excel snapshot.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                await seedFirestoreFromSnapshot();
                showToast('Seeded Firestore with all 238 Lehi MA supplies!');
              }}
              className="min-h-[44px] px-4 rounded-xl bg-mtech hover:bg-mtech-dark text-white text-xs font-bold shrink-0 cursor-pointer"
            >
              Seed 238 Items Now
            </button>
          </div>
        )}

        {loading ? (
          <div className="py-20 text-center text-sm font-semibold text-slate-500">
            Loading Lehi MA Lab inventory…
          </div>
        ) : (
          <>
            {activeTab === 'take' && (
              <TakeSuppliesView
                resetHomeSignal={resetHomeSignal}
                onToast={showToast}
                onGoToParEdit={(courseId) => handleGoToParEdit(courseId, false)}
              />
            )}
            {activeTab === 'orders' && (
              <CoordinatorView
                onToast={(msg) => showToast(msg)}
                onGoToParEdit={handleGoToParEdit}
              />
            )}
            {activeTab === 'par' && (
              <ParEditView
                initialCourseId={parInitialCourse}
                initialMissingMinOnly={parMissingMinOnly}
                onToast={(msg) => showToast(msg)}
              />
            )}
            {activeTab === 'activity' && <ActivityView />}
          </>
        )}
      </main>

      {/* Mobile / Portrait iPad Fixed Bottom Tab Bar */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-silver-1/70 shadow-[0_-4px_16px_rgba(15,23,42,0.06)] px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 no-print">
        <div className="grid grid-cols-4 gap-1">
          {visibleNav.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectNavTab(tab.id)}
                className={`relative min-h-[54px] rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition cursor-pointer ${
                  active
                    ? 'bg-mtech-soft text-mtech'
                    : 'text-slate-500 hover:bg-slate-50'
                }`}
              >
                <tab.Icon className="w-5 h-5" />
                <span>{tab.shortLabel}</span>
                {tab.badge !== undefined && tab.badge > 0 && (
                  <span className="absolute top-1.5 right-3 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-extrabold inline-flex items-center justify-center">
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Floating Toast with Optional Undo */}
      {toast && (
        <div className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-1.5rem)] max-w-lg no-print">
          <div className="bg-slate-900 text-white rounded-2xl px-4 py-3 shadow-2xl border border-silver-1/25 flex items-center justify-between gap-3">
            <p className="text-sm font-medium leading-snug">{toast.message}</p>
            {toast.undoTx && (
              <button
                type="button"
                onClick={async () => {
                  const tx = toast.undoTx!;
                  setToast(null);
                  await undoTake(tx);
                  showToast(`Undid usage for ${tx.itemName}.`);
                }}
                className="px-3 py-1.5 rounded-xl bg-white hover:bg-silver-2 text-mtech text-xs font-extrabold flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span>Undo</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Modals */}
      <StaffPickerModal
        open={staffPickerOpen || !selectedStaff}
        required={!selectedStaff}
        onClose={() => setStaffPickerOpen(false)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onToast={(msg) => showToast(msg)}
      />
    </div>
  );
}

function RootRouter() {
  const { session, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm font-semibold text-slate-500">
        Checking campus sign-in…
      </div>
    );
  }
  if (!session) {
    return <AuthScreen />;
  }
  return <AuthenticatedShell />;
}

export default function App() {
  return (
    <AuthProvider>
      <InventoryProvider>
        <RootRouter />
      </InventoryProvider>
    </AuthProvider>
  );
}
