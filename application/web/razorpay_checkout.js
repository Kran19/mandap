function loadRazorpaySdk(onReady, onError) {
  if (typeof window.Razorpay !== 'undefined') {
    onReady();
    return;
  }

  var existing = document.querySelector('script[data-razorpay-sdk="true"]');
  if (existing) {
    existing.parentNode && existing.parentNode.removeChild(existing);
  }

  var script = document.createElement('script');
  script.src = 'https://checkout.razorpay.com/v1/checkout.js';
  script.async = true;
  script.dataset.razorpaySdk = 'true';

  var settled = false;
  var timeoutId = setTimeout(function () {
    if (settled) return;
    settled = true;
    script.remove();
    onError(new Error('Timed out loading Razorpay SDK.'));
  }, 15000);

  script.onload = function () {
    if (settled) return;
    settled = true;
    clearTimeout(timeoutId);
    if (typeof window.Razorpay === 'undefined') {
      script.remove();
      onError(new Error('Razorpay SDK loaded without Razorpay global.'));
      return;
    }
    onReady();
  };

  script.onerror = function (err) {
    if (settled) return;
    settled = true;
    clearTimeout(timeoutId);
    script.remove();
    onError(err);
  };
  document.head.appendChild(script);
}

window.launchRazorpayCheckout = function (optionsJson, callback) {
  try {
    var options = JSON.parse(optionsJson);
    options.handler = function (response) {
      if (callback) {
        callback(JSON.stringify({ status: 'success', data: response }));
      }
    };
    options.modal = {
      ondismiss: function () {
        if (callback) {
          callback(JSON.stringify({ status: 'dismissed' }));
        }
      },
    };

    loadRazorpaySdk(
      function () {
        try {
          var rzp = new Razorpay(options);
          rzp.on('payment.failed', function (response) {
            if (callback) {
              callback(JSON.stringify({ status: 'failed', data: response.error }));
            }
          });
          rzp.open();
        } catch (err) {
          console.error('Razorpay open error:', err);
          if (callback) {
            callback(JSON.stringify({ status: 'error', error: err.toString() }));
          }
        }
      },
      function () {
        if (callback) {
          callback(JSON.stringify({ status: 'error', error: 'Failed to load Razorpay SDK.' }));
        }
      },
    );
  } catch (e) {
    console.error('Razorpay init error:', e);
    if (callback) {
      callback(JSON.stringify({ status: 'error', error: e.toString() }));
    }
  }
};
