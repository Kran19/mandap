import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:mandap/core/localization/locale_notifier.dart';
import 'package:mandap/core/router/app_router.dart';
import 'package:mandap/features/auth/application/bootstrap_coordinator.dart';
import 'package:mandap/features/auth/domain/models/auth_state.dart';
import 'package:mandap/features/auth/domain/models/auth_user.dart';
import 'package:mandap/features/auth/infrastructure/auth_repository.dart';
import 'package:mandap/features/billing/infrastructure/billing_repository.dart';
import 'package:mandap/l10n/app_localizations.dart';

class _TestCoordinator extends ChangeNotifier implements BootstrapCoordinator {
  BootstrapResult _result;
  @override
  final AuthRepository authRepository;
  @override
  final BillingRepository billingRepository;

  _TestCoordinator(
    this._result, {
    required this.authRepository,
    required this.billingRepository,
  });

  @override
  BootstrapResult get current => _result;

  void setResult(BootstrapResult next) {
    _result = next;
    notifyListeners();
  }

  @override
  bool get isFreeTrial => false;
  @override
  int get remainingFreeDays => 0;
  @override
  int get totalTrialDays => 15;
  @override
  String? get activePlanName => null;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _MockAuthRepository extends Mock implements AuthRepository {}
class _MockBillingRepository extends Mock implements BillingRepository {}

void main() {
  testWidgets('AppRouter fails closed to /login when authState is refreshing', (tester) async {
    SharedPreferences.setMockInitialValues({'language_selected_onboarding': true});
    tester.view.physicalSize = const Size(1280, 900);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    final authRepo = _MockAuthRepository();
    final billingRepo = _MockBillingRepository();
    final coordinator = _TestCoordinator(
      const BootstrapResult(
        authState: AppAuthState.refreshing,
        onboardingState: OnboardingState.blocked,
        destination: AppDestination.projects,
      ),
      authRepository: authRepo,
      billingRepository: billingRepo,
    );

    final router = AppRouter.createRouter(coordinator);
    addTearDown(router.dispose);

    await tester.pumpWidget(
      MultiProvider(
        providers: [
          Provider<AuthRepository>.value(value: authRepo),
          Provider<BillingRepository>.value(value: billingRepo),
          ChangeNotifierProvider<BootstrapCoordinator>.value(value: coordinator),
          ChangeNotifierProvider<LocaleNotifier>(create: (_) => LocaleNotifier()),
        ],
        child: MaterialApp.router(
          routerConfig: router,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
        ),
      ),
    );
    router.go('/modules');
    await tester.pumpAndSettle();

    expect(
      router.routerDelegate.currentConfiguration.uri.path,
      equals('/login'),
    );
  });

  testWidgets('AppRouter transitions from /modules to /login and /billing/trial without onExit deadlock', (tester) async {
    SharedPreferences.setMockInitialValues({'language_selected_onboarding': true});
    tester.view.physicalSize = const Size(1280, 900);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    final authRepo = _MockAuthRepository();
    final billingRepo = _MockBillingRepository();
    when(() => billingRepo.getBillingConfig()).thenAnswer((_) async => null);
    when(() => billingRepo.getActivePlans()).thenAnswer((_) async => []);

    const activeUser = AuthUser(
      id: 'u1',
      email: 'u@example.com',
      emailVerified: true,
      mobileVerified: true,
      identityVerified: true,
      organizationId: 'org_1',
    );
    final coordinator = _TestCoordinator(
      const BootstrapResult(
        authState: AppAuthState.authenticated,
        onboardingState: OnboardingState.complete,
        destination: AppDestination.projects,
        user: activeUser,
      ),
      authRepository: authRepo,
      billingRepository: billingRepo,
    );

    final router = AppRouter.createRouter(coordinator);
    addTearDown(router.dispose);

    await tester.pumpWidget(
      MultiProvider(
        providers: [
          Provider<AuthRepository>.value(value: authRepo),
          Provider<BillingRepository>.value(value: billingRepo),
          ChangeNotifierProvider<BootstrapCoordinator>.value(value: coordinator),
          ChangeNotifierProvider<LocaleNotifier>(create: (_) => LocaleNotifier()),
        ],
        child: MaterialApp.router(
          routerConfig: router,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(router.routerDelegate.currentConfiguration.uri.path, equals('/modules'));

    // Simulate mid-session trial expiry while mounted on /modules
    coordinator.setResult(
      const BootstrapResult(
        authState: AppAuthState.authenticated,
        onboardingState: OnboardingState.billingAuthorizationRequired,
        destination: AppDestination.authorizeBilling,
        user: activeUser,
      ),
    );
    await tester.pumpAndSettle();
    expect(router.routerDelegate.currentConfiguration.uri.path, equals('/billing/trial'));

    // Navigate back to /modules, then simulate logout -> /login without any exit dialog blocking
    coordinator.setResult(
      const BootstrapResult(
        authState: AppAuthState.authenticated,
        onboardingState: OnboardingState.complete,
        destination: AppDestination.projects,
        user: activeUser,
      ),
    );
    router.go('/modules');
    await tester.pumpAndSettle();
    expect(router.routerDelegate.currentConfiguration.uri.path, equals('/modules'));

    coordinator.setResult(
      const BootstrapResult(
        authState: AppAuthState.unauthenticated,
        onboardingState: OnboardingState.blocked,
        destination: AppDestination.login,
      ),
    );
    await tester.pumpAndSettle();
    expect(router.routerDelegate.currentConfiguration.uri.path, equals('/login'));
  });
}
