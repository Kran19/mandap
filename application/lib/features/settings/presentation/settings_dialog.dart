import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:provider/provider.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../../core/localization/language_selector_dialog.dart';
import '../../../core/localization/locale_notifier.dart';
import '../../auth/application/bootstrap_coordinator.dart';
import '../../billing/domain/models/billing_pricing_config.dart';

/// Settings & Account Modal: User info, Subscription plan, Language, and Email Helpdesk.
class SettingsDialog extends StatefulWidget {
  const SettingsDialog({super.key});

  static Future<void> show(BuildContext context) {
    return showDialog<void>(
      context: context,
      barrierColor: Colors.black.withValues(alpha: 0.80),
      builder: (ctx) => const SettingsDialog(),
    );
  }

  @override
  State<SettingsDialog> createState() => _SettingsDialogState();
}

class _SettingsDialogState extends State<SettingsDialog> {
  String? _savedName;
  String? _savedPhone;

  @override
  void initState() {
    super.initState();
    _loadSavedUserData();
  }

  Future<void> _loadSavedUserData() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      if (!mounted) return;
      setState(() {
        _savedName = prefs.getString('user_name') ??
            prefs.getString('user_full_name') ??
            prefs.getString('user_registered_name');
        _savedPhone = prefs.getString('user_phone') ??
            prefs.getString('user_registered_phone');
      });
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final coordinator = context.watch<BootstrapCoordinator>();
    final localeNotifier = context.watch<LocaleNotifier>();
    final user = coordinator.current.user;
    final currentLang = localeNotifier.currentLanguage;

    const goldColor = Color(0xFFE5C07B);
    const darkBg = Color(0xFF11141B);
    const cardBg = Color(0xFF171B24);

    // Resolve accurate user display name
    final userFirstLast = '${user?.firstName ?? ''} ${user?.lastName ?? ''}'.trim();
    final effectiveName = userFirstLast.isNotEmpty
        ? userFirstLast
        : (_savedName != null && _savedName!.trim().isNotEmpty
            ? _savedName!.trim()
            : (user?.email.isNotEmpty == true
                ? user!.email
                : (_savedPhone != null && _savedPhone!.isNotEmpty ? _savedPhone! : 'User')));

    // Resolve contact info
    final userPhone = user?.phone;
    final effectivePhone = (userPhone != null && userPhone.isNotEmpty) ? userPhone : _savedPhone;
    final contactInfo = [
      if (effectivePhone != null && effectivePhone.isNotEmpty) effectivePhone,
      if (user?.email.isNotEmpty == true) user!.email,
    ].join(' • ');
    final displayContact = contactInfo.isNotEmpty ? contactInfo : 'Account Active';

    BillingPricingConfig pricing = BillingPricingConfig.defaults;
    String supportEmail = 'support@mandapbuilder.com';
    String? planName;
    try {
      if (coordinator.billingConfig != null) {
        pricing = coordinator.billingConfig!;
        supportEmail = pricing.supportEmail;
      }
      planName = coordinator.activePlanName;
    } catch (_) {}
    final formattedYearly = BillingPricingConfig.formatInr(pricing.yearlyPrice);

    // Initials calculation
    final initials = effectiveName.isNotEmpty
        ? (effectiveName.contains(' ')
            ? '${effectiveName.split(' ')[0][0]}${effectiveName.split(' ')[1][0]}'.toUpperCase()
            : effectiveName.substring(0, effectiveName.length >= 2 ? 2 : 1).toUpperCase())
        : 'U';

