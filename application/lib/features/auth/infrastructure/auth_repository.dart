import 'dart:async';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'dart:convert';
import 'package:http/http.dart' as http;
import '../domain/models/auth_user.dart';

class SessionData {
  final String? accessToken;
  final String? refreshToken;

  const SessionData({this.accessToken, this.refreshToken});
}

/// Result of a login attempt.
/// Either [otpRequired] is true (with [challengeId]) or [errorMessage] is set.
class LoginResult {
  final bool otpRequired;
  final String? challengeId;
  final String? errorMessage;
  final bool success;

  const LoginResult._({
    this.otpRequired = false,
    this.challengeId,
    this.errorMessage,
    this.success = false,
  });

  factory LoginResult.otpChallenge(String challengeId) =>
      LoginResult._(otpRequired: true, challengeId: challengeId);

  factory LoginResult.authenticated() =>
      const LoginResult._(success: true);

  factory LoginResult.error(String message) =>
      LoginResult._(errorMessage: message);
}

class RegisterResult {
  final bool success;
  final String? challengeId;
  final String? errorMessage;

  const RegisterResult({
    this.success = false,
    this.challengeId,
    this.errorMessage,
  });

  factory RegisterResult.ok({String? challengeId}) =>
      RegisterResult(success: true, challengeId: challengeId);

  factory RegisterResult.error(String message) =>
      RegisterResult(errorMessage: message);
}

abstract class AuthTokenProvider {
  Future<String?> getAccessToken();
  Future<void> clearTokens();
  Future<bool> refreshToken();
}

class AuthRepository implements AuthTokenProvider {
  final FlutterSecureStorage _secureStorage = const FlutterSecureStorage(
    iOptions: IOSOptions(accessibility: KeychainAccessibility.first_unlock_this_device),
  );

  static const String _accessTokenKey = 'mandap_access_token';
  static const String _refreshTokenKey = 'mandap_refresh_token';

  SessionData _currentSession = const SessionData();
  Completer<bool>? _refreshCompleter;
  VoidCallback? onSessionExpired;

  final String baseUrl;

  AuthRepository({required this.baseUrl});

  Future<void> initialize() async {
    try {
      final access = await _secureStorage.read(key: _accessTokenKey);
      final refresh = await _secureStorage.read(key: _refreshTokenKey);

      _currentSession = SessionData(
        accessToken: access,
        refreshToken: refresh,
      );
    } on PlatformException {
      await clearTokens();
    } catch (_) {
      _currentSession = const SessionData();
    }
  }

  @override
  Future<String?> getAccessToken() async {
    return _currentSession.accessToken;
  }

  Future<void> logoutServer() async {
    final refresh = _currentSession.refreshToken;
    final access = _currentSession.accessToken;
    if ((refresh == null || refresh.isEmpty) && (access == null || access.isEmpty)) {
      return;
    }
    try {
      await http
          .post(
            Uri.parse('$baseUrl/auth/logout'),
            headers: {
              'Content-Type': 'application/json',
              if (access != null && access.isNotEmpty) 'Authorization': 'Bearer $access',
            },
            body: jsonEncode({'refreshToken': refresh ?? ''}),
          )
          .timeout(const Duration(seconds: 5));
    } catch (_) {}
  }

  @override
  Future<void> clearTokens() async {
    try {
      await _secureStorage.delete(key: _accessTokenKey);
      await _secureStorage.delete(key: _refreshTokenKey);
    } catch (_) {}

    _currentSession = const SessionData();
  }

  Future<void> saveTokens(String access, String refresh) async {
    await _secureStorage.write(key: _accessTokenKey, value: access);
    await _secureStorage.write(key: _refreshTokenKey, value: refresh);

    _currentSession = SessionData(
      accessToken: access,
      refreshToken: refresh,
    );
  }

