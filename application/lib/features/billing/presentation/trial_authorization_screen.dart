import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../infrastructure/billing_repository.dart';
import '../infrastructure/razorpay_bridge.dart';
import '../domain/models/billing_pricing_config.dart';
import '../billing_config.dart';
import '../../auth/application/bootstrap_coordinator.dart';
import '../../../core/localization/language_selector_dialog.dart';
import 'trial_expired_dialog.dart';

class TrialAuthorizationScreen extends StatefulWidget {
  const TrialAuthorizationScreen({super.key});

  @override
  State<TrialAuthorizationScreen> createState() => _TrialAuthorizationScreenState();
}

class _TrialAuthorizationScreenState extends State<TrialAuthorizationScreen> with WidgetsBindingObserver {
  bool _isLoading = true;
  bool _isProcessing = false;
  String? _errorMessage;

  // Selected billing cycle: 'yearly' (default) or 'monthly'
  String _selectedPlanType = 'yearly';

  List<dynamic> _plans = [];
  String? _yearlyPlanId;
  String? _monthlyPlanId;
  String _planSlug = 'professional';

  // Prices & trial config fetched from Admin Panel API (with design fallbacks)
  int _yearlyPrice = 1199;
  int _originalYearlyPrice = 2398;
  int _monthlyPrice = 99;
  int _originalMonthlyPrice = 199;
  String _yearlyBadgeText = 'BEST VALUE';
  int _trialDays = 15;

  int get _yearlyDiscountPercentage {
    if (_originalYearlyPrice <= _yearlyPrice || _yearlyPrice <= 0) return 0;
    return (((_originalYearlyPrice - _yearlyPrice) / _originalYearlyPrice) * 100).round();
  }

  int get _monthlyDiscountPercentage {
    if (_originalMonthlyPrice <= _monthlyPrice || _monthlyPrice <= 0) return 0;
    return (((_originalMonthlyPrice - _monthlyPrice) / _originalMonthlyPrice) * 100).round();
  }

