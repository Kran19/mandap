import 'dart:async';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:mandap/features/auth/application/bootstrap_coordinator.dart';
import 'package:mandap/features/auth/domain/models/auth_state.dart';
import 'package:mandap/features/auth/domain/models/auth_user.dart';
import 'package:mandap/features/auth/infrastructure/auth_repository.dart';
import 'package:mandap/features/billing/infrastructure/billing_repository.dart';
import 'package:mandap/features/billing/domain/models/billing_pricing_config.dart';
import 'package:mandap/features/billing/domain/models/entitlement_result.dart';

class MockAuthRepository extends Mock implements AuthRepository {}
class MockBillingRepository extends Mock implements BillingRepository {}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late MockAuthRepository mockAuthRepository;
  late MockBillingRepository mockBillingRepository;
  late BootstrapCoordinator coordinator;

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    mockAuthRepository = MockAuthRepository();
    mockBillingRepository = MockBillingRepository();
    coordinator = BootstrapCoordinator(
      authRepository: mockAuthRepository,
      billingRepository: mockBillingRepository,
    );
  });

  test('routes to login when no token exists', () async {
    when(() => mockAuthRepository.initialize()).thenAnswer((_) async {});
    when(() => mockAuthRepository.getAccessToken()).thenAnswer((_) async => null);

    await coordinator.bootstrap();

    expect(coordinator.current.authState, AppAuthState.unauthenticated);
    expect(coordinator.current.destination, AppDestination.login);
  });

  test('routes to verify email when user email is unverified', () async {
    when(() => mockAuthRepository.initialize()).thenAnswer((_) async {});
    when(() => mockAuthRepository.getAccessToken()).thenAnswer((_) async => 'token');
    when(() => mockAuthRepository.getMe()).thenAnswer((_) async => const AuthUser(
      id: '1',
      email: 'test@test.com',
      emailVerified: false,
      mobileVerified: false,
      identityVerified: false,
    ));

    await coordinator.bootstrap();

    expect(coordinator.current.authState, AppAuthState.authenticated);
    expect(coordinator.current.onboardingState, OnboardingState.emailVerificationRequired);
    expect(coordinator.current.destination, AppDestination.verifyEmail);
    verifyNever(() => mockBillingRepository.getEntitlement(any()));
  });

  test('routes to trial setup when user is verified but has no entitlement', () async {
    when(() => mockAuthRepository.initialize()).thenAnswer((_) async {});
    when(() => mockAuthRepository.getAccessToken()).thenAnswer((_) async => 'token');
    when(() => mockAuthRepository.getMe()).thenAnswer((_) async => const AuthUser(
      id: '1',
      email: 'test@test.com',
      emailVerified: true,
      mobileVerified: true,
      identityVerified: true,
      organizationId: 'org_1',
    ));
    when(() => mockBillingRepository.getEntitlement('org_1')).thenAnswer((_) async => const EntitlementResult(
      applicationAccess: false,
      subscriptionStatus: 'PENDING_AUTHORIZATION',
    ));

    await coordinator.bootstrap();

    expect(coordinator.current.authState, AppAuthState.authenticated);
    expect(coordinator.current.onboardingState, OnboardingState.billingAuthorizationRequired);
    expect(coordinator.current.destination, AppDestination.authorizeBilling);
  });

  test('routes to projects when user is verified and has entitlement', () async {
    when(() => mockAuthRepository.initialize()).thenAnswer((_) async {});
    when(() => mockAuthRepository.getAccessToken()).thenAnswer((_) async => 'token');
    when(() => mockAuthRepository.getMe()).thenAnswer((_) async => const AuthUser(
      id: '1',
      email: 'test@test.com',
      emailVerified: true,
      mobileVerified: true,
      identityVerified: true,
      organizationId: 'org_1',
    ));
    when(() => mockBillingRepository.getEntitlement('org_1')).thenAnswer((_) async => const EntitlementResult(
      applicationAccess: true,
      subscriptionStatus: 'TRIALING',
    ));

    await coordinator.bootstrap();

    expect(coordinator.current.authState, AppAuthState.authenticated);
    expect(coordinator.current.onboardingState, OnboardingState.complete);
    expect(coordinator.current.destination, AppDestination.projects);
  });

  test('fails closed (routes to authorizeBilling) when server returns null subscriptionStatus and no prior trial exists', () async {
    when(() => mockAuthRepository.initialize()).thenAnswer((_) async {});
    when(() => mockAuthRepository.getAccessToken()).thenAnswer((_) async => 'token');
    when(() => mockAuthRepository.getMe()).thenAnswer((_) async => const AuthUser(
      id: 'legacy_u1',
      email: 'legacy@test.com',
      emailVerified: true,
      mobileVerified: true,
      identityVerified: true,
      organizationId: 'org_legacy',
    ));
    when(() => mockBillingRepository.getEntitlement('org_legacy')).thenAnswer((_) async => const EntitlementResult(
      applicationAccess: false,
      subscriptionStatus: null,
      reason: 'No valid subscription found',
    ));

    await coordinator.bootstrap();

    expect(coordinator.current.destination, AppDestination.authorizeBilling);
    expect(coordinator.isFreeTrial, isFalse);
    expect(coordinator.remainingFreeDays, equals(0));
  });

  test('does not allow local SharedPreferences subscribed flag to override server EXPIRED denial', () async {
    SharedPreferences.setMockInitialValues({
      'subscribed_exp_u2': true,
      'autopay_subscribed_exp_u2': true,
    });
    when(() => mockAuthRepository.initialize()).thenAnswer((_) async {});
    when(() => mockAuthRepository.getAccessToken()).thenAnswer((_) async => 'token');
    when(() => mockAuthRepository.getMe()).thenAnswer((_) async => const AuthUser(
      id: 'exp_u2',
      email: 'exp2@test.com',
      emailVerified: true,
      mobileVerified: true,
      identityVerified: true,
      organizationId: 'org_exp2',
    ));
    when(() => mockBillingRepository.getEntitlement('org_exp2')).thenAnswer((_) async => const EntitlementResult(
      applicationAccess: false,
      subscriptionStatus: 'EXPIRED',
      remainingTrialDays: 0,
      totalTrialDays: 15,
      reason: 'TRIAL_EXPIRED',
    ));

    await coordinator.bootstrap();

    expect(coordinator.current.destination, AppDestination.authorizeBilling);
    expect(coordinator.isFreeTrial, isFalse);
  });

  test('clears user, billing, and local project keys on logout', () async {
    SharedPreferences.setMockInitialValues({
      'subscribed_u1': true,
      'autopay_subscribed_u1': true,
      'free_trial_end_u1': '2026-12-31T00:00:00.000Z',
      'user_phone': '+919876543210',
      'user_name': 'Test User',
      'mandap_active_org_id': 'org_1',
      'mandap_layout_p1': '{"nodes":[]}',
    });
    when(() => mockAuthRepository.clearTokens()).thenAnswer((_) async {});
    when(() => mockAuthRepository.logoutServer()).thenAnswer((_) async {});

    await coordinator.logout();

    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getBool('subscribed_u1'), isNull);
    expect(prefs.getBool('autopay_subscribed_u1'), isNull);
    expect(prefs.getString('free_trial_end_u1'), isNull);
    expect(prefs.getString('user_phone'), isNull);
    expect(prefs.getString('user_name'), isNull);
    expect(prefs.getString('mandap_active_org_id'), isNull);
    expect(prefs.getString('mandap_layout_p1'), isNull);
    expect(coordinator.current.authState, AppAuthState.unauthenticated);
  });

  test('blocks user when server explicitly returns EXPIRED', () async {
    when(() => mockAuthRepository.initialize()).thenAnswer((_) async {});
    when(() => mockAuthRepository.getAccessToken()).thenAnswer((_) async => 'token');
    when(() => mockAuthRepository.getMe()).thenAnswer((_) async => const AuthUser(
      id: 'exp_u1',
      email: 'exp@test.com',
      emailVerified: true,
      mobileVerified: true,
      identityVerified: true,
      organizationId: 'org_exp',
    ));
    when(() => mockBillingRepository.getEntitlement('org_exp')).thenAnswer((_) async => const EntitlementResult(
      applicationAccess: false,
      subscriptionStatus: 'EXPIRED',
      remainingTrialDays: 0,
      totalTrialDays: 15,
      reason: 'TRIAL_EXPIRED',
    ));

    await coordinator.bootstrap();

    expect(coordinator.current.destination, AppDestination.authorizeBilling);
    expect(coordinator.isFreeTrial, isFalse);
    expect(coordinator.remainingFreeDays, equals(0));
  });

  test('fails closed when offline (entitlement == null) despite SharedPreferences trial markers', () async {
    final futureEnd = DateTime.now().add(const Duration(days: 10)).toIso8601String();
    SharedPreferences.setMockInitialValues({
      'subscribed_offline_u1': true,
      'free_trial_start_offline_u1': DateTime.now().toIso8601String(),
      'free_trial_end_offline_u1': futureEnd,
    });
    when(() => mockAuthRepository.initialize()).thenAnswer((_) async {});
    when(() => mockAuthRepository.getAccessToken()).thenAnswer((_) async => 'token');
    when(() => mockAuthRepository.getMe()).thenAnswer((_) async => const AuthUser(
      id: 'offline_u1',
      email: 'offline@test.com',
      emailVerified: true,
      mobileVerified: true,
      identityVerified: true,
      organizationId: 'org_offline',
    ));
    when(() => mockBillingRepository.getEntitlement('org_offline')).thenAnswer((_) async => null);

    await coordinator.bootstrap();

    expect(coordinator.current.destination, AppDestination.authorizeBilling);
    expect(coordinator.isFreeTrial, isFalse);
    expect(coordinator.remainingFreeDays, equals(0));
  });

  test('handleSessionExpired resets authenticated state back to login immediately', () async {
    when(() => mockAuthRepository.initialize()).thenAnswer((_) async {});
    when(() => mockAuthRepository.getAccessToken()).thenAnswer((_) async => 'token');
    when(() => mockAuthRepository.getMe()).thenAnswer((_) async => const AuthUser(
      id: 'u_exp_session',
      email: 'session@test.com',
      emailVerified: true,
      mobileVerified: true,
      identityVerified: true,
      organizationId: 'org_session',
    ));
    when(() => mockBillingRepository.getEntitlement('org_session')).thenAnswer((_) async => const EntitlementResult(
      applicationAccess: true,
      subscriptionStatus: 'ACTIVE',
    ));

    await coordinator.bootstrap();
    expect(coordinator.current.authState, AppAuthState.authenticated);
    expect(coordinator.current.destination, AppDestination.projects);

    await coordinator.handleSessionExpired();

    expect(coordinator.current.authState, AppAuthState.unauthenticated);
    expect(coordinator.current.destination, AppDestination.login);
    expect(coordinator.current.user, isNull);
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('user_phone'), isNull);
    expect(prefs.getString('mandap_layout_p1'), isNull);
  });

  test('revalidateIfStale refreshes server entitlement and blocks when trial expires mid-session', () async {
    when(() => mockAuthRepository.initialize()).thenAnswer((_) async {});
    when(() => mockAuthRepository.getAccessToken()).thenAnswer((_) async => 'token');
    when(() => mockAuthRepository.getMe()).thenAnswer((_) async => const AuthUser(
      id: 'u_mid',
      email: 'mid@test.com',
      emailVerified: true,
      mobileVerified: true,
      identityVerified: true,
      organizationId: 'org_mid',
    ));

    var callCount = 0;
    when(() => mockBillingRepository.getEntitlement('org_mid')).thenAnswer((_) async {
      callCount += 1;
      if (callCount == 1) {
        return const EntitlementResult(
          applicationAccess: true,
          subscriptionStatus: 'TRIALING',
          remainingTrialDays: 1,
        );
      }
      return const EntitlementResult(
        applicationAccess: false,
        subscriptionStatus: 'EXPIRED',
        remainingTrialDays: 0,
        reason: 'TRIAL_EXPIRED',
      );
    });

    await coordinator.bootstrap();
    expect(coordinator.current.destination, AppDestination.projects);

    await coordinator.revalidateIfStale(maxAge: Duration.zero);
    expect(coordinator.current.destination, AppDestination.authorizeBilling);
    verify(() => mockBillingRepository.getEntitlement('org_mid')).called(2);
  });

  test('logout and handleSessionExpired during in-flight bootstrap do not resurrect authenticated state', () async {
    final getMeCompleter = Completer<AuthUser?>();
    when(() => mockAuthRepository.initialize()).thenAnswer((_) async {});
    when(() => mockAuthRepository.getAccessToken()).thenAnswer((_) async => 'token');
    when(() => mockAuthRepository.logoutServer()).thenAnswer((_) async {});
    when(() => mockAuthRepository.clearTokens()).thenAnswer((_) async {});
    when(() => mockAuthRepository.getMe()).thenAnswer((_) => getMeCompleter.future);

    final inflight = coordinator.bootstrap();
    await Future<void>.delayed(Duration.zero);

    final logoutFuture = coordinator.logout();
    getMeCompleter.complete(const AuthUser(
      id: 'race_user',
      email: 'race@test.com',
      phone: '+919999999999',
      emailVerified: true,
      mobileVerified: true,
      identityVerified: true,
      organizationId: 'org_race',
    ));

    await Future.wait([inflight, logoutFuture]);

    expect(coordinator.current.authState, AppAuthState.unauthenticated);
    expect(coordinator.current.destination, AppDestination.login);
    expect(coordinator.current.user, isNull);
  });

  test('BillingPricingConfig.fromConfigJson(config.toJson()) preserves pricing fields', () {
    const config = BillingPricingConfig(
      planId: 'plan_pro',
      planSlug: 'pro-mandap',
      planName: 'Mandap Pro',
      monthlyPrice: 149,
      monthlyCompareAtPrice: 299,
      yearlyPrice: 1499,
      yearlyCompareAtPrice: 2999,
      yearlyBadgeText: 'POPULAR',
      defaultFreeTrialDays: 21,
      supportEmail: 'help@example.com',
      trialBannerEnabled: false,
      trialBannerTitle: 'Promo Trial',
    );

    final roundTripped = BillingPricingConfig.fromConfigJson(config.toJson());
    expect(roundTripped.planId, 'plan_pro');
    expect(roundTripped.planSlug, 'pro-mandap');
    expect(roundTripped.planName, 'Mandap Pro');
    expect(roundTripped.monthlyPrice, 149);
    expect(roundTripped.monthlyCompareAtPrice, 299);
    expect(roundTripped.yearlyPrice, 1499);
    expect(roundTripped.yearlyCompareAtPrice, 2999);
    expect(roundTripped.yearlyBadgeText, 'POPULAR');
    expect(roundTripped.defaultFreeTrialDays, 21);
    expect(roundTripped.supportEmail, 'help@example.com');
  });
}
