import 'dart:convert';
import '../domain/models/auth_state.dart';
import '../infrastructure/auth_repository.dart';
import '../../billing/infrastructure/billing_repository.dart';
import '../../billing/domain/models/billing_pricing_config.dart';
import '../../billing/domain/models/entitlement_result.dart';
import '../../projects/infrastructure/local_project_store.dart';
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

  Future<void>? _inFlightBootstrap;
  int _inFlightBootstrapEpoch = 0;
  int _sessionEpoch = 0;
  DateTime? _lastServerValidatedAt;
  static const String _lastAuthUserIdKey = 'last_authenticated_user_id';

  String _istDateKey(DateTime dt) {
    final ist = toIst(dt.toUtc());
    return '${ist.year}-${ist.month}-${ist.day}';
  }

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

  Future<void> bootstrap() {
    if (_inFlightBootstrap != null && _inFlightBootstrapEpoch == _sessionEpoch) {
      return _inFlightBootstrap!;
    }
    final epoch = _sessionEpoch;
    _inFlightBootstrapEpoch = epoch;
    late final Future<void> inFlight;
    inFlight = _runBootstrap(epoch).whenComplete(() {
      if (identical(_inFlightBootstrap, inFlight)) {
        _inFlightBootstrap = null;
      }
    });
    _inFlightBootstrap = inFlight;
    return inFlight;
  }

  Future<void> revalidateIfStale({Duration maxAge = const Duration(minutes: 5)}) async {
    if (_current.authState != AppAuthState.authenticated) return;
    final lastCheck = _lastServerValidatedAt;
    final now = DateTime.now();
    final isStale = lastCheck == null ||
        now.difference(lastCheck) >= maxAge ||
        _istDateKey(now) != _istDateKey(lastCheck);
    if (isStale) {
      await bootstrap();
    }
  }

  Future<void> _clearLocalUserData() async {
    try {
      await LocalProjectStore().clearAllLocalProjectData();
    } catch (_) {}
    try {
      final prefs = await SharedPreferences.getInstance();
      final keys = prefs
          .getKeys()
          .where((k) =>
              k.startsWith('autopay_') ||
              k.startsWith('subscribed_') ||
              k.startsWith('free_trial_') ||
              k.startsWith('last_trial_popup_day_') ||
              k.startsWith('user_registered_') ||
              k == 'force_show_trial_popup' ||
              k == 'cached_billing_config' ||
              k == _lastAuthUserIdKey ||
              k == 'user_name' ||
              k == 'user_full_name' ||
              k == 'user_phone' ||
              k == 'mandap_active_org_id' ||
              k.startsWith('mandap_proj_') ||
              k.startsWith('mandap_layout_') ||
              k.startsWith('mandap_meta_'))
          .toList();
      for (final k in keys) {
        await prefs.remove(k);
      }
    } catch (_) {}
  }

  void _resetSessionStateSync() {
    _sessionEpoch++;
    _inFlightBootstrap = null;
    _isFreeTrial = false;
    _remainingFreeDays = 0;
    _totalTrialDays = 15;
    _activePlanName = null;
    _billingConfig = null;
    _lastServerValidatedAt = null;
    _current = const BootstrapResult(
      authState: AppAuthState.unauthenticated,
      onboardingState: OnboardingState.blocked,
      destination: AppDestination.login,
    );
    notifyListeners();
  }

  Future<void> handleSessionExpired() async {
    _resetSessionStateSync();
    await _clearLocalUserData();
  }

  Future<void> _runBootstrap(int epoch) async {
    SharedPreferences? prefs;
    try {
      prefs = await SharedPreferences.getInstance();
    } catch (_) {}
    if (epoch != _sessionEpoch) return;

    await _loadBillingConfig(prefs);
    if (epoch != _sessionEpoch) return;

    // 1. Session Restoration
    await authRepository.initialize();
    if (epoch != _sessionEpoch) return;
    final token = await authRepository.getAccessToken();
    if (epoch != _sessionEpoch) return;

    if (token == null) {
      final prevUserId = prefs?.getString(_lastAuthUserIdKey);
      if (prevUserId != null) {
        await _clearLocalUserData();
        if (epoch != _sessionEpoch) return;
      }
      _lastServerValidatedAt = null;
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
    if (epoch != _sessionEpoch) return;
    if (user == null) {
      _lastServerValidatedAt = null;
      _current = const BootstrapResult(
        authState: AppAuthState.authBlocked,
        onboardingState: OnboardingState.blocked,
        destination: AppDestination.login,
      );
      notifyListeners();
      return;
    }

    final prevUserId = prefs?.getString(_lastAuthUserIdKey);
    if (prevUserId != null && prevUserId != user.id) {
      await _clearLocalUserData();
      if (epoch != _sessionEpoch) return;
    }
    await prefs?.setString(_lastAuthUserIdKey, user.id);
    if (epoch != _sessionEpoch) return;

    if (user.phone != null && user.phone!.isNotEmpty) {
      await prefs?.setString('user_phone', user.phone!);
      if (epoch != _sessionEpoch) return;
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
        if (epoch != _sessionEpoch) return;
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
        } else {
          // Server explicitly rejected entitlement OR returned null subscriptionStatus: fail closed
          hasActiveAccess = false;
          _isFreeTrial = false;
          _remainingFreeDays = 0;
          _totalTrialDays = serverEntitlement.totalTrialDays > 0
              ? serverEntitlement.totalTrialDays
              : configuredDefaultTrialDays;
          await prefs?.remove('subscribed_$uId');
          await prefs?.remove('autopay_subscribed_$uId');
          await prefs?.setString(
              'free_trial_end_$uId', now.subtract(const Duration(seconds: 1)).toIso8601String());
        }
      } else {
        // Server unavailable/unverified: fail closed (never trust client-local trial dates)
        hasActiveAccess = false;
        _isFreeTrial = false;
        _remainingFreeDays = 0;
      }
    } catch (e) {
      if (kDebugMode) debugPrint('Trial check error: $e');
    }

    if (epoch != _sessionEpoch) return;
    _lastServerValidatedAt = DateTime.now();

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

  Future<void> resetTrialForTesting() async {
    if (!kDebugMode) return;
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
    if (!kDebugMode) return;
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
    _resetSessionStateSync();
    try {
      await authRepository.logoutServer();
    } catch (_) {}
    await authRepository.clearTokens();
    await _clearLocalUserData();
  }
}
