import { useState } from "react";
import { shell } from "../../shell";
import { SignInFlow } from "./SignInFlow";
import type { MembershipChoice, SignInFormProps } from "./types";

type View =
  | { name: "sign-in"; error: SignInFormProps["error"] }
  | { name: "no-membership" }
  | { name: "choose"; memberships: MembershipChoice[] }
  | {
      name: "signed-in";
      sessionId: string;
      businessName: string;
      role: MembershipChoice["role"];
      access: "operations" | "owner-limited";
      destinationNote: string | null;
      loggingOut: boolean;
      logoutError: string | null;
      changingPassword: boolean;
      passwordChangeError: "current" | "password" | "session" | "unavailable" | null;
      passwordChanged: boolean;
    };

type SignInResponse =
  | { error: "credentials" | "account" | "selection" | "unavailable" }
  | { outcome: "no-membership" }
  | { outcome: "choose"; memberships: MembershipChoice[] }
  | {
      outcome: "signed-in";
      sessionId: string;
      businessName: string;
      role: MembershipChoice["role"];
      access: "operations" | "owner-limited";
    };

export function SignInExperience() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [view, setView] = useState<View>({ name: "sign-in", error: null });

  function reset() {
    setPassword("");
    setSubmitting(false);
    setView({ name: "sign-in", error: null });
  }

  async function changePassword(sessionId: string, currentPassword: string, newPassword: string) {
    setView((current) =>
      current.name === "signed-in"
        ? {
            ...current,
            changingPassword: true,
            passwordChangeError: null,
            passwordChanged: false,
          }
        : current,
    );
    const result = await requestPasswordChange(sessionId, currentPassword, newPassword);
    setView((current) => {
      if (current.name !== "signed-in" || current.sessionId !== sessionId) {
        return current;
      }
      if ("error" in result) {
        return {
          ...current,
          changingPassword: false,
          passwordChangeError: result.error,
          passwordChanged: false,
        };
      }
      return {
        ...current,
        changingPassword: false,
        passwordChangeError: null,
        passwordChanged: true,
      };
    });
  }

  async function leave(sessionId: string) {
    setView((current) =>
      current.name === "signed-in"
        ? { ...current, loggingOut: true, logoutError: null }
        : current,
    );
    const result = await requestLogOut(sessionId);
    if ("error" in result) {
      setView((current) =>
        current.name === "signed-in" && current.sessionId === sessionId
          ? {
              ...current,
              loggingOut: false,
              logoutError: "Log out could not be completed. Try again.",
            }
          : current,
      );
      return;
    }
    reset();
  }

  async function submit(membershipId?: string) {
    setSubmitting(true);
    try {
      const result = await requestSignIn(email, password, membershipId);
      if ("error" in result) {
        setPassword("");
        setView({
          name: "sign-in",
          error: result.error === "account" ? "account" : "credentials",
        });
        return;
      }
      if (result.outcome === "no-membership") {
        setPassword("");
        setView({ name: "no-membership" });
        return;
      }
      if (result.outcome === "choose") {
        setView({ name: "choose", memberships: result.memberships });
        return;
      }
      setPassword("");
      setView({
        name: "signed-in",
        sessionId: result.sessionId,
        businessName: result.businessName,
        role: result.role,
        access: result.access,
        destinationNote: null,
        loggingOut: false,
        logoutError: null,
        changingPassword: false,
        passwordChangeError: null,
        passwordChanged: false,
      });
    } finally {
      setSubmitting(false);
    }
  }

  if (view.name === "no-membership") {
    return <SignInFlow view="no-membership" noMembership={{ onBackToSignIn: reset }} />;
  }
  if (view.name === "choose") {
    return (
      <SignInFlow
        view="role-selection"
        roleSelection={{
          memberships: view.memberships,
          onContinue: (membershipId) => {
            void submit(membershipId);
          },
          onBackToSignIn: reset,
        }}
      />
    );
  }
  if (view.name === "signed-in") {
    const signedIn = view;
    return (
      <SignInFlow
        view="signed-in"
        signedIn={{
          businessName: signedIn.businessName,
          role: signedIn.role,
          access: signedIn.access,
          destinationNote: signedIn.destinationNote,
          loggingOut: signedIn.loggingOut,
          logoutError: signedIn.logoutError,
          changingPassword: signedIn.changingPassword,
          passwordChangeError: signedIn.passwordChangeError,
          passwordChanged: signedIn.passwordChanged,
          onOpenDestination: (destination) => {
            setView({
              ...signedIn,
              destinationNote:
                destination === "verification"
                  ? "Email verification opens in a later step."
                  : "Billing opens in a later step.",
            });
          },
          onChangePassword: (currentPassword, newPassword) => {
            void changePassword(signedIn.sessionId, currentPassword, newPassword);
          },
          onLogOut: () => {
            void leave(signedIn.sessionId);
          },
        }}
      />
    );
  }
  return (
    <SignInFlow
      view="sign-in"
      signIn={{
        email,
        password,
        submitting,
        error: view.error,
        onEmailChange: setEmail,
        onPasswordChange: setPassword,
        onSubmit: () => {
          void submit();
        },
      }}
    />
  );
}

async function requestSignIn(
  email: string,
  password: string,
  membershipId?: string,
): Promise<SignInResponse> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/sign-in`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        membershipId === undefined ? { email, password } : { email, password, membershipId },
      ),
    });
  } catch {
    return { error: "unavailable" };
  }
  const body = (await response.json()) as SignInResponse;
  if (!response.ok && !("error" in body)) {
    return { error: "unavailable" };
  }
  return body;
}

async function requestLogOut(
  sessionId: string,
): Promise<{ outcome: "logged-out" } | { error: "unavailable" }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/log-out`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  if (!response.ok) {
    return { error: "unavailable" };
  }
  return { outcome: "logged-out" };
}

async function requestPasswordChange(
  sessionId: string,
  currentPassword: string,
  newPassword: string,
): Promise<
  | { outcome: "changed" }
  | { error: "current" | "password" | "session" | "unavailable" }
> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/password-change`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, currentPassword, newPassword }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let body: { outcome?: string; error?: string };
  try {
    body = (await response.json()) as { outcome?: string; error?: string };
  } catch {
    return { error: "unavailable" };
  }
  if (body.outcome === "changed") {
    return { outcome: "changed" };
  }
  if (body.error === "current" || body.error === "password" || body.error === "session") {
    return { error: body.error };
  }
  return { error: "unavailable" };
}
