import type { ReactNode } from "react";
import { AlertCircle, CreditCard, MailCheck } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DeactivateBusiness } from "../business/DeactivateBusiness";
import { BusinessProfile } from "../business/BusinessProfile";
import { RoleHome } from "../dashboard/RoleHome";
import { SupervisorHome } from "../dashboard/SupervisorHome";
import { AuditHistory } from "../audit/AuditHistory";
import { EquipmentFaults } from "../equipment/EquipmentFaults";
import { EquipmentList } from "../equipment/EquipmentList";
import { RegisterEquipment } from "../equipment/RegisterEquipment";
import { ReportFault } from "../equipment/ReportFault";
import { InspectionHistory } from "../inspections/InspectionHistory";
import { AssignCorrectiveCleaner } from "../inspections/AssignCorrectiveCleaner";
import { CreateInspectionTemplate } from "../inspections/CreateInspectionTemplate";
import { InspectionPhotographs } from "../inspections/InspectionPhotographs";
import { IssueInspectionTemplate } from "../inspections/IssueInspectionTemplate";
import { RecordInspection } from "../inspections/RecordInspection";
import { ReviewInspectionResponse } from "../inspections/ReviewInspectionResponse";
import { StartInspection } from "../inspections/StartInspection";
import { SubmitInspectionResponse } from "../inspections/SubmitInspectionResponse";
import { MessageHistory } from "../messages/MessageHistory";
import { SendMessage } from "../messages/SendMessage";
import { StartConversation } from "../messages/StartConversation";
import { StartGroupConversation } from "../messages/StartGroupConversation";
import { CleanerReports } from "../public-report/CleanerReports";
import { PublicReportList } from "../public-report/PublicReportList";
import { ConfirmPlan, SubscriptionSummary, UpdateBillingButton, ViewInvoicesButton } from "../billing/ConfirmPlan";
import { CleanerHome } from "../attendance/CleanerHome";
import { CleanerScanScreen } from "../attendance/CleanerScanScreen";
import { ShiftCompleted } from "../attendance/ShiftCompleted";
import type { CompletedAttendance } from "../attendance/attendance-api";
import { AssignedShifts } from "../sites/AssignedShifts";
import { AttendanceHistory } from "../sites/AttendanceHistory";
import { AttendanceReview } from "../sites/AttendanceReview";
import { SiteList } from "../sites/SiteList";
import { EmployeeList } from "../staff/EmployeeList";
import { InviteCleaner } from "../staff/InviteCleaner";
import { SupervisorCleanersPage } from "../staff/SupervisorCleanersPage";
import { InviteReceptionist } from "../staff/InviteReceptionist";
import { InviteSupervisor } from "../staff/InviteSupervisor";
import { ApprovedSupplyRequests } from "../supplies/ApprovedSupplyRequests";
import { RegisterSupply } from "../supplies/RegisterSupply";
import { RequestSupplies } from "../supplies/RequestSupplies";
import { SupplyCatalogue } from "../supplies/SupplyCatalogue";
import { SupplyRequests } from "../supplies/SupplyRequests";
import type { WorkspaceSection } from "../shell/RoleWorkspace";
import type { SignedInSummaryProps } from "./types";

export function WorkspaceBody(input: SectionInput) {
  const { section, role, sessionId, membershipId, loggingOut } = input;
  if (input.access !== "operations" && section !== "account") {
    return (
      <LimitedAccess
        businessInactive={input.businessInactive}
        sendingVerification={input.sendingVerification}
        verificationNote={input.verificationNote}
        destinationNote={input.destinationNote}
        loggingOut={loggingOut}
        billingOpen={input.billingOpen}
        onResendVerification={input.onResendVerification}
        onToggleBilling={input.onToggleBilling}
        sessionId={sessionId}
        membershipId={membershipId}
      />
    );
  }
  if (section === "home") return <HomeSection {...input} />;
  if (section === "scan") return <ScanSection {...input} />;
  if (section === "sites") return <SitesSection {...input} />;
  if (section === "employees") return <EmployeesSection {...input} />;
  if (section === "attendance") return <AttendanceSection {...input} />;
  if (section === "reports") return <ReportsSection {...input} />;
  if (section === "supplies") return <SuppliesSection {...input} />;
  if (section === "equipment") return <EquipmentSection {...input} />;
  if (section === "inspections") return <InspectionsSection {...input} />;
  if (section === "messages") return <MessagesSection {...input} />;
  if (section === "audit") return <AuditHistory sessionId={sessionId} membershipId={membershipId} />;
  if (section === "billing") {
    return (
      <section className="flex max-w-3xl flex-col gap-4">
        <PageHeading title="Billing" detail="Plan, invoices, and payment method." />
        <SubscriptionSummary sessionId={sessionId} membershipId={membershipId} />
        <UpdateBillingButton sessionId={sessionId} membershipId={membershipId} />
        <ViewInvoicesButton sessionId={sessionId} membershipId={membershipId} />
        <ConfirmPlan sessionId={sessionId} membershipId={membershipId} />
      </section>
    );
  }
  if (section === "business") {
    return (
      <section className="flex max-w-3xl flex-col gap-4">
        <PageHeading title="Business settings" detail="Profile and business status." />
        <BusinessProfile sessionId={sessionId} membershipId={membershipId} />
        <DeactivateBusiness
          sessionId={sessionId}
          membershipId={membershipId}
          disabled={loggingOut}
          onDeactivated={input.onDeactivated}
        />
      </section>
    );
  }
  return null;
}

