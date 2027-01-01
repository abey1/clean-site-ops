import { useEffect, useId, useState, type FormEvent } from "react";
import { AlertCircle, Users } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { usePageNotification } from "../shell/page-notification";
import { shell } from "../../shell";

type StaffRole = "Owner" | "Supervisor" | "Receptionist" | "Cleaner";

type EmployeeProfile = {
  employeeNumber: string | null;
  employmentStatus?: string;
  supervisorStatus?: string;
  jobTitle?: string | null;
  receptionLocation?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
};

export type Employee = {
  membershipId: string;
  userId: string;
  name: string;
  email: string;
  phone: string | null;
  role: StaffRole;
  deactivated: boolean;
  canDeactivate: boolean;
  canRestore: boolean;
  canEditEmergencyContact: boolean;
  canChangeRole: boolean;
  profile: EmployeeProfile | null;
};

type ListError = "session" | "closed" | "unavailable";

const LIST_ERRORS: Record<ListError, string> = {
  session: "This session cannot show employees. Sign in again.",
  closed: "This business cannot show employees right now.",
  unavailable: "Employees could not be loaded. Try again.",
};

type ActionError = "role" | "invitation" | "contact" | "session" | "closed" | "unavailable";
type ActionKind = "deactivate" | "restore" | "contact" | "change";

const CONTACT_ERRORS: Record<Exclude<ActionError, "invitation">, string> = {
  role: "This profile cannot be changed.",
  contact: "Enter an emergency contact name and phone that fit the fields.",
  session: "This session cannot change a profile. Sign in again.",
  closed: "This business cannot change a profile right now.",
  unavailable: "The emergency contact could not be saved. Try again.",
};

const DEACTIVATE_ERRORS: Record<Exclude<ActionError, "invitation" | "contact">, string> = {
  role: "This role cannot be deactivated.",
  session: "This session cannot change a role. Sign in again.",
  closed: "This business cannot change a role right now.",
  unavailable: "The role could not be deactivated. Try again.",
};

const CHANGE_ERRORS: Record<ActionError, string> = {
  role: "This person already has that role.",
  invitation: "A role invitation is already waiting for that person.",
  contact: "This person already has that role.",
  session: "This session cannot change a role. Sign in again.",
  closed: "This business cannot change a role right now.",
  unavailable: "The role invitation could not be sent. Try again.",
};

const RESTORE_ERRORS: Record<ActionError, string> = {
  role: "This role cannot be restored.",
  invitation: "A restoration invitation is already waiting for that person.",
  contact: "This role cannot be restored.",
  session: "This session cannot restore a role. Sign in again.",
  closed: "This business cannot restore a role right now.",
  unavailable: "The role could not be restored. Try again.",
};

