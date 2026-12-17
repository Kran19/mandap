import 'package:flutter/material.dart';
import 'razorpay_stub.dart'
    if (dart.library.js_interop) 'razorpay_web.dart';

class RazorpayBridge {
  static Future<Map<String, dynamic>?> openCheckout({
    BuildContext? context,
    required String key,
    required int amount,
    required String name,
    required String description,
    required String currency,
    String? orderId,
    required Map<String, String> prefill,
    required Map<String, dynamic> notes,
  }) {
    return RazorpayCheckoutServiceImpl.openCheckout(
      context: context,
      key: key,
      amount: amount,
      name: name,
      description: description,
      currency: currency,
      orderId: orderId,
      prefill: prefill,
      notes: notes,
    );
  }
}