type SectionInput = {
  section: WorkspaceSection;
  role: SignedInSummaryProps["role"];
  access: SignedInSummaryProps["access"];
  businessInactive: boolean;
  onDeactivated: () => void;
  destinationNote: string | null;
  sendingVerification: boolean;
  verificationNote: string | null;
  loggingOut: boolean;
  onResendVerification: () => void;
  billingOpen: boolean;
  onToggleBilling: () => void;
  sessionId: string;
  membershipId: string;
  onSwitched: SignedInSummaryProps["onSwitched"];
  firstName: string;
  setSection: (section: WorkspaceSection) => void;
  attendanceKey: number;
  completedAttendance: CompletedAttendance | null;
  onCheckedIn: () => void;
  onCheckedOut: (attendance: CompletedAttendance) => void;
  onLeaveCompleted: (next: "home" | "scan" | "sites") => void;
  phoneLayout: boolean;
  restorationKey: number;
  setRestorationKey: (update: (value: number) => number) => void;
  sitesKey: number;
  setSitesKey: (update: (value: number) => number) => void;
  supplyKey: number;
  setSupplyKey: (update: (value: number) => number) => void;
  profileName: string;
  profilePhone: string;
  profileStatus: SignedInSummaryProps["profileStatus"];
  savingProfile: boolean;
  profileError: SignedInSummaryProps["profileError"];
  profileSaved: boolean;
  onProfileNameChange: (name: string) => void;
  onProfilePhoneChange: (phone: string) => void;
  onSaveProfile: () => void;
  changingPassword: boolean;
  passwordChangeError: SignedInSummaryProps["passwordChangeError"];
  passwordChanged: boolean;
  onChangePassword: SignedInSummaryProps["onChangePassword"];
};

function HomeSection(input: SectionInput) {
  const { role, firstName, sessionId, membershipId, setSection } = input;
  if (role === "Cleaner") {
    if (input.completedAttendance !== null) {
      return (
        <ShiftCompleted
          attendance={input.completedAttendance}
          sessionId={sessionId}
          membershipId={membershipId}
          onScan={() => input.onLeaveCompleted(input.phoneLayout ? "scan" : "sites")}
          onHome={() => input.onLeaveCompleted("home")}
          onOpenSite={() => setSection("sites")}
          scannerAvailable={input.phoneLayout}
        />
      );
    }
    return (
      <CleanerHome
        firstName={firstName}
        sessionId={sessionId}
        membershipId={membershipId}
        refreshKey={input.attendanceKey}
        onSection={setSection}
        onScan={() => setSection(input.phoneLayout ? "scan" : "sites")}
        onCheckedOut={input.onCheckedOut}
        scannerAvailable={input.phoneLayout}
      />
    );
  }
  if (role === "Receptionist") {
    return (
      <section className="flex flex-col gap-5">
        <PageHeading title={`Welcome, ${firstName}!`} detail="Handle incoming reports and requests." />
        <div className="grid gap-3 sm:grid-cols-3">
          <ActionTile label="Cleaning reports" detail="Needs review" className="bg-white text-slate-900 ring-1 ring-slate-200" onClick={() => setSection("reports")} />
          <ActionTile label="Supply requests" detail="Pending" className="bg-white text-slate-900 ring-1 ring-slate-200" onClick={() => setSection("supplies")} />
          <ActionTile label="Equipment faults" detail="Open" className="bg-white text-slate-900 ring-1 ring-slate-200" onClick={() => setSection("equipment")} />
        </div>
        <InviteSupervisor sessionId={sessionId} membershipId={membershipId} disabled={input.loggingOut} />
        <InviteCleaner sessionId={sessionId} membershipId={membershipId} disabled={input.loggingOut} refreshKey={input.restorationKey} />
      </section>
    );
  }
  if (role === "Supervisor") {
    return <SupervisorHome sessionId={sessionId} membershipId={membershipId} firstName={firstName} onSection={setSection} />;
  }
  return (
    <section className="flex flex-col gap-5">
      <PageHeading
        title={`Welcome back, ${firstName}!`}
        detail="Here's what's happening with your business today."
      />
      <RoleHome sessionId={sessionId} membershipId={membershipId} audience="owner" />
    </section>
  );
}

