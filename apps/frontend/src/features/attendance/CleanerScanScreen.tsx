import { useEffect, useState } from "react";
import { Keyboard, Loader2, ShieldCheck } from "lucide-react";

import { AnnouncementBanner } from "@/components/ui/announcement-banner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  const [manual, setManual] = useState(false);
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [choices, setChoices] = useState<CheckInChoice[] | null>(null);
  const [pendingToken, setPendingToken] = useState("");

  async function submit(raw: string, assignmentId?: string) {
    if (pending) return;
    const token = siteTokenFromScan(raw);
    if (token === null) {
      setError("That code is not a site QR code. Enter the printed site code.");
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
      {manual ? (
        <form
          className="flex flex-col gap-3 rounded-[16px] border border-[#E2E8F0] bg-white p-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit(code);
          }}
        >
          <Label htmlFor="manual-site-code">Printed site code</Label>
          <Input
            id="manual-site-code"
            name="siteCode"
            autoComplete="off"
            spellCheck={false}
            value={code}
            disabled={pending}
            onChange={(event) => setCode(event.target.value)}
          />
          <p className="text-sm text-[#64748B]">Enter the printed site code, not the short site identifier such as BAO-1.</p>
          <Button type="submit" disabled={pending || code.trim() === ""}>
            {pending ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
            <span>{pending ? "Verifying site and starting your shift..." : "Check in"}</span>
          </Button>
          <Button type="button" variant="outline" disabled={pending} onClick={() => setManual(false)}>
            Return to scanner
          </Button>
        </form>
      ) : (
        <QrScanner active={!pending && success === null} paused={pending || success !== null} onDetected={(value) => void submit(value)} />
      )}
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
      {manual ? null : (
        <button
          type="button"
          className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-[12px] border border-[#009E60] bg-white text-[15px] font-semibold text-[#047857]"
          onClick={() => {
            setManual(true);
            setError(null);
          }}
        >
          <Keyboard aria-hidden="true" className="size-5" />
          Enter site code instead
        </button>
      )}
    </section>
  );
}
