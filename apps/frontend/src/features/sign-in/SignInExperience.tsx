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
      businessName: string;
      role: MembershipChoice["role"];
      access: "operations" | "owner-limited";
      destinationNote: string | null;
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
        businessName: result.businessName,
        role: result.role,
        access: result.access,
        destinationNote: null,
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
    return (
      <SignInFlow
        view="signed-in"
        signedIn={{
          businessName: view.businessName,
          role: view.role,
          access: view.access,
          destinationNote: view.destinationNote,
          onOpenDestination: (destination) => {
            setView({
              ...view,
              destinationNote:
                destination === "verification"
                  ? "Email verification opens in a later step."
                  : "Billing opens in a later step.",
            });
          },
          onBackToSignIn: reset,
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
