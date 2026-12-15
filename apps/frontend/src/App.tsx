import { AcceptInvitation } from "./features/invitation/AcceptInvitation";
import { BillingPortalReturn } from "./features/billing/BillingPortalReturn";
import { CheckoutReturnExperience } from "./features/billing/CheckoutReturnExperience";
import { PlansExperience } from "./features/plans/PlansExperience";
import { RegisterExperience } from "./features/register/RegisterExperience";
import { ForgotPasswordExperience } from "./features/reset-password/ForgotPasswordExperience";
import { ResetPasswordExperience } from "./features/reset-password/ResetPasswordExperience";
import { PreparePhotograph } from "./features/photographs/PreparePhotograph";
import { PublicSitePage } from "./features/public-report/PublicSitePage";
import { SignInExperience } from "./features/sign-in/SignInExperience";
import { VerifyEmailExperience } from "./features/verify-email/VerifyEmailExperience";

export function App() {
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  const reportToken = path.startsWith("/report/") ? decodeURIComponent(path.slice("/report/".length)) : null;
  const screen = reportToken !== null && reportToken !== "" ? (
      <PublicSitePage token={reportToken} />
    ) :
    path === "/billing/return" ? (
      <BillingPortalReturn />
    ) : path === "/checkout/success" ? (
      <CheckoutReturnExperience returned />
    ) : path === "/checkout/cancel" ? (
      <CheckoutReturnExperience returned={false} />
    ) : path === "/forgot-password" ? (
      <ForgotPasswordExperience />
    ) : path === "/reset-password" ? (
      <ResetPasswordExperience />
    ) : path === "/verify-email" ? (
      <VerifyEmailExperience />
    ) : path === "/prepare-photo" ? (
      <PreparePhotograph />
    ) : path === "/plans" ? (
      <PlansExperience />
    ) : path === "/invitation" ? (
      <AcceptInvitation />
    ) : path === "/register" ? (
      <RegisterExperience />
    ) : (
      <SignInExperience />
    );
  return <main>{screen}</main>;
}
