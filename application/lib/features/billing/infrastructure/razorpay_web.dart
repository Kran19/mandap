import 'dart:async';
import 'dart:convert';
import 'dart:js_interop';
import 'package:flutter/material.dart';

@JS('launchRazorpayCheckout')
external void _launchRazorpayCheckout(
  JSString optionsJson,
  JSFunction callback,
);

class RazorpayCheckoutServiceImpl {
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
    final completer = Completer<Map<String, dynamic>?>();

    final options = {
      'key': key,
      'amount': amount,
      'currency': currency,
      if (orderId != null && orderId.isNotEmpty) 'order_id': orderId,
      'name': name,
      'description': description,
      'prefill': prefill,
      'notes': notes,
      'theme': {'color': '#E5C07B'},
    };

    final optionsJson = jsonEncode(options);

    try {
      final callback = ((JSString resultStr) {
        if (completer.isCompleted) return;
        try {
          final res = jsonDecode(resultStr.toDart) as Map<String, dynamic>;
          final status = res['status'] as String?;
          if (status == 'success') {
            completer.complete(
              res['data'] as Map<String, dynamic>? ?? {'authorized': true},
            );
          } else {
            completer.complete(null);
          }
        } catch (e) {
          completer.complete(null);
        }
      }).toJS;
      _launchRazorpayCheckout(optionsJson.toJS, callback);
    } catch (e) {
      if (!completer.isCompleted) {
        completer.complete(null);
      }
    }

    return completer.future;
  }
}
