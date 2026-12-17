/// Razorpay Configuration & Credentials
class RazorpayConfig {
  static const String keyId = String.fromEnvironment(
    'RAZORPAY_KEY_ID',
    defaultValue: '',
  );
}