export function EmployeeList({
  sessionId,
  membershipId,
  role,
  onlyRole,
  heading,
  onRestored,
  onRoleInvited,
}: {
  sessionId: string;
  membershipId: string;
  role: StaffRole;
  onlyRole?: StaffRole;
  heading?: string;
  onRestored?: () => void;
  onRoleInvited?: () => void;
}) {
  const [employees, setEmployees] = useState<Employee[] | null>(null);
  const [error, setError] = useState<ListError | null>(null);
  const [action, setAction] = useState<{ id: string; kind: ActionKind } | null>(null);
  const [actionError, setActionError] = useState<{ kind: ActionKind; error: ActionError } | null>(null);
  const { notify } = usePageNotification();
  const [pendingRoles, setPendingRoles] = useState<Record<string, StaffRole[]>>({});

  useEffect(() => {
    let cancelled = false;
    void requestEmployees(sessionId, membershipId).then((result) => {
      if (cancelled) return;
      if ("error" in result) {
        setError(result.error);
        setEmployees(null);
        return;
      }
      setError(null);
      setEmployees(onlyRole === undefined ? result.employees : result.employees.filter((employee) => employee.role === onlyRole));
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, membershipId, onlyRole]);

  async function deactivate(roleId: string) {
    if (action !== null) return;
    setAction({ id: roleId, kind: "deactivate" });
    setActionError(null);
    const result = await requestDeactivate(sessionId, membershipId, roleId);
    setAction(null);
    if ("error" in result) {
      setActionError({ kind: "deactivate", error: result.error });
      return;
    }
    setEmployees((current) =>
      current === null
        ? current
        : current.map((employee) =>
            employee.membershipId === roleId
              ? { ...employee, deactivated: true, canDeactivate: false, canRestore: employee.role !== "Owner" }
              : employee,
          ),
    );
    notify({
      variant: "success",
      title: "Employee role updated",
      description: "The role was deactivated.",
    });
  }

  async function restore(roleId: string) {
    if (action !== null) return;
    setAction({ id: roleId, kind: "restore" });
    setActionError(null);
    const result = await requestRestore(sessionId, membershipId, roleId);
    setAction(null);
    if ("error" in result) {
      setActionError({ kind: "restore", error: result.error });
      return;
    }
    notify({
      variant: result.mail === "unsent" ? "warning" : "success",
      title: result.mail === "unsent" ? "Invitation saved" : "Invitation sent successfully",
      description: result.mail === "unsent"
        ? "The restoration invitation was saved. The message could not be sent."
        : "The restoration invitation was sent.",
    });
    onRestored?.();
  }

  function sendRoleInvitation(
    roleId: string,
    email: string,
    invitedRole: StaffRole,
    deactivateCurrent: boolean,
  ) {
    if (action !== null) return;
    setAction({ id: roleId, kind: "change" });
    setActionError(null);
    void requestRoleInvitation(sessionId, membershipId, roleId, invitedRole, deactivateCurrent).then((result) => {
      setAction(null);
      if ("error" in result) {
        setActionError({ kind: "change", error: result.error });
        return;
      }
      setPendingRoles((current) => ({
        ...current,
        [email]: [...(current[email] ?? []), invitedRole],
      }));
      if (deactivateCurrent) {
        setEmployees((current) =>
          current === null
            ? current
            : current.map((employee) =>
                employee.membershipId === roleId
                  ? {
                      ...employee,
                      deactivated: true,
                      canDeactivate: false,
                      canRestore: employee.role !== "Owner",
                      canChangeRole: false,
                    }
                  : employee,
              ),
        );
      }
      notify({
        variant: result.mail === "unsent" ? "warning" : "success",
        title: result.mail === "unsent" ? "Invitation saved" : "Employee role updated",
        description: result.mail === "unsent"
          ? "The invitation was saved. The message could not be sent."
          : deactivateCurrent
            ? "This role was deactivated and the new role invitation was sent."
            : "The additional role invitation was sent.",
      });
      onRoleInvited?.();
    });
  }

  function saveEmergencyContact(roleId: string, name: string, phone: string) {
    if (action !== null) return;
    setAction({ id: roleId, kind: "contact" });
    setActionError(null);
    void requestEmergencyContact(sessionId, membershipId, roleId, name, phone).then((result) => {
      setAction(null);
      if ("error" in result) {
        setActionError({ kind: "contact", error: result.error });
        return;
      }
      setEmployees((current) =>
        current === null
          ? current
          : current.map((employee) =>
              employee.membershipId === roleId && employee.profile !== null
                ? {
                    ...employee,
                    profile: {
                      ...employee.profile,
                      emergencyContactName: name.trim() === "" ? null : name.trim(),
                      emergencyContactPhone: phone.trim() === "" ? null : phone.trim(),
                    },
                  }
                : employee,
            ),
      );
      notify({
        variant: "success",
        title: "Employee information updated",
        description: "The emergency contact was saved.",
      });
    });
  }

  const listHeading = heading ?? (role === "Supervisor" ? "Cleaners" : "Employees");
  const errorMessage = error === null ? null : LIST_ERRORS[error];
  const actionMessage = actionError === null
    ? null
    : actionError.kind === "restore"
      ? RESTORE_ERRORS[actionError.error]
      : actionError.kind === "change"
        ? CHANGE_ERRORS[actionError.error]
        : actionError.kind === "contact"
        ? actionError.error === "invitation"
          ? CONTACT_ERRORS.unavailable
          : CONTACT_ERRORS[actionError.error]
        : actionError.error === "invitation" || actionError.error === "contact"
          ? DEACTIVATE_ERRORS.unavailable
          : DEACTIVATE_ERRORS[actionError.error];

  return (
    <section className="flex flex-col gap-2" aria-busy={employees === null && error === null}>
      <p className="flex items-center gap-2 text-sm font-medium text-foreground">
        <Users aria-hidden="true" className="size-4 shrink-0" />
        <span>{listHeading}</span>
      </p>
      {employees === null && error === null ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading employees…
        </p>
      ) : null}
      {errorMessage !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}
      {actionMessage !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{actionMessage}</AlertDescription>
        </Alert>
      ) : null}
      {employees !== null && employees.length === 0 ? (
        <p role="status" className="text-sm text-muted-foreground">
          {role === "Supervisor"
            ? "No cleaners are assigned to your sites."
            : onlyRole === "Supervisor"
              ? "No supervisors are in this business."
              : onlyRole === "Cleaner"
                ? "No cleaners are in this business."
                : "No employees are in this business."}
        </p>
      ) : null}
      {employees !== null && employees.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {employees.map((employee) => (
            <li
              key={employee.membershipId}
              className="flex flex-col gap-0.5 rounded-xl border border-border bg-surface-subtle px-4 py-3"
            >
              <span className="text-sm font-medium text-foreground">
                {employee.name}
                <span className="font-normal text-muted-foreground"> · {employee.role}</span>
                {employee.deactivated ? (
                  <span className="font-normal text-muted-foreground"> · Deactivated</span>
                ) : null}
              </span>
              <span className="text-sm break-words text-muted-foreground">{employee.email}</span>
              {employee.phone !== null && employee.phone !== "" ? (
                <span className="text-sm text-muted-foreground">{employee.phone}</span>
              ) : null}
              <ProfileLine profile={employee.profile} />
              {employee.canEditEmergencyContact && employee.profile !== null ? (
                <EmergencyContactForm
                  name={employee.name}
                  contactName={employee.profile.emergencyContactName}
                  contactPhone={employee.profile.emergencyContactPhone}
                  disabled={action !== null}
                  saving={action?.id === employee.membershipId && action.kind === "contact"}
                  onSave={(contactName, contactPhone) =>
                    saveEmergencyContact(employee.membershipId, contactName, contactPhone)
                  }
                />
              ) : employee.profile !== null &&
                (employee.profile.emergencyContactName !== null ||
                  employee.profile.emergencyContactPhone !== null) ? (
                <span className="text-sm text-muted-foreground">
                  Emergency contact
                  {employee.profile.emergencyContactName !== null && employee.profile.emergencyContactName !== ""
                    ? ` · ${employee.profile.emergencyContactName}`
                    : ""}
                  {employee.profile.emergencyContactPhone !== null && employee.profile.emergencyContactPhone !== ""
                    ? ` · ${employee.profile.emergencyContactPhone}`
                    : ""}
                </span>
              ) : null}
              {employee.canChangeRole ? (
                <ChangeRoleForm
                  name={employee.name}
                  currentRole={employee.role}
                  roles={offeredRoles(employees, employee.email, pendingRoles[employee.email] ?? [])}
                  disabled={action !== null}
                  saving={action?.id === employee.membershipId && action.kind === "change"}
                  onSend={(invitedRole, deactivateCurrent) =>
                    sendRoleInvitation(employee.membershipId, employee.email, invitedRole, deactivateCurrent)
                  }
                />
              ) : null}
              {employee.canDeactivate ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-2 w-full @sm:w-auto @sm:self-start"
                  disabled={action !== null}
                  aria-label={`Deactivate ${employee.role} role for ${employee.name}`}
                  onClick={() => void deactivate(employee.membershipId)}
                >
                  {action?.id === employee.membershipId && action.kind === "deactivate"
                    ? "Deactivating…"
                    : "Deactivate role"}
                </Button>
              ) : null}
              {employee.canRestore ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-2 w-full @sm:w-auto @sm:self-start"
                  disabled={action !== null}
                  aria-label={`Restore ${employee.role} role for ${employee.name}`}
                  onClick={() => void restore(employee.membershipId)}
                >
                  {action?.id === employee.membershipId && action.kind === "restore"
                    ? "Restoring…"
                    : "Restore role"}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function ChangeRoleForm({
  name,
  currentRole,
  roles,
  disabled,
  saving,
  onSend,
}: {
  name: string;
  currentRole: StaffRole;
  roles: StaffRole[];
  disabled: boolean;
  saving: boolean;
  onSend: (role: StaffRole, deactivateCurrent: boolean) => void;
}) {
  const id = useId();
  const [invitedRole, setInvitedRole] = useState<StaffRole | "">(roles[0] ?? "");
  const [deactivateCurrent, setDeactivateCurrent] = useState(false);
  if (roles.length === 0) return null;
  const fallback = roles[0];
  if (fallback === undefined) return null;
  const selected = roles.includes(invitedRole as StaffRole) ? (invitedRole as StaffRole) : fallback;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || selected === undefined) return;
    onSend(selected, deactivateCurrent);
  }

  return (
    <form onSubmit={submit} className="mt-2 flex flex-col gap-2">
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-role`}>Invite another role</Label>
        <select
          id={`${id}-role`}
          className="flex h-11 w-full rounded-md border border-input bg-input-background px-3.5 text-base text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-70"
          value={selected}
          disabled={disabled}
          onChange={(event) => setInvitedRole(event.target.value as StaffRole)}
        >
          {roles.map((role) => (
            <option key={role} value={role}>
              {role}
            </option>
          ))}
        </select>
      </div>
      <label className="flex items-center gap-2 text-sm text-foreground">
        <input
          type="checkbox"
          checked={deactivateCurrent}
          disabled={disabled}
          onChange={(event) => setDeactivateCurrent(event.target.checked)}
        />
        <span>Deactivate the {currentRole} role</span>
      </label>
      <Button
        type="submit"
        variant="outline"
        size="sm"
        className="w-full @sm:w-auto @sm:self-start"
        disabled={disabled}
        aria-label={`Send ${selected} role invitation for ${name}`}
      >
        {saving ? "Sending…" : "Send role invitation"}
      </Button>
    </form>
  );
}

function offeredRoles(employees: Employee[], email: string, pending: StaffRole[]): StaffRole[] {
  const held = new Set<StaffRole>(pending);
  for (const employee of employees) {
    if (employee.email === email) held.add(employee.role);
  }
  return (["Supervisor", "Receptionist", "Cleaner"] as const).filter((role) => !held.has(role));
}

function roleCode(role: StaffRole): "SUPERVISOR" | "RECEPTIONIST" | "CLEANER" | null {
  if (role === "Supervisor") return "SUPERVISOR";
  if (role === "Receptionist") return "RECEPTIONIST";
  if (role === "Cleaner") return "CLEANER";
  return null;
}

function EmergencyContactForm({
  name,
  contactName,
  contactPhone,
  disabled,
  saving,
  onSave,
}: {
  name: string;
  contactName: string | null;
  contactPhone: string | null;
  disabled: boolean;
  saving: boolean;
  onSave: (name: string, phone: string) => void;
}) {
  const id = useId();
  const [draftName, setDraftName] = useState(contactName ?? "");
  const [draftPhone, setDraftPhone] = useState(contactPhone ?? "");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    onSave(draftName, draftPhone);
  }

  return (
    <form onSubmit={submit} className="mt-2 flex flex-col gap-2">
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-name`}>Emergency contact</Label>
        <Input
          id={`${id}-name`}
          name="emergencyContactName"
          autoComplete="off"
          value={draftName}
          disabled={disabled}
          onChange={(event) => setDraftName(event.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-phone`}>Emergency phone</Label>
        <Input
          id={`${id}-phone`}
          name="emergencyContactPhone"
          autoComplete="off"
          value={draftPhone}
          disabled={disabled}
          onChange={(event) => setDraftPhone(event.target.value)}
        />
      </div>
      <Button
        type="submit"
        variant="outline"
        size="sm"
        className="w-full @sm:w-auto @sm:self-start"
        disabled={disabled}
        aria-label={`Save emergency contact for ${name}`}
      >
        {saving ? "Saving…" : "Save emergency contact"}
      </Button>
    </form>
  );
}

function ProfileLine({ profile }: { profile: EmployeeProfile | null }) {
  if (profile === null) return null;
  const parts: string[] = [];
  if (profile.employeeNumber !== null && profile.employeeNumber !== "") {
    parts.push(`No. ${profile.employeeNumber}`);
  }
  if (profile.employmentStatus !== undefined && profile.employmentStatus !== "") {
    parts.push(profile.employmentStatus);
  }
  if (profile.supervisorStatus !== undefined && profile.supervisorStatus !== "") {
    parts.push(profile.supervisorStatus);
  }
  if (profile.jobTitle !== undefined && profile.jobTitle !== null && profile.jobTitle !== "") {
    parts.push(profile.jobTitle);
  }
  if (
    profile.receptionLocation !== undefined &&
    profile.receptionLocation !== null &&
    profile.receptionLocation !== ""
  ) {
    parts.push(profile.receptionLocation);
  }
  if (parts.length === 0) return null;
  return <span className="text-sm text-muted-foreground">{parts.join(" · ")}</span>;
}

export async function requestEmployees(
  sessionId: string,
  membershipId: string,
): Promise<{ employees: Employee[] } | { error: ListError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/employees`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let body: { outcome?: unknown; employees?: unknown; error?: unknown };
  try {
    body = (await response.json()) as { outcome?: unknown; employees?: unknown; error?: unknown };
  } catch {
    return { error: "unavailable" };
  }
  if (body.outcome === "listed" && Array.isArray(body.employees)) {
    const employees: Employee[] = [];
    for (const item of body.employees) {
      const employee = readEmployee(item);
      if (employee !== null) employees.push(employee);
    }
    return { employees };
  }
  if (body.error === "session") return { error: "session" };
  if (body.error === "business" || body.error === "subscription" || body.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}

async function requestRestore(
  sessionId: string,
  membershipId: string,
  roleId: string,
): Promise<{ outcome: "invited"; mail?: "unsent" } | { error: ActionError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/employees/restore`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId, roleId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let body: { outcome?: unknown; mail?: unknown; error?: unknown };
  try {
    body = (await response.json()) as { outcome?: unknown; mail?: unknown; error?: unknown };
  } catch {
    return { error: "unavailable" };
  }
  if (body.outcome === "invited") {
    return body.mail === "unsent" ? { outcome: "invited", mail: "unsent" } : { outcome: "invited" };
  }
  if (body.error === "role" || body.error === "invitation" || body.error === "session") {
    return { error: body.error };
  }
  if (body.error === "business" || body.error === "subscription" || body.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}

async function requestRoleInvitation(
  sessionId: string,
  membershipId: string,
  roleId: string,
  invitedRole: StaffRole,
  deactivateCurrent: boolean,
): Promise<{ outcome: "invited"; mail?: "unsent" } | { error: ActionError }> {
  const code = roleCode(invitedRole);
  if (code === null) return { error: "role" };
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/employees/change-role`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId,
        membershipId,
        roleId,
        invitedRole: code,
        deactivateCurrent,
      }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let body: { outcome?: unknown; mail?: unknown; error?: unknown };
  try {
    body = (await response.json()) as { outcome?: unknown; mail?: unknown; error?: unknown };
  } catch {
    return { error: "unavailable" };
  }
  if (body.outcome === "invited") {
    return body.mail === "unsent" ? { outcome: "invited", mail: "unsent" } : { outcome: "invited" };
  }
  if (body.error === "role" || body.error === "invitation" || body.error === "session") {
    return { error: body.error };
  }
  if (body.error === "business" || body.error === "subscription" || body.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}

async function requestEmergencyContact(
  sessionId: string,
  membershipId: string,
  roleId: string,
  emergencyContactName: string,
  emergencyContactPhone: string,
): Promise<{ outcome: "updated" } | { error: ActionError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/employees/emergency-contact`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId,
        membershipId,
        roleId,
        emergencyContactName,
        emergencyContactPhone,
      }),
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
  if (body.outcome === "updated") return { outcome: "updated" };
  if (body.error === "role" || body.error === "contact" || body.error === "session") {
    return { error: body.error };
  }
  if (body.error === "business" || body.error === "subscription" || body.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}

async function requestDeactivate(
  sessionId: string,
  membershipId: string,
  roleId: string,
): Promise<{ outcome: "deactivated" } | { error: ActionError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/employees/deactivate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId, roleId }),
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
  if (body.outcome === "deactivated") return { outcome: "deactivated" };
  if (body.error === "role") return { error: "role" };
  if (body.error === "session") return { error: "session" };
  if (body.error === "business" || body.error === "subscription" || body.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}

function readEmployee(value: unknown): Employee | null {
  if (value === null || typeof value !== "object") return null;
  const row = value as {
    membershipId?: unknown;
    userId?: unknown;
    name?: unknown;
    email?: unknown;
    phone?: unknown;
    role?: unknown;
    deactivated?: unknown;
    canDeactivate?: unknown;
    canRestore?: unknown;
    canEditEmergencyContact?: unknown;
    canChangeRole?: unknown;
    profile?: unknown;
  };
  if (
    typeof row.membershipId !== "string" ||
    typeof row.name !== "string" ||
    typeof row.email !== "string" ||
    typeof row.deactivated !== "boolean" ||
    !isStaffRole(row.role)
  ) {
    return null;
  }
  return {
    membershipId: row.membershipId,
    userId: typeof row.userId === "string" ? row.userId : "",
    name: row.name,
    email: row.email,
    phone: typeof row.phone === "string" ? row.phone : null,
    role: row.role,
    deactivated: row.deactivated,
    canDeactivate: row.canDeactivate === true,
    canRestore: row.canRestore === true,
    canEditEmergencyContact: row.canEditEmergencyContact === true,
    canChangeRole: row.canChangeRole === true,
    profile: readProfile(row.profile),
  };
}

function readProfile(value: unknown): EmployeeProfile | null {
  if (value === null || typeof value !== "object") return null;
  const row = value as {
    employeeNumber?: unknown;
    employmentStatus?: unknown;
    supervisorStatus?: unknown;
    jobTitle?: unknown;
    receptionLocation?: unknown;
    startDate?: unknown;
    endDate?: unknown;
    emergencyContactName?: unknown;
    emergencyContactPhone?: unknown;
  };
  return {
    employeeNumber: typeof row.employeeNumber === "string" ? row.employeeNumber : null,
    ...(typeof row.employmentStatus === "string" ? { employmentStatus: row.employmentStatus } : {}),
    ...(typeof row.supervisorStatus === "string" ? { supervisorStatus: row.supervisorStatus } : {}),
    ...(typeof row.jobTitle === "string" ? { jobTitle: row.jobTitle } : {}),
    ...(typeof row.receptionLocation === "string" ? { receptionLocation: row.receptionLocation } : {}),
    ...(typeof row.startDate === "string" || row.startDate === null ? { startDate: row.startDate } : {}),
    ...(typeof row.endDate === "string" || row.endDate === null ? { endDate: row.endDate } : {}),
    emergencyContactName: typeof row.emergencyContactName === "string" ? row.emergencyContactName : null,
    emergencyContactPhone: typeof row.emergencyContactPhone === "string" ? row.emergencyContactPhone : null,
  };
}

function isStaffRole(value: unknown): value is StaffRole {
  return value === "Owner" || value === "Supervisor" || value === "Receptionist" || value === "Cleaner";
}
