# Applications

`frontend`, `backend`, and `worker` are the TEC-003 shells. In Docker Compose the API keeps separate pools for `app_api` and `app_public_report`. The worker keeps a pool for `app_worker` only. The PWA receives no database credential. The API and worker refuse to start when a required setting is missing or unsafe for `APP_ENV`.

The Stripe calls live in `@cleaning-platform/billing`. The backend will call that package after it has confirmed the business owner. Database credentials, the Prisma Client, and the Stripe secret stay out of the frontend.
