import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma.service.js';
import { AdminUsageQueryDto } from '../dto/admin-usage.dto.js';

@Injectable()
export class AdminUsageService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(actorId: string, query: AdminUsageQueryDto) {
    const { page = 1, limit = 20, organizationId, metric, metricName, skip } = query;

    const where: any = {};
    if (organizationId) where.organizationId = organizationId;
    const filterMetric = metric || metricName;
    if (filterMetric) where.metric = filterMetric;

    const [data, total] = await Promise.all([
      this.prisma.usageMetric.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          organization: { select: { id: true, name: true, slug: true } },
        },
      }),
      this.prisma.usageMetric.count({ where }),
    ]);

    return {
      data,
      meta: { total, page, limit },
    };
  }
}
