import { useEffect, useState } from "react";
import { shell } from "../../shell";
import { SignInFlow } from "./SignInFlow";
import { forgetMembership, rememberMembership, requestSwitch, restoreSession } from "./session-refresh";
import type { MembershipChoice, SignInFormProps } from "./types";

type View =
  | { name: "restoring" }
  | { name: "sign-in"; error: SignInFormProps["error"] }
  | { name: "no-membership" }
  | { name: "choose"; memberships: MembershipChoice[]; sessionId: string | null }
  | {
      name: "signed-in";
      sessionId: string;
      membershipId: string;
      businessName: string;
      role: MembershipChoice["role"];
      access: "operations" | "owner-limited";
      businessInactive: boolean;
      destinationNote: string | null;
      sendingVerification: boolean;
      verificationNote: string | null;
      loggingOut: boolean;
      logoutError: string | null;
      changingPassword: boolean;
      passwordChangeError: "current" | "password" | "session" | "unavailable" | null;
      passwordChanged: boolean;
      profileName: string;
      profilePhone: string;
      profileStatus: "loading" | "ready" | "unavailable";
      savingProfile: boolean;
      profileError: "name" | "profile" | "session" | "unavailable" | null;
      profileSaved: boolean;
      billingOpen: boolean;
    };

type SignInResponse =
  | { error: "credentials" | "account" | "selection" | "unavailable" }
  | { outcome: "no-membership" }
  | { outcome: "choose"; memberships: MembershipChoice[] }
  | {
      outcome: "signed-in";
      sessionId: string;
      membershipId: string;
      businessName: string;
      role: MembershipChoice["role"];
      access: "operations" | "owner-limited";
      businessInactive?: boolean;
    };