function ScanSection(input: SectionInput) {
  if (input.role !== "Cleaner" || !input.phoneLayout) return null;
  return (
    <CleanerScanScreen
      sessionId={input.sessionId}
      membershipId={input.membershipId}
      onCheckedIn={input.onCheckedIn}
    />
  );
}

function SitesSection({ role, sessionId, membershipId, loggingOut, sitesKey, setSitesKey, restorationKey }: SectionInput) {
  if (role === "Cleaner") {
    return (
      <section className="flex flex-col gap-4">
        <PageHeading title="My sites" detail="Shifts assigned to you." />
        <AssignedShifts sessionId={sessionId} membershipId={membershipId} />
      </section>
    );
  }
  if (role === "Receptionist") {
    return (
      <section className="flex flex-col gap-4">
        <PageHeading
          title="Sites"
          detail="You invite the people who work at sites. Owners and supervisors keep the site records."
        />
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          Shifts, QR codes, and site details stay with the owner and the assigned supervisor. Send an invitation when a cleaner or supervisor needs to join.
        </div>
        <InviteSupervisor sessionId={sessionId} membershipId={membershipId} disabled={loggingOut} />
        <InviteCleaner sessionId={sessionId} membershipId={membershipId} disabled={loggingOut} refreshKey={restorationKey} />
      </section>
    );
  }
  return (
    <SiteList
      sessionId={sessionId}
      membershipId={membershipId}
      role={role}
      refreshKey={sitesKey}
      disabled={loggingOut}
      onSiteCreated={() => setSitesKey((value) => value + 1)}
    />
  );
}

function EmployeesSection({ role, sessionId, membershipId, loggingOut, setRestorationKey, restorationKey, setSection }: SectionInput) {
  if (role === "Supervisor") {
    return (
      <SupervisorCleanersPage
        sessionId={sessionId}
        membershipId={membershipId}
        disabled={loggingOut}
        refreshKey={restorationKey}
        onOpenMessages={() => setSection("messages")}
      />
    );
  }
  return (
    <section className="flex flex-col gap-4">
      <PageHeading title="Employees" detail="People in this business." />
      <EmployeeList
        sessionId={sessionId}
        membershipId={membershipId}
        role="Owner"
        onRestored={() => setRestorationKey((value) => value + 1)}
        onRoleInvited={() => setRestorationKey((value) => value + 1)}
      />
      {role === "Owner" ? <InviteSupervisor sessionId={sessionId} membershipId={membershipId} disabled={loggingOut} /> : null}
      {role === "Owner" ? <InviteReceptionist sessionId={sessionId} membershipId={membershipId} disabled={loggingOut} /> : null}
      <InviteCleaner sessionId={sessionId} membershipId={membershipId} disabled={loggingOut} refreshKey={restorationKey} />
    </section>
  );
}

function AttendanceSection({ role, sessionId, membershipId }: SectionInput) {
  return (
    <section className="flex flex-col gap-4">
      <PageHeading title={role === "Cleaner" ? "My attendance" : "Attendance"} detail="Check-in and recorded shifts." />
      {role === "Cleaner" ? (
        <>
          <AssignedShifts sessionId={sessionId} membershipId={membershipId} />
          <AttendanceHistory sessionId={sessionId} membershipId={membershipId} />
        </>
      ) : (
        <AttendanceReview sessionId={sessionId} membershipId={membershipId} />
      )}
    </section>
  );
}

