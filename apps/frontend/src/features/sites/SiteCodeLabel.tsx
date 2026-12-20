import { useEffect, useState } from "react";
import { Check, Copy, Download, Printer, QrCode } from "lucide-react";
import { toString as renderQrSvg } from "qrcode";

type LabelKind = "current" | "replacement";
type LabelStatus = "ACTIVE" | "PENDING" | "RETIRED" | "DAMAGED";

/**
 * Draws the site QR in the browser. The code stays available on the site.
 * The image opens the public cleaning-report page. The text is the check-in code.
 */
export function SiteCodeLabel({
  siteName,
  token,
  kind,
  labelStatus,
  siteActive,
}: {
  siteName: string;
  token: string;
  kind: LabelKind;
  labelStatus: LabelStatus;
  siteActive: boolean;
}) {
  const [svg, setSvg] = useState<string | null>(null);
  const [printError, setPrintError] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const reportUrl = `${window.location.origin}/report/${encodeURIComponent(token)}`;
  const activeAppearance = kind === "current" && labelStatus === "ACTIVE" && siteActive;
  const pendingAppearance = kind === "replacement" || labelStatus === "PENDING";

  useEffect(() => {
    let cancelled = false;
    void renderQrSvg(reportUrl, {
      type: "svg",
      margin: 2,
      width: 320,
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

  useEffect(() => {
    if (copyState === "idle") return;
    const timer = window.setTimeout(() => setCopyState("idle"), 2000);
    return () => window.clearTimeout(timer);
  }, [copyState]);

  const detail =
    kind === "replacement"
      ? `Replacement code for ${siteName}. The current code stays active until you confirm this one.`
      : `Site code for ${siteName}. You can print it again from this page.`;
  const title = kind === "replacement" ? "Replacement site code" : "Site QR code";

  async function copyCode() {
    const copied = await copySiteCode(token);
    setCopyState(copied ? "copied" : "failed");
  }

  return (
    <article
      className={
        activeAppearance
          ? "rounded-[14px] border border-[#86DDB4] bg-[#F0FDF7] p-5 text-[#0F172A] sm:p-7"
          : pendingAppearance
            ? "rounded-[14px] border border-[#FDE68A] bg-[#FFFBEB] p-5 text-[#0F172A] sm:p-7"
            : "rounded-[14px] border border-[#E2E8F0] bg-white p-5 text-[#0F172A] sm:p-7"
      }
    >
      <div className="grid items-center gap-6 md:grid-cols-[minmax(280px,35%)_minmax(0,1fr)] md:gap-8">
        <div className="order-1 flex min-w-0 items-start gap-3 md:order-2 md:col-start-2 md:row-start-1">
          <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-[12px] bg-[#D1FAE5] text-[#008A45]">
            <QrCode aria-hidden="true" className="size-7" />
          </span>
          <div className="min-w-0">
            <h3 className="text-[22px] font-semibold text-[#0F172A] sm:text-2xl">{title}</h3>
            <div className="mt-2">
              <QrStatusPill status={labelStatus} />
            </div>
          </div>
        </div>
        <div className="order-2 flex justify-center md:order-1 md:col-start-1 md:row-span-2 md:row-start-1 md:self-center">
          {svg !== null ? (
            <div
              className="aspect-square w-full max-w-[320px] rounded-[12px] border border-[#E2E8F0] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.06)] sm:p-5 [&_svg]:h-auto [&_svg]:w-full"
              role="img"
              aria-label={`QR code for ${siteName}`}
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          ) : (
            <p className="text-sm text-[#64748B]">The QR image could not be drawn.</p>
          )}
        </div>
        <div className="order-3 flex min-w-0 flex-col md:order-3 md:col-start-2 md:row-start-2">
          <p className="text-[15px] leading-6 text-[#334155]">{detail}</p>
          <p className="mt-4 text-sm font-medium text-[#0F172A]">Site code</p>
          <div className="mt-2 flex min-h-12 items-center gap-2 rounded-[10px] border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 sm:px-4">
            <p className="min-w-0 flex-1 break-all font-mono text-[14px] leading-6 text-[#0F172A] sm:text-[15px]">{token}</p>
            <button
              type="button"
              aria-label="Copy site code"
              title={copyState === "copied" ? "Copied" : "Copy site code"}
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-[#334155] hover:bg-[#E2E8F0] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:outline-none"
              onClick={() => void copyCode()}
            >
              {copyState === "copied" ? (
                <Check aria-hidden="true" className="size-5 text-[#008A45]" />
              ) : (
                <Copy aria-hidden="true" className="size-5" />
              )}
            </button>
          </div>
          {copyState === "copied" ? (
            <p role="status" className="mt-2 text-sm text-[#008A45]">Site code copied to clipboard.</p>
          ) : null}
          {copyState === "failed" ? (
            <p role="alert" className="mt-2 text-sm text-[#991B1B]">The site code could not be copied. Copy it manually.</p>
          ) : null}
          <p className="mt-4 text-[15px] leading-6 text-[#64748B]">
            Scanning the image opens the site code. A signed-in cleaner can check in from that page. Type the code above to check in.
          </p>
          {printError !== null ? (
            <p role="alert" className="mt-3 text-sm text-[#991B1B]">
              {printError}
            </p>
          ) : null}
          <div className="mt-5 flex flex-wrap gap-3">
            <button
              type="button"
              disabled={svg === null}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-[10px] bg-[#009E60] px-6 text-[15px] font-semibold text-white hover:bg-[#008552] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-[#86DDB4]"
              onClick={() => downloadSiteCode({ siteName, kind, svg: svg ?? "" })}
            >
              <Download aria-hidden="true" className="size-5" />
              <span>Download</span>
            </button>
            <button
              type="button"
              disabled={svg === null}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-[10px] border border-[#CBD5E1] bg-white px-6 text-[15px] font-semibold text-[#0F172A] hover:bg-[#F1F5F9] focus-visible:ring-2 focus-visible:ring-[#009E60] focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:text-[#94A3B8]"
              onClick={() => {
                const printed = printSiteCode({ siteName, token, kind, svg: svg ?? "" });
                setPrintError(printed ? null : "The print window was blocked. Allow pop-ups for this site and try again.");
              }}
            >
              <Printer aria-hidden="true" className="size-5" />
              <span>{kind === "replacement" ? "Print replacement code" : "Print"}</span>
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

function QrStatusPill({ status }: { status: LabelStatus }) {
  if (status === "ACTIVE") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#D1FAE5] px-2.5 py-1 text-[13px] font-medium text-[#008A45]">
        <span className="inline-flex size-4 items-center justify-center rounded-full bg-[#008A45] text-white">
          <Check aria-hidden="true" className="size-3" />
        </span>
        Active
      </span>
    );
  }
  if (status === "PENDING") {
    return (
      <span className="inline-flex items-center rounded-full bg-[#FEF3C7] px-2.5 py-1 text-[13px] font-medium text-[#92400E]">
        Pending
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-[#F1F5F9] px-2.5 py-1 text-[13px] font-medium text-[#475569]">
      {status === "DAMAGED" ? "Damaged" : "Retired"}
    </span>
  );
}

async function copySiteCode(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText !== undefined) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fall through to the manual copy path when the Clipboard API is blocked.
  }
  const field = document.createElement("textarea");
  field.value = value;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.left = "-9999px";
  document.body.appendChild(field);
  field.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    document.body.removeChild(field);
  }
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
    svg { width: 280px; height: 280px; }
  </style>
</head>
<body>
  <h1>CleanProf</h1>
  <p>${escapeHtml(input.siteName)}</p>
  <h2>${escapeHtml(title)}</h2>
  ${image}
  <p class="code">${escapeHtml(input.token)}</p>
  <p>Scan the image to open the site code. Type the code to check in.</p>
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