export function SignInExperience() {
  const [email, setEmail] = useState(() => readSignedInEmail());
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [view, setView] = useState<View>({ name: "restoring" });

  useEffect(() => {
    let cancelled = false;
    void restoreSession().then((restored) => {
      if (cancelled) return;
      if (restored.outcome === "signed-in") {
        showSignedIn(restored.membership);
        return;
      }
      if (restored.outcome === "choose") {
        setView({ name: "choose", memberships: restored.memberships, sessionId: restored.sessionId });
        return;
      }
      if (restored.outcome === "no-membership") {
        setView({ name: "no-membership" });
        return;
      }
      setView({ name: "sign-in", error: null });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  function reset() {
    setPassword("");
    setSubmitting(false);
    forgetSignedInEmail();
    setEmail("");
    setView({ name: "sign-in", error: null });
  }

  async function loadProfile(sessionId: string) {
    const result = await requestProfile(sessionId);
    setView((current) => {
      if (current.name !== "signed-in" || current.sessionId !== sessionId) {
        return current;
      }
      if ("error" in result) {
        return { ...current, profileStatus: "unavailable" };
      }
      return {
        ...current,
        profileStatus: "ready",
        profileName: result.name,
        profilePhone: result.phone ?? "",
      };
    });
  }

  async function saveProfile(sessionId: string, draftName: string, draftPhone: string) {
    const name = draftName.trim();
    const phone = draftPhone.trim();
    if (name === "") {
      setView((current) =>
        current.name === "signed-in" && current.sessionId === sessionId
          ? { ...current, savingProfile: false, profileError: "name", profileSaved: false }
          : current,
      );
      return;
    }
    if (name.length > 160 || phone.length > 30) {
      setView((current) =>
        current.name === "signed-in" && current.sessionId === sessionId
          ? { ...current, savingProfile: false, profileError: "profile", profileSaved: false }
          : current,
      );
      return;
    }
    setView((current) =>
      current.name === "signed-in" && current.sessionId === sessionId
        ? { ...current, savingProfile: true, profileError: null, profileSaved: false }
        : current,
    );
    const result = await requestProfileSave(sessionId, name, phone);
    setView((current) => {
      if (current.name !== "signed-in" || current.sessionId !== sessionId) {
        return current;
      }
      if ("error" in result) {
        return {
          ...current,
          savingProfile: false,
          profileError: result.error === "profile" ? "profile" : result.error,
          profileSaved: false,
        };
      }
      return {
        ...current,
        savingProfile: false,
        profileError: null,
        profileSaved: true,
        profileStatus: "ready",
        profileName: result.name,
        profilePhone: result.phone ?? "",
      };
    });
  }

  function showSignedIn(result: {
    sessionId: string;
    membershipId: string;
    businessName: string;
    role: MembershipChoice["role"];
    access: "operations" | "owner-limited";
    businessInactive: boolean;
  }) {
    rememberMembership(result.membershipId);
    rememberSignedInEmail(email);
    setPassword("");
    setSubmitting(false);
    setView({
      name: "signed-in",
      sessionId: result.sessionId,
      membershipId: result.membershipId,
      businessName: result.businessName,
      role: result.role,
      access: result.access,
      businessInactive: result.businessInactive,
      destinationNote: null,
      sendingVerification: false,
      verificationNote: null,
      loggingOut: false,
      logoutError: null,
      changingPassword: false,
      passwordChangeError: null,
      passwordChanged: false,
      profileName: "",
      profilePhone: "",
      profileStatus: "loading",
      savingProfile: false,
      profileError: null,
      profileSaved: false,
      billingOpen: false,
    });
    void loadProfile(result.sessionId);
  }

  async function resumeMembership(sessionId: string, membershipId: string) {
    setSubmitting(true);
    try {
      const switched = await requestSwitch(sessionId, membershipId);
      if ("error" in switched) {
        setView({ name: "sign-in", error: null });
        return;
      }
      showSignedIn({ sessionId, ...switched });
    } finally {
      setSubmitting(false);
    }
  }

  async function resendVerification(sessionId: string) {
    setView((current) =>
      current.name === "signed-in" && current.sessionId === sessionId
        ? { ...current, sendingVerification: true, verificationNote: null }
        : current,
    );
    const result = await requestVerificationResend(sessionId);
    setView((current) => {
      if (current.name !== "signed-in" || current.sessionId !== sessionId) {
        return current;
      }
      return {
        ...current,
        sendingVerification: false,
        verificationNote: verificationMessage(result),
      };
    });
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
    forgetMembership();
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
        setView({ name: "choose", memberships: result.memberships, sessionId: null });
        return;
      }
      if (typeof result.membershipId !== "string" || result.membershipId === "") {
        setView({ name: "sign-in", error: "credentials" });
        return;
      }
      showSignedIn({
        sessionId: result.sessionId,
        membershipId: result.membershipId,
        businessName: result.businessName,
        role: result.role,
        access: result.access,
        businessInactive: result.businessInactive === true,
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
            if (view.sessionId !== null) {
              void resumeMembership(view.sessionId, membershipId);
              return;
            }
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
          email,
          role: signedIn.role,
          access: signedIn.access,
          businessInactive: signedIn.businessInactive,
          onDeactivated: () => {
            setView((current) =>
              current.name === "signed-in" && current.sessionId === signedIn.sessionId
                ? { ...current, access: "owner-limited", businessInactive: true }
                : current,
            );
          },
          sessionId: signedIn.sessionId,
          membershipId: signedIn.membershipId,
          destinationNote: signedIn.destinationNote,
          sendingVerification: signedIn.sendingVerification,
          verificationNote: signedIn.verificationNote,
          loggingOut: signedIn.loggingOut,
          logoutError: signedIn.logoutError,
          changingPassword: signedIn.changingPassword,
          passwordChangeError: signedIn.passwordChangeError,
          passwordChanged: signedIn.passwordChanged,
          profileName: signedIn.profileName,
          profilePhone: signedIn.profilePhone,
          profileStatus: signedIn.profileStatus,
          savingProfile: signedIn.savingProfile,
          profileError: signedIn.profileError,
          profileSaved: signedIn.profileSaved,
          onProfileNameChange: (profileName) => {
            setView((current) =>
              current.name === "signed-in" && current.sessionId === signedIn.sessionId
                ? { ...current, profileName, profileSaved: false }
                : current,
            );
          },
          onProfilePhoneChange: (profilePhone) => {
            setView((current) =>
              current.name === "signed-in" && current.sessionId === signedIn.sessionId
                ? { ...current, profilePhone, profileSaved: false }
                : current,
            );
          },
          onSaveProfile: () => {
            void saveProfile(signedIn.sessionId, signedIn.profileName, signedIn.profilePhone);
          },
          onResendVerification: () => {
            void resendVerification(signedIn.sessionId);
          },
          billingOpen: signedIn.billingOpen,
          onToggleBilling: () => {
            setView((current) =>
              current.name === "signed-in" && current.sessionId === signedIn.sessionId
                ? { ...current, billingOpen: !current.billingOpen, destinationNote: null }
                : current,
            );
          },
          onChangePassword: (currentPassword, newPassword) => {
            void changePassword(signedIn.sessionId, currentPassword, newPassword);
          },
          onLogOut: () => {
            void leave(signedIn.sessionId);
          },
          onSwitched: (next) => {
            rememberMembership(next.membershipId);
            setView((current) =>
              current.name === "signed-in" && current.sessionId === signedIn.sessionId
                ? {
                    ...current,
                    membershipId: next.membershipId,
                    businessName: next.businessName,
                    role: next.role,
                    access: next.access,
                    businessInactive: next.businessInactive,
                  }
                : current,
            );
          },
        }}
      />
    );
  }
  if (view.name === "restoring") {
    return <SignInFlow view="restoring" />;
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
      credentials: "include",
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
      credentials: "include",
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

async function requestProfile(
  sessionId: string,
): Promise<{ name: string; phone: string | null } | { error: "session" | "unavailable" }> {
  let response: Response;
  try {
    const query = new URLSearchParams({ sessionId });
    response = await fetch(`${shell.apiBaseUrl}/profile?${query.toString()}`);
  } catch {
    return { error: "unavailable" };
  }
  let body: { name?: unknown; phone?: unknown; error?: unknown };
  try {
    body = (await response.json()) as { name?: unknown; phone?: unknown; error?: unknown };
  } catch {
    return { error: "unavailable" };
  }
  if (typeof body.name === "string" && (body.phone === null || typeof body.phone === "string")) {
    return { name: body.name, phone: body.phone };
  }
  if (body.error === "session") {
    return { error: "session" };
  }
  return { error: "unavailable" };
}

async function requestProfileSave(
  sessionId: string,
  name: string,
  phone: string,
): Promise<
  | { name: string; phone: string | null }
  | { error: "profile" | "session" | "unavailable" }
> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/profile`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, name, phone }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let body: { outcome?: unknown; name?: unknown; phone?: unknown; error?: unknown };
  try {
    body = (await response.json()) as {
      outcome?: unknown;
      name?: unknown;
      phone?: unknown;
      error?: unknown;
    };
  } catch {
    return { error: "unavailable" };
  }
  if (
    body.outcome === "saved" &&
    typeof body.name === "string" &&
    (body.phone === null || typeof body.phone === "string")
  ) {
    return { name: body.name, phone: body.phone };
  }
  if (body.error === "profile" || body.error === "session") {
    return { error: body.error };
  }
  return { error: "unavailable" };
}

type VerificationResendResult =
  | { outcome: "sent" | "verified" }
  | { error: "session" | "rate" | "unavailable" };

async function requestVerificationResend(sessionId: string): Promise<VerificationResendResult> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/verify-email/resend`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let body: { outcome?: unknown; error?: unknown };
  try {
    body = (await response.json()) as { outcome?: unknown; error?: unknown };
  } catch {
    return { error: "unavailable" };
  }
  if (body.outcome === "sent" || body.outcome === "verified") {
    return { outcome: body.outcome };
  }
  if (body.error === "session" || body.error === "rate") {
    return { error: body.error };
  }
  return { error: "unavailable" };
}

const SIGNED_IN_EMAIL_KEY = "cleanprof.signed-in-email";

function readSignedInEmail(): string {
  try {
    return sessionStorage.getItem(SIGNED_IN_EMAIL_KEY) ?? "";
  } catch {
    return "";
  }
}

function rememberSignedInEmail(value: string) {
  try {
    const email = value.trim();
    if (email === "") sessionStorage.removeItem(SIGNED_IN_EMAIL_KEY);
    else sessionStorage.setItem(SIGNED_IN_EMAIL_KEY, email);
  } catch {
    // The profile menu can still show the name and role when storage is unavailable.
  }
}

function forgetSignedInEmail() {
  try {
    sessionStorage.removeItem(SIGNED_IN_EMAIL_KEY);
  } catch {
    // Sign-out still continues when storage is unavailable.
  }
}

function verificationMessage(result: VerificationResendResult): string {
  if ("outcome" in result) {
    return result.outcome === "verified"
      ? "This email is already verified."
      : "A new verification message has been sent.";
  }
  if (result.error === "rate") {
    return "Too many attempts. Try again later.";
  }
  if (result.error === "session") {
    return "This session cannot send a verification message. Sign in again.";
  }
  return "The verification message could not be sent. Try again.";
}
