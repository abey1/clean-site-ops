import { ResetPasswordExperience } from "./features/reset-password/ResetPasswordExperience";
import { SignInExperience } from "./features/sign-in/SignInExperience";

export function App() {
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  return (
    <main>
      {path === "/reset-password" ? <ResetPasswordExperience /> : <SignInExperience />}
    </main>
  );
}
