import { describe, it, expect, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AdminRole, UserStatus } from '@prisma/client';
import { AdminPermissionGuard } from './admin-permission.guard.js';

function createContext(user: any) {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as any;
}

describe('AdminPermissionGuard', () => {
  it('rejects non-admin users even when @RequireAdminPermission is omitted (fail-closed)', async () => {
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue(undefined),
    } as unknown as Reflector;
    const prisma = {
      adminMembership: {
        findUnique: vi.fn().mockResolvedValue(null),
      },
    } as any;

    const guard = new AdminPermissionGuard(reflector, prisma);
    await expect(
      guard.canActivate(createContext({ id: 'u1', status: UserStatus.ACTIVE })),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects wildcard * permissions on non-SUPER_ADMIN roles', async () => {
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue(['ADMIN_USERS_WRITE']),
    } as unknown as Reflector;
    const prisma = {
      adminMembership: {
        findUnique: vi.fn().mockResolvedValue({
          isActive: true,
          role: {
            name: AdminRole.ADMIN,
            isActive: true,
            permissions: [{ action: '*' }, { action: 'ALL' }],
          },
        }),
      },
    } as any;

    const guard = new AdminPermissionGuard(reflector, prisma);
    await expect(
      guard.canActivate(createContext({ id: 'u2', status: UserStatus.ACTIVE })),
    ).rejects.toThrow(ForbiddenException);
  });
});
