# Account email

Invitation, email verification, and password reset messages use one provider. Staff alerts stay in the app. They are not emailed.

`EMAIL_PROVIDER` is `mailpit` or `azure`.

## Local development

Leave `EMAIL_PROVIDER=mailpit` in `.env`. Docker Compose starts Mailpit and points the API at it. The API does not call Azure Communication Services while Mailpit is selected, even if Azure values are still in `.env`.

- Inbox: http://127.0.0.1:8025
- SMTP on this computer: `127.0.0.1:1025`
- SMTP from the API container: host `mailpit`, port `1025`

Mailpit is bound to localhost only. It accepts any recipient, including `owner@example.com` and `cleaner@example.com`.

Links in those messages use `APP_PUBLIC_ORIGIN`. Locally that is `https://127.0.0.1:5173`. Open the app at that same address so the sign-in cookie matches the link.

Switch to Azure only when you intend to send a real message:

1. Set `EMAIL_PROVIDER=azure`.
2. Set `EMAIL_SENDER_ADDRESS`, plus either `COMMUNICATION_SERVICES_CONNECTION_STRING` or both `COMMUNICATION_SERVICES_ENDPOINT` and `COMMUNICATION_SERVICES_ACCESS_KEY`.
3. Recreate the API container so it reads the new value: `docker compose up -d --no-deps api`.

Set `EMAIL_PROVIDER=mailpit` again and recreate the API when you are finished.

If `EMAIL_PROVIDER` is omitted in development, no account mail is sent and Azure is not called.

## Production

`APP_ENV=production` requires Azure Communication Services. `EMAIL_PROVIDER=mailpit` is rejected, and an unknown value is rejected. A blank `EMAIL_PROVIDER` means Azure, and the Azure sender and credentials must be complete. The API and the worker both refuse to start with a Mailpit or incomplete production configuration.

The worker does not send account mail. It reads the same provider rules at startup. Account messages are sent by the API when the invitation, verification, or reset is issued. Outbox publishing and Service Bus are unchanged.
