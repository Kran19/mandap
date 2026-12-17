import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../features/auth/application/bootstrap_coordinator.dart';
import '../../features/auth/domain/models/auth_state.dart';
import '../../features/auth/presentation/login_screen.dart';
import '../../features/auth/presentation/register_screen.dart';
import '../../features/auth/presentation/forgot_password_screen.dart';

import '../../features/auth/presentation/verify_email_screen.dart';
import '../../features/auth/presentation/verify_mobile_screen.dart';
import '../../features/auth/presentation/verify_identity_screen.dart';

import '../../features/billing/presentation/trial_authorization_screen.dart';
import '../../features/projects/presentation/projects_dashboard_screen.dart';

// Placeholder screen imports - these will be built out in later steps
import '../../features/mandap/presentation/mandap_editor_screen.dart';
import '../../features/mandap/presentation/wizard/truss_configuration_wizard_screen.dart';
import '../../features/module_selection/presentation/module_selection_screen.dart';
import '../../features/projects/presentation/component_wizard_screen.dart';
import '../../features/pole/presentation/pole_calculator_screen.dart';
import '../../features/stage/presentation/stage_calculator_screen.dart';
import '../../features/flooring/presentation/flooring_calculator_screen.dart';
import '../../features/truss_boundary/presentation/truss_boundary_planner_screen.dart';

class PlaceholderScreen extends StatelessWidget {
  final String title;
  const PlaceholderScreen({super.key, required this.title});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(title),
        actions: [
          TextButton(
            onPressed: () => context.read<BootstrapCoordinator>().logout(),
            child: const Text('Logout', style: TextStyle(color: Colors.white)),
          ),
        ],
      ),
      body: Center(child: Text(title)),
    );
  }
}

double? _parseBoundedDouble(String? raw, {double min = 0.1, double max = 10000.0}) {
  if (raw == null || raw.isEmpty) return null;
  final parsed = double.tryParse(raw);
  if (parsed == null || !parsed.isFinite || parsed < min || parsed > max) {
    return null;
  }
  return parsed;
}

String? _parseSafeProjectId(String? raw) {
  if (raw == null || raw.isEmpty) return null;
  if (!RegExp(r'^[a-zA-Z0-9_-]{1,64}$').hasMatch(raw)) {
    return null;
  }
  return raw;
}

