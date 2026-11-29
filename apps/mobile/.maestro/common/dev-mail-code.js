// Reads the sign-in code just requested for SIGN_IN_EMAIL from the LOCAL API's dev
// mail sink (GET /dev/mail, served only when ENVIRONMENT=local) and leaves it in
// output.devMailCode. Run by common/sign-in-code.yaml only when QA_DEV_MAIL_URL is
// set, which only the device gate does (scripts/qa/device/run-gate.sh). The nightly
// suite on staging never sets it and types QA_OTP_CODE instead.
//
// Maestro runs this script on the host, so the runner's own API URL is right for both
// the iOS simulator and the Android emulator. Nothing here is printed or logged.
// The newest "otp" mail wins; its subject is "Your FitBud code: 123456"
// (apps/api/src/emails/otp.ts).
output.devMailCode = "";
var url = QA_DEV_MAIL_URL + "?limit=5&to=" + encodeURIComponent(SIGN_IN_EMAIL);
var response = http.get(url);
if (response.status === 200) {
  var items = json(response.body).data.items || [];
  for (var i = 0; i < items.length; i++) {
    if (items[i].template !== "otp") continue;
    var match = /\b(\d{6})\b/.exec(items[i].subject + " " + items[i].textBody);
    if (match) {
      output.devMailCode = match[1];
      break;
    }
  }
}
