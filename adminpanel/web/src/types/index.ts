export type UserStatus = 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED' | 'DELETED';
export type OrganizationStatus = 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED' | 'DELETED';
export type ProjectStatus = 'ACTIVE' | 'ARCHIVED' | 'DELETED';
export type AdminRole = 'SUPER_ADMIN' | 'ADMIN' | 'FINANCE' | 'SUPPORT' | 'OPERATIONS';
export type MembershipRole = 'OWNER' | 'EDITOR' | 'VIEWER';

export interface Pagination {
  total: number;
  page: number;
  limit: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: Pagination;
}

export interface ApiError {
  status: number;
  message: string;
  error?: string;
  details?: unknown;
}

export interface UserSubscriptionSummary {
  subscriptionId: string | null;
  organizationId: string | null;
  organizationName: string | null;
  planId: string | null;
  planName: string | null;
  subscriptionStatus: string;
  isFreeTrial: boolean;
  applicationAccess: boolean;
  remainingDays: number;
  totalTrialDays: number;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
}

export interface User {
  id: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  gender?: string | null;
  aadhaarNumber?: string | null;
  aadhaarFrontUrl?: string | null;
  aadhaarBackUrl?: string | null;
  emailVerifiedAt?: string | null;
  mobileVerifiedAt?: string | null;
  identityVerifiedAt?: string | null;
  status: UserStatus;
  createdAt: string;
  updatedAt?: string | null;
  lastLoginAt?: string | null;
  subscription?: UserSubscriptionSummary;
  organizations?: Array<{
    membershipId: string;
    role: MembershipRole;
    joinedAt: string;
    organization: {
      id: string;
      name: string;
      slug: string;
      status: OrganizationStatus;
      memberCount: number;
      projectCount: number;
    };
  }>;
  projects?: Project[];
  orders?: AdminOrderRow[];
  payments?: AdminPaymentRow[];
  verificationLogs?: VerificationLog[];
  trialClaims?: Array<{
    id: string;
    status: string;
    startedAt?: string | null;
    endsAt?: string | null;
    plan?: { id: string; name: string; slug: string } | null;
  }>;
  subscriptionEvents?: Array<{
    id: string;
    eventType: string;
    previousStatus: string | null;
    newStatus: string | null;
    metadata?: ({ reason?: string } & Record<string, unknown>) | null;
    createdAt: string;
  }>;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  status: OrganizationStatus;
  createdAt: string;
  updatedAt: string;
  memberCount?: number;
  projectCount?: number;
  _count?: { members: number; projects: number };
  members?: Array<{
    id: string;
    role: MembershipRole;
    user?: Partial<User>;
  }>;
  subscriptions?: Array<{
    id: string;
    status: string;
    currentPeriodEnd?: string | null;
    plan?: { id: string; name: string } | null;
  }>;
}

export interface OrganizationMember {
  id: string;
  organizationId: string;
  userId: string;
  role: MembershipRole;
  createdAt: string;
  user?: Partial<User>;
}

export interface AdminPermission {
  id: string;
  roleId: string;
  action: string;
}

export interface AdminRoleModel {
  id: string;
  name: AdminRole;
  description: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  permissions?: AdminPermission[];
}

export interface PlanFeature {
  id: string;
  planId: string;
  featureKey: string;
  enabled: boolean;
}

export interface PlanLimit {
  id: string;
  planId: string;
  key: string;
  value: number;
}

export interface Plan {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  monthlyPrice: string;
  yearlyPrice: string;
  monthlyCompareAtPrice?: string | null;
  yearlyCompareAtPrice?: string | null;
  yearlyBadgeText?: string | null;
  trialDays?: number | null;
  monthlyProviderPlanId?: string | null;
  yearlyProviderPlanId?: string | null;
  currency: string;
  status: string;
  features?: PlanFeature[];
  limits?: PlanLimit[];
  createdAt: string;
  updatedAt: string;
}

export interface AppSettings {
  id: string;
  defaultFreeTrialDays: number;
  supportEmail: string;
  trialBannerEnabled: boolean;
  trialBannerTitle: string;
  smsOtpCostInr?: number;
  updatedAt?: string;
}

