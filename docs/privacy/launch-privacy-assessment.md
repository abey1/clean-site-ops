# Launch privacy assessment

This assessment was written on 14 December 2026 for the production launch. It does not decide whether the Privacy Act 1988 (Cth) applies. That conclusion needs a legal review. A small-business exception is not treated as established.

The review uses Office of the Australian Information Commissioner guidance on the Australian Privacy Principles, including APP 11. APP 11, security of personal information and destruction or de-identification when it is no longer required, is a design obligation for this product even if a lawyer later finds that the Act does not compel it.

## Personal information the product stores

- Account holders: name, email address, password hash, and session and account-token records.
- Business owners: legal name, business email, optional phone and address, time zone, and one optional logo.
- Employees: name, email, role, and the optional phone and emergency-contact details a membership stores.
- Public reporters: the report text, an optional name, email, and phone, and up to three photographs.
- Operational records that can identify a person: attendance times, supply requests, inspection responses, messages, and notification preferences.
- Payment card data stays with Stripe. The application stores the Stripe customer and subscription identifiers, not the card.
- Photographs are stored in Azure Blob Storage. Account email is sent through the configured email provider. Those providers may be outside Australia. Whether that is an overseas disclosure under the Privacy Principles is part of the outstanding legal review.

Employee records and public-report contacts are separate categories. This assessment does not treat one rule as covering both.

## APP 11 in the current design

Access to a business is limited to that business. Database roles cannot update or delete an audit row. Photographs use short-lived upload and download authorisations. The application does not add its own backup job. Production backups are the managed Azure database backups, and a restore rehearsal was recorded against a separate non-production copy.

Destruction and de-identification when information is no longer required are not automated. The only periods already fixed are technical: published outbox events initially 30 days, and processed identifiers at least 90 days. No other retention period is set here. Deactivating a role does not delete the person, and it does not delete another business's history.

## Still open

A lawyer still needs to decide whether the Privacy Act applies, including any small-business exception and any employee-records exception. The retention periods, the privacy contact, the published policy, and the collection notices wait on that review and on the postponed retention policy. Accepting a notice on a form would not, by itself, meet the Privacy Principles.
