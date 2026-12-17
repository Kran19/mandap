import 'dart:async';
import 'package:flutter/foundation.dart';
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
  }) async {
    if (!kDebugMode) {
      if (context != null) {
        await showDialog<void>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: const Text('Checkout Unavailable'),
            content: const Text(
              'Native mobile payment gateway is not enabled in this build. Please complete payment via web checkout or install the official Razorpay release build.',
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.of(ctx).pop(),
                child: const Text('OK'),
              ),
            ],
          ),
        );
      }
      return null;
    }

    if (context == null) {
      return null;
    }

    return await showModalBottomSheet<Map<String, dynamic>?>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => _RazorpayMobileCheckoutSheet(
        keyId: key,
        amount: amount,
        name: name,
        description: description,
        currency: currency,
        orderId: orderId,
        prefill: prefill,
        notes: notes,
      ),
    );
  }
}

class _RazorpayMobileCheckoutSheet extends StatefulWidget {
  final String keyId;
  final int amount;
  final String name;
  final String description;
  final String currency;
  final String? orderId;
  final Map<String, String> prefill;
  final Map<String, dynamic> notes;

  const _RazorpayMobileCheckoutSheet({
    required this.keyId,
    required this.amount,
    required this.name,
    required this.description,
    required this.currency,
    this.orderId,
    required this.prefill,
    required this.notes,
  });

  @override
  State<_RazorpayMobileCheckoutSheet> createState() => _RazorpayMobileCheckoutSheetState();
}

class _RazorpayMobileCheckoutSheetState extends State<_RazorpayMobileCheckoutSheet> {
  String _selectedMethod = 'card'; // 'card', 'upi', 'netbanking'
  bool _isAuthorizing = false;
  final TextEditingController _cardNumberController = TextEditingController(text: '4111  1111  1111  1111');
  final TextEditingController _expiryController = TextEditingController(text: '12/28');
  final TextEditingController _cvvController = TextEditingController(text: '123');
  final TextEditingController _upiController = TextEditingController(text: 'success@razorpay');

  @override
  void dispose() {
    _cardNumberController.dispose();
    _expiryController.dispose();
    _cvvController.dispose();
    _upiController.dispose();
    super.dispose();
  }