export interface DashboardStats {
  defaultFreeTrialDays: number;
  usersTotal: number;
  orgsTotal: number;
  projectsTotal: number;
  activeTrials: number;
  expiringSoon: number;
  activePaidSubscriptions: number;
  expiredUsers: number;
  totalRevenue: number;
  paidOrdersCount: number;
  pendingOrdersCount: number;
  smsCount: number;
  verifiedCount: number;
  recentUsers: Array<{
    id: string;
    firstName: string | null;
    lastName: string | null;
    phone: string | null;
    email: string | null;
    status: UserStatus;
    createdAt: string;
  }>;
}

export interface Project {
  id: string;
  organizationId: string;
  name: string;
  status: ProjectStatus;
  currentVersionId: string | null;
  createdBy: string | null;
  stateData?: unknown;
  createdAt: string;
  updatedAt: string;
  organization?: Partial<Organization>;
  _count?: {
    versions: number;
  };
}

export interface FeatureFlag {
  id: string;
  key: string;
  description: string | null;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLog {
  id: string;
  adminId?: string | null;
  actorUserId: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  organizationId: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  metadata: Record<string, unknown> | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  actorUser?: Partial<User> | null;
}

export interface CurrentAdminUser {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  phone?: string | null;
  status: UserStatus;
  roles: AdminRoleModel[];
}

export interface AdminOrderRow {
  id: string;
  organizationId: string;
  userId: string | null;
  orderNumber: string;
  status: string;
  currency: string;
  subtotal: string;
  discountAmount: string;
  taxAmount: string;
  totalAmount: string;
  provider: string | null;
  providerOrderId: string | null;
  createdAt: string;
  organization?: Partial<Organization> | null;
  user?: Partial<User> | null;
  items?: Array<{ id: string; description: string; quantity: number; unitAmount: string; totalAmount: string }>;
  payments?: Array<{ id: string; status: string; providerPaymentId?: string | null }>;
}

export interface AdminPaymentRow {
  id: string;
  organizationId: string;
  orderId: string;
  provider: string;
  providerPaymentId: string | null;
  providerOrderId: string | null;
  amount: string;
  currency: string;
  status: string;
  paymentMethod: string | null;
  paidAt: string | null;
  failureCode: string | null;
  failureMessage: string | null;
  createdAt: string;
  organization?: Partial<Organization> | null;
  order?: Partial<AdminOrderRow> | null;
  refunds?: Array<{ id: string; amount: string; status: string }>;
}

export interface AdminRefundRow {
  id: string;
  paymentId: string;
  providerRefundId: string | null;
  amount: string;
  currency: string;
  status: string;
  reason: string | null;
  createdAt: string;
  payment?: AdminPaymentRow | null;
}

export type VerificationChannel = 'SMS' | 'EMAIL';
export type VerificationPurpose = 'REGISTRATION' | 'LOGIN' | 'PASSWORD_RESET';
export type VerificationStatus = 'PENDING' | 'VERIFIED' | 'FAILED' | 'EXPIRED';

export interface VerificationLog {
  id: string;
  userId?: string | null;
  identifier: string;
  channel: VerificationChannel;
  purpose: VerificationPurpose;
  status: VerificationStatus;
  attempts: number;
  gatewayMsgId: string | null;
  gatewayStatus: string | null;
  metadata?: Record<string, unknown> | null;
  expiresAt: string;
  verifiedAt: string | null;
  createdAt: string;
  user?: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    phone: string | null;
    email: string | null;
    status: UserStatus;
  };
}

export interface VerificationLogsStats {
  totalAll: number;
  totalSms: number;
  totalEmail: number;
  totalVerified: number;
  totalPending: number;
  totalFailed: number;
  verificationRate: number;
  smsOtpCostInr?: number;
  totalSmsCostInr?: number;
}

export interface VerificationLogsResponse {
  data: VerificationLog[];
  stats: VerificationLogsStats;
  meta: Pagination;
}
