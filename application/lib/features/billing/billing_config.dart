/// Razorpay Configuration & Credentials
class RazorpayConfig {
  static const String keyId = String.fromEnvironment(
    'RAZORPAY_KEY_ID',
    defaultValue: 'rzp_test_S7dlJIqMvrpcaj',
  );

  static const String keySecret = String.fromEnvironment(
    'RAZORPAY_KEY_SECRET',
    defaultValue: 'ongR1rNVsrzSoVyjGx6VY9Zm',
  );
}
