import 'dart:convert';
import 'package:http/http.dart' as http;
import '../domain/models/billing_pricing_config.dart';
import '../domain/models/entitlement_result.dart';
import '../../auth/infrastructure/auth_repository.dart';

class BillingRepository {
  final String baseUrl;
  final AuthTokenProvider tokenProvider;

  BillingRepository({required this.baseUrl, required this.tokenProvider});

  Future<EntitlementResult?> getEntitlement(String organizationId) async {
    final token = await tokenProvider.getAccessToken();
    if (token == null) return null;

    try {
      final response = await http.get(
        Uri.parse('$baseUrl/billing/entitlement/$organizationId'),
        headers: {
          'Authorization': 'Bearer $token',
        },
      ).timeout(const Duration(seconds: 6));

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return EntitlementResult.fromJson(data);
      }
    } catch (_) {
      return null;
    }
    return null;
  }

  Future<BillingPricingConfig?> getBillingConfig() async {
    try {
      final response = await http.get(
        Uri.parse('$baseUrl/billing/config'),
      ).timeout(const Duration(seconds: 4));

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body) as Map<String, dynamic>;
        return BillingPricingConfig.fromConfigJson(data);
      }
    } catch (_) {}
    return null;
  }

  Future<List<dynamic>> getActivePlans() async {
    final token = await tokenProvider.getAccessToken();
    try {
      final response = await http.get(
        Uri.parse('$baseUrl/billing/plans'),
        headers: token != null ? {'Authorization': 'Bearer $token'} : null,
      ).timeout(const Duration(seconds: 5));

      if (response.statusCode == 200) {
        return jsonDecode(response.body) as List<dynamic>;
      }
    } catch (_) {}
    return [];
  }

  Future<Map<String, dynamic>?> createCheckoutOrder({
    required String organizationId,
    required String planSlug,
    required String interval,
  }) async {
    final token = await tokenProvider.getAccessToken();
    if (token == null) return null;

    final response = await http.post(
      Uri.parse('$baseUrl/billing/checkout/$organizationId/order'),
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer $token',
      },
      body: jsonEncode({
        'planSlug': planSlug,
        'interval': interval,
      }),
    ).timeout(const Duration(seconds: 10));

    if (response.statusCode == 200 || response.statusCode == 201) {
      return jsonDecode(response.body) as Map<String, dynamic>;
    }
    return null;
  }

  Future<Map<String, dynamic>?> verifyCheckoutPayment({
    required String organizationId,
    required String providerOrderId,
    required String providerPaymentId,
    required String signature,
  }) async {
    final token = await tokenProvider.getAccessToken();
    if (token == null) return null;

    final response = await http.post(
      Uri.parse('$baseUrl/billing/checkout/$organizationId/verify'),
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer $token',
      },
      body: jsonEncode({
        'providerOrderId': providerOrderId,
        'providerPaymentId': providerPaymentId,
        'signature': signature,
      }),
    ).timeout(const Duration(seconds: 10));

    if (response.statusCode == 200 || response.statusCode == 201) {
      return jsonDecode(response.body) as Map<String, dynamic>;
    }
    return null;
  }

  Future<Map<String, dynamic>?> setupTrial({
    required String organizationId,
    required String planId,
    required String identityReference,
    required String idempotencyKey,
  }) async {
    final token = await tokenProvider.getAccessToken();
    if (token == null) return null;

    final response = await http.post(
      Uri.parse('$baseUrl/billing/trial/$organizationId/setup'),
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer $token',
      },
      body: jsonEncode({
        'planId': planId,
        'identityReference': identityReference,
        'idempotencyKey': idempotencyKey,
      }),
    );

    if (response.statusCode == 200 || response.statusCode == 201) {
      return jsonDecode(response.body) as Map<String, dynamic>;
    }
    return null;
  }
}