  @override
  Future<bool> refreshToken() async {
    if (_refreshCompleter != null) {
      return _refreshCompleter!.future;
    }

    final completer = Completer<bool>();
    _refreshCompleter = completer;

    try {
      final currentRefresh = _currentSession.refreshToken;
      if (currentRefresh == null) {
        await clearTokens();
        onSessionExpired?.call();
        completer.complete(false);
        return false;
      }

      try {
        final response = await http
            .post(
              Uri.parse('$baseUrl/auth/refresh'),
              headers: {
                'Content-Type': 'application/json',
              },
              body: jsonEncode({
                'refreshToken': currentRefresh,
              }),
            )
            .timeout(const Duration(seconds: 10));

        if (response.statusCode == 201 || response.statusCode == 200) {
          final data = jsonDecode(response.body);
          final newAccess = data is Map ? data['accessToken'] : null;
          final newRefresh = data is Map ? data['refreshToken'] : null;

          if (newAccess is! String ||
              newAccess.isEmpty ||
              (newRefresh != null && newRefresh is! String)) {
            await clearTokens();
            onSessionExpired?.call();
            completer.complete(false);
            return false;
          }

          final nextRefresh =
              (newRefresh is String && newRefresh.isNotEmpty) ? newRefresh : currentRefresh;
          await saveTokens(newAccess, nextRefresh);
          completer.complete(true);
          return true;
        }

        if (response.statusCode == 401 || response.statusCode == 403) {
          await clearTokens();
          onSessionExpired?.call();
          completer.complete(false);
          return false;
        }

        // Transient 5xx / unexpected non-auth status: retain tokens for retry
        completer.complete(false);
        return false;
      } catch (_) {
        // Network/timeout error during refresh: retain tokens for retry
        completer.complete(false);
        return false;
      }
    } finally {
      if (!completer.isCompleted) {
        completer.complete(false);
      }
      if (identical(_refreshCompleter, completer)) {
        _refreshCompleter = null;
      }
    }
  }

  // ── V2 Phone Auth ────────────────────────────────────────────────────────

  /// Step 1: Submit phone + password. Returns a [LoginResult].
  /// If [LoginResult.otpRequired] is true, pass [LoginResult.challengeId] to [verifyLoginOtp].
  Future<LoginResult> login(String phone, String password) async {
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/auth/login'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({'phone': phone, 'password': password}),
      ).timeout(const Duration(seconds: 15));

