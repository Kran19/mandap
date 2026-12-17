'use client';

import React, { useState } from 'react';
import { CurrentAdminUser } from '@/types';
import Sidebar from './Sidebar';
import Header from './Header';
import AdminSessionTimeout from './AdminSessionTimeout';
import { ConfirmDialogProvider } from '@/components/ui/ConfirmDialogProvider';

interface AdminShellProps {
  user: CurrentAdminUser | null;
  sessionStartMs?: number | null;
  children: React.ReactNode;
}

export default function AdminShell({ user, sessionStartMs = null, children }: AdminShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <ConfirmDialogProvider>
      <AdminSessionTimeout enabled={Boolean(user)} initialSessionStartMs={sessionStartMs}>
        <Sidebar user={user} open={sidebarOpen} setOpen={setSidebarOpen} />

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <Header user={user} setSidebarOpen={setSidebarOpen} />

          <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
            <div className="mx-auto max-w-7xl">
              {children}
            </div>
          </main>
        </div>
      </AdminSessionTimeout>
    </ConfirmDialogProvider>
  );
}
