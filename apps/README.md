# Applications

`frontend`, `backend`, and `worker` are added in later approved stages.

The Stripe calls live in `@cleaning-platform/billing`. The backend will call that package after it has confirmed the business owner. Database credentials, the Prisma Client, and the Stripe secret stay out of the frontend.
