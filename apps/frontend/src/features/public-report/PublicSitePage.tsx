import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { preparePhotograph } from "../photographs/prepare-photograph";
import { browserStorageUrl, shell } from "../../shell";

type PageState =
  | { status: "loading" }
  | { status: "open"; siteName: string }
  | { status: "label" }
  | { status: "unavailable" };

export function PublicSitePage({ token, cleanerSignIn }: { token: string; cleanerSignIn?: () => void }) {
  const [page, setPage] = useState<PageState>({ status: "loading" });
  const [reportType, setReportType] = useState("CLEANING_ATTENTION");
  const [description, setDescription] = useState("");
  const [locationDetail, setLocationDetail] = useState("");
  const [reporterName, setReporterName] = useState("");
  const [reporterEmail, setReporterEmail] = useState("");
  const [reporterPhone, setReporterPhone] = useState("");
  const [photographs, setPhotographs] = useState<File[]>([]);
  const [added, setAdded] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<"received" | "report" | "limit" | "unavailable" | "count" | "photograph" | null>(null);

  useEffect(() => {
    let cancelled = false;
    void requestSite(token).then((result) => {
      if (!cancelled) setPage(result);
    });
    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <section className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-8">
      <h1 className="text-2xl font-semibold text-foreground">Cleaning report</h1>
      <p role="status" className="text-sm text-muted-foreground">
        This is not an emergency service. If someone is in danger, contact emergency services.
      </p>
      {cleanerSignIn === undefined ? (
        <a href="/" className="text-sm font-medium text-foreground underline">
          Staff sign in
        </a>
      ) : (
        <button type="button" className="text-left text-sm font-medium text-foreground underline" onClick={cleanerSignIn}>
          Cleaner sign in
        </button>
      )}
      {page.status === "loading" ? (
        <p role="status" className="text-sm text-muted-foreground">Opening the site code…</p>
      ) : null}
      {page.status === "label" ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>This site code cannot be used.</AlertDescription>
        </Alert>
      ) : null}
      {page.status === "unavailable" ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>The site code could not be opened. Try again.</AlertDescription>
        </Alert>
      ) : null}
      {page.status === "open" ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (submitting || description.trim() === "") return;
            setSubmitting(true);
            setNotice(null);
            void sendReport({
              token,
              reportType,
              description: description.trim(),
              locationDetail,
              reporterName,
              reporterEmail,
              reporterPhone,
              photographs,
            }).then((result) => {
              setSubmitting(false);
              if (result === "received" || result === "photograph") {
                setAdded(photographs.length);
                setDescription("");
                setLocationDetail("");
                setReporterName("");
                setReporterEmail("");
                setReporterPhone("");
                setPhotographs([]);
              }
              setNotice(result);
            });
          }}
        >
          <p role="status" className="text-sm text-foreground">{page.siteName}</p>
          <Label htmlFor="report-type">Report type</Label>
          <select id="report-type" name="reportType" className="h-11 rounded-md border border-input bg-input-background px-3.5 text-base" value={reportType} disabled={submitting} onChange={(event) => setReportType(event.target.value)}>
            <option value="CLEANING_ATTENTION">Cleaning needs attention</option>
            <option value="CLEANING_RELATED_HAZARD">Cleaning-related hazard</option>
          </select>
          <Label htmlFor="report-description">Description</Label>
          <textarea id="report-description" name="description" required value={description} disabled={submitting} onChange={(event) => setDescription(event.target.value)} className="min-h-28 rounded-md border border-input bg-input-background px-3.5 py-2 text-base" />
          <Label htmlFor="report-location">Location</Label>
          <Input id="report-location" name="locationDetail" autoComplete="off" value={locationDetail} disabled={submitting} onChange={(event) => setLocationDetail(event.target.value)} />
          <Label htmlFor="report-name">Name</Label>
          <Input id="report-name" name="reporterName" autoComplete="name" value={reporterName} disabled={submitting} onChange={(event) => setReporterName(event.target.value)} />
          <Label htmlFor="report-email">Email</Label>
          <Input id="report-email" name="reporterEmail" type="email" autoComplete="email" value={reporterEmail} disabled={submitting} onChange={(event) => setReporterEmail(event.target.value)} />
          <Label htmlFor="report-phone">Phone</Label>
          <Input id="report-phone" name="reporterPhone" type="tel" autoComplete="tel" value={reporterPhone} disabled={submitting} onChange={(event) => setReporterPhone(event.target.value)} />
          <Label htmlFor="report-photographs">Photographs</Label>
          <Input id="report-photographs" name="photographs" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={submitting} onChange={(event) => {
            const selected = [...(event.target.files ?? [])];
            setPhotographs(selected.slice(0, 3));
            setNotice(selected.length > 3 ? "count" : null);
          }} />
          {notice === "received" ? (
            <Alert variant="success" role="status">
              <CheckCircle2 aria-hidden="true" />
              <AlertDescription>
                Your report has been received. You do not need to leave your name.
                {added === 0 ? "" : ` ${added} WebP photograph${added === 1 ? " was" : "s were"} added.`}
              </AlertDescription>
            </Alert>
          ) : null}
          {notice === "report" || notice === "limit" || notice === "unavailable" || notice === "count" || notice === "photograph" ? (
            <Alert variant="destructive" role="alert">
              <AlertCircle aria-hidden="true" />
              <AlertDescription>
                {notice === "report"
                  ? "The report needs a description before it can be sent."
                  : notice === "limit"
                    ? "Too many reports were sent from this page. Wait and try again."
                    : notice === "count"
                      ? "Only three photographs can be added."
                      : notice === "photograph"
                        ? "The report was received. A photograph could not be uploaded."
                        : "The report could not be sent. Try again."}
              </AlertDescription>
            </Alert>
          ) : null}
          <Button type="submit" disabled={submitting || description.trim() === ""}>
            {submitting ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
            <span>{submitting ? "Sending…" : "Send report"}</span>
          </Button>
        </form>
      ) : null}
    </section>
  );
}

