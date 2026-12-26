# OTP code setup (free, no domain)

Brevo does not allow sending from an onrender.com domain, and the shop has
no paid domain. Two free routes are built into the server, in this order:

1. **Google Apps Script webhook (recommended)** — sends from the owner's
   own Gmail. File: `docs/otp-email-apps-script.gs` (setup steps inside).
   Render Environment: `OTP_EMAIL_WEBHOOK_URL`, `OTP_EMAIL_WEBHOOK_SECRET`.
2. **Mailjet** — free tier, verify one sender email (no domain needed):
   create account at mailjet.com, verify the sender Gmail under
   Settings -> Sender addresses, then in Render Environment set
   `MAILJET_API_KEY`, `MAILJET_SECRET_KEY`, `MAILJET_SENDER_EMAIL`.

Fallbacks after those: Brevo (`BREVO_API_KEY`), Resend, Gmail SMTP
(blocked on Render free), custom SMTP. SMS OTP stays off until an SMS
gateway is set in Render Environment (paid) — phone accounts receive the
code on their saved Gmail instead.

Secrets go only in Render Environment, never in chat or code.
OTP is mandatory: 6 digits, 5 minutes, resend wait, attempt limit.
Do not claim OTP works until a real code arrives in Gmail and signup
completes with it.
