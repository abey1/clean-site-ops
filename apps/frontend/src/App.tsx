import { AcceptInvitation } from "./features/invitation/AcceptInvitation";
import { BillingPortalReturn } from "./features/billing/BillingPortalReturn";
import { CheckoutReturnExperience } from "./features/billing/CheckoutReturnExperience";
import { PlansExperience } from "./features/plans/PlansExperience";
import { RegisterExperience } from "./features/register/RegisterExperience";
import { ResetPasswordExperience } from "./features/reset-password/ResetPasswordExperience";
import { SignInExperience } from "./features/sign-in/SignInExperience";
import { VerifyEmailExperience } from "./features/verify-email/VerifyEmailExperience";

export function App() {
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  const screen =
    path === "/billing/return" ? (
      <BillingPortalReturn />
    ) : path === "/checkout/success" ? (
      <CheckoutReturnExperience returned />
    ) : path === "/checkout/cancel" ? (
      <CheckoutReturnExperience returned={false} />
    ) : path === "/reset-password" ? (
      <ResetPasswordExperience />
    ) : path === "/verify-email" ? (
      <VerifyEmailExperience />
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
