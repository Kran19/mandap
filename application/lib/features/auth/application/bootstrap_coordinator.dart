import 'dart:convert';
import '../domain/models/auth_state.dart';
import '../infrastructure/auth_repository.dart';
import '../../billing/infrastructure/billing_repository.dart';
import '../../billing/domain/models/billing_pricing_config.dart';
import '../../billing/domain/models/entitlement_result.dart';
import '../domain/models/auth_user.dart';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

class BootstrapResult {
  final AppAuthState authState;
  final OnboardingState onboardingState;
  final AppDestination destination;
  final AuthUser? user;
  final EntitlementResult? entitlement;

  const BootstrapResult({
    required this.authState,
    required this.onboardingState,
    required this.destination,
    this.user,
    this.entitlement,
  });
}

class BootstrapCoordinator extends ChangeNotifier {
  final AuthRepository authRepository;
  final BillingRepository billingRepository;

  BootstrapResult _current = const BootstrapResult(
    authState: AppAuthState.initializing,
    onboardingState: OnboardingState.blocked,
    destination: AppDestination.loading,
  );

  BootstrapResult get current => _current;

  int _remainingFreeDays = 15;
  int get remainingFreeDays => _remainingFreeDays;

  int _totalTrialDays = 15;
  int get totalTrialDays => _totalTrialDays;

  bool _isFreeTrial = false;
  bool get isFreeTrial => _isFreeTrial;

  BillingPricingConfig? _billingConfig;
  BillingPricingConfig? get billingConfig => _billingConfig;

  String? _activePlanName;
  String? get activePlanName => _activePlanName;

  /// Indian Standard Time (IST = UTC+05:30) helper.
  static DateTime get nowIst {
    return DateTime.now().toUtc().add(const Duration(hours: 5, minutes: 30));
  }

  /// Converts a backend timestamp (UTC ISO or naive) into IST calendar DateTime.
  static DateTime toIst(DateTime dt) {
    return dt.isUtc ? dt.add(const Duration(hours: 5, minutes: 30)) : dt;
  }

  /// Computes remaining IST calendar days until [endDate] relative to [nowIstTime].
  static int computeRemainingIstDays(DateTime endDate, DateTime nowIstTime) {
    final endIst = toIst(endDate);
    if (!nowIstTime.isBefore(endIst)) return 0;
    final todayCal = DateTime(nowIstTime.year, nowIstTime.month, nowIstTime.day);
    final endCal = DateTime(endIst.year, endIst.month, endIst.day);
    final diff = endCal.difference(todayCal).inDays;
    return diff < 1 ? 1 : diff;
  }

  BootstrapCoordinator({
    required this.authRepository,
    required this.billingRepository,
  });

  Future<void> _loadBillingConfig(SharedPreferences? prefs) async {
    try {
      final cached = prefs?.getString('cached_billing_config');
      if (cached != null && cached.isNotEmpty) {
        _billingConfig = BillingPricingConfig.fromConfigJson(
          jsonDecode(cached) as Map<String, dynamic>,
        );
      }
    } catch (_) {}

    try {
      final remote = await billingRepository.getBillingConfig();
      if (remote != null) {
        _billingConfig = remote;
        await prefs?.setString('cached_billing_config', jsonEncode(remote.toJson()));
        return;
      }
    } catch (_) {}

    // Fallback to /billing/plans if /billing/config wasn't deployed yet
    try {
      final plans = await billingRepository.getActivePlans();
      if (plans.isNotEmpty) {
        _billingConfig = BillingPricingConfig.fromPlansList(
          plans,
          base: _billingConfig ?? BillingPricingConfig.defaults,
        );
      }
    } catch (_) {}
  }

