import { Check, Settings2, UserCheck, Users, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useInventory } from '../context/InventoryContext';
import type { StaffGroup, StaffMember } from '../types/inventory';

interface StaffPickerModalProps {
  open: boolean;
  required?: boolean;
  onClose: () => void;
  onOpenSettings: () => void;
}

const GROUPS: StaffGroup[] = ['Coordinator', 'Instructor', 'Lab Instructor'];

export function StaffPickerModal({
  open,
  required = false,
  onClose,
  onOpenSettings,
}: StaffPickerModalProps) {
  const { selectedStaff, selectStaff } = useAuth();
  const { settings } = useInventory();

  if (!open) return null;

  const activeMembers = settings.staffMembers.filter((m) => m.active);

  const handlePick = (member: StaffMember) => {
    selectStaff(member);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Select who is logging supplies"
    >
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-silver-2 flex items-center justify-between bg-[#F6F6F7]">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-mtech-soft text-mtech flex items-center justify-center border border-mtech-border">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Who&apos;s logging supplies?
              </h2>
              <p className="text-xs text-slate-500">
                Tap your name so every take or restock is stamped automatically
              </p>
            </div>
          </div>
          {!required && (
            <button
              type="button"
              onClick={onClose}
              className="w-10 h-10 rounded-xl hover:bg-slate-200/70 flex items-center justify-center text-slate-500 cursor-pointer"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          {GROUPS.map((group) => {
            const members = activeMembers.filter((m) => m.group === group);
            if (members.length === 0) return null;
            return (
              <div key={group}>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">
                  {group === 'Coordinator' ? 'Lab Coordinator' : `${group}s`}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {members.map((member) => {
                    const isSelected = selectedStaff?.id === member.id;
                    return (
                      <button
                        key={member.id}
                        type="button"
                        onClick={() => handlePick(member)}
                        className={`min-h-[58px] px-4 py-3 rounded-2xl border-2 text-left flex items-center justify-between gap-3 transition active:scale-[0.98] cursor-pointer ${
                          isSelected
                            ? 'border-mtech bg-mtech-soft text-slate-950 shadow-xs'
                            : 'border-silver-2 hover:border-mtech/60 hover:bg-[#F6F6F7] text-slate-800'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm shrink-0 ${
                              group === 'Coordinator'
                                ? 'bg-mtech text-white'
                                : group === 'Instructor'
                                  ? 'bg-slate-800 text-white'
                                  : 'bg-silver-2 text-slate-800 border border-silver-1'
                            }`}
                          >
                            {member.name.slice(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-sm truncate">{member.name}</p>
                            <p className="text-xs text-slate-500 truncate">{member.group}</p>
                          </div>
                        </div>
                        {isSelected ? (
                          <Check className="w-5 h-5 text-mtech shrink-0" />
                        ) : (
                          <UserCheck className="w-4 h-4 text-slate-300 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <p className="text-xs text-slate-500">
            Need to replace placeholder names?
          </p>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSettings();
            }}
            className="px-3.5 py-2 rounded-xl bg-white border border-silver-1 hover:border-mtech text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
          >
            <Settings2 className="w-3.5 h-3.5 text-mtech" />
            Edit Staff List
          </button>
        </div>
      </div>
    </div>
  );
}
