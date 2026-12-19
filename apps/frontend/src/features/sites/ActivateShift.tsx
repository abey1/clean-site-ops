import { useEffect, useId, useState } from "react";
import { Loader2, Play } from "lucide-react";

import { shell } from "../../shell";

type ActivateError = "schedule" | "inactive" | "active" | "ended" | "session" | "closed" | "unavailable";

const ACTIVATE_ERRORS: Record<ActivateError, string> = {
  schedule: "That shift cannot be activated.",
  inactive: "Activate the site before activating this shift.",
  active: "This shift is already active.",
  ended: "This shift has already ended.",
  session: "This session cannot activate a shift. Sign in again.",
  closed: "This business cannot activate a shift right now.",
  unavailable: "The shift could not be activated. Try again.",
};

export function ActivateShift({
  sessionId,
  membershipId,
  siteId,
  scheduleId,
  shiftName,
  menuOpen,
  confirming,
  disabled,
  disabledReason,
  onConfirmingChange,
  onActivated,
}: {
  sessionId: string;
  membershipId: string;
  siteId: string;
  scheduleId: string;
  shiftName: string;
  menuOpen: boolean;
  confirming: boolean;
  disabled: boolean;
  disabledReason: string | null;
  onConfirmingChange: (confirming: boolean) => void;
  onActivated: () => void;
}) {
  const titleId = useId();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ActivateError | null>(null);
  const errorMessage = error === null ? null : ACTIVATE_ERRORS[error];

  useEffect(() => {
    if (!confirming) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape" && !submitting) {
        onConfirmingChange(false);
        setError(null);
      }
    }
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [confirming, submitting]);

  async function activate() {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    const result = await requestActivate(sessionId, membershipId, siteId, scheduleId);
    setSubmitting(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    onConfirmingChange(false);
    onActivated();
  }

  return (
    <>
      {menuOpen ? (
        <button
          type="button"
          role="menuitem"
          title={disabledReason ?? undefined}
          className="flex w-full items-center gap-2 rounded-lg bg-[#E8FAF1] px-3 py-2.5 text-left text-[14px] font-medium text-[#008A45] hover:bg-[#D1FAE5] disabled:cursor-not-allowed disabled:bg-[#F8FAFC] disabled:text-[#94A3B8] disabled:hover:bg-[#F8FAFC]"
          disabled={disabled || submitting}
          onClick={() => {
            if (disabled) return;
            setError(null);
            onConfirmingChange(true);
          }}
        >
          <Play aria-hidden="true" className={disabled ? "size-[18px]" : "size-[18px] text-[#009E60]"} />
          Activate shift
        </button>
      ) : null}
      {confirming ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/30 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className="w-full max-w-md rounded-[12px] border border-[#E2E8F0] bg-white p-5 shadow-lg"
          >
            <h2 id={titleId} className="text-lg font-semibold text-[#0F172A]">Activate shift?</h2>
            <p className="mt-2 text-sm text-[#475569]">
              {`Are you sure you want to activate the ${shiftName} shift? The shift will become active again using its existing schedule.`}
            </p>
            {errorMessage !== null ? (
              <p role="alert" className="mt-3 text-sm text-[#DC2626]">{errorMessage}</p>
            ) : null}
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                className="inline-flex h-10 items-center justify-center rounded-lg border border-[#CBD5E1] bg-white px-4 text-sm font-medium text-[#0F172A] hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-[#94A3B8]"
                disabled={submitting}
                onClick={() => {
                onConfirmingChange(false);
                setError(null);
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#009E60] px-4 text-sm font-medium text-white hover:bg-[#008552] disabled:cursor-not-allowed disabled:bg-[#86DDB4]"
                disabled={submitting}
                onClick={() => void activate()}
              >
                {submitting ? <Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" /> : <Play aria-hidden="true" className="size-4" />}
                {submitting ? "Activating…" : "Activate shift"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

async function requestActivate(
  sessionId: string,
  membershipId: string,
  siteId: string,
  scheduleId: string,
): Promise<{ outcome: "activated" } | { error: ActivateError }> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/sites/shifts/activate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, membershipId, siteId, scheduleId }),
    });
  } catch {
    return { error: "unavailable" };
  }
  let payload: { outcome?: unknown; error?: unknown };
  try {
    payload = (await response.json()) as { outcome?: unknown; error?: unknown };
  } catch {
    return { error: "unavailable" };
  }
  if (payload.outcome === "activated") return { outcome: "activated" };
  if (
    payload.error === "schedule" ||
    payload.error === "inactive" ||
    payload.error === "active" ||
    payload.error === "ended" ||
    payload.error === "session"
  ) {
    return { error: payload.error };
  }
  if (payload.error === "business" || payload.error === "subscription" || payload.error === "forbidden") {
    return { error: "closed" };
  }
  return { error: "unavailable" };
}
