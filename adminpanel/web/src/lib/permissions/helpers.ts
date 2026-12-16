import { CurrentAdminUser } from '@/types';

// Constants matching the backend AdminPermissions enum
export const AdminPermissions = {
  USERS_READ: 'ADMIN_USERS_READ',
  USERS_WRITE: 'ADMIN_USERS_WRITE',
  ORGANIZATIONS_READ: 'ADMIN_ORGANIZATIONS_READ',
  ORGANIZATIONS_WRITE: 'ADMIN_ORGANIZATIONS_WRITE',
  MEMBERSHIPS_READ: 'ADMIN_MEMBERSHIPS_READ',
  MEMBERSHIPS_WRITE: 'ADMIN_MEMBERSHIPS_WRITE',
  ROLES_READ: 'ADMIN_ROLES_READ',
  ROLES_WRITE: 'ADMIN_ROLES_WRITE',
  PERMISSIONS_READ: 'ADMIN_PERMISSIONS_READ',
  PERMISSIONS_WRITE: 'ADMIN_PERMISSIONS_WRITE',
  PLANS_READ: 'ADMIN_PLANS_READ',
  PLANS_WRITE: 'ADMIN_PLANS_WRITE',
  SUBSCRIPTIONS_READ: 'subscriptions.read',
  SUBSCRIPTIONS_WRITE: 'subscriptions.write',
  ORDERS_READ: 'orders.read',
  PAYMENTS_READ: 'payments.read',
  REFUNDS_READ: 'refunds.read',
  REFUNDS_CREATE: 'refunds.create',
  PROJECTS_READ: 'ADMIN_PROJECTS_READ',
  PROJECTS_WRITE: 'ADMIN_PROJECTS_WRITE',
  FEATURE_FLAGS_READ: 'ADMIN_FEATURE_FLAGS_READ',
  FEATURE_FLAGS_WRITE: 'ADMIN_FEATURE_FLAGS_WRITE',
  USAGE_READ: 'ADMIN_USAGE_READ',
  AUDIT_LOGS_READ: 'ADMIN_AUDIT_LOGS_READ',
  SETTINGS_READ: 'ADMIN_SETTINGS_READ',
  SETTINGS_WRITE: 'ADMIN_SETTINGS_WRITE',
};

export function hasPermission(user: CurrentAdminUser | null, requiredPermission: string): boolean {
  if (!user || !user.roles) return false;

  for (const role of user.roles) {
    if (!role.isActive) continue;

    if (role.name === 'SUPER_ADMIN') return true;

    if (
      role.permissions &&
      role.permissions.some(
        (p) => p.action === requiredPermission || p.action === '*' || p.action === 'ALL',
      )
    ) {
      return true;
    }
  }
  return false;
}

export function hasAnyPermission(user: CurrentAdminUser | null, permissions: string[]): boolean {
  if (!user || !user.roles) return false;
  return permissions.some((permission) => hasPermission(user, permission));
}

export function hasAllPermissions(user: CurrentAdminUser | null, permissions: string[]): boolean {
  if (!user || !user.roles) return false;
  return permissions.every((permission) => hasPermission(user, permission));
}
