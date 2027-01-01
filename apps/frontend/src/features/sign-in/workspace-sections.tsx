import type { ReactNode } from "react";
import { AlertCircle, CreditCard, MailCheck } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DeactivateBusiness } from "../business/DeactivateBusiness";
import { BusinessProfile } from "../business/BusinessProfile";
import { RoleHome } from "../dashboard/RoleHome";
import { SupervisorHome } from "../dashboard/SupervisorHome";
import { ReceptionistHome } from "../dashboard/ReceptionistHome";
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
import { CleanerSitesPage } from "../sites/CleanerSitesPage";
import { readCleanerColleague, readCleanerSite } from "../sites/cleaner-site-context";
import { AttendanceHistory } from "../sites/AttendanceHistory";
import { AttendanceReview } from "../sites/AttendanceReview";
import { SiteList } from "../sites/SiteList";
import { EmployeeList } from "../staff/EmployeeList";
import { InviteCleaner } from "../staff/InviteCleaner";
import { StaffInvitations } from "../staff/StaffInvitations";
import { SupervisorCleanersPage } from "../staff/SupervisorCleanersPage";
import { InviteReceptionist } from "../staff/InviteReceptionist";
import { InviteSupervisor } from "../staff/InviteSupervisor";
import { ApprovedSupplyRequests } from "../supplies/ApprovedSupplyRequests";
import { RegisterSupply } from "../supplies/RegisterSupply";
import { RequestSupplies } from "../supplies/RequestSupplies";
import { SupplyCatalogue } from "../supplies/SupplyCatalogue";
import { SupplyRequests } from "../supplies/SupplyRequests";
import { PageNotificationHost } from "../shell/page-notification";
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
  if (input.role === "Receptionist" && !receptionistSectionAllowed(section)) {
    return <p className="text-sm text-slate-600">This page is not available for your role.</p>;
  }
  if (section === "home") return <HomeSection {...input} />;
  if (section === "scan") return <ScanSection {...input} />;
  if (section === "sites") return <SitesSection {...input} />;
  if (section === "employees") return <EmployeesSection {...input} />;
  if (section === "supervisors") return <SupervisorsSection {...input} />;
  if (section === "cleaners") return <CleanersSection {...input} />;
  if (section === "attendance") return <AttendanceSection {...input} />;
  if (section === "reports") return <ReportsSection {...input} />;
  if (section === "supplies") return <SuppliesSection {...input} />;
  if (section === "catalogue") return <CatalogueSection {...input} />;
  if (section === "equipment") return <EquipmentSection {...input} />;
  if (section === "inspections") return <InspectionsSection {...input} />;
  if (section === "messages") return <MessagesSection {...input} />;
  if (section === "audit") {
    return (
      <section className="flex flex-col gap-4">
        <PageHeading title="Audit history" detail="Recorded actions for this business." />
        <PageNotificationHost />
        <AuditHistory sessionId={sessionId} membershipId={membershipId} />
      </section>
    );
  }
  if (section === "billing") {
    return (
      <section className="flex max-w-3xl flex-col gap-4">
        <PageHeading title="Billing" detail="Plan, invoices, and payment method." />
        <PageNotificationHost />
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
        <PageNotificationHost />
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
  email: string;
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
          onScan={() => input.onLeaveCompleted("scan")}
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
        onScan={() => setSection("scan")}
        onCheckedOut={input.onCheckedOut}
        scannerAvailable={input.phoneLayout}
      />
    );
  }
  if (role === "Receptionist") {
    return <ReceptionistHome sessionId={sessionId} membershipId={membershipId} firstName={firstName} onSection={setSection} />;
  }
  if (role === "Supervisor") {
    return <SupervisorHome sessionId={sessionId} membershipId={membershipId} firstName={firstName} email={input.email} onSection={setSection} />;
  }
  return (
    <section className="flex flex-col gap-5">
      <PageHeading
        title={`Welcome back, ${firstName}!`}
        detail="Here's what's happening with your business today."
      />
      <PageNotificationHost />
      <RoleHome sessionId={sessionId} membershipId={membershipId} audience="owner" />
    </section>
  );
}

function ScanSection(input: SectionInput) {
  if (input.role !== "Cleaner") return null;
  return (
    <CleanerScanScreen
      sessionId={input.sessionId}
      membershipId={input.membershipId}
      onCheckedIn={input.onCheckedIn}
    />
  );
}

