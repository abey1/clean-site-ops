import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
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
import { BusinessDashboard } from "../dashboard/BusinessDashboard";
import { CleanerWork } from "../dashboard/CleanerWork";
import { AuditHistory } from "../audit/AuditHistory";
import { BusinessProfile } from "../business/BusinessProfile";
import { MembershipSwitch } from "./MembershipSwitch";
import { AssignedShifts } from "../sites/AssignedShifts";
import { NotificationCentre } from "../notifications/NotificationCentre";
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
  return (
    <Card className="@sm:px-8 @sm:py-8">
      <CardHeader className="gap-4">
        <span className="flex size-12 items-center justify-center rounded-full border border-success-soft-border bg-success-soft text-success">
          <CheckCircle2 aria-hidden="true" className="size-6" />
        </span>
        <CardTitle as="h1" className="@sm:text-[28px]">
          You are signed in
        </CardTitle>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        <dl className="flex flex-col divide-y divide-border rounded-xl border border-border bg-surface-subtle">
          <div className="flex flex-col gap-0.5 px-4 py-3 @xs:flex-row @xs:items-baseline @xs:justify-between @xs:gap-4">
            <dt className="shrink-0 text-sm text-muted-foreground">Business:</dt>
            <dd className="min-w-0 text-[15px] font-semibold break-words text-foreground @xs:text-right">
              {businessName}
            </dd>
          </div>
          <div className="flex flex-col gap-0.5 px-4 py-3 @xs:flex-row @xs:items-baseline @xs:justify-between @xs:gap-4">
            <dt className="shrink-0 text-sm text-muted-foreground">Role:</dt>
            <dd className="text-[15px] font-semibold text-foreground @xs:text-right">
              {role}
            </dd>
          </div>
        </dl>

        <MembershipSwitch
          sessionId={sessionId}
          membershipId={membershipId}
          disabled={loggingOut}
          onSwitched={onSwitched}
        />

        {access === "operations" ? (
          <div className="flex flex-col gap-3">
            <p
              role="status"
              className="flex items-center gap-2 text-sm font-medium text-success"
            >
              <ShieldCheck aria-hidden="true" className="size-4 shrink-0" />
              <span>You can use this business.</span>
            </p>
            {role === "Owner" || role === "Supervisor" ? (
              <BusinessDashboard
                sessionId={sessionId}
                membershipId={membershipId}
                audience={role === "Supervisor" ? "supervisor" : "owner"}
              />
            ) : null}
            {role === "Owner" ? <AuditHistory sessionId={sessionId} membershipId={membershipId} /> : null}
            <NotificationCentre sessionId={sessionId} membershipId={membershipId} />
            <NotificationPreferences sessionId={sessionId} membershipId={membershipId} />
            <SupplyCatalogue sessionId={sessionId} membershipId={membershipId} canEdit={role === "Owner" || role === "Receptionist"} revision={supplyKey} />
            <StartConversation sessionId={sessionId} membershipId={membershipId} />
            <StartGroupConversation sessionId={sessionId} membershipId={membershipId} />
            <SendMessage sessionId={sessionId} membershipId={membershipId} />
            <MessageHistory sessionId={sessionId} membershipId={membershipId} />
            {role === "Owner" ? (
              <>
                <SubscriptionSummary sessionId={sessionId} membershipId={membershipId} />
                <UpdateBillingButton sessionId={sessionId} membershipId={membershipId} />
                <ViewInvoicesButton sessionId={sessionId} membershipId={membershipId} />
              </>
            ) : null}
            {role === "Cleaner" ? (
              <>
                <CleanerWork sessionId={sessionId} membershipId={membershipId} />
                <AssignedShifts sessionId={sessionId} membershipId={membershipId} />
                <AttendanceHistory sessionId={sessionId} membershipId={membershipId} />
                <CleanerReports sessionId={sessionId} membershipId={membershipId} />
                <ReportFault sessionId={sessionId} membershipId={membershipId} />
                <RequestSupplies sessionId={sessionId} membershipId={membershipId} />
                <SubmitInspectionResponse sessionId={sessionId} membershipId={membershipId} />
              </>
            ) : null}
            {role === "Owner" || role === "Supervisor" ? (
              <>
                <RegisterEquipment
                  sessionId={sessionId}
                  membershipId={membershipId}
                  onRegistered={() => setSitesKey((value) => value + 1)}
                />
                <EquipmentList sessionId={sessionId} membershipId={membershipId} revision={sitesKey} />
                <EquipmentFaults sessionId={sessionId} membershipId={membershipId} />
                <SupplyRequests sessionId={sessionId} membershipId={membershipId} />
              </>
            ) : null}
            {role === "Owner" || role === "Supervisor" ? (
              <CreateInspectionTemplate sessionId={sessionId} membershipId={membershipId} />
            ) : null}
            {role === "Owner" || role === "Supervisor" ? (
              <IssueInspectionTemplate sessionId={sessionId} membershipId={membershipId} />
            ) : null}
            {role === "Supervisor" ? (
              <StartInspection sessionId={sessionId} membershipId={membershipId} />
            ) : null}
            {role === "Supervisor" ? (
              <RecordInspection sessionId={sessionId} membershipId={membershipId} />
            ) : null}
            {role === "Supervisor" ? (
              <InspectionPhotographs sessionId={sessionId} membershipId={membershipId} />
            ) : null}
            {role === "Supervisor" ? (
              <AssignCorrectiveCleaner sessionId={sessionId} membershipId={membershipId} />
            ) : null}
            {role === "Owner" || role === "Supervisor" ? (
              <ReviewInspectionResponse sessionId={sessionId} membershipId={membershipId} />
            ) : null}
            {role === "Owner" || role === "Supervisor" ? (
              <InspectionHistory sessionId={sessionId} membershipId={membershipId} />
            ) : null}
            {role === "Owner" || role === "Supervisor" ? (
              <CreateSite
                sessionId={sessionId}
                membershipId={membershipId}
                disabled={loggingOut}
                onCreated={() => setSitesKey((value) => value + 1)}
              />
            ) : null}
            {role === "Owner" || role === "Supervisor" ? (
              <SiteList
                sessionId={sessionId}
                membershipId={membershipId}
                role={role}
                refreshKey={sitesKey}
              />
            ) : null}
            {role === "Owner" || role === "Supervisor" ? (
              <AttendanceReview sessionId={sessionId} membershipId={membershipId} />
            ) : null}
            {role === "Owner" || role === "Supervisor" ? (
              <PublicReportList sessionId={sessionId} membershipId={membershipId} role={role} />
            ) : null}
            {role === "Owner" || role === "Supervisor" ? (
              <EmployeeList
                sessionId={sessionId}
                membershipId={membershipId}
                role={role}
                onRestored={() => setRestorationKey((value) => value + 1)}
                onRoleInvited={() => setRestorationKey((value) => value + 1)}
              />
            ) : null}
            {role === "Receptionist" ? (
              <ApprovedSupplyRequests sessionId={sessionId} membershipId={membershipId} />
            ) : null}
            {role === "Owner" || role === "Receptionist" ? (
              <RegisterSupply sessionId={sessionId} membershipId={membershipId} onRegistered={() => setSupplyKey((value) => value + 1)} />
            ) : null}
            {role === "Owner" || role === "Receptionist" ? (
              <InviteSupervisor
                sessionId={sessionId}
                membershipId={membershipId}
                disabled={loggingOut}
              />
            ) : null}
            {role === "Owner" ? (
              <InviteReceptionist
                sessionId={sessionId}
                membershipId={membershipId}
                disabled={loggingOut}
              />
            ) : null}
            {role === "Owner" || role === "Supervisor" || role === "Receptionist" ? (
              <InviteCleaner
                sessionId={sessionId}
                membershipId={membershipId}
                disabled={loggingOut}
                refreshKey={restorationKey}
              />
            ) : null}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <Alert variant="warning" role="status">
              <AlertCircle aria-hidden="true" />
              <AlertDescription>
                {businessInactive
                  ? "This business is inactive. Operations stay closed. Email verification and billing remain available."
                  : "Operations are unavailable until the subscription is active."}
              </AlertDescription>
            </Alert>
            <div className="grid grid-cols-1 gap-3 @sm:grid-cols-2">
              <Button
                variant="outline"
                className="w-full"
                disabled={sendingVerification || loggingOut}
                onClick={onResendVerification}
              >
                <MailCheck aria-hidden="true" />
                <span>{sendingVerification ? "Sending…" : "Email verification"}</span>
              </Button>
              <Button
                variant="outline"
                className="w-full"
                onClick={onToggleBilling}
              >
                <CreditCard aria-hidden="true" />
                <span>Billing</span>
              </Button>
            </div>
            {billingOpen ? (
              <ConfirmPlan sessionId={sessionId} membershipId={membershipId} />
            ) : null}
            {verificationNote ? (
              <p role="status" className="text-sm text-muted-foreground">
                {verificationNote}
              </p>
            ) : null}
            {destinationNote ? (
              <p role="status" className="text-sm text-muted-foreground">
                {destinationNote}
              </p>
            ) : null}
          </div>
        )}
        {role === "Owner" && !businessInactive ? (
          <BusinessProfile sessionId={sessionId} membershipId={membershipId} />
        ) : null}
        {role === "Owner" && !businessInactive ? (
          <DeactivateBusiness
            sessionId={sessionId}
            membershipId={membershipId}
            disabled={loggingOut}
            onDeactivated={onDeactivated}
          />
        ) : null}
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
      </CardContent>

      <CardFooter className="gap-4">
        <Separator />
        {logoutError ? (
          <Alert variant="destructive" role="alert">
            <AlertCircle aria-hidden="true" />
            <AlertDescription>{logoutError}</AlertDescription>
          </Alert>
        ) : null}
        <Button
          variant="outline"
          className="w-full @sm:w-auto @sm:self-start"
          disabled={loggingOut}
          onClick={onLogOut}
        >
          {loggingOut ? (
            <Loader2 aria-hidden="true" className="motion-safe:animate-spin" />
          ) : (
            <LogOut aria-hidden="true" />
          )}
          <span>{loggingOut ? "Logging out…" : "Log out"}</span>
        </Button>
        <p role="status" aria-live="polite" className="sr-only">
          {loggingOut ? "Logging out…" : ""}
        </p>
      </CardFooter>
    </Card>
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
      {saved ? (
        <Alert variant="success" role="status">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription>Your details have been saved.</AlertDescription>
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
  const wasChanged = useRef(false);

  useEffect(() => {
    if (changed && !wasChanged.current) {
      setCurrentPassword("");
      setNewPassword("");
    }
    wasChanged.current = changed;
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
      {changed ? (
        <Alert variant="success" role="status">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription>Your password has been changed.</AlertDescription>
        </Alert>
      ) : null}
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
