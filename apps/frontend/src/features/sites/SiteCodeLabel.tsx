import { useEffect, useState } from "react";
import { Download, Printer } from "lucide-react";
import { toString as renderQrSvg } from "qrcode";

import { Button } from "@/components/ui/button";

type LabelKind = "current" | "replacement";

/**
 * Draws the site QR in the browser. The code stays available on the site.
 * The image opens the public cleaning-report page. The text is the check-in code.
 */
export function SiteCodeLabel({
  siteName,
  token,
  kind,
}: {
  siteName: string;
  token: string;
  kind: LabelKind;
}) {
  const [svg, setSvg] = useState<string | null>(null);
  const [printError, setPrintError] = useState<string | null>(null);
  const reportUrl = `${window.location.origin}/report/${encodeURIComponent(token)}`;

  useEffect(() => {
    let cancelled = false;
    void renderQrSvg(reportUrl, {
      type: "svg",
      margin: 1,
      width: 220,
      errorCorrectionLevel: "M",
    })
      .then((markup) => {
        const image = safeQrSvg(markup);
        if (!cancelled) setSvg(image);
      })
      .catch(() => {
        if (!cancelled) setSvg(null);
      });
    return () => {
      cancelled = true;
    };
  }, [reportUrl]);

  const detail =
    kind === "replacement"
      ? `Replacement code for ${siteName}. The current code stays active until you confirm this one.`
      : `Site code for ${siteName}. You can print it again from this page.`;

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <p className="text-sm text-foreground">{detail}</p>
      {svg !== null ? (
        <div
          className="w-[220px] bg-white p-2"
          role="img"
          aria-label={`QR code for ${siteName}`}
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      ) : (
        <p className="text-sm text-muted-foreground">The QR image could not be drawn.</p>
      )}
      <p className="break-all font-mono text-sm text-foreground">{token}</p>
      <p className="text-sm text-muted-foreground">
        Scanning the image opens the cleaning report. Type the code above to check in.
      </p>
      {printError !== null ? (
        <p role="alert" className="text-sm text-destructive-foreground">
          {printError}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={svg === null}
          onClick={() => downloadSiteCode({ siteName, kind, svg: svg ?? "" })}
        >
          <Download aria-hidden="true" />
          <span>Download</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={svg === null}
          onClick={() => {
            const printed = printSiteCode({ siteName, token, kind, svg: svg ?? "" });
            setPrintError(printed ? null : "The print window was blocked. Allow pop-ups for this site and try again.");
          }}
        >
          <Printer aria-hidden="true" />
          <span>{kind === "replacement" ? "Print replacement code" : "Print"}</span>
        </Button>
      </div>
    </div>
  );
}

function downloadSiteCode(input: { siteName: string; kind: LabelKind; svg: string }): void {
  const image = safeQrSvg(input.svg);
  if (image === null) return;
  const blob = new Blob([image], { type: "image/svg+xml" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  const label = input.kind === "replacement" ? "replacement-code" : "site-code";
  link.download = `${label}-${input.siteName.replace(/[^\w.-]+/g, "-").toLowerCase()}.svg`;
  link.click();
  URL.revokeObjectURL(url);
}

function printSiteCode(input: { siteName: string; token: string; kind: LabelKind; svg: string }): boolean {
  const image = safeQrSvg(input.svg);
  if (image === null) return false;
  const popup = window.open("", "site-code-print", "width=480,height=720");
  if (popup === null) return false;
  const title = input.kind === "replacement" ? "Replacement site code" : "Site code";
  const note =
    input.kind === "replacement"
      ? "The current code stays active until this replacement is confirmed."
      : "Use the same code on every copy for this site.";
  popup.document.open();
  popup.document.write(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)} · ${escapeHtml(input.siteName)}</title>
  <style>
    body { margin: 24px; color: #0f172a; font-family: system-ui, sans-serif; }
    h1 { font-size: 18px; margin: 0 0 4px; }
    h2 { font-size: 16px; font-weight: 600; margin: 16px 0 8px; }
    p { margin: 8px 0; font-size: 14px; }
    .code { font-family: ui-monospace, monospace; word-break: break-all; }
  </style>
</head>
<body>
  <h1>CleanProf</h1>
  <p>${escapeHtml(input.siteName)}</p>
  <h2>${escapeHtml(title)}</h2>
  ${image}
  <p class="code">${escapeHtml(input.token)}</p>
  <p>Scan the image to open the cleaning report. Type the code to check in.</p>
  <p>${escapeHtml(note)}</p>
</body>
</html>`);
  popup.document.close();
  popup.focus();
  popup.print();
  return true;
}

function safeQrSvg(markup: string): string | null {
  const image = markup.replace(/^\s*<\?xml[^>]*>\s*/i, "").trim();
  if (!image.startsWith("<svg") || !image.endsWith("</svg>")) return null;
  if (/<script|javascript:|on\w+=/i.test(image)) return null;
  return image;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