class AppRouter {
  static GoRouter createRouter(BootstrapCoordinator coordinator) {
    return GoRouter(
      initialLocation: '/',
      refreshListenable: coordinator,
      redirect: (BuildContext context, GoRouterState state) {
        final current = coordinator.current;
        final path = state.uri.path;
        if (kDebugMode) {
          debugPrint('DEBUG ROUTER: path=$path, authState=${current.authState}, destination=${current.destination}');
        }
        
        // 1. Initializing state -> show splash
        if (current.authState == AppAuthState.initializing || current.destination == AppDestination.loading) {
          return '/';
        }

        final isPublicRoute = path == '/login' || path == '/register' || path == '/forgot-password';

        // 2. Authentication Guard (fail closed for any non-authenticated state, including refreshing)
        if (current.authState != AppAuthState.authenticated) {
          if (!isPublicRoute) {
             return '/login';
          }
          return null; // Already on login/register/forgot-password
        }

        // 3. Authenticated Users on Root or Public routes
        if (isPublicRoute || path == '/') {
           return '/onboarding-redirect'; // We'll route them to their actual state
        }

        // 4. Default-Deny Verification / Onboarding / Entitlement Guard
        final expectedPath = switch (current.destination) {
          AppDestination.verifyEmail => '/verify-email',
          AppDestination.verifyMobile => '/verify-mobile',
          AppDestination.verifyIdentity => '/verify-identity',
          AppDestination.authorizeBilling => '/billing/trial',
          AppDestination.projects => '/modules',
          AppDestination.blocked => '/blocked',
          _ => '/',
        };

        if (current.destination != AppDestination.projects) {
          if (path != expectedPath && path != '/onboarding-redirect') {
            return expectedPath;
          }
        }

        // Let them go to the specific redirect handler if they need to be routed
        if (path == '/onboarding-redirect') {
          return expectedPath;
        }

        return null;
      },
      errorBuilder: (context, state) => Scaffold(
        body: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text('Page not found'),
              const SizedBox(height: 12),
              ElevatedButton(
                onPressed: () => context.go('/'),
                child: const Text('Go Home'),
              ),
            ],
          ),
        ),
      ),
      routes: [
        GoRoute(
          path: '/',
          builder: (context, state) => const Scaffold(body: Center(child: CircularProgressIndicator())),
        ),
        GoRoute(
          path: '/onboarding-redirect',
          builder: (context, state) => const Scaffold(body: Center(child: CircularProgressIndicator())),
        ),
        // --- Auth Routes ---
        GoRoute(
          path: '/login',
          builder: (context, state) => const LoginScreen(),
        ),
        GoRoute(
          path: '/register',
          builder: (context, state) => const RegisterScreen(),
        ),
        GoRoute(
          path: '/forgot-password',
          builder: (context, state) => const ForgotPasswordScreen(),
        ),
        // --- Verification Routes ---
        GoRoute(
          path: '/verify-email',
          builder: (context, state) => const VerifyEmailScreen(),
        ),
        GoRoute(
          path: '/verify-mobile',
          builder: (context, state) => const VerifyMobileScreen(),
        ),
        GoRoute(
          path: '/verify-identity',
          builder: (context, state) => const VerifyIdentityScreen(),
        ),
        // --- Billing Routes ---
        GoRoute(
          path: '/billing/trial',
          builder: (context, state) => const TrialAuthorizationScreen(),
        ),
        GoRoute(
          path: '/blocked',
          builder: (context, state) => const PlaceholderScreen(title: 'Account Blocked / Action Required'),
        ),
        // --- Module Selection & Wizard ---
        GoRoute(
          path: '/modules',
          builder: (context, state) => const ModuleSelectionScreen(),
        ),
        GoRoute(
          path: '/truss-wizard',
          builder: (context, state) {
            final projectId = _parseSafeProjectId(state.uri.queryParameters['projectId']);
            return TrussConfigurationWizardScreen(existingProjectId: projectId);
          },
        ),
        GoRoute(
          path: '/truss-planner',
          builder: (context, state) {
            final projectId = _parseSafeProjectId(state.uri.queryParameters['projectId']);
            final trussSize = _parseBoundedDouble(state.uri.queryParameters['trussSize'], min: 1.0, max: 100.0);
            final width = _parseBoundedDouble(state.uri.queryParameters['width'], min: 1.0, max: 500.0);
            final length = _parseBoundedDouble(state.uri.queryParameters['length'], min: 1.0, max: 500.0);
            return MandapEditorScreen(
              projectId: projectId ?? 'new',
              initialTrussSize: trussSize,
              initialPlotWidth: width,
              initialPlotLength: length,
            );
          },
        ),
        // --- App Routes (Entitlement Protected) ---
        GoRoute(
          path: '/projects',
          builder: (context, state) => const ProjectsDashboardScreen(),
        ),
        GoRoute(
          path: '/editor',
          builder: (context, state) {
            final projectId = _parseSafeProjectId(state.uri.queryParameters['projectId']) ?? 'new';
            final trussSize = _parseBoundedDouble(state.uri.queryParameters['trussSize'], min: 1.0, max: 100.0);
            final calcSize = _parseBoundedDouble(state.uri.queryParameters['calcSize'], min: 1.0, max: 100.0);
            final width = _parseBoundedDouble(state.uri.queryParameters['width'], min: 1.0, max: 500.0);
            final length = _parseBoundedDouble(state.uri.queryParameters['length'], min: 1.0, max: 500.0);
            return MandapEditorScreen(
              projectId: projectId,
              initialTrussSize: trussSize,
              initialCalculationUnitSize: calcSize,
              initialPlotWidth: width,
              initialPlotLength: length,
            );
          },
        ),
        GoRoute(
          path: '/component-wizard',
          builder: (context, state) {
            final projectId = _parseSafeProjectId(state.uri.queryParameters['projectId']) ?? 'new';
            return ComponentWizardScreen(projectId: projectId);
          },
        ),
        GoRoute(
          path: '/pole',
          builder: (context, state) {
            final projectId = _parseSafeProjectId(state.uri.queryParameters['projectId']);
            final len = _parseBoundedDouble(state.uri.queryParameters['length'], min: 1.0, max: 500.0);
            final wid = _parseBoundedDouble(state.uri.queryParameters['width'], min: 1.0, max: 500.0);
            final pipe = _parseBoundedDouble(state.uri.queryParameters['pipeSize'], min: 1.0, max: 100.0);
            return PoleCalculatorScreen(
              projectId: projectId ?? 'new',
              initialLength: len,
              initialWidth: wid,
              initialPipeSize: pipe,
            );
          },
        ),
        GoRoute(
          path: '/stage',
          builder: (context, state) {
            final projectId = _parseSafeProjectId(state.uri.queryParameters['projectId']);
            final len = _parseBoundedDouble(state.uri.queryParameters['length'], min: 1.0, max: 500.0);
            final wid = _parseBoundedDouble(state.uri.queryParameters['width'], min: 1.0, max: 500.0);
            final tl = _parseBoundedDouble(state.uri.queryParameters['tableLength'], min: 1.0, max: 100.0);
            final tw = _parseBoundedDouble(state.uri.queryParameters['tableWidth'], min: 1.0, max: 100.0);
            return StageCalculatorScreen(
              projectId: projectId ?? 'new',
              initialLength: len,
              initialWidth: wid,
              initialTableLength: tl,
              initialTableWidth: tw,
            );
          },
        ),
        GoRoute(
          path: '/flooring',
          builder: (context, state) {
            final projectId = _parseSafeProjectId(state.uri.queryParameters['projectId']);
            final len = _parseBoundedDouble(state.uri.queryParameters['length'], min: 1.0, max: 500.0);
            final wid = _parseBoundedDouble(state.uri.queryParameters['width'], min: 1.0, max: 500.0);
            final cl = _parseBoundedDouble(state.uri.queryParameters['carpetLength'], min: 1.0, max: 100.0);
            final cw = _parseBoundedDouble(state.uri.queryParameters['carpetWidth'], min: 1.0, max: 100.0);
            return FlooringCalculatorScreen(
              projectId: projectId ?? 'new',
              initialLength: len,
              initialWidth: wid,
              initialCarpetLength: cl,
              initialCarpetWidth: cw,
            );
          },
        ),
      ],
    );
  }
}
