import 'dart:async';
import 'dart:convert';
import 'dart:js' as js;
import 'package:flutter/material.dart';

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
      js.context.callMethod('launchRazorpayCheckout', [
        optionsJson,
        js.allowInterop((resultStr) {
          try {
            final res = jsonDecode(resultStr as String) as Map<String, dynamic>;
            final status = res['status'] as String?;
            if (status == 'success') {
              completer.complete(
                res['data'] as Map<String, dynamic>? ?? {'authorized': true},
              );
            } else if (status == 'dismissed') {
              completer.complete(null);
            } else {
              completer.complete(null);
            }
          } catch (e) {
            completer.complete(null);
          }
        }),
      ]);
    } catch (e) {
      completer.complete(null);
    }

    return completer.future;
  }
}
