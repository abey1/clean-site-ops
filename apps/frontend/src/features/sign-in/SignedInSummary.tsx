import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  AlertCircle,
  CreditCard,
  KeyRound,
  Loader2,
  LogOut,
  MailCheck,
  ShieldCheck,
} from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";

import { DeactivateBusiness } from "../business/DeactivateBusiness";
import { RoleHome } from "../dashboard/RoleHome";
import { AuditHistory } from "../audit/AuditHistory";
import { BusinessProfile } from "../business/BusinessProfile";
import { MembershipSwitch } from "./MembershipSwitch";
import { requestAttendanceHistory, requestCheckIn } from "../attendance/attendance-api";
import { forgetPendingSiteQr, readPendingSiteQr } from "../attendance/pending-qr";
import { usePhoneLayout } from "../shell/use-phone-layout";
import type { CompletedAttendance } from "../attendance/attendance-api";
import { NotificationCentre } from "../notifications/NotificationCentre";
import { shell } from "../../shell";
import { NotificationPreferences } from "../notifications/NotificationPreferences";
import { AttendanceHistory } from "../sites/AttendanceHistory";
import { ReportFault } from "../equipment/ReportFault";
import { CleanerReports } from "../public-report/CleanerReports";
import { PublicReportList } from "../public-report/PublicReportList";
import { AttendanceReview } from "../sites/AttendanceReview";
import { EquipmentFaults } from "../equipment/EquipmentFaults";
import { EquipmentList } from "../equipment/EquipmentList";
import { RegisterEquipment } from "../equipment/RegisterEquipment";
import { RegisterSupply } from "../supplies/RegisterSupply";
import { RequestSupplies } from "../supplies/RequestSupplies";
import { SubmitInspectionResponse } from "../inspections/SubmitInspectionResponse";
import { SupplyRequests } from "../supplies/SupplyRequests";
import { ApprovedSupplyRequests } from "../supplies/ApprovedSupplyRequests";
import { SupplyCatalogue } from "../supplies/SupplyCatalogue";
import { CreateSite } from "../sites/CreateSite";
import { CreateInspectionTemplate } from "../inspections/CreateInspectionTemplate";
import { IssueInspectionTemplate } from "../inspections/IssueInspectionTemplate";
import { StartInspection } from "../inspections/StartInspection";
import { RecordInspection } from "../inspections/RecordInspection";
import { InspectionPhotographs } from "../inspections/InspectionPhotographs";
import { AssignCorrectiveCleaner } from "../inspections/AssignCorrectiveCleaner";
import { ReviewInspectionResponse } from "../inspections/ReviewInspectionResponse";
import { InspectionHistory } from "../inspections/InspectionHistory";
import { StartConversation } from "../messages/StartConversation";
import { StartGroupConversation } from "../messages/StartGroupConversation";
import { SendMessage } from "../messages/SendMessage";
import { MessageHistory } from "../messages/MessageHistory";
import { SiteList } from "../sites/SiteList";
import { EmployeeList } from "../staff/EmployeeList";
import { InviteCleaner } from "../staff/InviteCleaner";
import { InviteReceptionist } from "../staff/InviteReceptionist";
import { InviteSupervisor } from "../staff/InviteSupervisor";
import {
  ConfirmPlan,
  SubscriptionSummary,
  UpdateBillingButton,
  ViewInvoicesButton,
} from "../billing/ConfirmPlan";
import { PageNotificationHost, PageNotificationProvider, usePageNotification } from "../shell/page-notification";
import { RoleWorkspace, type WorkspaceSection } from "../shell/RoleWorkspace";
import { CleanerMobileHome, WorkspaceBody } from "./workspace-sections";
import type { SignedInSummaryProps } from "./types";

const PASSWORD_CHANGE_ERRORS: Record<
  Exclude<SignedInSummaryProps["passwordChangeError"], null>,
  string
> = {
  current: "The current password is not correct.",
  password: "Enter a new password.",
  session: "This session cannot change the password. Sign in again.",
  unavailable: "The password could not be changed. Try again.",
};

