import { useEffect, useState } from "react";
import { Loader2, ShieldCheck } from "lucide-react";

import { AnnouncementBanner } from "@/components/ui/announcement-banner";
import { CHECK_IN_ERRORS, requestCheckIn, type CheckInChoice, type OpenAttendance } from "./attendance-api";
import { QrScanner } from "./QrScanner";
import { forgetPendingSiteQr, readPendingSiteQr } from "./pending-qr";
import { siteTokenFromScan } from "./site-token";

export function CleanerScanScreen({
  sessionId,
  membershipId,
  onCheckedIn,
}: {
  sessionId: string;
  membershipId: string;
  onCheckedIn: (attendance: Omit<OpenAttendance, "timezone">) => void;
}) {
  const [pending, setPending] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [choices, setChoices] = useState<CheckInChoice[] | null>(null);
  const [pendingToken, setPendingToken] = useState("");

  async function submit(raw: string, assignmentId?: string) {
    if (pending) return;
    const token = siteTokenFromScan(raw) ?? (raw.trim() === "" ? null : raw.trim());
    if (token === null) {
      setError("That code is not a site QR code. Scan the physical site QR code.");
      return;
    }
    setPending(true);
    setError(null);
    setSuccess(null);
    setPendingToken(token);
    const result = await requestCheckIn(sessionId, membershipId, token, assignmentId);
    if ("error" in result) {
      setPending(false);
      if (result.error === "choice" && result.assignments !== undefined) {
        setChoices(result.assignments);
        return;
      }
      setChoices(null);
      setError(CHECK_IN_ERRORS[result.error === "choice" ? "unavailable" : result.error]);
      return;
    }
    setChoices(null);
    forgetPendingSiteQr();
    setSuccess(`Checked in at ${result.attendance.siteName}.`);
    window.setTimeout(() => onCheckedIn(result.attendance), 700);
  }

  useEffect(() => {
    const pendingQr = readPendingSiteQr();
    if (pendingQr === null) return;
    void submit(pendingQr);
  }, []);

  return (
    <section className="mx-auto flex w-full max-w-lg flex-col gap-4">
      <div className="text-center">
        <h1 className="text-[26px] font-semibold tracking-tight text-[#0F172A]">Scan site QR code</h1>
        <p className="mt-1 text-sm leading-5 text-[#64748B]">Scan the QR code at your assigned site to check in and start your shift.</p>
      </div>
      <QrScanner active={!pending && success === null} paused={pending || success !== null} onDetected={(value) => void submit(value)} />
      {pending ? (
        <p role="status" className="text-center text-sm font-medium text-[#0F172A]">
          Verifying site and starting your shift...
        </p>
      ) : null}
      {success !== null ? (
        <AnnouncementBanner variant="success" title="Checked in" description={success} />
      ) : null}
      {error !== null ? (
        <AnnouncementBanner variant="error" title="Check-in was not completed" description={error} />
      ) : null}
      {choices !== null ? (
        <div className="rounded-[16px] border border-[#E2E8F0] bg-white p-4">
          <p className="text-sm font-semibold text-[#0F172A]">Choose the shift to start</p>
          <div className="mt-3 flex flex-col gap-2">
            {choices.map((choice) => (
              <button
                key={choice.id}
                type="button"
                className="flex min-h-11 items-center justify-between rounded-xl border border-[#E2E8F0] px-3 py-2 text-left text-sm"
                disabled={pending}
                onClick={() => void submit(pendingToken, choice.id)}
              >
                <span>
                  {choice.shiftName}
                  {choice.plannedStartTime === null ? "" : ` · ${choice.plannedStartTime}`}
                </span>
                <span className="text-[#64748B]">{choice.expectedDurationMinutes} min</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <AnnouncementBanner
        variant="info"
        title="Automatic check-in"
        description="Once a valid site QR is scanned, you'll be checked in automatically and taken to your shift dashboard."
        icon={<ShieldCheck aria-hidden="true" className="size-5" />}
      />
    </section>
  );
}