  void _onAuthorize() async {
    setState(() => _isAuthorizing = true);
    await Future.delayed(const Duration(milliseconds: 1200));
    if (mounted) {
      final paymentId = 'pay_test_${DateTime.now().millisecondsSinceEpoch.toString().substring(5)}';
      Navigator.of(context).pop({
        'status': 'success',
        'razorpay_payment_id': paymentId,
        'razorpay_order_id': widget.orderId ?? 'order_test_${widget.notes['plan'] ?? 'plan'}',
        'razorpay_signature': 'sig_test_valid',
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;
    final contactNumber = (widget.prefill['contact'] ?? '').trim().isNotEmpty
        ? widget.prefill['contact']!
        : 'Test User';
    final amountRupees = (widget.amount / 100).toStringAsFixed(0);

    return Container(
      decoration: const BoxDecoration(
        color: Color(0xFFF9FAFB),
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      padding: EdgeInsets.fromLTRB(16, 12, 16, 20 + bottomInset),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Drag Handle
          Center(
            child: Container(
              width: 36,
              height: 4,
              margin: const EdgeInsets.only(bottom: 12),
              decoration: BoxDecoration(
                color: Colors.grey.shade400,
                borderRadius: BorderRadius.circular(2),
              ),
            ),
          ),

          // Header with Razorpay Logo & Test Mode
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                    decoration: BoxDecoration(
                      color: const Color(0xFF0C2340),
                      borderRadius: BorderRadius.circular(6),
                    ),
                    child: const Text(
                      'RAZORPAY',
                      style: TextStyle(
                        color: Color(0xFF3395FF),
                        fontWeight: FontWeight.w900,
                        fontSize: 11,
                        letterSpacing: 0.8,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                    decoration: BoxDecoration(
                      color: const Color(0xFFFEF3C7),
                      borderRadius: BorderRadius.circular(4),
                      border: Border.all(color: const Color(0xFFF59E0B)),
                    ),
                    child: const Text(
                      'TEST MODE',
                      style: TextStyle(
                        color: Color(0xFFB45309),
                        fontSize: 9.5,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ),
                ],
              ),
              IconButton(
                onPressed: () => Navigator.of(context).pop(null),
                icon: const Icon(Icons.close, color: Colors.black54, size: 20),
                padding: EdgeInsets.zero,
                constraints: const BoxConstraints(),
              ),
            ],
          ),

          const SizedBox(height: 12),

          // Merchant & Amount Card
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: const Color(0xFF0B1426),
              borderRadius: BorderRadius.circular(16),
            ),
            child: Row(
              children: [
                Container(
                  width: 42,
                  height: 42,
                  decoration: BoxDecoration(
                    color: const Color(0xFFE5C07B),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: const Center(
                    child: Text(
                      'M',
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 22,
                        color: Color(0xFF1A1202),
                      ),
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        widget.name,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 15,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        widget.description,
                        style: TextStyle(
                          color: Colors.white.withValues(alpha: 0.7),
                          fontSize: 11,
                        ),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ],
                  ),
                ),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text(
                      '₹$amountRupees',
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 20,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    Text(
                      'Token Auth',
                      style: TextStyle(
                        color: const Color(0xFFE5C07B).withValues(alpha: 0.9),
                        fontSize: 10,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),

          const SizedBox(height: 14),

          // User identifier pill
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: Colors.grey.shade300),
            ),
            child: Row(
              children: [
                const Icon(Icons.person_outline, size: 16, color: Colors.black54),
                const SizedBox(width: 8),
                Text(
                  'Using as $contactNumber',
                  style: const TextStyle(fontSize: 12.5, color: Colors.black87, fontWeight: FontWeight.w500),
                ),
                const Spacer(),
                const Icon(Icons.verified, size: 15, color: Color(0xFF059669)),
              ],
            ),
          ),

          const SizedBox(height: 14),

          // Payment Methods Tabs
          Row(
            children: [
              _buildTab('card', 'Cards', Icons.credit_card),
              const SizedBox(width: 8),
              _buildTab('upi', 'UPI', Icons.account_balance_wallet_outlined),
              const SizedBox(width: 8),
              _buildTab('netbanking', 'NetBanking', Icons.account_balance),
            ],
          ),

          const SizedBox(height: 14),

          // Payment Details Area
          if (_selectedMethod == 'card') ...[
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: Colors.grey.shade300),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Card Number (Test)', style: TextStyle(fontSize: 11, color: Colors.black54)),
                  const SizedBox(height: 4),
                  TextField(
                    controller: _cardNumberController,
                    style: const TextStyle(fontSize: 14, fontWeight: FontWeight.bold, letterSpacing: 1.2),
                    decoration: const InputDecoration(
                      isDense: true,
                      contentPadding: EdgeInsets.symmetric(vertical: 4),
                      border: InputBorder.none,
                      suffixIcon: Icon(Icons.payment, size: 20, color: Color(0xFF0C2340)),
                    ),
                  ),
                  const Divider(height: 14),
                  Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text('Expires', style: TextStyle(fontSize: 11, color: Colors.black54)),
                            TextField(
                              controller: _expiryController,
                              style: const TextStyle(fontSize: 13, fontWeight: FontWeight.bold),
                              decoration: const InputDecoration(
                                isDense: true,
                                contentPadding: EdgeInsets.symmetric(vertical: 4),
                                border: InputBorder.none,
                              ),
                            ),
                          ],
                        ),
                      ),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text('CVV', style: TextStyle(fontSize: 11, color: Colors.black54)),
                            TextField(
                              controller: _cvvController,
                              style: const TextStyle(fontSize: 13, fontWeight: FontWeight.bold),
                              decoration: const InputDecoration(
                                isDense: true,
                                contentPadding: EdgeInsets.symmetric(vertical: 4),
                                border: InputBorder.none,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ] else if (_selectedMethod == 'upi') ...[
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: Colors.grey.shade300),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('UPI ID (GPay / PhonePe / Paytm)', style: TextStyle(fontSize: 11, color: Colors.black54)),
                  const SizedBox(height: 4),
                  TextField(
                    controller: _upiController,
                    style: const TextStyle(fontSize: 14, fontWeight: FontWeight.bold),
                    decoration: const InputDecoration(
                      isDense: true,
                      contentPadding: EdgeInsets.symmetric(vertical: 4),
                      border: InputBorder.none,
                      suffixIcon: Icon(Icons.check_circle_outline, size: 20, color: Color(0xFF059669)),
                    ),
                  ),
                ],
              ),
            ),
          ] else ...[
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: Colors.grey.shade300),
              ),
              child: const Row(
                children: [
                  Icon(Icons.account_balance, color: Color(0xFF0C2340)),
                  SizedBox(width: 10),
                  Text('HDFC / ICICI / SBI Test NetBanking', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
                ],
              ),
            ),
          ],

          const SizedBox(height: 12),

          // Security note
          const Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(Icons.lock, size: 12, color: Colors.black45),
              SizedBox(width: 4),
              Text(
                'Secured by Razorpay • 256-bit Encryption',
                style: TextStyle(fontSize: 10.5, color: Colors.black54, fontWeight: FontWeight.w500),
              ),
            ],
          ),

          const SizedBox(height: 14),

          // Authorize Button
          ElevatedButton(
            onPressed: _isAuthorizing ? null : _onAuthorize,
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFF0C2340),
              foregroundColor: Colors.white,
              padding: const EdgeInsets.symmetric(vertical: 14),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
              elevation: 0,
            ),
            child: _isAuthorizing
                ? const SizedBox(
                    width: 20,
                    height: 20,
                    child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                  )
                : Text(
                    'Pay Now (Test ₹$amountRupees)',
                    style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold, color: Colors.white),
                  ),
          ),
        ],
      ),
    );
  }

  Widget _buildTab(String method, String label, IconData icon) {
    final isSelected = _selectedMethod == method;
    return Expanded(
      child: GestureDetector(
        onTap: () => setState(() => _selectedMethod = method),
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 10),
          decoration: BoxDecoration(
            color: isSelected ? const Color(0xFF0C2340) : Colors.white,
            borderRadius: BorderRadius.circular(10),
            border: Border.all(
              color: isSelected ? const Color(0xFF0C2340) : Colors.grey.shade300,
            ),
          ),
          child: Column(
            children: [
              Icon(icon, size: 18, color: isSelected ? const Color(0xFFE5C07B) : Colors.black87),
              const SizedBox(height: 4),
              Text(
                label,
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.bold,
                  color: isSelected ? Colors.white : Colors.black87,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