export function SignedInSummary({
  businessName,
  role,
  access,
  businessInactive,
  onDeactivated,
  destinationNote,
  sendingVerification,
  verificationNote,
  loggingOut,
  logoutError,
  changingPassword,
  passwordChangeError,
  passwordChanged,
  email,
  profileName,
  profilePhone,
  profileStatus,
  savingProfile,
  profileError,
  profileSaved,
  onProfileNameChange,
  onProfilePhoneChange,
  onSaveProfile,
  onResendVerification,
  billingOpen,
  onToggleBilling,
  sessionId,
  membershipId,
  onChangePassword,
  onLogOut,
  onSwitched,
}: SignedInSummaryProps) {
  const [restorationKey, setRestorationKey] = useState(0);
  const [sitesKey, setSitesKey] = useState(0);
  const [supplyKey, setSupplyKey] = useState(0);
  const [section, setSection] = useState<WorkspaceSection>("home");
  const [noticesOpen, setNoticesOpen] = useState(false);
  const [unreadNotices, setUnreadNotices] = useState(false);
  const [entryReady, setEntryReady] = useState(role !== "Cleaner");
  const [attendanceKey, setAttendanceKey] = useState(0);
  const [completedAttendance, setCompletedAttendance] = useState<CompletedAttendance | null>(null);
  const entryChosen = useRef(false);
  const phoneLayout = usePhoneLayout(role === "Cleaner");
  useEffect(() => {
    entryChosen.current = false;
    setCompletedAttendance(null);
    setSection("home");
    setEntryReady(role !== "Cleaner");
  }, [role, membershipId]);
  useEffect(() => {
    if (role !== "Cleaner" || entryChosen.current) return;
    let cancelled = false;
    void (async () => {
      const pending = readPendingSiteQr();
      if (pending !== null) {
        const checkedIn = await requestCheckIn(sessionId, membershipId, pending);
        if (cancelled) return;
        if (!("error" in checkedIn)) {
          forgetPendingSiteQr();
          entryChosen.current = true;
          setAttendanceKey((value) => value + 1);
          setSection("home");
          setEntryReady(true);
          return;
        }
        if (checkedIn.error === "choice") {
          entryChosen.current = true;
          setSection(phoneLayout ? "scan" : "sites");
          setEntryReady(true);
          return;
        }
        forgetPendingSiteQr();
      }
      const history = await requestAttendanceHistory(sessionId, membershipId);
      if (cancelled) return;
      const open = !("error" in history) && history.attendance.some((row) => row.attendanceStatus === "CHECKED_IN");
      entryChosen.current = true;
      setSection(open || !phoneLayout ? "home" : "scan");
      setEntryReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [role, membershipId, sessionId, phoneLayout]);
  useEffect(() => {
    if (role !== "Cleaner" || phoneLayout || section !== "scan") return;
    setSection("home");
  }, [role, phoneLayout, section]);
  useEffect(() => {
    let cancelled = false;
    void fetch(`${shell.apiBaseUrl}/notifications`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    })
      .then(async (response) => {
        const payload = (await response.json()) as { outcome?: unknown; centre?: unknown; notifications?: Array<{ read?: unknown }> };
        if (cancelled) return;
        if (payload.outcome !== "listed" || payload.centre !== true || !Array.isArray(payload.notifications)) {
          setUnreadNotices(false);
          return;
        }
        setUnreadNotices(payload.notifications.some((notification) => notification.read !== true));
      })
      .catch(() => {
        if (!cancelled) setUnreadNotices(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, noticesOpen]);
  const firstName = profileName.trim().split(/\s+/)[0] || role;
  const notices = <NotificationCentre sessionId={sessionId} membershipId={membershipId} />;
  const page = section === "account" ? (
    <section className="flex max-w-3xl flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">Account settings</h1>
      <p className="text-sm opacity-70">Your name, password, and alerts.</p>
      <PageNotificationHost />
      <MembershipSwitch sessionId={sessionId} membershipId={membershipId} disabled={loggingOut} onSwitched={onSwitched} />
      <NotificationPreferences sessionId={sessionId} membershipId={membershipId} />
      <ProfileForm
        name={profileName}
        phone={profilePhone}
        status={profileStatus}
        saving={savingProfile}
        error={profileError}
        saved={profileSaved}
        disabled={loggingOut}
        onNameChange={onProfileNameChange}
        onPhoneChange={onProfilePhoneChange}
        onSave={onSaveProfile}
      />
      <PasswordChangeForm
        changing={changingPassword}
        error={passwordChangeError}
        changed={passwordChanged}
        disabled={loggingOut}
        onSubmit={onChangePassword}
      />
    </section>
  ) : (
    <WorkspaceBody
      section={section}
      role={role}
      access={access}
      businessInactive={businessInactive}
      onDeactivated={onDeactivated}
      destinationNote={destinationNote}
      sendingVerification={sendingVerification}
      verificationNote={verificationNote}
      loggingOut={loggingOut}
      onResendVerification={onResendVerification}
      billingOpen={billingOpen}
      onToggleBilling={onToggleBilling}
      sessionId={sessionId}
      membershipId={membershipId}
      onSwitched={onSwitched}
      firstName={firstName}
      setSection={setSection}
      attendanceKey={attendanceKey}
      completedAttendance={completedAttendance}
      onCheckedIn={() => {
        setCompletedAttendance(null);
        setAttendanceKey((value) => value + 1);
        setSection("home");
      }}
      onCheckedOut={(attendance) => {
        setCompletedAttendance(attendance);
        setAttendanceKey((value) => value + 1);
        setSection("home");
      }}
      onLeaveCompleted={(next) => {
        setCompletedAttendance(null);
        setSection(next === "scan" && !phoneLayout ? "sites" : next);
      }}
      phoneLayout={phoneLayout}
      restorationKey={restorationKey}
      setRestorationKey={setRestorationKey}
      sitesKey={sitesKey}
      setSitesKey={setSitesKey}
      supplyKey={supplyKey}
      setSupplyKey={setSupplyKey}
      profileName={profileName}
      profilePhone={profilePhone}
      profileStatus={profileStatus}
      savingProfile={savingProfile}
      profileError={profileError}
      profileSaved={profileSaved}
      onProfileNameChange={onProfileNameChange}
      onProfilePhoneChange={onProfilePhoneChange}
      onSaveProfile={onSaveProfile}
      changingPassword={changingPassword}
      passwordChangeError={passwordChangeError}
      passwordChanged={passwordChanged}
      onChangePassword={onChangePassword}
    />
  );

  return (
    <PageNotificationProvider resetKey={`${membershipId}:${section}`}>
    <RoleWorkspace
      role={role}
      personName={profileName}
      email={email}
      section={section}
      onSection={setSection}
      onLogOut={onLogOut}
      loggingOut={loggingOut}
      logoutError={logoutError}
      notices={notices}
      noticesOpen={noticesOpen}
      unreadNotices={unreadNotices}
      onToggleNotices={() => setNoticesOpen((open) => !open)}
      cleanerHome={
        entryReady ? (
          <CleanerMobileHome
            firstName={firstName}
            sessionId={sessionId}
            membershipId={membershipId}
            attendanceKey={attendanceKey}
            completedAttendance={completedAttendance}
            onSection={setSection}
            onCheckedIn={() => {
              setCompletedAttendance(null);
              setAttendanceKey((value) => value + 1);
              setSection("home");
            }}
            onCheckedOut={(attendance) => {
              setCompletedAttendance(attendance);
              setAttendanceKey((value) => value + 1);
              setSection("home");
            }}
            onLeaveCompleted={(next) => {
              setCompletedAttendance(null);
              setSection(next);
            }}
            scanOpen={section === "scan"}
          />
        ) : (
          <p role="status" className="text-sm text-[#64748B]">Loading your shift…</p>
        )
      }
      scanPanel={null}
    >
      {role === "Cleaner" && !entryReady ? <p role="status" className="text-sm text-[#64748B]">Loading your shift…</p> : page}
    </RoleWorkspace>
    </PageNotificationProvider>
  );
}

const PROFILE_ERRORS: Record<
  Exclude<SignedInSummaryProps["profileError"], null>,
  string
> = {
  name: "Enter your name.",
  profile: "Name must be 160 characters or fewer, and phone must be 30 characters or fewer.",
  session: "This session cannot update your details. Sign in again.",
  unavailable: "Your details could not be saved. Try again.",
};

function ProfileForm({
  name,
  phone,
  status,
  saving,
  error,
  saved,
  disabled,
  onNameChange,
  onPhoneChange,
  onSave,
}: {
  name: string;
  phone: string;
  status: SignedInSummaryProps["profileStatus"];
  saving: boolean;
  error: SignedInSummaryProps["profileError"];
  saved: boolean;
  disabled: boolean;
  onNameChange: (name: string) => void;
  onPhoneChange: (phone: string) => void;
  onSave: () => void;
}) {
  const id = useId();
  const nameId = `${id}-name`;
  const phoneId = `${id}-phone`;
  const errorId = `${id}-profile-error`;
  const errorMessage = error ? PROFILE_ERRORS[error] : null;
  const busy = saving || status === "loading" || disabled;
  const { notify } = usePageNotification();
  const wasSaved = useRef(false);

  useEffect(() => {
    if (saved && !wasSaved.current) {
      notify({
        variant: "success",
        title: "Account settings saved",
        description: "Your details have been saved.",
      });
    }
    wasSaved.current = saved;
  }, [saved, notify]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    onSave();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4" aria-busy={saving}>
      <Separator />
      <div className="flex flex-col gap-2">
        <Label htmlFor={nameId}>Name</Label>
        <Input
          id={nameId}
          name="name"
          autoComplete="name"
          value={name}
          disabled={busy}
          aria-invalid={error === "name" || error === "profile" || undefined}
          aria-describedby={errorMessage ? errorId : undefined}
          onChange={(event) => onNameChange(event.target.value)}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={phoneId}>Phone</Label>
        <Input
          id={phoneId}
          name="tel"
          type="tel"
          autoComplete="tel"
          value={phone}
          disabled={busy}
          aria-invalid={error === "profile" || undefined}
          aria-describedby={errorMessage ? errorId : undefined}
          onChange={(event) => onPhoneChange(event.target.value)}
        />
      </div>
      {status === "loading" ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading your details…
        </p>
      ) : null}
      {status === "unavailable" && error === null ? (
        <Alert variant="destructive">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>Your details could not be loaded. Try again.</AlertDescription>
        </Alert>
      ) : null}
      {errorMessage ? (
        <Alert variant="destructive" id={errorId}>
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" variant="outline" className="w-full @sm:w-auto @sm:self-start" disabled={busy}>
        {saving ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
        <span>{saving ? "Saving…" : "Save details"}</span>
      </Button>
    </form>
  );
}

function PasswordChangeForm({
  changing,
  error,
  changed,
  disabled,
  onSubmit,
}: {
  changing: boolean;
  error: SignedInSummaryProps["passwordChangeError"];
  changed: boolean;
  disabled: boolean;
  onSubmit: (currentPassword: string, newPassword: string) => void;
}) {
  const id = useId();
  const currentId = `${id}-current-password`;
  const newId = `${id}-new-password`;
  const errorId = `${id}-password-error`;
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const errorMessage = error ? PASSWORD_CHANGE_ERRORS[error] : null;
  const { notify } = usePageNotification();
  const wasChanged = useRef(false);

  useEffect(() => {
    if (changed && !wasChanged.current) {
      notify({
        variant: "success",
        title: "Account settings saved",
        description: "Your password has been changed.",
      });
    }
    wasChanged.current = changed;
  }, [changed, notify]);

  useEffect(() => {
    if (changed) {
      setCurrentPassword("");
      setNewPassword("");
    }
  }, [changed]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (changing || disabled) return;
    if (currentPassword === "" || newPassword === "") {
      event.currentTarget.reportValidity();
      return;
    }
    onSubmit(currentPassword, newPassword);
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4" aria-busy={changing}>
      <Separator />
      <div className="flex flex-col gap-2">
        <Label htmlFor={currentId}>Current password</Label>
        <Input
          id={currentId}
          type="password"
          name="current-password"
          autoComplete="current-password"
          required
          value={currentPassword}
          disabled={changing || disabled}
          aria-invalid={error === "current" || undefined}
          aria-describedby={errorMessage ? errorId : undefined}
          onChange={(event) => setCurrentPassword(event.target.value)}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={newId}>New password</Label>
        <Input
          id={newId}
          type="password"
          name="new-password"
          autoComplete="new-password"
          required
          value={newPassword}
          disabled={changing || disabled}
          aria-invalid={error === "password" || undefined}
          aria-describedby={errorMessage ? errorId : undefined}
          onChange={(event) => setNewPassword(event.target.value)}
        />
      </div>
      {errorMessage ? (
        <Alert variant="destructive" id={errorId}>
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" variant="outline" className="w-full @sm:w-auto @sm:self-start" disabled={changing || disabled}>
        {changing ? (
          <Loader2 aria-hidden="true" className="motion-safe:animate-spin" />
        ) : (
          <KeyRound aria-hidden="true" />
        )}
        <span>{changing ? "Changing…" : "Change password"}</span>
      </Button>
    </form>
  );
}
