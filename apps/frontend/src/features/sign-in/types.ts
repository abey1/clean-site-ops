export type SignInFormProps = {
  email: string;
  password: string;
  submitting: boolean;
  error: "credentials" | "account" | null;
  onEmailChange: (email: string) => void;
  onPasswordChange: (password: string) => void;
  onSubmit: () => void;
};

export type NoMembershipNoticeProps = {
  onBackToSignIn: () => void;
};

export type MembershipChoice = {
  id: string;
  businessName: string;
  role: "Owner" | "Supervisor" | "Receptionist" | "Cleaner";
  selectable: boolean;
  notice: "subscription-inactive" | "owner-limited" | "business-inactive" | null;
};

export type RoleSelectionProps = {
  memberships: MembershipChoice[];
  onContinue: (membershipId: string) => void;
  onBackToSignIn: () => void;
};

export type SignedInSummaryProps = {
  businessName: string;
  role: MembershipChoice["role"];
  access: "operations" | "owner-limited";
  businessInactive: boolean;
  onDeactivated: () => void;
  destinationNote: string | null;
  sendingVerification: boolean;
  verificationNote: string | null;
  loggingOut: boolean;
  logoutError: string | null;
  changingPassword: boolean;
  passwordChangeError: "current" | "password" | "session" | "unavailable" | null;
  passwordChanged: boolean;
  email: string;
  profileName: string;
  profilePhone: string;
  profileStatus: "loading" | "ready" | "unavailable";
  savingProfile: boolean;
  profileError: "name" | "profile" | "session" | "unavailable" | null;
  profileSaved: boolean;
  onProfileNameChange: (name: string) => void;
  onProfilePhoneChange: (phone: string) => void;
  onSaveProfile: () => void;
  onResendVerification: () => void;
  sessionId: string;
  membershipId: string;
  billingOpen: boolean;
  onToggleBilling: () => void;
  onChangePassword: (currentPassword: string, newPassword: string) => void;
  onLogOut: () => void;
  onSwitched: (next: {
    membershipId: string;
    businessName: string;
    role: MembershipChoice["role"];
    access: "operations" | "owner-limited";
    businessInactive: boolean;
  }) => void;
};

export type SignInView =
  | "restoring"
  | "sign-in"
  | "no-membership"
  | "role-selection"
  | "signed-in";

export type SignInFlowProps =
  | { view: "restoring" }
  | { view: "sign-in"; signIn: SignInFormProps }
  | { view: "no-membership"; noMembership: NoMembershipNoticeProps }
  | { view: "role-selection"; roleSelection: RoleSelectionProps }
  | { view: "signed-in"; signedIn: SignedInSummaryProps };
