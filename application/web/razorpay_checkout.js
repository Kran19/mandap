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
    var rzp = new Razorpay(options);
    rzp.on('payment.failed', function (response) {
      if (callback) {
        callback(JSON.stringify({ status: 'failed', data: response.error }));
      }
    });
    rzp.open();
  } catch (e) {
    console.error('Razorpay open error:', e);
    if (callback) {
      callback(JSON.stringify({ status: 'error', error: e.toString() }));
    }
  }
};
