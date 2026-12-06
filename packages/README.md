# Packages

`@cleaning-platform/database` contains the Prisma schema and generated client.

`@cleaning-platform/billing` is the server-only Stripe client. It creates the business customer, hosted Checkout session, and Customer Portal session, and it turns verified webhooks into subscription updates. It does not talk to PostgreSQL. The API calls it after the owner is authenticated, and it applies the result inside `withBusinessContext`.
