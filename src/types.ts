export const ROLE_CATEGORIES = [
  'Attendee',
  'Speaker',
  'Organizer',
  'Volunteer',
  'Walk-In',
] as const;

export type RoleCategory = (typeof ROLE_CATEGORIES)[number];

export type StaffRole = 'Admin' | 'Staff';

export interface StaffUser {
  id: string;
  full_name: string;
  email: string;
  role: StaffRole;
  created_at: string;
}

export interface Participant {
  participant_id: string;
  full_name: string;
  email: string;
  role_category: RoleCategory;
  institution: string;
  shirt_size: string;
  checkin_status: boolean;
  checkin_timestamp: string | null;
  checked_in_by: string | null;
  swag_claimed: boolean;
  swag_claimed_at: string | null;
  swag_claimed_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface CheckInLog {
  id: string;
  participant_id: string;
  participant_name: string;
  action: 'CHECK_IN' | 'SWAG_CLAIM' | 'WALK_IN' | 'ADMIN_UPDATE';
  staff_email: string;
  source: 'ONLINE' | 'OFFLINE_SYNC';
  note: string | null;
  created_at: string;
}

export interface CheckInResult {
  outcome: 'CHECKED_IN' | 'ALREADY_CHECKED_IN' | 'NOT_FOUND';
  message: string;
  participant: Participant | null;
}

export interface SwagClaimResult {
  outcome: 'CLAIMED' | 'ALREADY_CLAIMED' | 'NOT_FOUND';
  message: string;
  participant: Participant | null;
}

export interface DashboardStats {
  total_registered: number;
  total_checked_in: number;
  checkin_percentage: number;
  total_swag_claimed: number;
  total_walkin: number;
  by_category: Array<{
    category: RoleCategory;
    total: number;
    checked_in: number;
  }>;
  hourly_checkins: Array<{
    hour: string;
    count: number;
  }>;
  recent_logs: CheckInLog[];
}

export interface OfflineAction {
  action_id: string;
  type: 'CHECK_IN' | 'CLAIM_SWAG' | 'WALK_IN';
  participant_id: string;
  client_timestamp: string;
  payload?: {
    full_name?: string;
    email?: string;
    role_category?: RoleCategory;
    institution?: string;
    shirt_size?: string;
    auto_checkin?: boolean;
  };
}

export interface SyncActionResult {
  action_id: string;
  type: OfflineAction['type'];
  participant_id: string;
  status: 'APPLIED' | 'ALREADY_CHECKED_IN' | 'ALREADY_CLAIMED' | 'DUPLICATE_EMAIL' | 'NOT_FOUND' | 'SKIPPED_DUPLICATE_ACTION';
  message: string;
  participant?: Participant | null;
}
