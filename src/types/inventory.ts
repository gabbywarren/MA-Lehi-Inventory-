export type OrderStatus = 'none' | 'order' | 'ordered';

export type VisualStatus = 'ordered' | 'urgent' | 'needs_order' | 'in_stock';

export type PreferredVendor = '' | 'mckesson' | 'amazon' | 'other';

export type StaffGroup = 'Coordinator' | 'Instructor' | 'Lab Instructor';

export interface CourseDoc {
  id: string;
  name: string;
  sourceSheetName: string;
  sortOrder: number;
  isGeneral: boolean;
}

export interface ItemNote {
  id: string;
  text: string;
  authorName: string;
  authorGroup: StaffGroup;
  createdAt: string;
}

export interface InventoryItem {
  id: string;
  courseId: string;
  courseName: string;
  name: string;
  amountOnHand: number | null;
  minimumNeeded: number | null;
  packageNotes: string;
  vendor?: PreferredVendor;
  vendorSku?: string;
  vendorUrl?: string;
  barcodes?: string[];
  instructorNotes?: ItemNote[];
  orderStatus: OrderStatus;
  isUrgent: boolean;
  flaggedBy: string | null;
  flaggedAt: string | null;
  orderedBy: string | null;
  orderedAt: string | null;
  lastTakenAt: string | null;
  lastTakenBy: string | null;
  sortOrder: number;
  archived: boolean;
  updatedAt: string;
  updatedBy: string;
}

export type SpecialRequestStatus = 'requested' | 'ordered' | 'received';

export interface SpecialOrderRequest {
  id: string;
  itemName: string;
  quantityNeeded: string;
  reason?: string;
  brandOrLinkNotes: string;
  preferredVendor?: PreferredVendor;
  isUrgent: boolean;
  status: SpecialRequestStatus;
  requestedBy: string;
  requestedByGroup: StaffGroup;
  requestedAt: string;
  orderedBy: string | null;
  orderedAt: string | null;
  receivedBy: string | null;
  receivedAt: string | null;
  updatedAt: string;
}

export type TransactionType =
  | 'taken'
  | 'received'
  | 'flag_order'
  | 'flag_urgent'
  | 'mark_ordered'
  | 'clear_status'
  | 'par_edit'
  | 'stock_edit'
  | 'item_added'
  | 'item_archived'
  | 'barcode_linked'
  | 'barcode_removed'
  | 'note_added'
  | 'note_deleted'
  | 'special_requested'
  | 'special_ordered'
  | 'special_received'
  | 'special_deleted';

export interface InventoryTransaction {
  id: string;
  type: TransactionType;
  itemId: string;
  itemName: string;
  courseId: string;
  courseName: string;
  quantityDelta: number | null;
  previousAmount: number | null;
  newAmount: number | null;
  previousMinimum: number | null;
  newMinimum: number | null;
  previousStatus: string | null;
  newStatus: string | null;
  staffName: string;
  staffGroup: StaffGroup;
  authEmail: string;
  note: string | null;
  createdAt: string;
}

export interface StaffMember {
  id: string;
  name: string;
  group: StaffGroup;
  email?: string;
  active: boolean;
}

export interface CampusSettings {
  campusName: string;
  staffMembers: StaffMember[];
  coordinatorEmails: string[];
  allowSharedDeviceCoordinator: boolean;
}

export interface AuthSession {
  uid: string;
  email: string;
  displayName: string;
  authMode: 'google' | 'shared_lab' | 'demo_local';
}

export interface SeedSnapshot {
  generatedAt: string;
  sourceFile: string;
  courses: CourseDoc[];
  items: InventoryItem[];
  defaultSettings: CampusSettings;
}
