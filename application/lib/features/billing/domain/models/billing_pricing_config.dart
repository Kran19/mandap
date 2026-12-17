class BillingPricingConfig {
  final String? planId;
  final String planSlug;
  final String planName;
  final int monthlyPrice;
  final int monthlyCompareAtPrice;
  final int yearlyPrice;
  final int yearlyCompareAtPrice;
  final String yearlyBadgeText;
  final int defaultFreeTrialDays;
  final String supportEmail;
  final bool trialBannerEnabled;
  final String trialBannerTitle;

  const BillingPricingConfig({
    this.planId,
    this.planSlug = 'professional',
    this.planName = 'Pro Plan',
    this.monthlyPrice = 99,
    this.monthlyCompareAtPrice = 199,
    this.yearlyPrice = 1199,
    this.yearlyCompareAtPrice = 2398,
    this.yearlyBadgeText = 'BEST VALUE',
    this.defaultFreeTrialDays = 15,
    this.supportEmail = 'support@mandapbuilder.com',
    this.trialBannerEnabled = true,
    this.trialBannerTitle = 'Free Trial Active',
  });

  static const BillingPricingConfig defaults = BillingPricingConfig();

  int get monthlyDiscountPercent {
    if (monthlyCompareAtPrice <= monthlyPrice || monthlyPrice <= 0) return 0;
    return (((monthlyCompareAtPrice - monthlyPrice) / monthlyCompareAtPrice) * 100).round();
  }

  int get yearlyDiscountPercent {
    if (yearlyCompareAtPrice <= yearlyPrice || yearlyPrice <= 0) return 0;
    return (((yearlyCompareAtPrice - yearlyPrice) / yearlyCompareAtPrice) * 100).round();
  }

  static String formatInr(int amount) {
    final s = amount.toString();
    if (s.length <= 3) return s;
    final lastThree = s.substring(s.length - 3);
    final rest = s.substring(0, s.length - 3);
    final reg = RegExp(r'\B(?=(\d{2})+(?!\d))');
    return '${rest.replaceAllMapped(reg, (_) => ',')},$lastThree';
  }

  static int? _parseInt(dynamic val) {
    if (val == null) return null;
    final d = double.tryParse(val.toString());
    return d?.round();
  }

  factory BillingPricingConfig.fromPlansList(
    List<dynamic> plans, {
    BillingPricingConfig base = defaults,
  }) {
    if (plans.isEmpty) return base;

    Map<String, dynamic>? chosen;
    for (final raw in plans) {
      if (raw is! Map<String, dynamic>) continue;
      final yp = _parseInt(raw['yearlyPrice']) ?? 0;
      final mp = _parseInt(raw['monthlyPrice']) ?? 0;
      if (raw['slug'] == 'professional' || yp > 0 || mp > 0) {
        chosen = raw;
        if (raw['slug'] == 'professional') break;
      }
    }
    chosen ??= plans.first is Map<String, dynamic> ? plans.first as Map<String, dynamic> : null;
    if (chosen == null) return base;

    final mp = _parseInt(chosen['monthlyPrice']);
    final yp = _parseInt(chosen['yearlyPrice']);
    final effectiveMonthly = (mp != null && mp > 0) ? mp : base.monthlyPrice;
    final effectiveYearly = (yp != null && yp > 0) ? yp : base.yearlyPrice;

    final mCompare = _parseInt(chosen['monthlyCompareAtPrice']) ??
        (effectiveMonthly == 99 ? 199 : effectiveMonthly * 2);
    final yCompare = _parseInt(chosen['yearlyCompareAtPrice']) ?? (effectiveYearly * 2);

    final trialFromPlan = _parseInt(chosen['trialDays']) ??
        _parseInt(chosen['defaultFreeTrialDays']) ??
        base.defaultFreeTrialDays;

    return BillingPricingConfig(
      planId: chosen['id']?.toString() ?? base.planId,
      planSlug: chosen['slug']?.toString() ?? base.planSlug,
      planName: chosen['name']?.toString() ?? base.planName,
      monthlyPrice: effectiveMonthly,
      monthlyCompareAtPrice: mCompare,
      yearlyPrice: effectiveYearly,
      yearlyCompareAtPrice: yCompare,
      yearlyBadgeText: (chosen['yearlyBadgeText']?.toString().trim().isNotEmpty ?? false)
          ? chosen['yearlyBadgeText'].toString().trim()
          : base.yearlyBadgeText,
      defaultFreeTrialDays: trialFromPlan > 0 ? trialFromPlan : base.defaultFreeTrialDays,
      supportEmail: (chosen['supportEmail']?.toString().trim().isNotEmpty ?? false)
          ? chosen['supportEmail'].toString().trim()
          : base.supportEmail,
      trialBannerEnabled: base.trialBannerEnabled,
      trialBannerTitle: base.trialBannerTitle,
    );
  }

  factory BillingPricingConfig.fromConfigJson(Map<String, dynamic> json) {
    final defaultDays = _parseInt(json['defaultFreeTrialDays']) ?? 15;
    final supportEmail = (json['supportEmail']?.toString().trim().isNotEmpty ?? false)
        ? json['supportEmail'].toString().trim()
        : 'support@mandapbuilder.com';
    final bannerEnabled = json['trialBannerEnabled'] as bool? ?? true;
    final bannerTitle = (json['trialBannerTitle']?.toString().trim().isNotEmpty ?? false)
        ? json['trialBannerTitle'].toString().trim()
        : 'Free Trial Active';

    final base = BillingPricingConfig(
      defaultFreeTrialDays: defaultDays > 0 ? defaultDays : 15,
      supportEmail: supportEmail,
      trialBannerEnabled: bannerEnabled,
      trialBannerTitle: bannerTitle,
    );

    final plans = json['plans'];
    if (plans is List) {
      return BillingPricingConfig.fromPlansList(plans, base: base);
    }

    // Also support flat serialized cache written by toJson()
    final monthly = _parseInt(json['monthlyPrice']);
    final yearly = _parseInt(json['yearlyPrice']);
    final mCompare = _parseInt(json['monthlyCompareAtPrice']);
    final yCompare = _parseInt(json['yearlyCompareAtPrice']);
    return BillingPricingConfig(
      planId: json['planId']?.toString() ?? base.planId,
      planSlug: json['planSlug']?.toString() ?? base.planSlug,
      planName: json['planName']?.toString() ?? base.planName,
      monthlyPrice: (monthly != null && monthly > 0) ? monthly : base.monthlyPrice,
      monthlyCompareAtPrice: (mCompare != null && mCompare > 0) ? mCompare : base.monthlyCompareAtPrice,
      yearlyPrice: (yearly != null && yearly > 0) ? yearly : base.yearlyPrice,
      yearlyCompareAtPrice: (yCompare != null && yCompare > 0) ? yCompare : base.yearlyCompareAtPrice,
      yearlyBadgeText: (json['yearlyBadgeText']?.toString().trim().isNotEmpty ?? false)
          ? json['yearlyBadgeText'].toString().trim()
          : base.yearlyBadgeText,
      defaultFreeTrialDays: base.defaultFreeTrialDays,
      supportEmail: base.supportEmail,
      trialBannerEnabled: base.trialBannerEnabled,
      trialBannerTitle: base.trialBannerTitle,
    );
  }

  Map<String, dynamic> toJson() => {
        'planId': planId,
        'planSlug': planSlug,
        'planName': planName,
        'monthlyPrice': monthlyPrice,
        'monthlyCompareAtPrice': monthlyCompareAtPrice,
        'yearlyPrice': yearlyPrice,
        'yearlyCompareAtPrice': yearlyCompareAtPrice,
        'yearlyBadgeText': yearlyBadgeText,
        'defaultFreeTrialDays': defaultFreeTrialDays,
        'supportEmail': supportEmail,
        'trialBannerEnabled': trialBannerEnabled,
        'trialBannerTitle': trialBannerTitle,
      };
}