function SitesSection({ role, sessionId, membershipId, loggingOut, sitesKey, setSitesKey, setSection }: SectionInput) {
  if (role === "Cleaner") {
    return (
      <CleanerSitesPage
        sessionId={sessionId}
        membershipId={membershipId}
        onSection={setSection}
      />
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
  if (role === "Receptionist") {
    return (
      <StaffInvitations
        sessionId={sessionId}
        membershipId={membershipId}
        disabled={loggingOut}
        refreshKey={restorationKey}
      />
    );
  }
  return (
    <section className="flex flex-col gap-4">
      <PageHeading title="Employees" detail="People in this business." />
      <PageNotificationHost />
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

function SupervisorsSection({ role, sessionId, membershipId, loggingOut, setRestorationKey, restorationKey }: SectionInput) {
  if (role !== "Receptionist") {
    return <p className="text-sm text-slate-600">Supervisor records stay with the business owner.</p>;
  }
  return (
    <section className="flex flex-col gap-4">
      <PageHeading title="Supervisors" detail="Supervisory staff in this business." />
      <PageNotificationHost />
      <EmployeeList
        sessionId={sessionId}
        membershipId={membershipId}
        role="Receptionist"
        onlyRole="Supervisor"
        heading="Supervisors"
        onRestored={() => setRestorationKey((value) => value + 1)}
        onRoleInvited={() => setRestorationKey((value) => value + 1)}
      />
      <InviteSupervisor sessionId={sessionId} membershipId={membershipId} disabled={loggingOut} onInvited={() => setRestorationKey((value) => value + 1)} />
    </section>
  );
}

function CleanersSection({ role, sessionId, membershipId, loggingOut, setRestorationKey, restorationKey }: SectionInput) {
  if (role !== "Receptionist") {
    return <p className="text-sm text-slate-600">Cleaner records stay with the owner and the assigned supervisor.</p>;
  }
  return (
    <section className="flex flex-col gap-4">
      <PageHeading title="Cleaners" detail="Cleaning staff in this business." />
      <PageNotificationHost />
      <EmployeeList
        sessionId={sessionId}
        membershipId={membershipId}
        role="Receptionist"
        onlyRole="Cleaner"
        heading="Cleaners"
        onRestored={() => setRestorationKey((value) => value + 1)}
        onRoleInvited={() => setRestorationKey((value) => value + 1)}
      />
      <InviteCleaner sessionId={sessionId} membershipId={membershipId} disabled={loggingOut} refreshKey={restorationKey} />
    </section>
  );
}

function AttendanceSection({ role, sessionId, membershipId }: SectionInput) {
  return (
    <section className="flex flex-col gap-4">
      <PageHeading title={role === "Cleaner" ? "History" : "Attendance"} detail={role === "Cleaner" ? "Your attendance across assigned sites." : "Check-in and recorded shifts."} />
      <PageNotificationHost />
      {role === "Cleaner" ? (
        <AttendanceHistory sessionId={sessionId} membershipId={membershipId} />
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
      <PageNotificationHost />
      {role === "Owner" || role === "Supervisor" || role === "Receptionist" ? (
        <PublicReportList sessionId={sessionId} membershipId={membershipId} role={role} />
      ) : role === "Cleaner" ? (
        <CleanerReports sessionId={sessionId} membershipId={membershipId} siteId={readCleanerSite()} />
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
      <PageHeading
        title={role === "Cleaner" ? "Request supplies" : role === "Receptionist" ? "Approved supply requests" : "Supplies"}
        detail={role === "Receptionist" ? "Approved requests for this business." : "Catalogue and requests."}
      />
      <PageNotificationHost />
      {role === "Cleaner" ? <RequestSupplies sessionId={sessionId} membershipId={membershipId} initialSiteId={readCleanerSite()} /> : null}
      {role === "Receptionist" ? <ApprovedSupplyRequests sessionId={sessionId} membershipId={membershipId} /> : null}
      {role === "Owner" || role === "Supervisor" ? <SupplyRequests sessionId={sessionId} membershipId={membershipId} /> : null}
      {role === "Owner" ? (
        <RegisterSupply sessionId={sessionId} membershipId={membershipId} onRegistered={() => setSupplyKey((value) => value + 1)} />
      ) : null}
      {role === "Owner" || role === "Cleaner" ? (
        <SupplyCatalogue sessionId={sessionId} membershipId={membershipId} canEdit={role === "Owner"} revision={supplyKey} />
      ) : null}
    </section>
  );
}

function CatalogueSection({ role, sessionId, membershipId, supplyKey, setSupplyKey }: SectionInput) {
  if (role !== "Receptionist" && role !== "Owner") {
    return <p className="text-sm text-slate-600">The supply catalogue is managed by the owner and receptionist.</p>;
  }
  return (
    <section className="flex flex-col gap-4">
      <PageHeading title="Supply catalogue" detail="Business-wide items used for supply requests." />
      <PageNotificationHost />
      <RegisterSupply sessionId={sessionId} membershipId={membershipId} onRegistered={() => setSupplyKey((value) => value + 1)} />
      <SupplyCatalogue sessionId={sessionId} membershipId={membershipId} canEdit revision={supplyKey} layout="board" />
    </section>
  );
}

function EquipmentSection({ role, sessionId, membershipId, setSitesKey, sitesKey }: SectionInput) {
  return (
    <section className="flex flex-col gap-4">
      <PageHeading title={role === "Cleaner" || role === "Receptionist" ? "Equipment faults" : "Equipment"} detail="Assets and reported faults." />
      <PageNotificationHost />
      {role === "Cleaner" ? <ReportFault sessionId={sessionId} membershipId={membershipId} siteId={readCleanerSite()} /> : null}
      {role === "Owner" || role === "Supervisor" || role === "Receptionist" ? (
        <RegisterEquipment sessionId={sessionId} membershipId={membershipId} onRegistered={() => setSitesKey((value) => value + 1)} />
      ) : null}
      {role === "Owner" || role === "Supervisor" || role === "Receptionist" ? <EquipmentList sessionId={sessionId} membershipId={membershipId} revision={sitesKey} /> : null}
      {role === "Owner" || role === "Supervisor" || role === "Receptionist" ? <EquipmentFaults sessionId={sessionId} membershipId={membershipId} /> : null}
    </section>
  );
}

function InspectionsSection({ role, sessionId, membershipId }: SectionInput) {
  return (
    <section className="flex flex-col gap-4">
      <PageHeading title="Inspections" detail="Templates, visits, and responses." />
      <PageNotificationHost />
      {role === "Cleaner" ? <SubmitInspectionResponse sessionId={sessionId} membershipId={membershipId} siteId={readCleanerSite()} /> : null}
      {role === "Cleaner" ? <CleanerReports sessionId={sessionId} membershipId={membershipId} siteId={readCleanerSite()} /> : null}
      {role === "Owner" || role === "Supervisor" || role === "Receptionist" ? <CreateInspectionTemplate sessionId={sessionId} membershipId={membershipId} /> : null}
      {role === "Owner" || role === "Supervisor" || role === "Receptionist" ? <IssueInspectionTemplate sessionId={sessionId} membershipId={membershipId} /> : null}
      {role === "Supervisor" ? <StartInspection sessionId={sessionId} membershipId={membershipId} /> : null}
      {role === "Supervisor" ? <RecordInspection sessionId={sessionId} membershipId={membershipId} /> : null}
      {role === "Supervisor" ? <InspectionPhotographs sessionId={sessionId} membershipId={membershipId} /> : null}
      {role === "Supervisor" ? <AssignCorrectiveCleaner sessionId={sessionId} membershipId={membershipId} /> : null}
      {role === "Owner" || role === "Supervisor" || role === "Receptionist" ? <ReviewInspectionResponse sessionId={sessionId} membershipId={membershipId} /> : null}
      {role === "Owner" || role === "Supervisor" || role === "Receptionist" ? <InspectionHistory sessionId={sessionId} membershipId={membershipId} /> : null}
    </section>
  );
}

function MessagesSection({ sessionId, membershipId }: SectionInput) {
  return (
    <section className="flex flex-col gap-4">
      <PageHeading title="Messages" detail="Conversations with your team." />
      <PageNotificationHost />
      <StartConversation sessionId={sessionId} membershipId={membershipId} initialColleagueUserId={readCleanerColleague()} />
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
      <PageNotificationHost />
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

function receptionistSectionAllowed(section: WorkspaceSection): boolean {
  return section === "home"
    || section === "sites"
    || section === "supervisors"
    || section === "cleaners"
    || section === "employees"
    || section === "attendance"
    || section === "supplies"
    || section === "catalogue"
    || section === "reports"
    || section === "equipment"
    || section === "inspections"
    || section === "audit"
    || section === "messages"
    || section === "account";
}

function PageHeading({ title, detail }: { title: string; detail: string }) {
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="text-sm text-slate-500">{detail}</p>
    </div>
  );
}