  Future<void> bootstrap() async {
    SharedPreferences? prefs;
    try {
      prefs = await SharedPreferences.getInstance();
    } catch (_) {}

    await _loadBillingConfig(prefs);

    // 1. Session Restoration
    await authRepository.initialize();
    final token = await authRepository.getAccessToken();

    if (token == null) {
      _current = const BootstrapResult(
        authState: AppAuthState.unauthenticated,
        onboardingState: OnboardingState.blocked,
        destination: AppDestination.login,
      );
      notifyListeners();
      return;
    }

    // 2. Resolve Auth User
    final user = await authRepository.getMe();
    if (user == null) {
      _current = const BootstrapResult(
        authState: AppAuthState.authBlocked,
        onboardingState: OnboardingState.blocked,
        destination: AppDestination.login,
      );
      notifyListeners();
      return;
    }

    if (user.phone != null && user.phone!.isNotEmpty) {
      await prefs?.setString('user_phone', user.phone!);
    }

    // 3. Evaluate Verification State
    if (user.email.isNotEmpty && !user.emailVerified) {
      _current = BootstrapResult(
        authState: AppAuthState.authenticated,
        onboardingState: OnboardingState.emailVerificationRequired,
        destination: AppDestination.verifyEmail,
        user: user,
      );
      notifyListeners();
      return;
    }

    if (!user.mobileVerified) {
      _current = BootstrapResult(
        authState: AppAuthState.authenticated,
        onboardingState: OnboardingState.mobileVerificationRequired,
        destination: AppDestination.verifyMobile,
        user: user,
      );
      notifyListeners();
      return;
    }

    // 4. Resolve Entitlement & Trial Status (Backend-first with offline IST cache)
    bool hasActiveAccess = false;
    EntitlementResult? serverEntitlement;
    final configuredDefaultTrialDays = _billingConfig?.defaultFreeTrialDays ?? 15;

    try {
      final uId = user.id;
      final now = nowIst;

      if (user.organizationId != null) {
        serverEntitlement = await billingRepository.getEntitlement(user.organizationId!);
      }

      if (serverEntitlement != null) {
        _activePlanName = serverEntitlement.planName;

        if (serverEntitlement.applicationAccess) {
          hasActiveAccess = true;
          final isServerTrial = serverEntitlement.subscriptionStatus == 'TRIALING' ||
              serverEntitlement.isFreeTrial;

          if (isServerTrial) {
            _isFreeTrial = true;
            await prefs?.remove('subscribed_$uId');

            int remaining = serverEntitlement.remainingTrialDays;
            if (serverEntitlement.currentPeriodEndsAt != null) {
              final endParsed = DateTime.tryParse(serverEntitlement.currentPeriodEndsAt!);
              if (endParsed != null) {
                final istRemaining = computeRemainingIstDays(endParsed, now);
                if (istRemaining > 0) remaining = istRemaining;
                await prefs?.setString('free_trial_end_$uId', toIst(endParsed).toIso8601String());
              }
            }
            if (remaining < 1) remaining = 1;
            _remainingFreeDays = remaining;
            final total = serverEntitlement.totalTrialDays;
            _totalTrialDays = total >= _remainingFreeDays
                ? total
                : (_remainingFreeDays > configuredDefaultTrialDays
                    ? _remainingFreeDays
                    : configuredDefaultTrialDays);
            await prefs?.setInt('free_trial_total_$uId', _totalTrialDays);
          } else {
            // Active Paid Subscription
            _isFreeTrial = false;
            _remainingFreeDays = 0;
            _totalTrialDays = 0;
            await prefs?.setBool('subscribed_$uId', true);
          }
        } else if (serverEntitlement.subscriptionStatus == null) {
          final fallback = await _resolveOfflineTrialFallback(
            prefs: prefs,
            uId: uId,
            now: now,
            requireStartMarker: true,
            defaultDays: configuredDefaultTrialDays,
          );
          hasActiveAccess = fallback;
        } else {
          final localSubscribed = prefs?.getBool('subscribed_$uId') ??
              prefs?.getBool('autopay_subscribed_$uId') ??
              false;
          if (localSubscribed) {
            hasActiveAccess = true;
            _isFreeTrial = false;
            _remainingFreeDays = 0;
          } else {
            hasActiveAccess = false;
            _isFreeTrial = false;
            _remainingFreeDays = 0;
            _totalTrialDays = serverEntitlement.totalTrialDays > 0
                ? serverEntitlement.totalTrialDays
                : configuredDefaultTrialDays;
            await prefs?.setString(
                'free_trial_end_$uId', now.subtract(const Duration(seconds: 1)).toIso8601String());
          }
        }
      } else {
        hasActiveAccess = await _resolveOfflineTrialFallback(
          prefs: prefs,
          uId: uId,
          now: now,
          requireStartMarker: false,
          defaultDays: configuredDefaultTrialDays,
        );
      }
    } catch (e) {
      debugPrint('Trial check error: $e');
    }

    if (!hasActiveAccess) {
      _current = BootstrapResult(
        authState: AppAuthState.authenticated,
        onboardingState: OnboardingState.billingAuthorizationRequired,
        destination: AppDestination.authorizeBilling,
        user: user,
        entitlement: serverEntitlement,
      );
      notifyListeners();
      return;
    }

    _current = BootstrapResult(
      authState: AppAuthState.authenticated,
      onboardingState: OnboardingState.complete,
      destination: AppDestination.projects,
      user: user,
      entitlement: serverEntitlement,
    );
    notifyListeners();
  }

