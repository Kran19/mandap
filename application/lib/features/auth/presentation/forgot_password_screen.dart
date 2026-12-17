import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'package:go_router/go_router.dart';
import '../infrastructure/auth_repository.dart';
import '../../../core/localization/language_selector_dialog.dart';
import '../../../core/localization/locale_notifier.dart';
import '../../../l10n/app_localizations.dart';
import 'widgets/premium_auth_textfield.dart';
import 'widgets/premium_auth_button.dart';
import 'widgets/six_digit_otp_input.dart';

/// Screen allowing users to reset their forgotten password via SMS OTP.
/// Flow:
/// Step 0: Enter registered phone number -> Sends 6-digit OTP
/// Step 1: Verify OTP (first enter & verify 6-digit code)
/// Step 2: Set New Password (new password + confirm password)
/// Step 3: Success confirmation -> Redirect to Login
class ForgotPasswordScreen extends StatefulWidget {
  const ForgotPasswordScreen({super.key});

  @override
  State<ForgotPasswordScreen> createState() => _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends State<ForgotPasswordScreen> {
  final _phoneController = TextEditingController();
  final _otpController = TextEditingController();
  final _passwordController = TextEditingController();
  final _confirmPasswordController = TextEditingController();

  // State: 0 = Enter phone, 1 = Verify OTP, 2 = Set new password, 3 = Success
  int _step = 0;
  String? _challengeId;
  bool _isLoading = false;
  String? _errorMessage;

  // 60-second resend countdown
  Timer? _resendTimer;
  int _resendCountdown = 60;
  bool _isResending = false;

  @override
  void dispose() {
    _resendTimer?.cancel();
    _phoneController.dispose();
    _otpController.dispose();
    _passwordController.dispose();
    _confirmPasswordController.dispose();
    super.dispose();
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

  Future<void> _handleSendOtp() async {
    final phone = _phoneController.text.trim();
    if (phone.isEmpty) {
      setState(() => _errorMessage = 'Please enter your registered phone number.');
      return;
    }
    if (phone.length != 10) {
      setState(() => _errorMessage = 'Please enter a valid 10-digit phone number.');
      return;
    }

    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    final authRepo = context.read<AuthRepository>();
    final result = await authRepo.forgotPasswordSendOtp(phone);

    if (!mounted) return;

    if (result.success && result.challengeId != null) {
      setState(() {
        _isLoading = false;
        _step = 1; // Move to Verify OTP step
        _challengeId = result.challengeId;
        _otpController.clear();
      });
      _startResendTimer();
    } else {
      setState(() {
        _isLoading = false;
        _errorMessage = result.errorMessage ?? 'Failed to send OTP. Please try again.';
      });
    }
  }

  Future<void> _handleResendOtp() async {
    if (_isResending) return;
    setState(() {
      _isResending = true;
      _errorMessage = null;
    });

    final phone = _phoneController.text.trim();
    final authRepo = context.read<AuthRepository>();
    final result = await authRepo.forgotPasswordSendOtp(phone);

    if (!mounted) return;

    setState(() => _isResending = false);

    if (result.success && result.challengeId != null) {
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

  Future<void> _handleVerifyOtp() async {
    final otp = _otpController.text.trim();
    if (otp.length != 6) {
      setState(() => _errorMessage = 'Please enter the 6-digit OTP code.');
      return;
    }

    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    final authRepo = context.read<AuthRepository>();
    final result = await authRepo.forgotPasswordVerifyOtp(
      challengeId: _challengeId!,
      otp: otp,
    );

    if (!mounted) return;

    if (result.success) {
      setState(() {
        _isLoading = false;
        _step = 2; // Step 2: Now enter new password!
        _errorMessage = null;
      });
    } else {
      setState(() {
        _isLoading = false;
        _errorMessage = result.errorMessage ?? 'Invalid OTP code. Please try again.';
      });
    }
  }

  Future<void> _handleResetPassword() async {
    final password = _passwordController.text;
    final confirmPassword = _confirmPasswordController.text;

    if (password.length < 8) {
      setState(() => _errorMessage = 'Password must be at least 8 characters.');
      return;
    }
    if (password != confirmPassword) {
      setState(() => _errorMessage = 'Passwords do not match.');
      return;
    }

    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    final authRepo = context.read<AuthRepository>();
    final result = await authRepo.forgotPasswordReset(
      challengeId: _challengeId!,
      otp: _otpController.text.trim(),
      newPassword: password,
    );

    if (!mounted) return;

    if (result.success) {
      _resendTimer?.cancel();
      setState(() {
        _isLoading = false;
        _step = 3; // Success
      });
    } else {
      setState(() {
        _isLoading = false;
        _errorMessage = result.errorMessage ?? 'Failed to reset password. Please try again.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Stack(
        children: [
          // Background Image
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
                      // Main Card
                      if (_step == 0) _buildPhoneStep(context),
                      if (_step == 1) _buildVerifyOtpStep(context),
                      if (_step == 2) _buildSetPasswordStep(context),
                      if (_step == 3) _buildSuccessStep(context),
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

  Widget _buildLogo() {
    return Center(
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
              child: const Icon(Icons.lock_reset_rounded, color: Colors.white, size: 36),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildErrorBox(String message) {
    return Container(
      margin: const EdgeInsets.only(bottom: 14),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(
        color: const Color(0xFFFEF2F2).withValues(alpha: 0.95),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: const Color(0xFFFCA5A5)),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.05),
            blurRadius: 6,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: Row(
        children: [
          const Icon(Icons.error_outline_rounded, color: Color(0xFFDC2626), size: 18),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              message,
              style: const TextStyle(
                color: Color(0xFF991B1B),
                fontSize: 13,
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
        ],
      ),
    );
  }

  // Step 0: Phone Number Input
  Widget _buildPhoneStep(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _buildLogo(),
        const SizedBox(height: 16),
        Text(
          'Forgot Password',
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
          'Enter your registered phone number to receive a verification OTP',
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

        if (_errorMessage != null) _buildErrorBox(_errorMessage!),

        PremiumAuthTextField(
          controller: _phoneController,
          labelText: 'Phone Number *',
          prefixIcon: Icons.phone_outlined,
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
        const SizedBox(height: 18),

        PremiumAuthButton(
          text: 'Send OTP',
          isLoading: _isLoading,
          onPressed: _handleSendOtp,
          borderRadius: 14,
          verticalPadding: 14,
          gradientColors: const [
            Color(0xFF3B82F6),
            Color(0xFF2563EB),
          ],
        ),
        const SizedBox(height: 16),

        Wrap(
          alignment: WrapAlignment.center,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Text(
              'Remember your password?',
              style: TextStyle(
                color: const Color(0xFF334155),
                fontSize: 13,
                fontWeight: FontWeight.w600,
                shadows: [
                  Shadow(
                    color: Colors.white.withValues(alpha: 0.9),
                    blurRadius: 4,
                  ),
                ],
              ),
            ),
            const SizedBox(width: 4),
            GestureDetector(
              onTap: () => context.go('/login'),
              child: const Text(
                'Sign In',
                style: TextStyle(
                  fontWeight: FontWeight.bold,
                  fontSize: 13,
                  color: Color(0xFF2563EB),
                  decoration: TextDecoration.underline,
                ),
              ),
            ),
          ],
        ),
      ],
    );
  }

  // Step 1: 6-Box OTP Verification Step
  Widget _buildVerifyOtpStep(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _buildLogo(),
        const SizedBox(height: 16),
        Text(
          'Verify OTP',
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
            ],
          ),
          textAlign: TextAlign.center,
        ),
        const SizedBox(height: 6),
        Text(
          'Enter the 6-digit verification code sent to ${_phoneController.text}',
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

        SixDigitOtpInput(
          initialValue: _otpController.text,
          onChanged: (val) {
            _otpController.text = val;
            if (_errorMessage != null) setState(() => _errorMessage = null);
          },
          onCompleted: (val) {
            _otpController.text = val;
            _handleVerifyOtp();
          },
        ),
        const SizedBox(height: 16),

        // Highly visible Frosted Glass Resend Capsule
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
                    onTap: _isResending ? null : _handleResendOtp,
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
        const SizedBox(height: 22),

        PremiumAuthButton(
          text: 'Verify Code',
          isLoading: _isLoading,
          onPressed: _handleVerifyOtp,
          borderRadius: 14,
          verticalPadding: 14,
          gradientColors: const [
            Color(0xFF3B82F6),
            Color(0xFF2563EB),
          ],
        ),
        const SizedBox(height: 14),

        TextButton.icon(
          onPressed: () {
            _resendTimer?.cancel();
            setState(() {
              _step = 0;
              _errorMessage = null;
            });
          },
          icon: const Icon(Icons.arrow_back_rounded, size: 16, color: Color(0xFF334155)),
          label: const Text(
            'Change phone number',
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

  // Step 2: Set New Password Form (Only shown after OTP is verified!)
  Widget _buildSetPasswordStep(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _buildLogo(),
        const SizedBox(height: 16),
        Text(
          'Set New Password',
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
            ],
          ),
          textAlign: TextAlign.center,
        ),
        const SizedBox(height: 6),
        Text(
          'Enter your new password for ${_phoneController.text}',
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
          controller: _passwordController,
          labelText: 'New Password * (min 8 characters)',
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
        const SizedBox(height: 12),

        PremiumAuthTextField(
          controller: _confirmPasswordController,
          labelText: 'Confirm New Password *',
          prefixIcon: Icons.lock_reset,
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
        const SizedBox(height: 18),

        PremiumAuthButton(
          text: 'Set New Password',
          isLoading: _isLoading,
          onPressed: _handleResetPassword,
          borderRadius: 14,
          verticalPadding: 14,
          gradientColors: const [
            Color(0xFF3B82F6),
            Color(0xFF2563EB),
          ],
        ),
        const SizedBox(height: 14),

        TextButton.icon(
          onPressed: () {
            setState(() {
              _step = 1;
              _errorMessage = null;
            });
          },
          icon: const Icon(Icons.arrow_back_rounded, size: 16, color: Color(0xFF334155)),
          label: const Text(
            'Back to OTP verification',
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

  // Step 3: Success Confirmation
  Widget _buildSuccessStep(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(24),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.95),
        borderRadius: BorderRadius.circular(24),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.12),
            blurRadius: 16,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            padding: const EdgeInsets.all(16),
            decoration: const BoxDecoration(
              color: Color(0xFFDCFCE7),
              shape: BoxShape.circle,
            ),
            child: const Icon(Icons.check_circle_rounded, color: Color(0xFF16A34A), size: 48),
          ),
          const SizedBox(height: 16),
          const Text(
            'Password Reset Complete!',
            style: TextStyle(
              fontSize: 20,
              fontWeight: FontWeight.w800,
              color: Color(0xFF0F172A),
            ),
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: 8),
          const Text(
            'Your password has been successfully updated. You can now sign in using your new credentials.',
            style: TextStyle(
              fontSize: 13.5,
              fontWeight: FontWeight.w500,
              color: Color(0xFF475569),
              height: 1.4,
            ),
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: 24),
          PremiumAuthButton(
            text: 'Go to Sign In',
            isLoading: false,
            onPressed: () => context.go('/login'),
            borderRadius: 14,
            verticalPadding: 14,
            gradientColors: const [
              Color(0xFF3B82F6),
              Color(0xFF2563EB),
            ],
          ),
        ],
      ),
    );
  }
}