    return Dialog(
      backgroundColor: Colors.transparent,
      insetPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 24),
      child: Container(
        constraints: const BoxConstraints(maxWidth: 440, maxHeight: 600),
        decoration: BoxDecoration(
          color: darkBg,
          borderRadius: BorderRadius.circular(24),
          border: Border.all(
            color: goldColor.withValues(alpha: 0.35),
            width: 1.5,
          ),
          boxShadow: [
            BoxShadow(
              color: goldColor.withValues(alpha: 0.15),
              blurRadius: 30,
              spreadRadius: 1,
              offset: const Offset(0, 8),
            ),
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.85),
              blurRadius: 40,
              spreadRadius: 4,
            ),
          ],
        ),
        child: Column(
          children: [
            // Header
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 18, 14, 14),
              child: Row(
                children: [
                  Container(
                    width: 40,
                    height: 40,
                    decoration: BoxDecoration(
                      gradient: const LinearGradient(
                        colors: [Color(0xFF332515), Color(0xFF1F180F)],
                        begin: Alignment.topLeft,
                        end: Alignment.bottomRight,
                      ),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: goldColor.withValues(alpha: 0.45), width: 1.2),
                    ),
                    child: const Center(
                      child: Icon(Icons.settings_outlined, color: goldColor, size: 22),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Settings & Account',
                          style: GoogleFonts.playfairDisplay(
                            fontSize: 18,
                            fontWeight: FontWeight.bold,
                            color: const Color(0xFFFBF5E8),
                          ),
                        ),
                        const SizedBox(height: 2),
                        const Text(
                          'Preferences, billing, and support',
                          style: TextStyle(fontSize: 11.5, color: Color(0xFFB5A995)),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    onPressed: () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.close_rounded, color: Color(0xFF9E9B95), size: 22),
                  ),
                ],
              ),
            ),

            Divider(color: Colors.white.withValues(alpha: 0.08), height: 1),

            // Scrollable Content
            Expanded(
              child: SingleChildScrollView(
                physics: const BouncingScrollPhysics(),
                padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // 1. User Account Card
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: cardBg,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: Colors.white.withValues(alpha: 0.08)),
                      ),
                      child: Row(
                        children: [
                          CircleAvatar(
                            radius: 22,
                            backgroundColor: const Color(0xFF281E10),
                            child: Text(
                              initials,
                              style: const TextStyle(fontWeight: FontWeight.bold, color: goldColor, fontSize: 15),
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  effectiveName,
                                  style: const TextStyle(fontWeight: FontWeight.bold, color: Colors.white, fontSize: 14.5),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  displayContact,
                                  style: TextStyle(fontSize: 12, color: Colors.white.withValues(alpha: 0.6)),
                                ),
                              ],
                            ),
                          ),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                            decoration: BoxDecoration(
                              color: coordinator.isFreeTrial ? const Color(0xFF281E10) : const Color(0xFF1E3A24),
                              borderRadius: BorderRadius.circular(8),
                              border: Border.all(color: coordinator.isFreeTrial ? goldColor : const Color(0xFF10B981)),
                            ),
                            child: Text(
                              coordinator.isFreeTrial ? 'Free Trial' : 'Subscribed',
                              style: TextStyle(
                                fontSize: 10.5,
                                fontWeight: FontWeight.bold,
                                color: coordinator.isFreeTrial ? goldColor : const Color(0xFF10B981),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),

                    const SizedBox(height: 14),

                    // 2. Payment & Subscription Section
                    _buildSectionHeader('PAYMENT & BILLING', Icons.payment_rounded),
                    const SizedBox(height: 8),
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: cardBg,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: goldColor.withValues(alpha: 0.25)),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    coordinator.isFreeTrial
                                        ? '${coordinator.totalTrialDays}-Day Free Trial Active'
                                        : (planName ?? pricing.planName),
                                    style: const TextStyle(fontWeight: FontWeight.bold, color: Colors.white, fontSize: 13.5),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    coordinator.isFreeTrial
                                        ? '${coordinator.remainingFreeDays} ${coordinator.remainingFreeDays == 1 ? 'day' : 'days'} remaining in trial'
                                        : '₹$formattedYearly / year active',
                                    style: TextStyle(fontSize: 11.5, color: goldColor.withValues(alpha: 0.9)),
                                  ),
                                ],
                              ),
                              const Icon(Icons.verified_outlined, color: goldColor, size: 20),
                            ],
                          ),
                          const SizedBox(height: 12),
                          SizedBox(
                            width: double.infinity,
                            height: 38,
                            child: ElevatedButton.icon(
                              onPressed: () {
                                Navigator.of(context).pop();
                                context.push('/billing/trial');
                              },
                              icon: const Icon(Icons.credit_card_rounded, size: 16),
                              label: Text(
                                coordinator.isFreeTrial ? 'Manage Plans / Subscribe Early' : 'Manage Subscription',
                                style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.bold),
                              ),
                              style: ElevatedButton.styleFrom(
                                backgroundColor: goldColor,
                                foregroundColor: const Color(0xFF141005),
                                elevation: 0,
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),

                    const SizedBox(height: 16),

                    // 3. Preferences (Language only — Light/Dark mode removed per user request)
                    _buildSectionHeader('PREFERENCES', Icons.tune_rounded),
                    const SizedBox(height: 8),
                    Container(
                      decoration: BoxDecoration(
                        color: cardBg,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: Colors.white.withValues(alpha: 0.08)),
                      ),
                      child: InkWell(
                        onTap: () async {
                          await LanguageSelectorDialog.show(context);
                        },
                        borderRadius: BorderRadius.circular(16),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                          child: Row(
                            children: [
                              Text(currentLang.flag, style: const TextStyle(fontSize: 18)),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    const Text(
                                      'Language / भाषा',
                                      style: TextStyle(color: Colors.white, fontSize: 13.5, fontWeight: FontWeight.w600),
                                    ),
                                    Text(
                                      '${currentLang.nativeName} (${currentLang.englishName})',
                                      style: TextStyle(color: Colors.white.withValues(alpha: 0.55), fontSize: 11),
                                    ),
                                  ],
                                ),
                              ),
                              const Icon(Icons.arrow_forward_ios_rounded, color: Colors.white54, size: 14),
                            ],
                          ),
                        ),
                      ),
                    ),

                    const SizedBox(height: 16),

                    // 4. Customer Support Section (Email only — phone/timing removed per user request)
                    _buildSectionHeader('CUSTOMER SUPPORT', Icons.support_agent_rounded),
                    const SizedBox(height: 8),
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: cardBg,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: Colors.white.withValues(alpha: 0.08)),
                      ),
                      child: Row(
                        children: [
                          Container(
                            padding: const EdgeInsets.all(8),
                            decoration: BoxDecoration(
                              color: const Color(0xFF1E283A),
                              borderRadius: BorderRadius.circular(10),
                            ),
                            child: const Icon(Icons.email_outlined, color: Color(0xFF38BDF8), size: 20),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                const Text(
                                  'Email Helpdesk',
                                  style: TextStyle(color: Colors.white, fontSize: 13, fontWeight: FontWeight.w600),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  supportEmail,
                                  style: const TextStyle(color: Color(0xFF38BDF8), fontSize: 12.5, fontWeight: FontWeight.w500),
                                ),
                              ],
                            ),
                          ),
                          IconButton(
                            icon: const Icon(Icons.copy_rounded, color: Colors.white60, size: 16),
                            tooltip: 'Copy Email',
                            onPressed: () {
                              Clipboard.setData(ClipboardData(text: supportEmail));
                              ScaffoldMessenger.of(context).showSnackBar(
                                const SnackBar(
                                  content: Text('Support email copied!'),
                                  duration: Duration(seconds: 2),
                                ),
                              );
                            },
                          ),
                        ],
                      ),
                    ),

                    const SizedBox(height: 16),

                    // 5. App Version & Logout
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          'Mandap Builder v3.0.4',
                          style: TextStyle(color: Colors.white.withValues(alpha: 0.4), fontSize: 11.5),
                        ),
                        TextButton.icon(
                          onPressed: () {
                            Navigator.of(context).pop();
                            context.read<BootstrapCoordinator>().logout();
                          },
                          icon: const Icon(Icons.logout_rounded, size: 15, color: Color(0xFFFF6B6B)),
                          label: const Text(
                            'Sign Out',
                            style: TextStyle(color: Color(0xFFFF6B6B), fontSize: 12, fontWeight: FontWeight.w600),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildSectionHeader(String title, IconData icon) {
    return Row(
      children: [
        Icon(icon, size: 13, color: const Color(0xFFE5C07B).withValues(alpha: 0.75)),
        const SizedBox(width: 6),
        Text(
          title,
          style: TextStyle(
            fontSize: 10.5,
            fontWeight: FontWeight.bold,
            letterSpacing: 1.1,
            color: const Color(0xFFE5C07B).withValues(alpha: 0.85),
          ),
        ),
      ],
    );
  }
}
