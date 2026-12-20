import { useEffect, useState } from "react";

import { CHECK_IN_ERRORS, requestCheckIn } from "../attendance/attendance-api";
import { forgetPendingSiteQr, rememberPendingSiteQr, safeAppPath } from "../attendance/pending-qr";
import { restoreSession } from "../sign-in/session-refresh";
import { PublicSitePage } from "./PublicSitePage";

export function QrLanding({ token }: { token: string }) {
  const [mode, setMode] = useState<"loading" | "public" | "checking" | "failed">("loading");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function open() {
      if (document.visibilityState !== "visible") {
        setMode("public");
        return;
      }
      const restored = await restoreSession();
      if (cancelled) return;
      if (restored.outcome !== "signed-in" || restored.membership.role !== "Cleaner") {
        setMode("public");
        return;
      }
      setMode("checking");
      const result = await requestCheckIn(restored.membership.sessionId, restored.membership.membershipId, token);
      if (cancelled) return;
      if ("error" in result) {
        if (result.error === "choice") {
          rememberPendingSiteQr(token);
          window.location.assign(safeAppPath("/"));
          return;
        }
        setMessage(CHECK_IN_ERRORS[result.error]);
        setMode("failed");
        return;
      }
      forgetPendingSiteQr();
      window.location.assign(safeAppPath("/"));
    }
    void open();
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (mode === "loading" || mode === "checking") {
    return (
      <p role="status" className="px-4 py-8 text-sm text-[#64748B]">
        {mode === "checking" ? "Verifying site and starting your shift..." : "Opening the site code…"}
      </p>
    );
  }

  return (
    <div>
      {mode === "failed" && message !== null ? (
        <p role="alert" className="mx-auto max-w-md px-4 pt-6 text-sm text-[#991B1B]">{message}</p>
      ) : null}
      <PublicSitePage
        token={token}
        cleanerSignIn={() => {
          rememberPendingSiteQr(token);
          window.location.assign(safeAppPath("/"));
        }}
      />
    </div>
  );
}
