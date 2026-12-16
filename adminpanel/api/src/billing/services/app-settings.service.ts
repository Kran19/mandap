import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma.service.js';
import { DEFAULT_FREE_TRIAL_DAYS } from '../utils/ist-trial.util.js';

export interface AppSettingsSnapshot {
  id: string;
  defaultFreeTrialDays: number;
  supportEmail: string;
  trialBannerEnabled: boolean;
  trialBannerTitle: string;
  updatedAt?: Date;
}

@Injectable()
export class AppSettingsService {
  private readonly logger = new Logger(AppSettingsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async getSettings(): Promise<AppSettingsSnapshot> {
    const fallback: AppSettingsSnapshot = {
      id: 'default',
      defaultFreeTrialDays: DEFAULT_FREE_TRIAL_DAYS,
      supportEmail: 'support@mandapbuilder.com',
      trialBannerEnabled: true,
      trialBannerTitle: 'Free Trial Active',
    };

    try {
      const appSettingModel = (this.prisma as any).appSetting;
      if (!appSettingModel) {
        return fallback;
      }

      let row = await appSettingModel.findUnique({ where: { id: 'default' } });
      if (!row && typeof appSettingModel.create === 'function') {
        row = await appSettingModel.create({
          data: {
            id: 'default',
            defaultFreeTrialDays: DEFAULT_FREE_TRIAL_DAYS,
            supportEmail: 'support@mandapbuilder.com',
            trialBannerEnabled: true,
            trialBannerTitle: 'Free Trial Active',
          },
        });
      }

      if (!row) return fallback;

      return {
        id: row.id,
        defaultFreeTrialDays:
          typeof row.defaultFreeTrialDays === 'number' && row.defaultFreeTrialDays > 0
            ? row.defaultFreeTrialDays
            : DEFAULT_FREE_TRIAL_DAYS,
        supportEmail: row.supportEmail || 'support@mandapbuilder.com',
        trialBannerEnabled: row.trialBannerEnabled ?? true,
        trialBannerTitle: row.trialBannerTitle || 'Free Trial Active',
        updatedAt: row.updatedAt,
      };
    } catch (error) {
      this.logger.warn(`Falling back to default app settings: ${error}`);
      return fallback;
    }
  }

  async getDefaultFreeTrialDays(): Promise<number> {
    const settings = await this.getSettings();
    return settings.defaultFreeTrialDays;
  }

  async updateSettings(input: {
    defaultFreeTrialDays?: number;
    supportEmail?: string;
    trialBannerEnabled?: boolean;
    trialBannerTitle?: string;
  }): Promise<AppSettingsSnapshot> {
    const appSettingModel = (this.prisma as any).appSetting;
    const data: Record<string, any> = {};
    if (input.defaultFreeTrialDays !== undefined) {
      data.defaultFreeTrialDays = Math.max(1, Math.min(3650, Math.round(input.defaultFreeTrialDays)));
    }
    if (input.supportEmail !== undefined) {
      data.supportEmail = input.supportEmail.trim() || 'support@mandapbuilder.com';
    }
    if (input.trialBannerEnabled !== undefined) {
      data.trialBannerEnabled = input.trialBannerEnabled;
    }
    if (input.trialBannerTitle !== undefined) {
      data.trialBannerTitle = input.trialBannerTitle.trim() || 'Free Trial Active';
    }

    const updated = await appSettingModel.upsert({
      where: { id: 'default' },
      update: data,
      create: {
        id: 'default',
        defaultFreeTrialDays: data.defaultFreeTrialDays ?? DEFAULT_FREE_TRIAL_DAYS,
        supportEmail: data.supportEmail ?? 'support@mandapbuilder.com',
        trialBannerEnabled: data.trialBannerEnabled ?? true,
        trialBannerTitle: data.trialBannerTitle ?? 'Free Trial Active',
      },
    });

    return updated;
  }
}
