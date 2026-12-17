'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Users,
  Building2,
  CreditCard,
  Settings,
  Shield,
  Activity,
  Briefcase,
  Flag,
  Key,
  LayoutDashboard,
  X,
  Repeat,
  ShoppingCart,
  Banknote,
  Undo,
  MessageSquareCode,
  ChevronDown,
  ChevronRight,
  type LucideIcon,
} from 'lucide-react';
import { CurrentAdminUser } from '@/types';
import { hasPermission, AdminPermissions } from '@/lib/permissions/helpers';

interface SidebarProps {
  user: CurrentAdminUser | null;
  open: boolean;
  setOpen: (open: boolean) => void;
}

interface NavItem {
  name: string;
  href: string;
  icon: LucideIcon;
  permission?: string;
}

export default function Sidebar({ user, open, setOpen }: SidebarProps) {
  const pathname = usePathname();

  const mainItems: NavItem[] = [
    { name: 'Dashboard', href: '/admin', icon: LayoutDashboard },
    { name: 'Users', href: '/admin/users', icon: Users, permission: AdminPermissions.USERS_READ },
    { name: 'Plans & Pricing', href: '/admin/plans', icon: CreditCard, permission: AdminPermissions.PLANS_READ },
    { name: 'Subscriptions', href: '/admin/subscriptions', icon: Repeat, permission: AdminPermissions.SUBSCRIPTIONS_READ },
    { name: 'Payments', href: '/admin/payments', icon: Banknote, permission: AdminPermissions.PAYMENTS_READ },
    { name: 'OTP Codes', href: '/admin/verification-logs', icon: MessageSquareCode, permission: AdminPermissions.USERS_READ },
    { name: 'Settings', href: '/admin/settings', icon: Settings },
  ];

  const moreItems: NavItem[] = [
    { name: 'Organizations', href: '/admin/organizations', icon: Building2, permission: AdminPermissions.ORGANIZATIONS_READ },
    { name: 'Orders', href: '/admin/orders', icon: ShoppingCart, permission: AdminPermissions.ORDERS_READ },
    { name: 'Refunds', href: '/admin/refunds', icon: Undo, permission: AdminPermissions.REFUNDS_READ },
    { name: 'Projects', href: '/admin/projects', icon: Briefcase, permission: AdminPermissions.PROJECTS_READ },
    { name: 'Feature Flags', href: '/admin/feature-flags', icon: Flag, permission: AdminPermissions.FEATURE_FLAGS_READ },
    { name: 'Usage Metrics', href: '/admin/usage', icon: Activity, permission: AdminPermissions.USAGE_READ },
    { name: 'Roles', href: '/admin/roles', icon: Shield, permission: AdminPermissions.ROLES_READ },
    { name: 'Permissions', href: '/admin/permissions', icon: Key, permission: AdminPermissions.PERMISSIONS_READ },
    { name: 'Audit Logs', href: '/admin/audit-logs', icon: Activity, permission: AdminPermissions.AUDIT_LOGS_READ },
  ];

  const visibleMain = mainItems.filter(
    (item) => !item.permission || hasPermission(user, item.permission),
  );
  const visibleMore = moreItems.filter(
    (item) => !item.permission || hasPermission(user, item.permission),
  );

  const isRouteActive = (href: string) =>
    pathname === href || (pathname.startsWith(href + '/') && href !== '/admin');

  const isInsideMore = visibleMore.some((item) => isRouteActive(item.href));
  const [showMore, setShowMore] = useState(isInsideMore);

  const renderNavLink = (item: NavItem) => {
    const isActive = isRouteActive(item.href);
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={() => setOpen(false)}
        className={`group flex items-center rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
          isActive
            ? 'bg-blue-600 text-white shadow-sm'
            : 'text-gray-300 hover:bg-gray-800 hover:text-white'
        }`}
      >
        <item.icon
          className={`mr-3 h-5 w-5 flex-shrink-0 ${
            isActive ? 'text-white' : 'text-gray-400 group-hover:text-gray-200'
          }`}
          aria-hidden="true"
        />
        {item.name}
      </Link>
    );
  };

  return (
    <>
      {/* Mobile overlay */}
      {open && (
        <div
          className="fixed inset-0 z-20 bg-gray-600/75 sm:hidden"
          onClick={() => setOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-30 flex w-60 flex-col bg-gray-900 transition-transform duration-300 ease-in-out sm:static sm:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between px-4 bg-gray-950">
          <Link href="/admin" className="flex items-center gap-2.5">
            <img
              src="/logo.png"
              alt="Mandap Builder Logo"
              className="h-8 w-8 rounded-lg object-cover shadow-sm"
            />
            <span className="text-lg font-bold text-white tracking-wider">MANDAP</span>
          </Link>
          <button
            type="button"
            aria-label="Close sidebar"
            className="sm:hidden text-gray-300 hover:text-white"
            onClick={() => setOpen(false)}
          >
            <X size={24} />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1.5">
          {visibleMain.map(renderNavLink)}

          {visibleMore.length > 0 && (
            <div className="pt-3 mt-3 border-t border-gray-800">
              <button
                type="button"
                onClick={() => setShowMore((prev) => !prev)}
                aria-expanded={showMore}
                className="flex w-full items-center justify-between rounded-xl px-3.5 py-2 text-xs font-semibold uppercase tracking-wider text-gray-400 hover:bg-gray-800/70 hover:text-gray-200 transition-colors"
              >
                <span>More Tools</span>
                {showMore ? (
                  <ChevronDown className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                )}
              </button>

              {showMore && (
                <div className="mt-1.5 space-y-1">
                  {visibleMore.map(renderNavLink)}
                </div>
              )}
            </div>
          )}
        </nav>
      </aside>
    </>
  );
}
