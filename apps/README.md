# Applications

`frontend`, `backend`, and `worker` are the TEC-003 shells. In Docker Compose the API connects as `app_api` and the worker as `app_worker`. The PWA receives no database credential.

The Stripe calls live in `@cleaning-platform/billing`. The backend will call that package after it has confirmed the business owner. Database credentials, the Prisma Client, and the Stripe secret stay out of the frontend.
