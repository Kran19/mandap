import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';
import '../../auth/application/bootstrap_coordinator.dart';
import '../domain/models/billing_pricing_config.dart';

/// Modal Pop-up displayed when user's free trial has expired, prompting payment.
class TrialExpiredDialog extends StatefulWidget {
  const TrialExpiredDialog({super.key});

  static Future<void> show(BuildContext context) {
    return showDialog<void>(
      context: context,
      barrierDismissible: false,
      barrierColor: Colors.black.withValues(alpha: 0.88),
      builder: (ctx) => const TrialExpiredDialog(),
    );
  }

  @override
  State<TrialExpiredDialog> createState() => _TrialExpiredDialogState();
}

class _TrialExpiredDialogState extends State<TrialExpiredDialog> {
  String _selectedPlan = 'yearly';

  @override
  Widget build(BuildContext context) {
    const goldColor = Color(0xFFE5C07B);
    const darkBg = Color(0xFF11141B);
    const cardBg = Color(0xFF171B24);
    const selectedCardBg = Color(0xFF281E12);

    BillingPricingConfig pricing = BillingPricingConfig.defaults;
    int trialDays = 15;
    try {
      final coordinator = context.watch<BootstrapCoordinator>();
      if (coordinator.billingConfig != null) {
        pricing = coordinator.billingConfig!;
        trialDays = pricing.defaultFreeTrialDays;
      }
      final td = coordinator.totalTrialDays;
      if (td > 0) trialDays = td;
    } catch (_) {}

    final yearlyPriceText = '₹${BillingPricingConfig.formatInr(pricing.yearlyPrice)} / year';
    final yearlyOrigText = '₹${BillingPricingConfig.formatInr(pricing.yearlyCompareAtPrice)}';
    final yearlyPct = pricing.yearlyDiscountPercent;
    final yearlyBadge = pricing.yearlyBadgeText;

    final monthlyPriceText = '₹${BillingPricingConfig.formatInr(pricing.monthlyPrice)} / month';
    final monthlyOrigText = '₹${BillingPricingConfig.formatInr(pricing.monthlyCompareAtPrice)}';
    final monthlyPct = pricing.monthlyDiscountPercent;

    return PopScope(
      canPop: false,
      child: Dialog(
        backgroundColor: Colors.transparent,
        insetPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 24),
        child: Container(
          constraints: const BoxConstraints(maxWidth: 420),
          decoration: BoxDecoration(
            color: darkBg,
            borderRadius: BorderRadius.circular(24),
            border: Border.all(color: goldColor.withValues(alpha: 0.45), width: 1.6),
            boxShadow: [
              BoxShadow(
                color: goldColor.withValues(alpha: 0.20),
                blurRadius: 36,
                spreadRadius: 2,
                offset: const Offset(0, 8),
              ),
              BoxShadow(
                color: Colors.black.withValues(alpha: 0.90),
                blurRadius: 40,
                spreadRadius: 4,
              ),
            ],
          ),
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(22),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Center(
                  child: Container(
                    width: 58,
                    height: 58,
                    decoration: BoxDecoration(
                      gradient: const LinearGradient(
                        colors: [Color(0xFF3B2A14), Color(0xFF21170A)],
                        begin: Alignment.topLeft,
                        end: Alignment.bottomRight,
                      ),
                      borderRadius: BorderRadius.circular(18),
                      border: Border.all(color: goldColor.withValues(alpha: 0.6), width: 1.5),
                      boxShadow: [
                        BoxShadow(
                          color: goldColor.withValues(alpha: 0.25),
                          blurRadius: 18,
                          offset: const Offset(0, 4),
                        ),
                      ],
                    ),
                    child: const Center(
                      child: Icon(Icons.lock_clock_rounded, color: goldColor, size: 30),
                    ),
                  ),
                ),

                const SizedBox(height: 16),

                Text(
                  '$trialDays-Day Free Trial Ended',
                  textAlign: TextAlign.center,
                  style: GoogleFonts.playfairDisplay(
                    fontSize: 22,
                    fontWeight: FontWeight.bold,
                    color: const Color(0xFFFBF5E8),
                    letterSpacing: -0.3,
                  ),
                ),

                const SizedBox(height: 6),

                Text(
                  'Your $trialDays days of complimentary access have concluded. Subscribe to a plan to continue designing structures, generating BOMs, and managing projects.',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 12.5,
                    color: Colors.white.withValues(alpha: 0.70),
                    height: 1.35,
                  ),
                ),

                const SizedBox(height: 20),

                // Plan 1: Yearly Plan
                GestureDetector(
                  onTap: () => setState(() => _selectedPlan = 'yearly'),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                    decoration: BoxDecoration(
                      color: _selectedPlan == 'yearly' ? selectedCardBg : cardBg,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(
                        color: _selectedPlan == 'yearly' ? goldColor : Colors.white.withValues(alpha: 0.1),
                        width: _selectedPlan == 'yearly' ? 1.6 : 1.0,
                      ),
                      boxShadow: _selectedPlan == 'yearly'
                          ? [BoxShadow(color: goldColor.withValues(alpha: 0.18), blurRadius: 10, offset: const Offset(0, 2))]
                          : null,
                    ),
                    child: Row(
                      children: [
                        Container(
                          width: 20,
                          height: 20,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            color: _selectedPlan == 'yearly' ? goldColor : Colors.transparent,
                            border: Border.all(
                              color: _selectedPlan == 'yearly' ? goldColor : Colors.white.withValues(alpha: 0.3),
                              width: 1.5,
                            ),
                          ),
                          child: _selectedPlan == 'yearly'
                              ? const Icon(Icons.check, size: 13, color: Colors.black)
                              : null,
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Wrap(
                                crossAxisAlignment: WrapCrossAlignment.center,
                                spacing: 8,
                                runSpacing: 4,
                                children: [
                                  const Text(
                                    'Yearly Plan',
                                    style: TextStyle(fontWeight: FontWeight.bold, color: Colors.white, fontSize: 14),
                                  ),
                                  Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                    decoration: BoxDecoration(
                                      color: goldColor,
                                      borderRadius: BorderRadius.circular(6),
                                    ),
                                    child: Text(
                                      yearlyPct > 0 ? '$yearlyBadge • SAVE $yearlyPct%' : yearlyBadge,
                                      style: const TextStyle(fontSize: 8.5, fontWeight: FontWeight.w900, color: Colors.black),
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 2),
                              Row(
                                children: [
                                  Text(
                                    yearlyPriceText,
                                    style: const TextStyle(color: goldColor, fontWeight: FontWeight.bold, fontSize: 13),
                                  ),
                                  if (pricing.yearlyCompareAtPrice > pricing.yearlyPrice) ...[
                                    const SizedBox(width: 6),
                                    Text(
                                      yearlyOrigText,
                                      style: TextStyle(
                                        color: Colors.white.withValues(alpha: 0.45),
                                        fontSize: 11,
                                        decoration: TextDecoration.lineThrough,
                                        decorationColor: Colors.redAccent,
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ),

                const SizedBox(height: 10),

                // Plan 2: Monthly Plan
                GestureDetector(
                  onTap: () => setState(() => _selectedPlan = 'monthly'),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                    decoration: BoxDecoration(
                      color: _selectedPlan == 'monthly' ? selectedCardBg : cardBg,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(
                        color: _selectedPlan == 'monthly' ? goldColor : Colors.white.withValues(alpha: 0.1),
                        width: _selectedPlan == 'monthly' ? 1.6 : 1.0,
                      ),
                      boxShadow: _selectedPlan == 'monthly'
                          ? [BoxShadow(color: goldColor.withValues(alpha: 0.18), blurRadius: 10, offset: const Offset(0, 2))]
                          : null,
                    ),
                    child: Row(
                      children: [
                        Container(
                          width: 20,
                          height: 20,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            color: _selectedPlan == 'monthly' ? goldColor : Colors.transparent,
                            border: Border.all(
                              color: _selectedPlan == 'monthly' ? goldColor : Colors.white.withValues(alpha: 0.3),
                              width: 1.5,
                            ),
                          ),
                          child: _selectedPlan == 'monthly'
                              ? const Icon(Icons.check, size: 13, color: Colors.black)
                              : null,
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Wrap(
                                crossAxisAlignment: WrapCrossAlignment.center,
                                spacing: 8,
                                runSpacing: 4,
                                children: [
                                  const Text(
                                    'Monthly Plan',
                                    style: TextStyle(fontWeight: FontWeight.bold, color: Colors.white, fontSize: 14),
                                  ),
                                  if (monthlyPct > 0)
                                    Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                      decoration: BoxDecoration(
                                        color: goldColor,
                                        borderRadius: BorderRadius.circular(6),
                                      ),
                                      child: Text(
                                        'SAVE $monthlyPct%',
                                        style: const TextStyle(fontSize: 8.5, fontWeight: FontWeight.w900, color: Colors.black),
                                      ),
                                    ),
                                ],
                              ),
                              const SizedBox(height: 2),
                              Row(
                                children: [
                                  Text(
                                    monthlyPriceText,
                                    style: const TextStyle(color: goldColor, fontWeight: FontWeight.bold, fontSize: 13),
                                  ),
                                  if (pricing.monthlyCompareAtPrice > pricing.monthlyPrice) ...[
                                    const SizedBox(width: 6),
                                    Text(
                                      monthlyOrigText,
                                      style: TextStyle(
                                        color: Colors.white.withValues(alpha: 0.45),
                                        fontSize: 11,
                                        decoration: TextDecoration.lineThrough,
                                        decorationColor: Colors.redAccent,
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ),

                const SizedBox(height: 22),

                SizedBox(
                  height: 48,
                  child: ElevatedButton(
                    onPressed: () {
                      Navigator.of(context).pop();
                      context.go('/billing/trial');
                    },
                    style: ElevatedButton.styleFrom(
                      backgroundColor: goldColor,
                      foregroundColor: const Color(0xFF141005),
                      elevation: 4,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                    ),
                    child: const FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Text(
                            'Make Payment & Continue',
                            style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800, letterSpacing: 0.3),
                          ),
                          SizedBox(width: 8),
                          Icon(Icons.arrow_forward_rounded, size: 18),
                        ],
                      ),
                    ),
                  ),
                ),

                const SizedBox(height: 10),

                Center(
                  child: TextButton(
                    onPressed: () {
                      Navigator.of(context).pop();
                      context.read<BootstrapCoordinator>().logout();
                    },
                    child: Text(
                      'Sign Out',
                      style: TextStyle(color: Colors.white.withValues(alpha: 0.55), fontSize: 12),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
