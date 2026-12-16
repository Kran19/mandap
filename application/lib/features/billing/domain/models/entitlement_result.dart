class EntitlementResult {
  final bool applicationAccess;
  final String? subscriptionStatus;
  final String? planId;
  final String? planName;
  final String? currentPeriodEndsAt;
  final bool isFreeTrial;
  final int remainingTrialDays;
  final int totalTrialDays;
  final String? reason;

  const EntitlementResult({
    required this.applicationAccess,
    this.subscriptionStatus,
    this.planId,
    this.planName,
    this.currentPeriodEndsAt,
    this.isFreeTrial = false,
    this.remainingTrialDays = 0,
    this.totalTrialDays = 15,
    this.reason,
  });

  factory EntitlementResult.fromJson(Map<String, dynamic> json) {
    return EntitlementResult(
      applicationAccess: json['applicationAccess'] as bool? ?? false,
      subscriptionStatus: json['subscriptionStatus'] as String?,
      planId: json['planId'] as String?,
      planName: json['planName'] as String?,
      currentPeriodEndsAt: json['currentPeriodEndsAt'] as String?,
      isFreeTrial: json['isFreeTrial'] as bool? ?? false,
      remainingTrialDays: (json['remainingTrialDays'] as num?)?.toInt() ?? 0,
      totalTrialDays: (json['totalTrialDays'] as num?)?.toInt() ?? 15,
      reason: json['reason'] as String?,
    );
  }
}
