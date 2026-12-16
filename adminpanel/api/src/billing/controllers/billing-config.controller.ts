import { Controller, Get } from '@nestjs/common';
import { AppSettingsService } from '../services/app-settings.service.js';
import { PlansService } from '../services/plans.service.js';

@Controller('billing/config')
export class BillingConfigController {
  constructor(
    private readonly appSettingsService: AppSettingsService,
    private readonly plansService: PlansService,
  ) {}

  @Get()
  async getPublicConfig() {
    const [settings, plans] = await Promise.all([
      this.appSettingsService.getSettings(),
      this.plansService.getActivePlans(),
    ]);

    return {
      defaultFreeTrialDays: settings.defaultFreeTrialDays,
      supportEmail: settings.supportEmail,
      trialBannerEnabled: settings.trialBannerEnabled,
      trialBannerTitle: settings.trialBannerTitle,
      plans: plans.map((plan) => ({
        id: plan.id,
        name: plan.name,
        slug: plan.slug,
        description: plan.description,
        monthlyPrice: plan.monthlyPrice,
        yearlyPrice: plan.yearlyPrice,
        monthlyCompareAtPrice: plan.monthlyCompareAtPrice,
        yearlyCompareAtPrice: plan.yearlyCompareAtPrice,
        yearlyBadgeText: plan.yearlyBadgeText,
        trialDays: plan.trialDays ?? settings.defaultFreeTrialDays,
        currency: plan.currency,
      })),
    };
  }
}
