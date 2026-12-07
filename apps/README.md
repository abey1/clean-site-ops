# Applications

`frontend`, `backend`, and `worker` are the TEC-003 shells. Each one reports health only. Database logins are not used until TEC-002.

The Stripe calls live in `@cleaning-platform/billing`. The backend will call that package after it has confirmed the business owner. Database credentials, the Prisma Client, and the Stripe secret stay out of the frontend.