async function sendReport(body: {
  token: string;
  reportType: string;
  description: string;
  locationDetail: string;
  reporterName: string;
  reporterEmail: string;
  reporterPhone: string;
  photographs: File[];
}): Promise<"received" | "report" | "limit" | "unavailable" | "count" | "photograph"> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/public/reports`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: body.token,
        reportType: body.reportType,
        description: body.description,
        locationDetail: body.locationDetail,
        reporterName: body.reporterName,
        reporterEmail: body.reporterEmail,
        reporterPhone: body.reporterPhone,
      }),
    });
  } catch {
    return "unavailable";
  }
  let payload: { outcome?: unknown; error?: unknown; uploadToken?: unknown };
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    return "unavailable";
  }
  if (payload.outcome !== "received") {
    if (payload.error === "limit") return "limit";
    if (payload.error === "report" || payload.error === "label") return "report";
    return "unavailable";
  }
  let uploadToken = typeof payload.uploadToken === "string" ? payload.uploadToken : "";
  for (const file of body.photographs) {
    if (uploadToken === "") return "photograph";
    const prepared = await preparePhotograph(file, shell.apiBaseUrl);
    if ("error" in prepared) return "photograph";
    const uploaded = await authorisePhotograph(uploadToken);
    if (uploaded === null) return "photograph";
    const stored = await fetch(browserStorageUrl(uploaded.uploadUrl), {
      method: "PUT",
      headers: { "x-ms-blob-type": "BlockBlob", "Content-Type": "image/webp" },
      body: prepared.photograph.blob,
    });
    if (!stored.ok) return "photograph";
    uploadToken = uploaded.uploadToken;
  }
  return "received";
}

async function authorisePhotograph(uploadToken: string): Promise<{ uploadUrl: string; uploadToken: string } | null> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/public/uploads`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ uploadToken }),
    });
  } catch {
    return null;
  }
  let payload: { outcome?: unknown; uploadUrl?: unknown; uploadToken?: unknown };
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    return null;
  }
  if (payload.outcome !== "authorised" || typeof payload.uploadUrl !== "string" || typeof payload.uploadToken !== "string") {
    return null;
  }
  return { uploadUrl: payload.uploadUrl, uploadToken: payload.uploadToken };
}

async function requestSite(token: string): Promise<PageState> {
  let response: Response;
  try {
    response = await fetch(`${shell.apiBaseUrl}/public/site`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
  } catch {
    return { status: "unavailable" };
  }
  let payload: { outcome?: unknown; siteName?: unknown; error?: unknown };
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    return { status: "unavailable" };
  }
  if (payload.outcome === "open" && typeof payload.siteName === "string") {
    return { status: "open", siteName: payload.siteName };
  }
  if (payload.error === "label") return { status: "label" };
  return { status: "unavailable" };
}
