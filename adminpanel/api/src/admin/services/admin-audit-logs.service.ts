import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma.service.js';
import { AdminAuditLogQueryDto } from '../dto/admin-audit-logs.dto.js';

@Injectable()
export class AdminAuditLogsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: AdminAuditLogQueryDto) {
    const { page = 1, limit = 20, search, actorUserId, action, resourceType, resourceId, skip } = query;

    const where: any = {};
    if (actorUserId) where.OR = [{ adminId: actorUserId }, { actorUserId }];
    if (action) where.action = action;
    if (resourceType) where.resourceType = resourceType;
    if (resourceId) where.resourceId = resourceId;
    if (search) {
      const trimmed = search.trim();
      where.AND = [
        {
          OR: [
            { action: { contains: trimmed, mode: 'insensitive' } },
            { resourceType: { contains: trimmed, mode: 'insensitive' } },
            { resourceId: { contains: trimmed, mode: 'insensitive' } },
          ],
        },
      ];
    }

    const [logs, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    const actorIds = Array.from(
      new Set(
        logs
          .map((l) => l.actorUserId || l.adminId)
          .filter((id): id is string => Boolean(id)),
      ),
    );

    const actors = actorIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: actorIds } },
          select: { id: true, firstName: true, lastName: true, email: true, phone: true },
        })
      : [];
    const actorMap = new Map(actors.map((a) => [a.id, a]));

    const data = logs.map((log) => {
      const aid = log.actorUserId || log.adminId;
      return {
        ...log,
        actorUser: aid ? actorMap.get(aid) ?? null : null,
      };
    });

    return {
      data,
      meta: {
        total,
        page,
        limit,
      },
    };
  }

  async findOne(id: string) {
    const auditLog = await this.prisma.auditLog.findUnique({
      where: { id },
    });

    if (!auditLog) {
      throw new NotFoundException('Audit log not found');
    }

    const aid = auditLog.actorUserId || auditLog.adminId;
    const actorUser = aid
      ? await this.prisma.user.findUnique({
          where: { id: aid },
          select: { id: true, firstName: true, lastName: true, email: true, phone: true },
        })
      : null;

    return {
      ...auditLog,
      actorUser,
    };
  }
}
