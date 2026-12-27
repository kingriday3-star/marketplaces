// Market places — OTP email sender (Google Apps Script, free, no domain)
// ---------------------------------------------------------------------
// This runs inside the shop owner's own Google account and sends the
// 6-digit code from the owner's Gmail. No domain, no paid plan needed.
// Free Gmail quota is about 100 recipients/day — plenty for OTP codes.
//
// SETUP (one time, about 5 minutes):
// 1. Open https://script.google.com with the shop Gmail -> New project.
// 2. Delete the sample code, paste ALL of this file.
// 3. Change OTP_SECRET below to a long random word only you know.
// 4. Deploy -> New deployment -> type: Web app
//    - Execute as: Me
//    - Who has access: Anyone
//    - Deploy, allow permissions when Google asks.
// 5. Copy the Web app URL (ends with /exec).
// 6. In Render -> market-placesbd -> Environment add:
//      OTP_EMAIL_WEBHOOK_URL    = the /exec URL from step 5
//      OTP_EMAIL_WEBHOOK_SECRET = the same OTP_SECRET from step 3
//    Save, then Manual Deploy -> Deploy latest commit.
// Never send the secret to anyone in chat.

var OTP_SECRET = 'CHANGE_THIS_TO_A_LONG_RANDOM_SECRET';

function doPost(e) {
  try {
    var data = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (!data.secret || data.secret !== OTP_SECRET) {
      return jsonOut({ ok: false, error: 'bad secret' });
    }
    if (!data.to || !data.subject) {
      return jsonOut({ ok: false, error: 'missing to/subject' });
    }
    // Plain text only, personal sender name: heavy HTML made Gmail
    // file these codes under Spam.
    MailApp.sendEmail({
      to: String(data.to),
      subject: String(data.subject),
      body: String(data.text || ''),
      name: 'Hridoy from Market places'
    });
    return jsonOut({ ok: true });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err && err.message || err) });
  }
}

function doGet() {
  return jsonOut({ ok: true, service: 'market-places-otp' });
}

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
