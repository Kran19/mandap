import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:provider/provider.dart';
import 'package:mandap/features/auth/application/bootstrap_coordinator.dart';
import 'package:mandap/features/auth/domain/models/auth_state.dart';
import 'package:mandap/features/auth/domain/models/auth_user.dart';
import 'package:mandap/features/billing/domain/models/billing_pricing_config.dart';
import 'package:mandap/features/billing/infrastructure/billing_repository.dart';
import 'package:mandap/features/billing/presentation/trial_authorization_screen.dart';
import 'package:mandap/features/billing/presentation/trial_expired_dialog.dart';

class _MockCoordinator extends Mock implements BootstrapCoordinator {}
class _MockBillingRepo extends Mock implements BillingRepository {}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('TrialExpiredDialog displays ₹1,199/year (crossed ₹2,398) and ₹99/month (crossed ₹199) with SAVE 50%', (tester) async {
    final mockCoord = _MockCoordinator();

    await tester.pumpWidget(
      ChangeNotifierProvider<BootstrapCoordinator>.value(
        value: mockCoord,
        child: const MaterialApp(
          home: Scaffold(body: TrialExpiredDialog()),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('15-Day Free Trial Ended'), findsOneWidget);
    expect(find.text('₹1,199 / year'), findsOneWidget);
    expect(find.text('₹2,398'), findsOneWidget);
    expect(find.text('₹99 / month'), findsOneWidget);
    expect(find.text('₹199'), findsOneWidget);
    expect(find.text('BEST VALUE • SAVE 50%'), findsOneWidget);
    expect(find.text('SAVE 50%'), findsOneWidget);
  });

  testWidgets('TrialExpiredDialog reflects dynamic pricing and trial duration set by Admin Panel', (tester) async {
    final mockCoord = _MockCoordinator();
    when(() => mockCoord.billingConfig).thenReturn(
      const BillingPricingConfig(
        monthlyPrice: 149,
        monthlyCompareAtPrice: 298,
        yearlyPrice: 1499,
        yearlyCompareAtPrice: 2998,
        yearlyBadgeText: 'POPULAR',
        defaultFreeTrialDays: 21,
      ),
    );
    when(() => mockCoord.totalTrialDays).thenReturn(21);

    await tester.pumpWidget(
      ChangeNotifierProvider<BootstrapCoordinator>.value(
        value: mockCoord,
        child: const MaterialApp(
          home: Scaffold(body: TrialExpiredDialog()),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('21-Day Free Trial Ended'), findsOneWidget);
    expect(find.text('₹1,499 / year'), findsOneWidget);
    expect(find.text('₹2,998'), findsOneWidget);
    expect(find.text('₹149 / month'), findsOneWidget);
    expect(find.text('POPULAR • SAVE 50%'), findsOneWidget);
  });

  testWidgets('TrialAuthorizationScreen displays live Admin Panel plan prices, compare-at discounts, and active trial status', (tester) async {
    final mockCoord = _MockCoordinator();
    final mockBilling = _MockBillingRepo();

    when(() => mockCoord.current).thenReturn(
      const BootstrapResult(
        authState: AppAuthState.authenticated,
        onboardingState: OnboardingState.complete,
        destination: AppDestination.projects,
        user: AuthUser(
          id: 'u1',
          email: '',
          phone: '+919327699819',
          firstName: 'Test',
          lastName: 'User',
          emailVerified: true,
          mobileVerified: true,
          identityVerified: true,
          organizationId: 'org_1',
        ),
      ),
    );
    when(() => mockCoord.isFreeTrial).thenReturn(true);
    when(() => mockCoord.remainingFreeDays).thenReturn(15);
    when(() => mockCoord.totalTrialDays).thenReturn(15);
    when(() => mockBilling.getActivePlans()).thenAnswer((_) async => [
          {
            'id': 'plan_pro',
            'slug': 'professional',
            'yearlyPrice': '1199',
            'monthlyPrice': '99',
          }
        ]);

    await tester.pumpWidget(
      MultiProvider(
        providers: [
          ChangeNotifierProvider<BootstrapCoordinator>.value(value: mockCoord),
          Provider<BillingRepository>.value(value: mockBilling),
        ],
        child: const MaterialApp(
          home: TrialAuthorizationScreen(),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('15-day free trial active • 15 days remaining'), findsOneWidget);
    expect(find.text('₹2,398'), findsOneWidget);
    expect(find.text('₹199'), findsOneWidget);
    expect(find.text('Save 50%'), findsNWidgets(2));
    expect(find.textContaining('₹1,199', findRichText: true), findsWidgets);
    expect(find.textContaining('₹99', findRichText: true), findsWidgets);
  });
}
