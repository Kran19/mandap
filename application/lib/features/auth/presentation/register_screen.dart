import 'dart:async';
import 'dart:ui';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:provider/provider.dart';
import 'package:go_router/go_router.dart';
import '../domain/models/auth_state.dart';
import '../infrastructure/auth_repository.dart';
import '../application/bootstrap_coordinator.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/localization/language_selector_dialog.dart';
import '../../../core/localization/locale_notifier.dart';
import '../../../l10n/app_localizations.dart';
import 'widgets/premium_auth_textfield.dart';
import 'widgets/premium_auth_button.dart';
import 'widgets/six_digit_otp_input.dart';

/// Register screen for V2 phone-first authentication.
/// Step 1: Phone + Password + optional name/email → POST /auth/register
/// Step 2: 6-Box OTP verification directly on screen → verify & auto sign-in.
class RegisterScreen extends StatefulWidget {
  const RegisterScreen({super.key});

  @override
  State<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends State<RegisterScreen> {
  final _nameController = TextEditingController();
  final _phoneController = TextEditingController();
  final _passwordController = TextEditingController();
  final _otpController = TextEditingController();

  String _selectedGender = 'Male';
  bool _isLoading = false;
  String? _errorMessage;
  bool _registrationComplete = false;

  // OTP Step State
  bool _otpStep = false;
  String? _challengeId;
  Timer? _resendTimer;
  int _resendCountdown = 60;
  bool _isResending = false;

  // Instant Phone Check State
  Timer? _phoneCheckDebounce;
  bool _isCheckingPhone = false;
  String? _phoneRegisteredError;
  String? _lastCheckedPhone;

  @override
  void initState() {
    super.initState();
    _phoneController.addListener(_onPhoneChanged);
  }

  @override
  void dispose() {
    _phoneController.removeListener(_onPhoneChanged);
    _phoneCheckDebounce?.cancel();
    _resendTimer?.cancel();
    _nameController.dispose();
    _phoneController.dispose();
    _passwordController.dispose();
    _otpController.dispose();
    super.dispose();
  }

  void _onPhoneChanged() {
    final raw = _phoneController.text.trim();
    if (raw.length == 10) {
      if (raw == _lastCheckedPhone) return;
      _phoneCheckDebounce?.cancel();
      _phoneCheckDebounce = Timer(const Duration(milliseconds: 300), () {
        _checkPhoneInstant(raw);
      });
    } else {
      _phoneCheckDebounce?.cancel();
      if (_phoneRegisteredError != null) {
        setState(() {
          _phoneRegisteredError = null;
          _lastCheckedPhone = null;
        });
      }
    }
  }

  Future<void> _checkPhoneInstant(String phone) async {
    if (!mounted) return;
    setState(() {
      _isCheckingPhone = true;
      _phoneRegisteredError = null;
    });

    final authRepo = context.read<AuthRepository>();
    String normalizedPhone = phone;
    if (!phone.startsWith('+') && phone.length == 10) {
      normalizedPhone = '+91$phone';
    }

    final isReg = await authRepo.isPhoneRegistered(normalizedPhone);
    if (!mounted) return;

    setState(() {
      _isCheckingPhone = false;
      _lastCheckedPhone = phone;
      if (isReg) {
        _phoneRegisteredError = 'This phone number is already registered.';
      } else {
        _phoneRegisteredError = null;
      }
    });
  }

  void _startResendTimer() {
    _resendTimer?.cancel();
    setState(() => _resendCountdown = 60);
    _resendTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) {
        timer.cancel();
        return;
      }
      if (_resendCountdown > 1) {
        setState(() => _resendCountdown--);
      } else {
        timer.cancel();
        setState(() => _resendCountdown = 0);
      }
    });
  }

  Future<void> _handleResendRegistrationOtp() async {
    if (_isResending) return;
    setState(() {
      _isResending = true;
      _errorMessage = null;
    });

    final phone = _phoneController.text.trim();
    final password = _passwordController.text;
    final authRepo = context.read<AuthRepository>();
    final result = await authRepo.login(phone, password);

    if (!mounted) return;

    setState(() => _isResending = false);

    if (result.otpRequired) {
      setState(() {
        _challengeId = result.challengeId;
        _otpController.clear();
      });
      _startResendTimer();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('A new 6-digit OTP has been sent to $phone'),
          backgroundColor: const Color(0xFF16A34A),
          behavior: SnackBarBehavior.floating,
        ),
      );
    } else {
      setState(() => _errorMessage = result.errorMessage ?? 'Failed to resend OTP.');
    }
  }

  Future<void> _handleVerifyRegistrationOtp() async {
    final otp = _otpController.text.trim();
    if (otp.length != 6) {
      setState(() => _errorMessage = 'Please enter the 6-digit OTP.');
      return;
    }

    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    final authRepo = context.read<AuthRepository>();
    final error = await authRepo.verifyLoginOtp(_challengeId!, otp);

    if (!mounted) return;

    if (error == null) {
      _resendTimer?.cancel();
      try {
        final prefs = await SharedPreferences.getInstance();
        await prefs.setBool('force_show_trial_popup', true);
      } catch (_) {}
      final coordinator = context.read<BootstrapCoordinator>();
      await coordinator.bootstrap();
      if (mounted) {
        setState(() => _isLoading = false);
        if (coordinator.current.destination == AppDestination.authorizeBilling) {
          context.go('/billing/trial');
        } else if (coordinator.current.destination == AppDestination.projects) {
          await LanguageSelectorDialog.show(context);
          if (mounted) {
            context.go('/modules');
          }
        }
      }
    } else {
      setState(() {
        _isLoading = false;
        _errorMessage = error;
      });
    }
  }

  Future<void> _handleRegister() async {
    if (_isLoading) return;
    final name = _nameController.text.trim();
    final phone = _phoneController.text.trim();
    final password = _passwordController.text;

    if (name.isEmpty) {
      setState(() => _errorMessage = 'Full name is required.');
      return;
    }
    if (phone.isEmpty) {
      setState(() => _errorMessage = 'Phone number is required.');
      return;
    }
    if (phone.length != 10) {
      setState(() => _errorMessage = 'Please enter a valid 10-digit phone number.');
      return;
    }
    if (_phoneRegisteredError != null) {
      setState(() => _errorMessage = _phoneRegisteredError);
      return;
    }
    if (_isCheckingPhone) {
      setState(() => _errorMessage = 'Checking phone number...');
      return;
    }
    if (password.length < 8) {
      setState(() => _errorMessage = 'Password must be at least 8 characters.');
      return;
    }

    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    final authRepo = context.read<AuthRepository>();

    final parts = name.split(RegExp(r'\s+'));
    final firstName = parts.isNotEmpty ? parts[0] : null;
    final lastName = parts.length > 1 ? parts.sublist(1).join(' ') : null;

    // Normalize phone: prepend +91 if it looks like a bare 10-digit number
    String normalizedPhone = phone;
    if (!phone.startsWith('+') && phone.length == 10) {
      normalizedPhone = '+91$phone';
    }

    final result = await authRepo.register(
      phone: normalizedPhone,
      password: password,
      firstName: firstName,
      lastName: lastName,
      gender: _selectedGender,
    );

    if (!mounted) return;

    if (result.success) {
      try {
        final prefs = await SharedPreferences.getInstance();
        await prefs.setString('user_name', name);
        await prefs.setString('user_phone', normalizedPhone);
      } catch (_) {}
      if (result.challengeId != null) {
        setState(() {
          _isLoading = false;
          _otpStep = true;
          _challengeId = result.challengeId;
        });
        _startResendTimer();
      } else {
        setState(() {
          _isLoading = false;
          _registrationComplete = true;
        });
      }
    } else {
      setState(() {
        _isLoading = false;
        _errorMessage = result.errorMessage;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Stack(
        children: [
          // Full Screen Background Image
          Positioned.fill(
            child: Image.asset(
              'assets/images/bg1.png',
              fit: BoxFit.cover,
              cacheWidth: 900,
              errorBuilder: (_, __, ___) => Container(
                decoration: const BoxDecoration(
                  gradient: LinearGradient(
                    colors: [Color(0xFF1E0A0D), Color(0xFF0F172A), Color(0xFF020617)],
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                  ),
                ),
              ),
            ),
          ),
          // Interactive Form Layer
          SafeArea(
            child: Center(
              child: SingleChildScrollView(
                physics: const ClampingScrollPhysics(),
                padding: const EdgeInsets.symmetric(horizontal: 24.0, vertical: 16.0),
                child: Container(
                  constraints: const BoxConstraints(maxWidth: 390),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (_otpStep)
                        _buildOtpStep(context)
                      else if (_registrationComplete)
                        _buildSuccessState(context)
                      else
                        _buildFormState(context),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildOtpStep(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Column(
      mainAxisAlignment: MainAxisAlignment.center,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Center(
          child: Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: 0.9),
              shape: BoxShape.circle,
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withValues(alpha: 0.1),
                  blurRadius: 10,
                  offset: const Offset(0, 3),
                ),
              ],
            ),
            child: const Icon(Icons.sms_outlined, size: 36, color: Color(0xFF2563EB)),
          ),
        ),
        const SizedBox(height: 18),
        Text(
          l10n?.verifyPhone ?? 'Verify Your Account',
          style: TextStyle(
            fontSize: 26,
            fontWeight: FontWeight.w800,
            color: const Color(0xFF0F172A),
            letterSpacing: -0.5,
            shadows: [
              Shadow(
                color: Colors.white.withValues(alpha: 0.9),
                blurRadius: 10,
              ),
            ],
          ),
          textAlign: TextAlign.center,
        ),
        const SizedBox(height: 6),
        Text(
          'We sent a 6-digit verification code to\n${_phoneController.text}',
          style: TextStyle(
            fontSize: 13.5,
            fontWeight: FontWeight.w600,
            color: const Color(0xFF334155),
            shadows: [
              Shadow(
                color: Colors.white.withValues(alpha: 0.9),
                blurRadius: 6,
              ),
            ],
          ),
          textAlign: TextAlign.center,
        ),
        const SizedBox(height: 24),

        if (_errorMessage != null) _buildErrorBox(_errorMessage!),

        SixDigitOtpInput(
          initialValue: _otpController.text,
          onChanged: (val) {
            setState(() {
              _otpController.text = val;
              _errorMessage = null;
            });
          },
          onCompleted: (val) {
            _otpController.text = val;
            _handleVerifyRegistrationOtp();
          },
        ),
        const SizedBox(height: 18),

        // 60-Second Resend Countdown Timer (Frosted capsule for 100% visibility)
        Center(
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: 0.95),
              borderRadius: BorderRadius.circular(20),
              border: Border.all(color: Colors.white.withValues(alpha: 0.8)),
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withValues(alpha: 0.12),
                  blurRadius: 10,
                  offset: const Offset(0, 2),
                ),
              ],
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (_resendCountdown > 0) ...[
                  const Icon(Icons.timer_outlined, size: 16, color: Color(0xFF1E293B)),
                  const SizedBox(width: 6),
                  Text(
                    'Resend code in 00:${_resendCountdown.toString().padLeft(2, '0')}',
                    style: const TextStyle(
                      color: Color(0xFF1E293B),
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ] else ...[
                  const Text(
                    "Didn't receive code? ",
                    style: TextStyle(
                      color: Color(0xFF1E293B),
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  InkWell(
                    onTap: _isResending ? null : _handleResendRegistrationOtp,
                    borderRadius: BorderRadius.circular(4),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 2),
                      child: Text(
                        _isResending ? 'Sending...' : 'Resend OTP',
                        style: const TextStyle(
                          color: Color(0xFF2563EB),
                          fontSize: 13,
                          fontWeight: FontWeight.w800,
                          decoration: TextDecoration.underline,
                        ),
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
        const SizedBox(height: 20),
        PremiumAuthButton(
          text: 'Verify & Complete Registration',
          isLoading: _isLoading,
          onPressed: _handleVerifyRegistrationOtp,
          borderRadius: 14,
          verticalPadding: 15,
          gradientColors: const [
            Color(0xFF3B82F6),
            Color(0xFF2563EB),
          ],
        ),
        const SizedBox(height: 16),
        TextButton.icon(
          onPressed: () {
            _resendTimer?.cancel();
            setState(() {
              _otpStep = false;
              _challengeId = null;
              _otpController.clear();
              _errorMessage = null;
              _resendCountdown = 60;
            });
          },
          icon: const Icon(Icons.arrow_back_rounded, size: 16, color: Color(0xFF334155)),
          label: const Text(
            'Edit registration details',
            style: TextStyle(
              color: Color(0xFF334155),
              fontSize: 13,
              fontWeight: FontWeight.w600,
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildFormState(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Center(
          child: Container(
            width: 72,
            height: 72,
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(18),
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withValues(alpha: 0.15),
                  blurRadius: 14,
                  offset: const Offset(0, 4),
                ),
              ],
            ),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(18),
              child: Image.asset(
                'assets/images/logo.png',
                fit: BoxFit.cover,
                errorBuilder: (_, __, ___) => Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: const Color(0xFF881D26),
                    borderRadius: BorderRadius.circular(18),
                  ),
                  child: const Icon(Icons.architecture_rounded, color: Colors.white, size: 36),
                ),
              ),
            ),
          ),
        ),
        const SizedBox(height: 16),
        Text(
          l10n?.joinMandap ?? 'Join MANDAP',
          style: TextStyle(
            fontSize: 26,
            fontWeight: FontWeight.w800,
            color: const Color(0xFF0F172A),
            letterSpacing: -0.5,
            shadows: [
              Shadow(
                color: Colors.white.withValues(alpha: 0.95),
                blurRadius: 10,
              ),
              Shadow(
                color: Colors.white.withValues(alpha: 0.8),
                blurRadius: 20,
              ),
            ],
          ),
          textAlign: TextAlign.center,
        ),
        const SizedBox(height: 6),
        Text(
          l10n?.joinSubtitle ?? 'Enter your details to create a new account',
          style: TextStyle(
            fontSize: 13.5,
            fontWeight: FontWeight.w600,
            color: const Color(0xFF334155),
            shadows: [
              Shadow(
                color: Colors.white.withValues(alpha: 0.95),
                blurRadius: 8,
              ),
            ],
          ),
          textAlign: TextAlign.center,
        ),
        const SizedBox(height: 22),

        if (_errorMessage != null) _buildErrorBox(_errorMessage!),

        PremiumAuthTextField(
          controller: _nameController,
          labelText: l10n?.fullNameRequired ?? 'Full Name *',
          prefixIcon: Icons.person_outline,
          keyboardType: TextInputType.name,
          fillColor: Colors.white,
          borderRadius: 16,
          contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.08),
              blurRadius: 12,
              offset: const Offset(0, 3),
            ),
          ],
        ),
        const SizedBox(height: 12),
        PremiumAuthTextField(
          controller: _phoneController,
          labelText: l10n?.phoneNumberRequired ?? 'Phone Number *',
          prefixIcon: Icons.phone_outlined,
          suffixIcon: _isCheckingPhone
              ? const SizedBox(
                  width: 20,
                  height: 20,
                  child: Padding(
                    padding: EdgeInsets.all(12),
                    child: CircularProgressIndicator(strokeWidth: 2, color: Color(0xFF2563EB)),
                  ),
                )
              : (_phoneRegisteredError != null
                  ? const Icon(Icons.error_outline, color: Color(0xFFDC2626), size: 20)
                  : null),
          keyboardType: TextInputType.phone,
          maxLength: 10,
          fillColor: Colors.white,
          borderRadius: 16,
          contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.08),
              blurRadius: 12,
              offset: const Offset(0, 3),
            ),
          ],
          inputFormatters: [FilteringTextInputFormatter.digitsOnly],
        ),
        if (_phoneRegisteredError != null) ...[
          const SizedBox(height: 6),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            decoration: BoxDecoration(
              color: const Color(0xFFFEF2F2),
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: const Color(0xFFFCA5A5)),
            ),
            child: Row(
              children: [
                const Icon(Icons.info_outline, size: 16, color: Color(0xFFDC2626)),
                const SizedBox(width: 8),
                Expanded(
                  child: RichText(
                    text: TextSpan(
                      style: const TextStyle(color: Color(0xFF991B1B), fontSize: 12.5, fontWeight: FontWeight.w500),
                      children: [
                        const TextSpan(text: 'This number is already registered! '),
                        WidgetSpan(
                          alignment: PlaceholderAlignment.middle,
                          child: GestureDetector(
                            onTap: () => context.go('/login'),
                            child: const Text(
                              'Sign In here',
                              style: TextStyle(
                                color: Color(0xFF2563EB),
                                fontWeight: FontWeight.bold,
                                decoration: TextDecoration.underline,
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
        const SizedBox(height: 12),
        PremiumAuthTextField(
          controller: _passwordController,
          labelText: l10n?.passwordRequired ?? 'Password *',
          prefixIcon: Icons.lock_outline,
          obscureText: true,
          fillColor: Colors.white,
          borderRadius: 16,
          contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.08),
              blurRadius: 12,
              offset: const Offset(0, 3),
            ),
          ],
        ),
        const SizedBox(height: 20),

        PremiumAuthButton(
          text: l10n?.createAccount ?? 'Create Account',
          isLoading: _isLoading,
          onPressed: _handleRegister,
          borderRadius: 14,
          verticalPadding: 15,
          gradientColors: const [
            Color(0xFF3B82F6),
            Color(0xFF2563EB),
          ],
        ),

        const SizedBox(height: 18),
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Text(
              l10n?.alreadyHaveAccount ?? 'Already have an account?',
              style: TextStyle(
                color: const Color(0xFF334155),
                fontSize: 13.5,
                fontWeight: FontWeight.w600,
                shadows: [
                  Shadow(
                    color: Colors.white.withValues(alpha: 0.9),
                    blurRadius: 6,
                  ),
                ],
              ),
            ),
            const SizedBox(width: 4),
            GestureDetector(
              onTap: () => context.go('/login'),
              child: Text(
                l10n?.signIn ?? 'Sign In',
                style: TextStyle(
                  fontWeight: FontWeight.bold,
                  fontSize: 13.5,
                  color: const Color(0xFF2563EB),
                  shadows: [
                    Shadow(
                      color: Colors.white.withValues(alpha: 0.9),
                      blurRadius: 6,
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ],
    );
  }

  Widget _buildSuccessState(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Center(
          child: Container(
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: 0.95),
              shape: BoxShape.circle,
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withValues(alpha: 0.1),
                  blurRadius: 12,
                  offset: const Offset(0, 4),
                ),
              ],
            ),
            padding: const EdgeInsets.all(20),
            child: const Icon(Icons.check_circle_outline, size: 56, color: Color(0xFF2563EB)),
          ),
        ),
        const SizedBox(height: 20),
        Text(
          l10n?.accountCreated ?? 'Account Created!',
          style: TextStyle(
            fontSize: 26,
            fontWeight: FontWeight.w800,
            color: const Color(0xFF0F172A),
            shadows: [
              Shadow(
                color: Colors.white.withValues(alpha: 0.95),
                blurRadius: 10,
              ),
            ],
          ),
          textAlign: TextAlign.center,
        ),
        const SizedBox(height: 8),
        Text(
          l10n?.accountCreatedSubtitle ?? 'Your account has been set up successfully.',
          style: TextStyle(
            fontSize: 13.5,
            fontWeight: FontWeight.w600,
            color: const Color(0xFF334155),
            shadows: [
              Shadow(
                color: Colors.white.withValues(alpha: 0.95),
                blurRadius: 8,
              ),
            ],
          ),
          textAlign: TextAlign.center,
        ),
        const SizedBox(height: 24),
        PremiumAuthButton(
          text: l10n?.signIn ?? 'Sign In',
          isLoading: false,
          onPressed: () => context.go('/login'),
          borderRadius: 14,
          verticalPadding: 15,
          gradientColors: const [
            Color(0xFF3B82F6),
            Color(0xFF2563EB),
          ],
        ),
      ],
    );
  }

  Widget _buildErrorBox(String message) {
    return Container(
      padding: const EdgeInsets.all(12),
      margin: const EdgeInsets.only(bottom: 16),
      decoration: BoxDecoration(
        color: const Color(0xFFFEF2F2),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: const Color(0xFFFCA5A5)),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.06),
            blurRadius: 8,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: Row(
        children: [
          const Icon(Icons.error_outline, color: AppColors.error, size: 18),
          const SizedBox(width: 8),
          Expanded(child: Text(message, style: const TextStyle(color: AppColors.error, fontSize: 13, fontWeight: FontWeight.w500))),
        ],
      ),
    );
  }
}
