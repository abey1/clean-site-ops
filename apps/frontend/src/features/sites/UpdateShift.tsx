import { useState } from "react";
import { CheckCircle2, Pencil } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { shell } from "../../shell";
import { ShiftForm, type ShiftFormValues } from "./ShiftForm";
import { type ShiftDay } from "./shift-display";

export type EditableShift = {
  id: string;
  shiftName: string;
  days: ShiftDay[];
  plannedStartTime: string;
  expectedDurationMinutes: number;
  effectiveFrom: string;
  effectiveTo: string | null;
};

type UpdateError = "details" | "schedule" | "cancelled" | "future" | "session" | "closed" | "unavailable";

const UPDATE_ERRORS: Record<UpdateError, string> = {
  details: "Check the shift name, days, start time, duration, and dates. Choose at least one day. A shift can last up to 24 hours.",
  schedule: "That shift cannot be changed.",
  cancelled: "This shift is cancelled.",
  future: "This shift has already ended.",
  session: "This session cannot change a shift. Sign in again.",
  closed: "This business cannot change a shift right now.",
  unavailable: "The shift could not be saved. Try again.",
};

export function UpdateShift({
  sessionId,
  membershipId,
  siteName,
  shift,
  onUpdated,
  onCancel,
  startOpen = false,
}: {
  sessionId: string;
  membershipId: string;
  siteName: string;
  shift: EditableShift;
  onUpdated: (shift: EditableShift) => void;
  onCancel?: () => void;
  startOpen?: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<UpdateError | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const errorMessage = error === null ? null : UPDATE_ERRORS[error];

  function closeEditor() {
    if (submitting) return;
    setError(null);
    setOpen(false);
    onCancel?.();
  }

  async function submit(values: ShiftFormValues) {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    setNote(null);
    const result = await requestUpdate({
      sessionId,
      membershipId,
      scheduleId: shift.id,
      shiftName: values.shiftName,
      days: values.days,
      plannedStartTime: values.plannedStartTime,
      expectedDurationMinutes: values.expectedDurationMinutes,
      effectiveFrom: values.effectiveFrom,
      effectiveTo: values.effectiveTo,
    });
    setSubmitting(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setNote("Shift updated successfully.");
    setOpen(false);
    onUpdated(result.shift);
  }

  if (!open) {
    if (startOpen) {
      return note !== null ? (
        <Alert variant="success" role="status">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription>{note}</AlertDescription>
        </Alert>
      ) : null;
    }
    return (
      <div className="flex flex-col gap-2">
        {note !== null ? (
          <Alert variant="success" role="status">
            <CheckCircle2 aria-hidden="true" />
            <AlertDescription>{note}</AlertDescription>
          </Alert>
        ) : null}
        <Button
          type="button"
          variant="outline"
          className="w-full @sm:w-auto @sm:self-start"
          onClick={() => {
            setError(null);
            setOpen(true);
          }}
        >
          <Pencil aria-hidden="true" />
          <span>{`Edit ${shift.shiftName}`}</span>
        </Button>
      </div>
    );
  }

  const form = (
      <ShiftForm
        key={shift.id}
        mode="edit"
        siteName={siteName}
        descriptionName={shift.shiftName}
        initial={{
          shiftName: shift.shiftName,
          days: shift.days,
          plannedStartTime: shift.plannedStartTime,
          expectedDurationMinutes: shift.expectedDurationMinutes,
          effectiveFrom: shift.effectiveFrom,
          effectiveTo: shift.effectiveTo,
        }}
        submitting={submitting}
        banner={errorMessage}
        submitLabel="Save shift"
        submittingLabel="Saving shift…"
        onCancel={closeEditor}
        onDirty={() => setError(null)}
        onSubmit={(values) => void submit(values)}
      />
  );

  return startOpen ? <div className="mt-4 sm:mt-5">{form}</div> : form;
}

async function requestUpdate(input: {
  sessionId: string;
  membershipId: string;
  scheduleId: string;
  shiftName: string;
  days: ShiftDay[];
  plannedStartTime: string;
  expectedDurationMinutes: number;
  effectiveFrom: string;
  effectiveTo: string | null;
}): Promise<{ shift: EditableShift } | { error: UpdateError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/sites/shifts/update`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  } catch {
    return { error: "unavailable" };
  }
  let payload: { outcome?: unknown; shift?: unknown; error?: unknown };
  try {
    payload = (await response.json()) as { outcome?: unknown; shift?: unknown; error?: unknown };
  } catch {
    return { error: "unavailable" };
  }
  if (payload.outcome === "updated") {
    const shift = readShift(payload.shift);
    if (shift !== null) return { shift };
  }
  if (
    payload.error === "details" ||
    payload.error === "schedule" ||
    payload.error === "cancelled" ||
    payload.error === "future" ||
    payload.error === "session"
  ) {
    return { error: payload.error };
  }
  if (payload.error === "business" || payload.error === "subscription" || payload.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}

function readShift(value: unknown): EditableShift | null {
  if (value === null || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (!Array.isArray(record["days"]) || record["days"].length === 0) return null;
  const selected: ShiftDay[] = [];
  for (const day of record["days"]) {
    if (
      day !== "MONDAY" &&
      day !== "TUESDAY" &&
      day !== "WEDNESDAY" &&
      day !== "THURSDAY" &&
      day !== "FRIDAY" &&
      day !== "SATURDAY" &&
      day !== "SUNDAY"
    ) {
      return null;
    }
    selected.push(day);
  }
  if (
    typeof record["id"] !== "string" ||
    typeof record["shiftName"] !== "string" ||
    typeof record["plannedStartTime"] !== "string" ||
    typeof record["expectedDurationMinutes"] !== "number" ||
    typeof record["effectiveFrom"] !== "string"
  ) {
    return null;
  }
  const effectiveTo = record["effectiveTo"];
  if (effectiveTo !== null && typeof effectiveTo !== "string") return null;
  return {
    id: record["id"],
    shiftName: record["shiftName"],
    days: selected,
    plannedStartTime: record["plannedStartTime"],
    expectedDurationMinutes: record["expectedDurationMinutes"],
    effectiveFrom: record["effectiveFrom"],
    effectiveTo,
  };
}