function ReportsSection({ role, sessionId, membershipId }: SectionInput) {
  return (
    <section className="flex flex-col gap-4">
      <PageHeading title="Cleaning reports" detail="Public reports for this business." />
      {role === "Owner" || role === "Supervisor" ? (
        <PublicReportList sessionId={sessionId} membershipId={membershipId} role={role} />
      ) : role === "Cleaner" ? (
        <CleanerReports sessionId={sessionId} membershipId={membershipId} />
      ) : (
        <p className="text-sm opacity-80">Cleaning reports are reviewed by the owner and supervisor.</p>
      )}
    </section>
  );
}

function SuppliesSection(input: SectionInput) {
  const { role, sessionId, membershipId, supplyKey, setSupplyKey } = input;
  return (
    <section className="flex flex-col gap-4">
      <PageHeading title={role === "Cleaner" ? "Request supplies" : "Supplies"} detail="Catalogue and requests." />
      {role === "Cleaner" ? <RequestSupplies sessionId={sessionId} membershipId={membershipId} /> : null}
      {role === "Receptionist" ? <ApprovedSupplyRequests sessionId={sessionId} membershipId={membershipId} /> : null}
      {role === "Owner" || role === "Supervisor" ? <SupplyRequests sessionId={sessionId} membershipId={membershipId} /> : null}
      {role === "Owner" || role === "Receptionist" ? (
        <RegisterSupply sessionId={sessionId} membershipId={membershipId} onRegistered={() => setSupplyKey((value) => value + 1)} />
      ) : null}
      {role !== "Supervisor" ? (
        <SupplyCatalogue sessionId={sessionId} membershipId={membershipId} canEdit={role === "Owner" || role === "Receptionist"} revision={supplyKey} />
      ) : null}
    </section>
  );
}

function EquipmentSection({ role, sessionId, membershipId, setSitesKey, sitesKey }: SectionInput) {
  return (
    <section className="flex flex-col gap-4">
      <PageHeading title={role === "Cleaner" || role === "Receptionist" ? "Equipment faults" : "Equipment"} detail="Assets and reported faults." />
      {role === "Cleaner" ? <ReportFault sessionId={sessionId} membershipId={membershipId} /> : null}
      {role === "Owner" || role === "Supervisor" ? (
        <RegisterEquipment sessionId={sessionId} membershipId={membershipId} onRegistered={() => setSitesKey((value) => value + 1)} />
      ) : null}
      {role === "Owner" || role === "Supervisor" ? <EquipmentList sessionId={sessionId} membershipId={membershipId} revision={sitesKey} /> : null}
      {role === "Owner" || role === "Supervisor" ? <EquipmentFaults sessionId={sessionId} membershipId={membershipId} /> : null}
      {role === "Receptionist" ? <p className="text-sm opacity-80">Equipment faults are completed by the owner and supervisor.</p> : null}
    </section>
  );
}

function InspectionsSection({ role, sessionId, membershipId }: SectionInput) {
  return (
    <section className="flex flex-col gap-4">
      <PageHeading title="Inspections" detail="Templates, visits, and responses." />
      {role === "Cleaner" ? <SubmitInspectionResponse sessionId={sessionId} membershipId={membershipId} /> : null}
      {role === "Cleaner" ? <CleanerReports sessionId={sessionId} membershipId={membershipId} /> : null}
      {role === "Owner" || role === "Supervisor" ? <CreateInspectionTemplate sessionId={sessionId} membershipId={membershipId} /> : null}
      {role === "Owner" || role === "Supervisor" ? <IssueInspectionTemplate sessionId={sessionId} membershipId={membershipId} /> : null}
      {role === "Supervisor" ? <StartInspection sessionId={sessionId} membershipId={membershipId} /> : null}
      {role === "Supervisor" ? <RecordInspection sessionId={sessionId} membershipId={membershipId} /> : null}
      {role === "Supervisor" ? <InspectionPhotographs sessionId={sessionId} membershipId={membershipId} /> : null}
      {role === "Supervisor" ? <AssignCorrectiveCleaner sessionId={sessionId} membershipId={membershipId} /> : null}
      {role === "Owner" || role === "Supervisor" ? <ReviewInspectionResponse sessionId={sessionId} membershipId={membershipId} /> : null}
      {role === "Owner" || role === "Supervisor" ? <InspectionHistory sessionId={sessionId} membershipId={membershipId} /> : null}
    </section>
  );
}

