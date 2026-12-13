import { useEffect, useState } from "react";
import { AlertCircle } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { shell } from "../../shell";

type PageState =
  | { status: "loading" }
  | { status: "open"; siteName: string }
  | { status: "label" }
  | { status: "unavailable" };

export function PublicSitePage({ token }: { token: string }) {
  const [page, setPage] = useState<PageState>({ status: "loading" });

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
      <a href="/" className="text-sm font-medium text-foreground underline">
        Staff sign in
      </a>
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
        <form className="flex flex-col gap-3" onSubmit={(event) => event.preventDefault()}>
          <p role="status" className="text-sm text-foreground">{page.siteName}</p>
          <Label htmlFor="report-type">Report type</Label>
          <select id="report-type" name="reportType" className="h-11 rounded-md border border-input bg-input-background px-3.5 text-base" defaultValue="CLEANING_ATTENTION">
            <option value="CLEANING_ATTENTION">Cleaning needs attention</option>
            <option value="CLEANING_RELATED_HAZARD">Cleaning-related hazard</option>
          </select>
          <Label htmlFor="report-description">Description</Label>
          <textarea id="report-description" name="description" required className="min-h-28 rounded-md border border-input bg-input-background px-3.5 py-2 text-base" />
          <Label htmlFor="report-location">Location</Label>
          <Input id="report-location" name="locationDetail" autoComplete="off" />
          <Label htmlFor="report-name">Name</Label>
          <Input id="report-name" name="reporterName" autoComplete="name" />
          <Label htmlFor="report-email">Email</Label>
          <Input id="report-email" name="reporterEmail" type="email" autoComplete="email" />
          <Label htmlFor="report-phone">Phone</Label>
          <Input id="report-phone" name="reporterPhone" type="tel" autoComplete="tel" />
        </form>
      ) : null}
    </section>
  );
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
