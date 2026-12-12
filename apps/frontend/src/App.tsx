import { PlansExperience } from "./features/plans/PlansExperience";
import { RegisterExperience } from "./features/register/RegisterExperience";
import { ResetPasswordExperience } from "./features/reset-password/ResetPasswordExperience";
import { SignInExperience } from "./features/sign-in/SignInExperience";

export function App() {
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  const screen =
    path === "/reset-password" ? (
      <ResetPasswordExperience />
    ) : path === "/plans" ? (
      <PlansExperience />
    ) : path === "/register" ? (
      <RegisterExperience />
    ) : (
      <SignInExperience />
    );
  return <main>{screen}</main>;
}