function MessagesSection({ sessionId, membershipId }: SectionInput) {
  return (
    <section className="flex flex-col gap-4">
      <PageHeading title="Messages" detail="Conversations with your team." />
      <StartConversation sessionId={sessionId} membershipId={membershipId} />
      <StartGroupConversation sessionId={sessionId} membershipId={membershipId} />
      <SendMessage sessionId={sessionId} membershipId={membershipId} />
      <MessageHistory sessionId={sessionId} membershipId={membershipId} />
    </section>
  );
}

function LimitedAccess({
  businessInactive,
  sendingVerification,
  verificationNote,
  destinationNote,
  loggingOut,
  billingOpen,
  onResendVerification,
  onToggleBilling,
  sessionId,
  membershipId,
}: {
  businessInactive: boolean;
  sendingVerification: boolean;
  verificationNote: string | null;
  destinationNote: string | null;
  loggingOut: boolean;
  billingOpen: boolean;
  onResendVerification: () => void;
  onToggleBilling: () => void;
  sessionId: string;
  membershipId: string;
}) {
  return (
    <section className="flex max-w-3xl flex-col gap-4">
      <PageHeading title="Billing" detail="Operations stay closed until this business is active." />
      <Alert variant="warning" role="status">
        <AlertCircle aria-hidden="true" />
        <AlertDescription>
          {businessInactive
            ? "This business is inactive. Operations stay closed. Email verification and billing remain available."
            : "Operations are unavailable until the subscription is active."}
        </AlertDescription>
      </Alert>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Button variant="outline" disabled={sendingVerification || loggingOut} onClick={onResendVerification}>
          <MailCheck aria-hidden="true" />
          <span>{sendingVerification ? "Sending…" : "Email verification"}</span>
        </Button>
        <Button variant="outline" onClick={onToggleBilling}>
          <CreditCard aria-hidden="true" />
          <span>Billing</span>
        </Button>
      </div>
      {billingOpen ? <ConfirmPlan sessionId={sessionId} membershipId={membershipId} /> : null}
      {verificationNote ? <p role="status" className="text-sm text-slate-500">{verificationNote}</p> : null}
      {destinationNote ? <p role="status" className="text-sm text-slate-500">{destinationNote}</p> : null}
    </section>
  );
}

export function CleanerMobileHome({
  firstName,
  sessionId,
  membershipId,
  attendanceKey,
  completedAttendance,
  onSection,
  onCheckedIn,
  onCheckedOut,
  onLeaveCompleted,
  scanOpen,
}: {
  firstName: string;
  sessionId: string;
  membershipId: string;
  attendanceKey: number;
  completedAttendance: CompletedAttendance | null;
  onSection: (section: WorkspaceSection) => void;
  onCheckedIn: () => void;
  onCheckedOut: (attendance: CompletedAttendance) => void;
  onLeaveCompleted: (next: "home" | "scan" | "sites") => void;
  scanOpen: boolean;
}) {
  if (scanOpen) {
    return <CleanerScanScreen sessionId={sessionId} membershipId={membershipId} onCheckedIn={onCheckedIn} />;
  }
  if (completedAttendance !== null) {
    return (
      <ShiftCompleted
        attendance={completedAttendance}
        sessionId={sessionId}
        membershipId={membershipId}
        onScan={() => onLeaveCompleted("scan")}
        onHome={() => onLeaveCompleted("home")}
        onOpenSite={() => onSection("sites")}
        scannerAvailable
      />
    );
  }
  return (
    <CleanerHome
      firstName={firstName}
      sessionId={sessionId}
      membershipId={membershipId}
      refreshKey={attendanceKey}
      onSection={onSection}
      onScan={() => onSection("scan")}
      onCheckedOut={onCheckedOut}
      scannerAvailable
    />
  );
}

function PageHeading({ title, detail }: { title: string; detail: string }) {
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="text-sm text-slate-500">{detail}</p>
    </div>
  );
}

function ActionTile({
  label,
  detail,
  className,
  onClick,
}: {
  label: string;
  detail: string;
  className: string;
  onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} className={`rounded-2xl px-4 py-5 text-left text-white shadow-sm ${className}`}>
      <span className="block text-base font-semibold">{label}</span>
      <span className="block text-sm opacity-80">{detail}</span>
    </button>
  );
}