  Future<bool> _resolveOfflineTrialFallback({
    required SharedPreferences? prefs,
    required String uId,
    required DateTime now,
    required bool requireStartMarker,
    int defaultDays = 15,
  }) async {
    final isSubscribed = prefs?.getBool('subscribed_$uId') ??
        prefs?.getBool('autopay_subscribed_$uId') ??
        prefs?.getBool('autopay_15day_trial_active_$uId') ??
        false;
    if (isSubscribed) {
      _isFreeTrial = false;
      _remainingFreeDays = 0;
      return true;
    }

    DateTime? endDate;
    final startStr = prefs?.getString('free_trial_start_$uId');
    final endStr = prefs?.getString('free_trial_end_$uId');
    if (endStr != null && (!requireStartMarker || startStr != null)) {
      endDate = DateTime.tryParse(endStr);
    }

    if (endDate == null) {
      final startDate = (startStr != null ? DateTime.tryParse(startStr) : null) ?? now;
      final startIst = toIst(startDate);
      final startCal = DateTime(startIst.year, startIst.month, startIst.day);
      endDate = startCal.add(Duration(days: defaultDays));
      await prefs?.setString('free_trial_start_$uId', startIst.toIso8601String());
      await prefs?.setString('free_trial_end_$uId', endDate.toIso8601String());
      await prefs?.setInt('free_trial_total_$uId', defaultDays);
    }

    final remaining = computeRemainingIstDays(endDate, now);
    if (remaining > 0) {
      _isFreeTrial = true;
      _remainingFreeDays = remaining;
      final cachedTotal = prefs?.getInt('free_trial_total_$uId') ?? defaultDays;
      _totalTrialDays = cachedTotal >= remaining ? cachedTotal : remaining;
      return true;
    }

    _isFreeTrial = false;
    _remainingFreeDays = 0;
    return false;
  }

  Future<void> resetTrialForTesting() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final keys = prefs
          .getKeys()
          .where((k) =>
              k.startsWith('autopay_') || k.startsWith('free_trial_') || k.contains('language_'))
          .toList();
      for (final k in keys) {
        await prefs.remove(k);
      }
    } catch (_) {}
    await bootstrap();
  }

  Future<void> expireTrialForTesting() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final uId = current.user?.id ?? 'current';
      final days = _billingConfig?.defaultFreeTrialDays ?? 15;
      final past = nowIst.subtract(Duration(days: days + 1));
      await prefs.setString('free_trial_start_$uId', past.toIso8601String());
      await prefs.setString('free_trial_end_$uId', past.add(Duration(days: days)).toIso8601String());
      await prefs.remove('subscribed_$uId');
      await prefs.remove('autopay_subscribed_$uId');
      await prefs.remove('autopay_15day_trial_active_$uId');
      await prefs.remove('autopay_trial_authorized');
    } catch (_) {}
    await bootstrap();
  }

  Future<void> logout() async {
    await authRepository.clearTokens();
    try {
      final prefs = await SharedPreferences.getInstance();
      final keys = prefs.getKeys().where((k) => k.startsWith('autopay_')).toList();
      for (final k in keys) {
        await prefs.remove(k);
      }
    } catch (_) {}
    _current = const BootstrapResult(
      authState: AppAuthState.unauthenticated,
      onboardingState: OnboardingState.blocked,
      destination: AppDestination.login,
    );
    notifyListeners();
  }
}
