# OTP code setup (free, no domain)

Brevo does not allow sending from an onrender.com domain, and the shop has
no paid domain. Free routes are built into the server, in this order:

1. **EmailJS (primary)** — free plan, 200 emails/month, sends through the
   owner's own connected Gmail (no domain needed).
   - Create a free account at emailjs.com (no card).
   - Email Services -> Add New Service -> Gmail, connect the owner's Gmail.
     Note the Service ID.
   - Email Templates -> Create New Template:
     - To Email: `{{to_email}}`
     - Subject: `{{subject}}`
     - Content: `{{message}}`
     - From Name: `{{from_name}}` (optional)
     Save and note the Template ID. The server also passes `{{code}}` if
     the template wants the code on its own.
   - Account -> API Keys: note the Public Key and Private Key.
   - Account -> Security: turn ON "Allow EmailJS API for non-browser
     applications" and "Use Private Key" (the server sends the private
     key as `accessToken`).
   - In Render Environment set `EMAILJS_SERVICE_ID`,
     `EMAILJS_TEMPLATE_ID`, `EMAILJS_PUBLIC_KEY`, `EMAILJS_PRIVATE_KEY`,
     then Manual Deploy -> Deploy latest commit.
2. **Google Apps Script webhook** — sends from the owner's own Gmail.
   File: `docs/otp-email-apps-script.gs` (setup steps inside).
   Render Environment: `OTP_EMAIL_WEBHOOK_URL`, `OTP_EMAIL_WEBHOOK_SECRET`.
3. **Mailjet** — free tier, verify one sender email (no domain needed):
   create account at mailjet.com, verify the sender Gmail under
   Settings -> Sender addresses, then in Render Environment set
   `MAILJET_API_KEY`, `MAILJET_SECRET_KEY`, `MAILJET_SENDER_EMAIL`.

Fallbacks after those: Brevo (`BREVO_API_KEY`), Resend, Gmail SMTP
(blocked on Render free), custom SMTP. SMS OTP stays off until an SMS
gateway is set in Render Environment (paid) — phone accounts receive the
code on their saved Gmail instead.

Secrets go only in Render Environment, never in chat or code.
OTP is mandatory: 6 digits, 5 minutes, resend wait, attempt limit.
Do not claim OTP works until a real code arrives in the customer's Inbox
(not Spam) and signup completes with it. No free route without an own
domain guarantees Inbox placement.