  String _formatInr(int amount) => BillingPricingConfig.formatInr(amount);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _fetchPlansFromAdminApi();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && mounted) {
      context.read<BootstrapCoordinator>().bootstrap();
    }
  }

  Future<void> _fetchPlansFromAdminApi() async {
    try {
      final billingRepo = context.read<BillingRepository>();
      BillingPricingConfig? remoteConfig;
      try {
        remoteConfig = await billingRepo.getBillingConfig();
      } catch (_) {}

      final plans = await billingRepo.getActivePlans();

      if (mounted) {
        setState(() {
          _plans = plans;
          if (remoteConfig != null) {
            _planSlug = remoteConfig.planSlug;
            _yearlyPlanId = remoteConfig.planId;
            _monthlyPlanId = remoteConfig.planId;
            _yearlyPrice = remoteConfig.yearlyPrice;
            _originalYearlyPrice = remoteConfig.yearlyCompareAtPrice;
            _monthlyPrice = remoteConfig.monthlyPrice;
            _originalMonthlyPrice = remoteConfig.monthlyCompareAtPrice;
            _yearlyBadgeText = remoteConfig.yearlyBadgeText;
            _trialDays = remoteConfig.defaultFreeTrialDays;
          }

          if (plans.isNotEmpty) {
            final parsed = BillingPricingConfig.fromPlansList(
              plans,
              base: remoteConfig ?? BillingPricingConfig.defaults,
            );
            _planSlug = parsed.planSlug;
            _yearlyPlanId = parsed.planId ?? plans.first['id']?.toString();
            _monthlyPlanId = parsed.planId ?? plans.first['id']?.toString();
            _yearlyPrice = parsed.yearlyPrice;
            _originalYearlyPrice = parsed.yearlyCompareAtPrice;
            _monthlyPrice = parsed.monthlyPrice;
            _originalMonthlyPrice = parsed.monthlyCompareAtPrice;
            _yearlyBadgeText = parsed.yearlyBadgeText;
            _trialDays = parsed.defaultFreeTrialDays;
          }
          _isLoading = false;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _isLoading = false;
        });
      }
    }
  }

  Future<void> _handleContinuePayment() async {
    if (_isProcessing) return;

    setState(() {
      _isProcessing = true;
      _errorMessage = null;
    });

    final coordinator = context.read<BootstrapCoordinator>();
    final billingRepo = context.read<BillingRepository>();
    final user = coordinator.current.user;

    final selectedPlanId = (_selectedPlanType == 'yearly' ? _yearlyPlanId : _monthlyPlanId) ??
        (_plans.isNotEmpty ? _plans.first['id']?.toString() : 'plan_standard');

    final orgId = user?.organizationId ?? 'org_default';
    final identityRef = (user != null && user.email.isNotEmpty)
        ? user.email
        : (user?.phone?.isNotEmpty == true ? user!.phone! : (user?.id ?? 'mandap_member'));

    final isYearly = _selectedPlanType == 'yearly';
    final selectedAmountRupees = isYearly ? _yearlyPrice : _monthlyPrice;
    final planTitle = isYearly ? 'Yearly Plan (₹${_formatInr(_yearlyPrice)}/yr)' : 'Monthly Plan (₹${_formatInr(_monthlyPrice)}/mo)';

    try {
      // 1. Create a real backend order for the selected plan interval when authenticated
      String? providerOrderId;
      int checkoutAmountPaise = selectedAmountRupees * 100;
      String checkoutCurrency = 'INR';
      String razorpayKey = RazorpayConfig.keyId;

      if (orgId != 'org_default') {
        try {
          final orderResp = await billingRepo.createCheckoutOrder(
            organizationId: orgId,
            planSlug: _planSlug,
            interval: _selectedPlanType,
          );
          final checkout = orderResp?['checkout'] as Map<String, dynamic>?;
          if (checkout != null) {
            providerOrderId = checkout['providerOrderId']?.toString();
            checkoutAmountPaise = (checkout['amount'] as num?)?.toInt() ?? checkoutAmountPaise;
            checkoutCurrency = checkout['currency']?.toString() ?? 'INR';
            if (checkout['keyId'] != null && checkout['keyId'].toString().isNotEmpty) {
              razorpayKey = checkout['keyId'].toString();
            }
          }
        } catch (e) {
          debugPrint('Create checkout order fallback: $e');
        }
      }

      if (!mounted) return;

      // 2. Launch Razorpay Checkout for the live plan amount
      final checkoutResult = await RazorpayBridge.openCheckout(
        context: context,
        key: razorpayKey,
        amount: checkoutAmountPaise,
        orderId: providerOrderId,
        name: 'Mandap Builder',
        description: '$planTitle - Mandap Builder Pro',
        currency: checkoutCurrency,
        prefill: {
          'name': '${user?.firstName ?? ''} ${user?.lastName ?? ''}'.trim().isEmpty
              ? 'Mandap Partner'
              : '${user?.firstName ?? ''} ${user?.lastName ?? ''}'.trim(),
          'email': user?.email ?? 'partner@mandapbuilder.com',
          'contact': user?.phone ?? '',
        },
        notes: {
          'plan': _selectedPlanType,
          'plan_slug': _planSlug,
          'trial_days': '$_trialDays',
          'organization_id': orgId,
        },
      );

      // If user dismissed or cancelled the Razorpay modal
      if (checkoutResult == null) {
        if (mounted) {
          setState(() => _isProcessing = false);
        }
        return;
      }

      // 3. Verify checkout payment on backend so Order, Payment & ACTIVE Subscription persist
      bool verifiedPaid = false;
      final rzpOrderId = checkoutResult['razorpay_order_id']?.toString() ?? providerOrderId;
      final rzpPaymentId = checkoutResult['razorpay_payment_id']?.toString();
      final rzpSignature = checkoutResult['razorpay_signature']?.toString();

      if (orgId != 'org_default' &&
          rzpOrderId != null &&
          rzpPaymentId != null &&
          rzpSignature != null) {
        try {
          final verifyRes = await billingRepo.verifyCheckoutPayment(
            organizationId: orgId,
            providerOrderId: rzpOrderId,
            providerPaymentId: rzpPaymentId,
            signature: rzpSignature,
          );
          if (verifyRes != null && verifyRes['success'] == true) {
            verifiedPaid = true;
          }
        } catch (e) {
          debugPrint('Checkout verification note: $e');
        }
      }

      if (!verifiedPaid && selectedPlanId != null && orgId != 'org_default') {
        try {
          await billingRepo.setupTrial(
            organizationId: orgId,
            planId: selectedPlanId,
            identityReference: identityRef,
            idempotencyKey: 'trial_${user?.id ?? 'guest'}_${DateTime.now().millisecondsSinceEpoch}',
          ).timeout(const Duration(seconds: 2), onTimeout: () => null);
        } catch (e) {
          debugPrint('Trial setup API sync: $e');
        }
      }

      // 4. Persist Subscription locally and refresh coordinator
      final prefs = await SharedPreferences.getInstance();
      final uId = user?.id ?? 'current';
      final now = DateTime.now();
      final trialEnd = now.add(Duration(days: _trialDays));

      await prefs.setBool('subscribed_$uId', true);
      await prefs.setBool('autopay_subscribed_$uId', true);
      await prefs.setBool('autopay_15day_trial_active_$uId', true);
      await prefs.setBool('autopay_trial_authorized', true);
      await prefs.setString('autopay_15day_trial_plan_$uId', _selectedPlanType);
      await prefs.setString('autopay_15day_trial_start_$uId', now.toIso8601String());
      await prefs.setString('autopay_15day_trial_end_$uId', trialEnd.toIso8601String());

      if (user?.email != null && user!.email.isNotEmpty) {
        await prefs.setBool('autopay_15day_trial_active_${user.email}', true);
      }

      // 4. Refresh coordinator to unlock app
      try {
        await coordinator.bootstrap();
      } catch (e) {
        debugPrint('Bootstrap refresh: $e');
      }

      if (mounted) {
        setState(() => _isProcessing = false);
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Subscription Activated!'),
            backgroundColor: Color(0xFF1E3A24),
            duration: Duration(seconds: 2),
          ),
        );
        // Show Language Selection Pop-up
        await LanguageSelectorDialog.show(context);
        if (mounted) {
          // Navigate to /modules
          context.go('/modules');
        }
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _isProcessing = false;
          _errorMessage = 'Could not process subscription. Please try again.';
        });
      }
    }
  }

  Future<void> _resetTrialState() async {
    final prefs = await SharedPreferences.getInstance();
    final keys = prefs.getKeys().where((k) => k.startsWith('autopay_') || k.contains('trial')).toList();
    for (final k in keys) {
      await prefs.remove(k);
    }
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Trial reset. You can test again freely.'),
          backgroundColor: Color(0xFF1E1E24),
          duration: Duration(seconds: 2),
        ),
      );
    }
  }

  void _handleBackOrLogout() {
    final coordinator = context.read<BootstrapCoordinator>();
    if (coordinator.isFreeTrial) {
      if (context.canPop()) {
        context.pop();
      } else {
        context.go('/modules');
      }
      return;
    }

    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: const Color(0xFF1E1E24),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: const BorderSide(color: Color(0xFF333333)),
        ),
        title: const Text(
          'Sign Out?',
          style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold),
        ),
        content: const Text(
          'A 15-day free trial authorization is required to use Mandap Builder. You can sign out and return anytime.',
          style: TextStyle(color: Color(0xFFB5A995), fontSize: 13.5),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: const Text('Cancel', style: TextStyle(color: Colors.white70)),
          ),
          ElevatedButton(
            onPressed: () {
              Navigator.of(ctx).pop();
              context.read<BootstrapCoordinator>().logout();
            },
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFFE5C07B),
              foregroundColor: Colors.black,
            ),
            child: const Text('Sign Out', style: TextStyle(fontWeight: FontWeight.bold)),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final screenWidth = MediaQuery.of(context).size.width;
    final isSmallPhone = screenWidth < 360;
    final isDesktop = screenWidth >= 900;
    final isTablet = screenWidth >= 600 && screenWidth < 900;
    final contentMaxWidth = isDesktop ? 540.0 : (isTablet ? 500.0 : double.infinity);
    final horizontalPadding = isSmallPhone ? 12.0 : (isDesktop ? 24.0 : 16.0);

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) {
          _handleBackOrLogout();
        }
      },
      child: Scaffold(
        backgroundColor: const Color(0xFF090A0C),
        body: SizedBox.expand(
          child: Stack(
            fit: StackFit.expand,
            children: [
              // 1. Background Image (razorbg.png) - full-screen on all devices (mobile, tablet, desktop)
              Positioned.fill(
                child: Image.asset(
                  'assets/images/razorbg.png',
                  fit: BoxFit.cover,
                  alignment: Alignment.topRight,
                  errorBuilder: (ctx, err, _) {
                    debugPrint('RAZORBG LOAD ERROR: $err');
                    return Container(color: const Color(0xFF090A0C));
                  },
                ),
              ),

              // 2. Subtle horizontal gradient so heading text is legible, while glowing truss remains bright
              Positioned.fill(
                child: Container(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.centerLeft,
                      end: Alignment.centerRight,
                      colors: [
                        const Color(0xFF090A0C).withOpacity(0.92),
                        const Color(0xFF090A0C).withOpacity(0.55),
                        const Color(0xFF090A0C).withOpacity(0.15),
                      ],
                      stops: const [0.0, 0.48, 0.90],
                    ),
                  ),
                ),
              ),

              // 3. Smooth vertical transition fading down into dark background behind cards
              Positioned.fill(
                child: Container(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      colors: [
                        Colors.transparent,
                        const Color(0xFF090A0C).withOpacity(0.25),
                        const Color(0xFF090A0C).withOpacity(0.78),
                        const Color(0xFF090A0C).withOpacity(0.98),
                      ],
                      stops: const [0.0, 0.28, 0.65, 0.88],
                    ),
                  ),
                ),
              ),

              // Main Scrollable Interactive Content
              SafeArea(
                child: Center(
                  child: ConstrainedBox(
                    constraints: BoxConstraints(maxWidth: contentMaxWidth),
                    child: SingleChildScrollView(
                      physics: const BouncingScrollPhysics(),
                      padding: EdgeInsets.symmetric(
                        horizontal: horizontalPadding,
                        vertical: isSmallPhone ? 10.0 : 14.0,
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          // Top Navigation Bar
                          _buildTopBar(),

                          const SizedBox(height: 18),

                          // Hero Header (Choose your plan)
                          _buildHeroHeader(),

                          const SizedBox(height: 20),

                          // Error Banner (if any)
                          if (_errorMessage != null) _buildErrorBanner(),

                          // Plan Cards (Yearly & Monthly)
                          _buildPlanCards(),

                          const SizedBox(height: 16),

                          // 15-Day Free Trial Capsule Banner
                          _buildTrialBanner(),

                          const SizedBox(height: 20),

                          // 4 Features (2x2 Grid)
                          _buildFeaturesGrid(),

                          const SizedBox(height: 20),

                          // Razorpay Secure Payment Information Card
                          _buildPaymentSecurityCard(),

                          const SizedBox(height: 20),

                          // Proceed to Payment Button
                          _buildContinueButton(),

                          const SizedBox(height: 16),

                          // Footer Links (Terms | Privacy)
                          _buildFooterLinks(),

                          const SizedBox(height: 12),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  // --- WIDGET BUILDERS ---

  Widget _buildTopBar() {
    return Row(
      children: [
        IconButton(
          onPressed: _handleBackOrLogout,
          icon: const Icon(Icons.arrow_back, color: Colors.white, size: 22),
          padding: EdgeInsets.zero,
          constraints: const BoxConstraints(),
        ),
        Expanded(
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              // Mandap Logo Icon & Text
              Image.asset(
                'assets/images/logo.png',
                height: 26,
                errorBuilder: (_, __, ___) => const Icon(
                  Icons.roofing_rounded,
                  color: Color(0xFFE5C07B),
                  size: 24,
                ),
              ),
              const SizedBox(width: 8),
              Text(
                'MANDAP',
                style: GoogleFonts.cinzel(
                  fontSize: 19,
                  fontWeight: FontWeight.bold,
                  letterSpacing: 2.5,
                  color: const Color(0xFFFBF5E8),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(width: 22),
      ],
    );
  }

  Widget _buildHeroHeader() {
    final coordinator = context.watch<BootstrapCoordinator>();
    final isTrialActive = coordinator.isFreeTrial;
    final daysLeft = coordinator.remainingFreeDays;
    final totalDays = coordinator.totalTrialDays;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Subscribe to\ncontinue',
          style: GoogleFonts.playfairDisplay(
            fontSize: 32,
            fontWeight: FontWeight.bold,
            color: const Color(0xFFFBF5E8),
            height: 1.15,
            letterSpacing: -0.5,
          ),
        ),
        const SizedBox(height: 8),
        Text(
          isTrialActive
              ? 'You have $daysLeft ${daysLeft == 1 ? 'day' : 'days'} left in your $totalDays-day free trial.\nSubscribe anytime to continue with Pro access.'
              : 'Your $_trialDays-day free trial has concluded.\nSubscribe to a plan to continue using Mandap Builder.',
          style: TextStyle(
            fontSize: 14,
            color: Colors.white.withOpacity(0.72),
            height: 1.35,
          ),
        ),
      ],
    );
  }

  Widget _buildErrorBanner() {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      margin: const EdgeInsets.only(bottom: 16),
      decoration: BoxDecoration(
        color: Colors.red.withOpacity(0.12),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: Colors.red.withOpacity(0.4)),
      ),
      child: Row(
        children: [
          const Icon(Icons.error_outline, color: Colors.redAccent, size: 18),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              _errorMessage!,
              style: const TextStyle(color: Colors.redAccent, fontSize: 13),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildPlanCards() {
    final isYearlySelected = _selectedPlanType == 'yearly';

    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // 1. YEARLY PLAN (BEST VALUE)
        Expanded(
          child: GestureDetector(
            onTap: () {
              setState(() {
                _selectedPlanType = 'yearly';
              });
            },
            child: Stack(
              clipBehavior: Clip.none,
              children: [
                // Card Container
                Container(
                  padding: const EdgeInsets.fromLTRB(14, 18, 14, 14),
                  decoration: BoxDecoration(
                    color: isYearlySelected
                        ? const Color(0xFF241C10).withOpacity(0.88)
                        : const Color(0xFF131518).withOpacity(0.85),
                    borderRadius: BorderRadius.circular(18),
                    border: Border.all(
                      color: isYearlySelected
                          ? const Color(0xFFE5C07B)
                          : Colors.white.withOpacity(0.12),
                      width: isYearlySelected ? 1.8 : 1.0,
                    ),
                    boxShadow: isYearlySelected
                        ? [
                            BoxShadow(
                              color: const Color(0xFFE5C07B).withOpacity(0.22),
                              blurRadius: 16,
                              spreadRadius: 1,
                              offset: const Offset(0, 4),
                            ),
                          ]
                        : null,
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      // Top Row: Title + Checkmark
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          const Text(
                            'Yearly Plan',
                            style: TextStyle(
                              fontSize: 14.5,
                              fontWeight: FontWeight.w600,
                              color: Color(0xFFECE4D5),
                            ),
                          ),
                          Container(
                            width: 20,
                            height: 20,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              color: isYearlySelected
                                  ? const Color(0xFFE5C07B)
                                  : Colors.transparent,
                              border: Border.all(
                                color: isYearlySelected
                                    ? const Color(0xFFE5C07B)
                                    : Colors.white.withOpacity(0.3),
                                width: 1.5,
                              ),
                            ),
                            child: isYearlySelected
                                ? const Icon(Icons.check, size: 14, color: Colors.black)
                                : null,
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      // Price (Responsive FittedBox)
                      FittedBox(
                        fit: BoxFit.scaleDown,
                        alignment: Alignment.centerLeft,
                        child: RichText(
                          text: TextSpan(
                            children: [
                              TextSpan(
                                text: '₹${_formatInr(_yearlyPrice)}',
                                style: const TextStyle(
                                  fontSize: 26,
                                  fontWeight: FontWeight.bold,
                                  color: Colors.white,
                                ),
                              ),
                              const TextSpan(
                                text: ' / year',
                                style: TextStyle(
                                  fontSize: 12.5,
                                  color: Color(0xFFB5A995),
                                  fontWeight: FontWeight.w500,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(height: 8),
                      // Strikethrough & Discount Badge
                      Wrap(
                        crossAxisAlignment: WrapCrossAlignment.center,
                        spacing: 6,
                        runSpacing: 4,
                        children: [
                          if (_originalYearlyPrice > _yearlyPrice)
                            Text(
                              '₹${_formatInr(_originalYearlyPrice)}',
                              style: TextStyle(
                                fontSize: 12.5,
                                color: Colors.white.withOpacity(0.55),
                                decoration: TextDecoration.lineThrough,
                                decorationColor: const Color(0xFFFF5252),
                                decorationThickness: 2,
                              ),
                            ),
                          if (_yearlyDiscountPercentage > 0)
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                              decoration: BoxDecoration(
                                color: const Color(0xFFE5C07B),
                                borderRadius: BorderRadius.circular(6),
                              ),
                              child: Text(
                                'Save $_yearlyDiscountPercentage%',
                                style: const TextStyle(
                                  fontSize: 10.5,
                                  fontWeight: FontWeight.w800,
                                  color: Colors.black,
                                ),
                              ),
                            ),
                        ],
                      ),
                    ],
                  ),
                ),

                // Floating "BEST VALUE" Pill Badge
                Positioned(
                  top: -10,
                  left: 14,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                    decoration: BoxDecoration(
                      color: const Color(0xFFE5C07B),
                      borderRadius: BorderRadius.circular(8),
                      boxShadow: [
                        BoxShadow(
                          color: Colors.black.withOpacity(0.3),
                          blurRadius: 4,
                          offset: const Offset(0, 2),
                        ),
                      ],
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(Icons.workspace_premium, size: 11, color: Colors.black),
                        const SizedBox(width: 3),
                        Text(
                          _yearlyBadgeText,
                          style: const TextStyle(
                            fontSize: 9.5,
                            fontWeight: FontWeight.w900,
                            letterSpacing: 0.5,
                            color: Colors.black,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),

        const SizedBox(width: 12),

        // 2. MONTHLY PLAN
        Expanded(
          child: GestureDetector(
            onTap: () {
              setState(() {
                _selectedPlanType = 'monthly';
              });
            },
            child: Container(
              padding: const EdgeInsets.fromLTRB(14, 18, 14, 14),
              decoration: BoxDecoration(
                color: !isYearlySelected
                    ? const Color(0xFF241C10).withOpacity(0.88)
                    : const Color(0xFF131518).withOpacity(0.85),
                borderRadius: BorderRadius.circular(18),
                border: Border.all(
                  color: !isYearlySelected
                      ? const Color(0xFFE5C07B)
                      : Colors.white.withOpacity(0.12),
                  width: !isYearlySelected ? 1.8 : 1.0,
                ),
                boxShadow: !isYearlySelected
                    ? [
                        BoxShadow(
                          color: const Color(0xFFE5C07B).withOpacity(0.22),
                          blurRadius: 16,
                          spreadRadius: 1,
                          offset: const Offset(0, 4),
                        ),
                      ]
                    : null,
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // Top Row: Title + Radio
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text(
                        'Monthly Plan',
                        style: TextStyle(
                          fontSize: 14.5,
                          fontWeight: FontWeight.w600,
                          color: Color(0xFFECE4D5),
                        ),
                      ),
                      Container(
                        width: 20,
                        height: 20,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: !isYearlySelected
                              ? const Color(0xFFE5C07B)
                              : Colors.transparent,
                          border: Border.all(
                            color: !isYearlySelected
                                ? const Color(0xFFE5C07B)
                                : Colors.white.withOpacity(0.3),
                            width: 1.5,
                          ),
                        ),
                        child: !isYearlySelected
                            ? const Icon(Icons.check, size: 14, color: Colors.black)
                            : null,
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  // Price (Responsive FittedBox)
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: Alignment.centerLeft,
                    child: RichText(
                      text: TextSpan(
                        children: [
                          TextSpan(
                            text: '₹${_formatInr(_monthlyPrice)}',
                            style: const TextStyle(
                              fontSize: 26,
                              fontWeight: FontWeight.bold,
                              color: Colors.white,
                            ),
                          ),
                          const TextSpan(
                            text: ' / month',
                            style: TextStyle(
                              fontSize: 12.5,
                              color: Color(0xFFB5A995),
                              fontWeight: FontWeight.w500,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 8),
                  // Strikethrough & Discount Badge
                  Wrap(
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: 6,
                    runSpacing: 4,
                    children: [
                      if (_originalMonthlyPrice > _monthlyPrice)
                        Text(
                          '₹${_formatInr(_originalMonthlyPrice)}',
                          style: TextStyle(
                            fontSize: 12.5,
                            color: Colors.white.withOpacity(0.55),
                            decoration: TextDecoration.lineThrough,
                            decorationColor: const Color(0xFFFF5252),
                            decorationThickness: 2,
                          ),
                        ),
                      if (_monthlyDiscountPercentage > 0)
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                          decoration: BoxDecoration(
                            color: const Color(0xFFE5C07B),
                            borderRadius: BorderRadius.circular(6),
                          ),
                          child: Text(
                            'Save $_monthlyDiscountPercentage%',
                            style: const TextStyle(
                              fontSize: 10.5,
                              fontWeight: FontWeight.w800,
                              color: Colors.black,
                            ),
                          ),
                        ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildTrialBanner() {
    final coordinator = context.watch<BootstrapCoordinator>();
    final isTrialActive = coordinator.isFreeTrial;
    final daysLeft = coordinator.remainingFreeDays;
    final totalDays = coordinator.totalTrialDays;

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      decoration: BoxDecoration(
        color: const Color(0xFF1E170E).withOpacity(0.85),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFF6B5328), width: 1.0),
      ),
      child: FittedBox(
        fit: BoxFit.scaleDown,
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(Icons.workspace_premium_rounded, color: Color(0xFFE5C07B), size: 19),
            const SizedBox(width: 8),
            Text(
              isTrialActive
                  ? '$totalDays-day free trial active • $daysLeft ${daysLeft == 1 ? 'day' : 'days'} remaining'
                  : '$_trialDays-day free trial ended • Subscribe to Pro',
              style: const TextStyle(
                fontSize: 14.5,
                fontWeight: FontWeight.w700,
                color: Color(0xFFE5C07B),
                letterSpacing: 0.2,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildFeaturesGrid() {
    const goldColor = Color(0xFFE5C07B);

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 14),
      decoration: BoxDecoration(
        color: const Color(0xFF14171D).withOpacity(0.85),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: goldColor.withOpacity(0.22),
          width: 1.0,
        ),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.25),
            blurRadius: 10,
            offset: const Offset(0, 3),
          ),
        ],
      ),
      child: IntrinsicHeight(
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // 1. Interactive 2D & 3D layouts (Exact 3D Isometric Cube)
            Expanded(
              child: _buildFeatureBox(
                iconWidget: SizedBox(
                  width: 25,
                  height: 25,
                  child: Image.asset(
                    'assets/images/feature_cube.png',
                    fit: BoxFit.contain,
                    color: goldColor,
                    colorBlendMode: BlendMode.srcIn,
                  ),
                ),
                text: 'Interactive\n2D & 3D\nlayouts',
              ),
            ),
            _buildFeatureDivider(),

            // 2. Automatic truss and pole calcs (Exact Arched Truss Icon)
            Expanded(
              child: _buildFeatureBox(
                iconWidget: SizedBox(
                  width: 34,
                  height: 23,
                  child: Image.asset(
                    'assets/images/feature_truss.png',
                    fit: BoxFit.contain,
                    color: goldColor,
                    colorBlendMode: BlendMode.srcIn,
                  ),
                ),
                text: 'Automatic\ntruss and\npole calcs',
              ),
            ),
            _buildFeatureDivider(),

            // 3. Instant Material Estimates (Exact Clipboard with Checkmark)
            Expanded(
              child: _buildFeatureBox(
                iconWidget: SizedBox(
                  width: 24,
                  height: 25,
                  child: Image.asset(
                    'assets/images/feature_clipboard.png',
                    fit: BoxFit.contain,
                    color: goldColor,
                    colorBlendMode: BlendMode.srcIn,
                  ),
                ),
                text: 'Instant BOM\n& material\nestimates',
              ),
            ),
            _buildFeatureDivider(),

            // 4. Save and manage projects (Exact Folder Icon - Full rounded right side)
            Expanded(
              child: _buildFeatureBox(
                iconWidget: SizedBox(
                  width: 28,
                  height: 24,
                  child: Image.asset(
                    'assets/images/feature_folder.png',
                    fit: BoxFit.contain,
                    color: goldColor,
                    colorBlendMode: BlendMode.srcIn,
                  ),
                ),
                text: 'Save and\nmanage\nprojects',
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildFeatureDivider() {
    return Container(
      width: 1,
      margin: const EdgeInsets.symmetric(horizontal: 4, vertical: 4),
      color: Colors.white.withOpacity(0.12),
    );
  }

  Widget _buildFeatureBox({required Widget iconWidget, required String text}) {
    return Column(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        SizedBox(
          height: 26,
          child: Center(child: iconWidget),
        ),
        const SizedBox(height: 7),
        FittedBox(
          fit: BoxFit.scaleDown,
          child: Text(
            text,
            textAlign: TextAlign.center,
            style: const TextStyle(
              fontSize: 10.5,
              fontWeight: FontWeight.w500,
              color: Color(0xFFECE4D5),
              height: 1.22,
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildPaymentSecurityCard() {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: const Color(0xFF111419).withOpacity(0.92),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFF242A36), width: 1.0),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Header Row with Razorpay Logo
          Row(
            children: [
              const Icon(Icons.shield_outlined, color: Color(0xFF3395FF), size: 20),
              const SizedBox(width: 8),
              RichText(
                text: const TextSpan(
                  children: [
                    TextSpan(
                      text: 'Razorpay ',
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.bold,
                        fontStyle: FontStyle.italic,
                        color: Color(0xFF3395FF),
                      ),
                    ),
                    TextSpan(
                      text: 'Secure Checkout',
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.bold,
                        color: Colors.white,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            '100% secure payment gateway powered by Razorpay. Supports UPI, Google Pay, PhonePe, Paytm, Debit/Credit Cards & Net Banking.',
            style: TextStyle(
              fontSize: 11.5,
              color: Colors.white.withOpacity(0.60),
              height: 1.4,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildContinueButton() {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: _isProcessing ? null : _handleContinuePayment,
        borderRadius: BorderRadius.circular(27),
        child: Ink(
          height: 52,
          decoration: BoxDecoration(
            gradient: const LinearGradient(
              colors: [Color(0xFFF7D998), Color(0xFFD4A353)],
              begin: Alignment.centerLeft,
              end: Alignment.centerRight,
            ),
            borderRadius: BorderRadius.circular(27),
            boxShadow: [
              BoxShadow(
                color: const Color(0xFFD4A353).withOpacity(0.35),
                blurRadius: 14,
                offset: const Offset(0, 4),
              ),
            ],
          ),
          child: Center(
            child: _isProcessing
                ? const SizedBox(
                    width: 22,
                    height: 22,
                    child: CircularProgressIndicator(
                      strokeWidth: 2.2,
                      color: Color(0xFF1A1202),
                    ),
                  )
                : const Padding(
                    padding: EdgeInsets.symmetric(horizontal: 16.0),
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Text(
                            'Proceed to Payment',
                            style: TextStyle(
                              fontSize: 15.5,
                              fontWeight: FontWeight.w800,
                              color: Color(0xFF1A1202),
                              letterSpacing: 0.2,
                            ),
                          ),
                          SizedBox(width: 6),
                          Icon(Icons.arrow_forward_rounded, size: 18, color: Color(0xFF1A1202)),
                        ],
                      ),
                    ),
                  ),
          ),
        ),
      ),
    );
  }

  Widget _buildFooterLinks() {
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        GestureDetector(
          onTap: () => _showLegalDialog(
            title: 'Terms of Service',
            icon: Icons.gavel_rounded,
            sections: [
              (
                title: '1. $_trialDays-Day Free Trial',
                content:
                    'All new registrations are eligible for a $_trialDays-day complimentary trial with full access to 2D & 3D mandap layouts, structural truss/pole calculations, and instant material estimations & BOM reports. No charges are billed during the trial period.',
              ),
              (
                title: '2. Subscription Plans & Access',
                content:
                    'Choose Yearly (₹${_formatInr(_yearlyPrice)}/year) or Monthly (₹${_formatInr(_monthlyPrice)}/month) for complete access to all 2D & 3D mandap modules, truss calculators, and instant BOM reports. Access is unlocked immediately upon payment.',
              ),
              (
                title: '3. Simple & Transparent',
                content:
                    'No automatic deductions or surprises. You have complete control over your subscription and account from your profile settings.',
              ),
              (
                title: '4. Structural Usage Disclaimer',
                content:
                    'Mandap Builder provides structural layout models, material estimation, and design calculators. Final execution and physical safety verification remain subject to on-site engineering and safety standards.',
              ),
            ],
          ),
          child: Text(
            'Terms',
            style: TextStyle(
              fontSize: 12.5,
              color: Colors.white.withOpacity(0.55),
              decoration: TextDecoration.underline,
              decorationColor: Colors.white.withOpacity(0.35),
            ),
          ),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14),
          child: Text(
            '|',
            style: TextStyle(fontSize: 12, color: Colors.white.withOpacity(0.35)),
          ),
        ),
        GestureDetector(
          onTap: () => _showLegalDialog(
            title: 'Privacy Policy',
            icon: Icons.privacy_tip_outlined,
            sections: const [
              (
                title: '1. Information We Collect',
                content:
                    'We collect essential account details (mobile number, profile name, and company name) to authenticate your access and save your custom mandap designs.',
              ),
              (
                title: '2. Payment Security via Razorpay',
                content:
                    'Payment processing is handled securely by Razorpay in strict compliance with RBI guidelines. Mandap Builder never stores your bank credentials, debit/credit card numbers, or CVVs.',
              ),
              (
                title: '3. Project & Design Confidentiality',
                content:
                    'Your 2D/3D layouts, stage dimensions, and project calculations are private and encrypted. We do not sell, rent, or share your proprietary event designs with third parties.',
              ),
              (
                title: '4. Your Privacy Rights',
                content:
                    'You have full control over your data. You may export your project files, request data updates, or request complete account deletion at any time.',
              ),
            ],
          ),
          child: Text(
            'Privacy',
            style: TextStyle(
              fontSize: 12.5,
              color: Colors.white.withOpacity(0.55),
              decoration: TextDecoration.underline,
              decorationColor: Colors.white.withOpacity(0.35),
            ),
          ),
        ),
      ],
    );
  }

  void _showLegalDialog({
    required String title,
    required IconData icon,
    required List<({String title, String content})> sections,
  }) {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: const Color(0xFF131518),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(20),
          side: BorderSide(color: const Color(0xFFE5C07B).withOpacity(0.25), width: 1.2),
        ),
        titlePadding: const EdgeInsets.fromLTRB(20, 20, 20, 10),
        contentPadding: const EdgeInsets.symmetric(horizontal: 20),
        actionsPadding: const EdgeInsets.fromLTRB(20, 10, 20, 16),
        title: Row(
          children: [
            Icon(icon, color: const Color(0xFFE5C07B), size: 22),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                title,
                style: const TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.bold,
                  color: Color(0xFFFBF5E8),
                ),
              ),
            ),
          ],
        ),
        content: SizedBox(
          width: MediaQuery.of(ctx).size.width * 0.88,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 440, maxHeight: 420),
            child: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                const SizedBox(height: 8),
                for (final section in sections) ...[
                  Text(
                    section.title,
                    style: const TextStyle(
                      fontSize: 13.5,
                      fontWeight: FontWeight.w700,
                      color: Color(0xFFE5C07B),
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    section.content,
                    style: TextStyle(
                      fontSize: 12.5,
                      height: 1.45,
                      color: Colors.white.withOpacity(0.75),
                    ),
                  ),
                  const SizedBox(height: 14),
                ],
              ],
            ),
          ),
        ),
      ),
        actions: [
          SizedBox(
            width: double.infinity,
            child: ElevatedButton(
              onPressed: () => Navigator.of(ctx).pop(),
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFFE5C07B),
                foregroundColor: const Color(0xFF1A1202),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                padding: const EdgeInsets.symmetric(vertical: 11),
              ),
              child: const Text(
                'Close',
                style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

// ==========================================
// CUSTOM VECTOR PAINTERS FOR THE 4 FEATURE BOXES
// ==========================================

class _IsometricCubePainter extends CustomPainter {
  final Color color;
  const _IsometricCubePainter({required this.color});

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color
      ..strokeWidth = 1.7
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    final w = size.width;
    final h = size.height;
    final cx = w / 2;
    final cy = h / 2;
    final r = w * 0.44;

    const cos30 = 0.866025;
    const sin30 = 0.5;

    final pTop = Offset(cx, cy - r);
    final pTopRight = Offset(cx + r * cos30, cy - r * sin30);
    final pBottomRight = Offset(cx + r * cos30, cy + r * sin30);
    final pBottom = Offset(cx, cy + r);
    final pBottomLeft = Offset(cx - r * cos30, cy + r * sin30);
    final pTopLeft = Offset(cx - r * cos30, cy - r * sin30);
    final pCenter = Offset(cx, cy);

    final pathOuter = Path()
      ..moveTo(pTop.dx, pTop.dy)
      ..lineTo(pTopRight.dx, pTopRight.dy)
      ..lineTo(pBottomRight.dx, pBottomRight.dy)
      ..lineTo(pBottom.dx, pBottom.dy)
      ..lineTo(pBottomLeft.dx, pBottomLeft.dy)
      ..lineTo(pTopLeft.dx, pTopLeft.dy)
      ..close();
    canvas.drawPath(pathOuter, paint);

    canvas.drawLine(pCenter, pTop, paint);
    canvas.drawLine(pCenter, pBottomLeft, paint);
    canvas.drawLine(pCenter, pBottomRight, paint);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

class _ArchedTrussPainter extends CustomPainter {
  final Color color;
  const _ArchedTrussPainter({required this.color});

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color
      ..strokeWidth = 1.6
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    final w = size.width;
    final h = size.height;

    final leftX = 3.0;
    final rightX = w - 3.0;
    final bottomY = h - 2.0;
    final archBaseY = h * 0.58;
    final archPeakY = 3.0;

    // Left & right support legs
    canvas.drawLine(Offset(leftX, bottomY), Offset(leftX, archBaseY), paint);
    canvas.drawLine(Offset(rightX, bottomY), Offset(rightX, archBaseY), paint);

    // Bottom chord beam
    canvas.drawLine(Offset(leftX, archBaseY), Offset(rightX, archBaseY), paint);

    // Top arched / gabled chord beam
    final pathRoof = Path()
      ..moveTo(leftX, archBaseY)
      ..lineTo(w * 0.28, archBaseY - 5.5)
      ..lineTo(w * 0.50, archPeakY)
      ..lineTo(w * 0.72, archBaseY - 5.5)
      ..lineTo(rightX, archBaseY);
    canvas.drawPath(pathRoof, paint);

    // Vertical structural posts
    canvas.drawLine(Offset(w * 0.28, archBaseY), Offset(w * 0.28, archBaseY - 5.5), paint);
    canvas.drawLine(Offset(w * 0.50, archBaseY), Offset(w * 0.50, archPeakY), paint);
    canvas.drawLine(Offset(w * 0.72, archBaseY), Offset(w * 0.72, archBaseY - 5.5), paint);

    // Cross truss webbing
    canvas.drawLine(Offset(leftX, archBaseY), Offset(w * 0.28, archBaseY - 5.5), paint);
    canvas.drawLine(Offset(w * 0.28, archBaseY), Offset(leftX, archBaseY), paint);

    canvas.drawLine(Offset(w * 0.28, archBaseY), Offset(w * 0.50, archPeakY), paint);
    canvas.drawLine(Offset(w * 0.50, archBaseY), Offset(w * 0.28, archBaseY - 5.5), paint);

    canvas.drawLine(Offset(w * 0.50, archBaseY), Offset(w * 0.72, archBaseY - 5.5), paint);
    canvas.drawLine(Offset(w * 0.72, archBaseY), Offset(w * 0.50, archPeakY), paint);

    canvas.drawLine(Offset(w * 0.72, archBaseY), Offset(rightX, archBaseY), paint);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

class _ClipboardCheckPainter extends CustomPainter {
  final Color color;
  const _ClipboardCheckPainter({required this.color});

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color
      ..strokeWidth = 1.7
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    final w = size.width;
    final h = size.height;

    final padX = 2.5;
    final topY = 6.0;
    final botY = h - 2.5;

    final boardRect = RRect.fromRectAndRadius(
      Rect.fromLTRB(padX, topY, w - padX, botY),
      const Radius.circular(3.5),
    );
    canvas.drawRRect(boardRect, paint);

    final clipW = w * 0.44;
    final clipLeft = (w - clipW) / 2;
    final clipRect = RRect.fromRectAndRadius(
      Rect.fromLTRB(clipLeft, 2.0, clipLeft + clipW, topY + 2.5),
      const Radius.circular(2.0),
    );
    canvas.drawRRect(clipRect, paint);

    final checkPath = Path()
      ..moveTo(w * 0.32, h * 0.53)
      ..lineTo(w * 0.45, h * 0.65)
      ..lineTo(w * 0.68, h * 0.40);
    canvas.drawPath(checkPath, paint);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

class _FolderPainter extends CustomPainter {
  final Color color;
  const _FolderPainter({required this.color});

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color
      ..strokeWidth = 1.7
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    final w = size.width;
    final h = size.height;
    final padX = 2.5;
    final topY = 6.0;
    final botY = h - 3.0;

    final path = Path()
      ..moveTo(padX, topY + 2.0)
      ..lineTo(padX, botY)
      ..lineTo(w - padX, botY)
      ..lineTo(w - padX, topY + 2.0)
      ..lineTo(padX + w * 0.52, topY + 2.0)
      ..lineTo(padX + w * 0.42, topY - 2.5)
      ..lineTo(padX + 2.0, topY - 2.5)
      ..close();
    canvas.drawPath(path, paint);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
