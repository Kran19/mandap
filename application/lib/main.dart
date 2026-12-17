import 'dart:async';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'l10n/app_localizations.dart';

import 'core/router/app_router.dart';
import 'core/localization/locale_notifier.dart';
import 'core/theme/theme_notifier.dart';
import 'features/auth/application/bootstrap_coordinator.dart';
import 'features/auth/infrastructure/auth_repository.dart';
import 'features/billing/infrastructure/billing_repository.dart';
import 'features/projects/infrastructure/projects_repository.dart';
import 'core/network/api_client.dart';
import 'features/projects/infrastructure/project_version_repository.dart';

import 'package:flutter/foundation.dart';

// API URL - Uses configured API_BASE_URL or defaults to live remote server
String get apiBaseUrl {
  return const String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'https://mandapbuilder.vardaansmartsolutions.com/api/v1',
  );
}

void main() {
  runApp(const MandapApp());
}

class MandapApp extends StatelessWidget {
  const MandapApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MultiProvider(
      providers: [
        Provider<AuthRepository>(
          create: (_) => AuthRepository(baseUrl: apiBaseUrl),
        ),
        ProxyProvider<AuthRepository, BillingRepository>(
          update: (_, auth, __) => BillingRepository(
            baseUrl: apiBaseUrl,
            tokenProvider: auth,
          ),
        ),
        ProxyProvider<AuthRepository, ProjectsRepository>(
          update: (_, auth, __) => ProjectsRepository(
            baseUrl: apiBaseUrl,
            tokenProvider: auth,
          ),
        ),
        ProxyProvider<AuthRepository, ApiClient>(
          update: (_, auth, prev) => prev ?? ApiClient(
            baseUrl: apiBaseUrl,
            tokenProvider: auth,
          ),
          dispose: (_, client) => client.close(),
        ),
        ProxyProvider<ApiClient, ProjectVersionRepository>(
          update: (_, client, __) => ProjectVersionRepository(
            apiClient: client,
          ),
        ),
        ChangeNotifierProvider<BootstrapCoordinator>(
          create: (context) {
            final authRepo = context.read<AuthRepository>();
            final coordinator = BootstrapCoordinator(
              authRepository: authRepo,
              billingRepository: context.read<BillingRepository>(),
            );
            authRepo.onSessionExpired = () => coordinator.handleSessionExpired();
            coordinator.bootstrap();
            return coordinator;
          },
        ),
        ChangeNotifierProvider<LocaleNotifier>(
          create: (_) => LocaleNotifier(),
        ),
        ChangeNotifierProvider<ThemeNotifier>(
          create: (_) => ThemeNotifier(),
        ),
      ],
      child: const _MandapRouterApp(),
    );
  }
}

class _MandapRouterApp extends StatefulWidget {
  const _MandapRouterApp();

  @override
  State<_MandapRouterApp> createState() => _MandapRouterAppState();
}

class _MandapRouterAppState extends State<_MandapRouterApp>
    with WidgetsBindingObserver {
  late final _router = AppRouter.createRouter(context.read<BootstrapCoordinator>());
  Timer? _revalidateTimer;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _revalidateTimer = Timer.periodic(const Duration(minutes: 5), (_) {
      if (mounted) {
        context.read<BootstrapCoordinator>().revalidateIfStale();
      }
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && mounted) {
      context.read<BootstrapCoordinator>().revalidateIfStale();
    }
  }

  @override
  void dispose() {
    _revalidateTimer?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    _router.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final themeNotifier = context.watch<ThemeNotifier>();

    return MaterialApp.router(
      title: 'Mandap Builder',
      debugShowCheckedModeBanner: false,
      themeMode: themeNotifier.themeMode,
      theme: ThemeData(
        brightness: Brightness.light,
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFFE5C07B),
          brightness: Brightness.light,
        ),
        useMaterial3: true,
      ),
      darkTheme: ThemeData(
        brightness: Brightness.dark,
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFF0F172A),
          brightness: Brightness.dark,
        ),
        useMaterial3: true,
      ),
      routerConfig: _router,
      locale: context.watch<LocaleNotifier>().locale,
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      supportedLocales: const [
        Locale('en'),
        Locale('hi'),
        Locale('gu'),
        Locale('ta'),
        Locale('te'),
        Locale('mr'),
        Locale('bn'),
      ],
      localeResolutionCallback: (locale, supportedLocales) {
        if (locale != null) {
          for (final supportedLocale in supportedLocales) {
            if (supportedLocale.languageCode == locale.languageCode) {
              return supportedLocale;
            }
          }
        }
        return const Locale('en');
      },
    );
  }
}
