import { Controller, Get } from '@nestjs/common';
import { PlansService } from '../services/plans.service.js';
import { AppSettingsService } from '../services/app-settings.service.js';

@Controller('billing/plans')
export class PlansController {
  constructor(
    private readonly plansService: PlansService,
    private readonly appSettingsService: AppSettingsService,
  ) {}

  @Get()
  async getPlans() {
    const [plans, settings] = await Promise.all([
      this.plansService.getActivePlans(),
      this.appSettingsService.getSettings(),
    ]);

    return plans.map(plan => ({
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
      defaultFreeTrialDays: settings.defaultFreeTrialDays,
      supportEmail: settings.supportEmail,
      currency: plan.currency,
      trialEligible: true,
      features: plan.features.map(f => ({ key: f.featureKey })),
      limits: plan.limits.map(l => ({ key: l.key, value: l.value })),
    }));
  }
}
