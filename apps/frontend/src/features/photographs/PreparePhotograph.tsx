import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, ImagePlus } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { shell } from "../../shell";
import { preparePhotograph } from "./prepare-photograph";

type Notice = "prepared" | "pixels" | "large" | "prepare" | "unavailable";

const NOTICES: Record<Exclude<Notice, "prepared">, string> = {
  pixels: "This photograph is too large. Choose another photograph.",
  large: "This photograph is still too large after preparation. Choose another photograph.",
  prepare: "The photograph could not be prepared. Try again or choose another photograph.",
  unavailable: "Photograph preparation is unavailable. Try again.",
};

export function PreparePhotograph() {
  const [file, setFile] = useState<File | null>(null);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [sizeLabel, setSizeLabel] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl !== null) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  return (
    <section className="mx-auto flex w-full max-w-xl flex-col gap-4 px-4 py-8">
      <h1 className="text-2xl font-semibold text-foreground">Prepare a photograph</h1>
      <p className="text-sm text-muted-foreground">
        The photograph is resized on this device and saved here as WebP. It is not uploaded.
      </p>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (file === null || pending) return;
          setPending(true);
          setNotice(null);
          void preparePhotograph(file, shell.apiBaseUrl).then((result) => {
            setPending(false);
            if ("error" in result) {
              setNotice(result.error);
              setSizeLabel(null);
              setPreviewUrl(null);
              return;
            }
            setNotice("prepared");
            setSizeLabel(`${result.photograph.width} by ${result.photograph.height}`);
            setPreviewUrl(URL.createObjectURL(result.photograph.blob));
          });
        }}
      >
        <Label htmlFor="photograph">Photograph</Label>
        <input
          id="photograph"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="text-sm"
          disabled={pending}
          onChange={(event) => {
            setFile(event.target.files?.[0] ?? null);
            setNotice(null);
            setSizeLabel(null);
            setPreviewUrl(null);
          }}
        />
        <Button type="submit" disabled={pending || file === null}>
          <ImagePlus aria-hidden="true" />
          <span>{pending ? "Preparing…" : "Prepare photograph"}</span>
        </Button>
      </form>
      {notice === "prepared" && sizeLabel !== null ? (
        <Alert variant="success" role="status">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription>Prepared a WebP photograph of {sizeLabel}. It has not been uploaded.</AlertDescription>
        </Alert>
      ) : null}
      {notice !== null && notice !== "prepared" ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{NOTICES[notice]}</AlertDescription>
        </Alert>
      ) : null}
      {previewUrl !== null ? (
        <img src={previewUrl} alt="Prepared photograph" className="max-w-full rounded-md border border-border" />
      ) : null}
    </section>
  );
}