      if (response.statusCode == 200 || response.statusCode == 201) {
        final data = jsonDecode(response.body);

        if (data['otpRequired'] == true) {
          return LoginResult.otpChallenge(data['challengeId'] as String);
        }

        // Legacy email-only account that doesn't yet have a phone
        await saveTokens(data['accessToken'], data['refreshToken']);
        return LoginResult.authenticated();
      } else {
        final errorData = jsonDecode(response.body);
        final message = errorData['message'] is List
            ? (errorData['message'] as List).join(', ')
            : errorData['message'] ?? 'Login failed';
        return LoginResult.error(message as String);
      }
    } catch (_) {
      return LoginResult.error('Network error. Please try again.');
    }
  }

  /// Step 2: Submit the OTP challenge. On success, stores tokens and returns null.
  Future<String?> verifyLoginOtp(String challengeId, String otp) async {
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/auth/login/verify-otp'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({'challengeId': challengeId, 'otp': otp}),
      ).timeout(const Duration(seconds: 15));

      if (response.statusCode == 200 || response.statusCode == 201) {
        final data = jsonDecode(response.body);
        await saveTokens(data['accessToken'], data['refreshToken']);
        return null; // success
      } else {
        final errorData = jsonDecode(response.body);
        return errorData['message'] is List
            ? (errorData['message'] as List).join(', ')
            : errorData['message'] ?? 'OTP verification failed';
      }
    } catch (_) {
      return 'Network error. Please try again.';
    }
  }

  Future<RegisterResult> register({
    required String phone,
    required String password,
    String? email,
    String? firstName,
    String? lastName,
    String? gender,
    String? aadhaarNumber,
    String? aadhaarFrontUrl,
    String? aadhaarBackUrl,
  }) async {
    try {
      final body = {
        'phone': phone,
        'password': password,
        if (email != null && email.isNotEmpty) 'email': email,
        if (firstName != null && firstName.isNotEmpty) 'firstName': firstName,
        if (lastName != null && lastName.isNotEmpty) 'lastName': lastName,
        if (gender != null && gender.isNotEmpty) 'gender': gender,
        if (aadhaarNumber != null && aadhaarNumber.isNotEmpty) 'aadhaarNumber': aadhaarNumber,
        if (aadhaarFrontUrl != null && aadhaarFrontUrl.isNotEmpty) 'aadhaarFrontUrl': aadhaarFrontUrl,
        if (aadhaarBackUrl != null && aadhaarBackUrl.isNotEmpty) 'aadhaarBackUrl': aadhaarBackUrl,
      };

      final response = await http.post(
        Uri.parse('$baseUrl/auth/register'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode(body),
      ).timeout(const Duration(seconds: 15));

      if (response.statusCode == 200 || response.statusCode == 201) {
        final data = jsonDecode(response.body);
        return RegisterResult.ok(challengeId: data['challengeId'] as String?);
      } else {
        final errorData = jsonDecode(response.body);
        final msg = errorData['message'] is List
            ? (errorData['message'] as List).join(', ')
            : errorData['message'] ?? 'Registration failed';
        return RegisterResult.error(msg as String);
      }
    } catch (e) {
      return RegisterResult.error('Network error. Please try again.');
    }
  }

  // ── Phone Check & Forgot Password ──────────────────────────────────────

  /// Checks whether a phone number is already registered in the system.
  Future<bool> isPhoneRegistered(String phone) async {
    String cleanPhone = phone.trim();
    if (cleanPhone.isEmpty) return false;
    if (!cleanPhone.startsWith('+') && cleanPhone.length == 10) {
      cleanPhone = '+91$cleanPhone';
    }

    // Query dedicated check-phone endpoint (no /auth/register probe fallback)
    try {
      final checkUri = Uri.parse('$baseUrl/auth/check-phone?phone=${Uri.encodeComponent(cleanPhone)}');
      final checkRes = await http.get(checkUri).timeout(const Duration(seconds: 3));
      if (checkRes.statusCode == 200) {
        final data = jsonDecode(checkRes.body);
        return data['registered'] == true;
      }
    } catch (_) {}

    return false;
  }

  /// Initiates password reset by sending an OTP to the registered phone number.
  Future<({bool success, String? challengeId, String? errorMessage})> forgotPasswordSendOtp(String phone) async {
    String cleanPhone = phone.trim();
    if (cleanPhone.isEmpty) {
      return (success: false, challengeId: null, errorMessage: 'Please enter your phone number.');
    }
    if (!cleanPhone.startsWith('+') && cleanPhone.length == 10) {
      cleanPhone = '+91$cleanPhone';
    }

    try {
      final res = await http.post(
        Uri.parse('$baseUrl/auth/forgot-password/send-otp'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({'phone': cleanPhone}),
      ).timeout(const Duration(seconds: 15));

      if (res.statusCode == 200 || res.statusCode == 201) {
        final data = jsonDecode(res.body);
        return (success: true, challengeId: data['challengeId'] as String?, errorMessage: null);
      } else {
        final data = jsonDecode(res.body);
        final msg = data['message'] is List
            ? (data['message'] as List).join(', ')
            : data['message'] ?? 'Failed to send OTP.';
        return (success: false, challengeId: null, errorMessage: msg as String);
      }
    } catch (_) {
      return (success: false, challengeId: null, errorMessage: 'Network error. Please try again.');
    }
  }

  /// Verifies the OTP entered for password reset
  Future<({bool success, String? errorMessage})> forgotPasswordVerifyOtp({
    required String challengeId,
    required String otp,
  }) async {
    final cleanOtp = otp.trim();
    if (cleanOtp.length != 6) {
      return (success: false, errorMessage: 'Please enter a valid 6-digit OTP.');
    }

    try {
      final res = await http.post(
        Uri.parse('$baseUrl/auth/forgot-password/verify-otp'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'challengeId': challengeId,
          'otp': cleanOtp,
        }),
      ).timeout(const Duration(seconds: 15));

      if (res.statusCode == 200 || res.statusCode == 201) {
        return (success: true, errorMessage: null);
      } else {
        final data = jsonDecode(res.body);
        final msg = data['message'] is List
            ? (data['message'] as List).join(', ')
            : data['message'] ?? 'Invalid OTP code.';
        return (success: false, errorMessage: msg as String);
      }
    } catch (_) {
      return (success: false, errorMessage: 'Network error. Please try again.');
    }
  }

  /// Verifies OTP and updates the user's password.
  Future<({bool success, String? errorMessage})> forgotPasswordReset({
    required String challengeId,
    required String otp,
    required String newPassword,
  }) async {
    if (newPassword.length < 8) {
      return (success: false, errorMessage: 'Password must be at least 8 characters.');
    }

    try {
      final res = await http.post(
        Uri.parse('$baseUrl/auth/forgot-password/reset'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'challengeId': challengeId,
          'otp': otp.trim(),
          'newPassword': newPassword,
        }),
      ).timeout(const Duration(seconds: 15));

      if (res.statusCode == 200 || res.statusCode == 201) {
        return (success: true, errorMessage: null);
      } else {
        final data = jsonDecode(res.body);
        final msg = data['message'] is List
            ? (data['message'] as List).join(', ')
            : data['message'] ?? 'Password reset failed.';
        return (success: false, errorMessage: msg as String);
      }
    } catch (_) {
      return (success: false, errorMessage: 'Network error. Please try again.');
    }
  }

  // ── Misc / Legacy methods ─────────────────────────────────────────────────

  Future<String?> uploadFile(String filePath) async {
    final access = await getAccessToken();
    if (access == null) return null;
    try {
      var request = http.MultipartRequest('POST', Uri.parse('$baseUrl/auth/upload'));
      request.headers['Authorization'] = 'Bearer $access';
      request.files.add(await http.MultipartFile.fromPath('file', filePath));
      var response = await request.send().timeout(const Duration(seconds: 15));
      if (response.statusCode == 201 || response.statusCode == 200) {
        var responseData = await response.stream.bytesToString();
        var data = jsonDecode(responseData);
        return data['url'];
      }
    } catch (_) {
      return null;
    }
    return null;
  }

  Future<bool> sendEmailVerificationCode() async {
    final access = await getAccessToken();
    if (access == null) return false;
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/auth/email/send-code'),
        headers: {'Content-Type': 'application/json', 'Authorization': 'Bearer $access'},
      ).timeout(const Duration(seconds: 15));
      return response.statusCode == 200 || response.statusCode == 201;
    } catch (_) {
      return false;
    }
  }

  Future<bool> verifyEmail(String token) async {
    final access = await getAccessToken();
    if (access == null) return false;
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/auth/email/verify'),
        headers: {'Content-Type': 'application/json', 'Authorization': 'Bearer $access'},
        body: jsonEncode({'token': token}),
      ).timeout(const Duration(seconds: 15));
      return response.statusCode == 200 || response.statusCode == 201;
    } catch (_) {
      return false;
    }
  }

  Future<bool> sendMobileOtp(String phone) async {
    final access = await getAccessToken();
    if (access == null) return false;
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/auth/mobile/send-otp'),
        headers: {'Content-Type': 'application/json', 'Authorization': 'Bearer $access'},
        body: jsonEncode({'phone': phone}),
      ).timeout(const Duration(seconds: 15));
      return response.statusCode == 200 || response.statusCode == 201;
    } catch (_) {
      return false;
    }
  }

  Future<bool> verifyMobileOtp(String phone, String code) async {
    final access = await getAccessToken();
    if (access == null) return false;
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/auth/mobile/verify-otp'),
        headers: {'Content-Type': 'application/json', 'Authorization': 'Bearer $access'},
        body: jsonEncode({'phone': phone, 'code': code}),
      ).timeout(const Duration(seconds: 15));
      return response.statusCode == 200 || response.statusCode == 201;
    } catch (_) {
      return false;
    }
  }

  Future<bool> verifyIdentity(String identityReference) async {
    final access = await getAccessToken();
    if (access == null) return false;
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/auth/identity/verify'),
        headers: {'Content-Type': 'application/json', 'Authorization': 'Bearer $access'},
        body: jsonEncode({'identityReference': identityReference}),
      ).timeout(const Duration(seconds: 15));
      return response.statusCode == 200 || response.statusCode == 201;
    } catch (_) {
      return false;
    }
  }

  Future<AuthUser?> getMe({bool isRetry = false}) async {
    final token = await getAccessToken();
    if (token == null) return null;

    try {
      final response = await http.get(
        Uri.parse('$baseUrl/auth/me'),
        headers: {
          'Authorization': 'Bearer $token',
        },
      ).timeout(const Duration(seconds: 15));

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return AuthUser.fromJson(data);
      } else if (response.statusCode == 401 && !isRetry) {
        final refreshed = await refreshToken();
        if (refreshed) {
          return await getMe(isRetry: true);
        }
      }
    } catch (_) {
      return null;
    }
    return null;
  }
}
