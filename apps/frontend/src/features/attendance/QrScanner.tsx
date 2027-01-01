import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { Flashlight, Loader2, SwitchCamera } from "lucide-react";

type ScannerStatus = "loading" | "ready" | "denied" | "unavailable";

type DetectedBarcode = { rawValue?: string };
type BarcodeDetectorLike = { detect: (source: CanvasImageSource) => Promise<DetectedBarcode[]> };

export function QrScanner({
  active,
  paused,
  onDetected,
}: {
  active: boolean;
  paused: boolean;
  onDetected: (value: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const frameRef = useRef<number>(0);
  const lastValueRef = useRef("");
  const pausedRef = useRef(paused);
  const onDetectedRef = useRef(onDetected);
  const [status, setStatus] = useState<ScannerStatus>("loading");
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [torchOn, setTorchOn] = useState(false);
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [canSwitch, setCanSwitch] = useState(false);
  const [resumeKey, setResumeKey] = useState(0);
  pausedRef.current = paused;
  onDetectedRef.current = onDetected;

  useEffect(() => {
    if (!active) {
      stopCamera(streamRef, videoRef, frameRef);
      return;
    }
    let cancelled = false;
    setStatus("loading");
    void startCamera(facing).then((result) => {
      if (cancelled) {
        result.stream?.getTracks().forEach((track) => track.stop());
        return;
      }
      if (result.status !== "ready" || result.stream === undefined) {
        setStatus(result.status);
        return;
      }
      streamRef.current = result.stream;
      const video = videoRef.current;
      if (video !== null) {
        video.srcObject = result.stream;
        void video.play().catch(() => undefined);
      }
      const track = result.stream.getVideoTracks()[0];
      const capabilities = track?.getCapabilities?.() as { torch?: boolean } | undefined;
      setTorchAvailable(capabilities?.torch === true);
      setCanSwitch(result.canSwitch);
      setStatus("ready");
      scanLoop();
    });

    function scanLoop() {
      const video = videoRef.current;
      if (cancelled || video === null) return;
      if (!pausedRef.current && video.readyState >= 2) {
        void readFrame(video).then((value) => {
          if (cancelled || pausedRef.current || value === null || value === lastValueRef.current) return;
          lastValueRef.current = value;
          onDetectedRef.current(value);
        });
      }
      frameRef.current = window.setTimeout(scanLoop, 250);
    }

    function onVisibility() {
      if (document.visibilityState === "hidden") {
        stopCamera(streamRef, videoRef, frameRef);
        setStatus("loading");
        return;
      }
      if (active && streamRef.current === null) {
        setResumeKey((value) => value + 1);
      }
    }
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibility);
      stopCamera(streamRef, videoRef, frameRef);
    };
  }, [active, facing, resumeKey]);

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0];
    if (track === undefined) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorchOn(next);
    } catch {
      setTorchAvailable(false);
    }
  }

  return (
    <div className="relative mx-auto aspect-[4/5] w-full max-w-[420px] overflow-hidden rounded-[22px] bg-slate-900">
      <video ref={videoRef} className="h-full w-full object-cover" playsInline muted autoPlay aria-label="Site QR camera preview" />
      <div className="pointer-events-none absolute inset-0">
        <span className="absolute top-5 left-5 h-10 w-10 rounded-tl-xl border-t-4 border-l-4 border-white" />
        <span className="absolute top-5 right-5 h-10 w-10 rounded-tr-xl border-t-4 border-r-4 border-white" />
        <span className="absolute bottom-5 left-5 h-10 w-10 rounded-bl-xl border-b-4 border-l-4 border-white" />
        <span className="absolute right-5 bottom-5 h-10 w-10 rounded-br-xl border-b-4 border-r-4 border-white" />
        <span className="absolute top-1/2 right-10 left-10 h-0.5 -translate-y-1/2 bg-[#22C55E] motion-safe:animate-pulse" />
      </div>
      {status === "loading" ? (
        <p role="status" className="absolute inset-0 flex items-center justify-center bg-slate-900/70 text-sm text-white">
          <Loader2 aria-hidden="true" className="mr-2 size-4 motion-safe:animate-spin" />
          Starting camera…
        </p>
      ) : null}
      {status === "denied" || status === "unavailable" ? (
        <p role="alert" className="absolute inset-x-4 bottom-4 rounded-xl bg-white/95 px-3 py-2 text-sm text-[#991B1B]">
          {status === "denied"
            ? "Camera permission was denied. Scan the site QR code with your phone camera."
            : "Camera scanning is not available here. Scan the site QR code with your phone camera."}
        </p>
      ) : null}
      <div className="absolute top-3 right-3 flex gap-2">
        {torchAvailable ? (
          <button
            type="button"
            className="inline-flex size-11 items-center justify-center rounded-full bg-black/45 text-white"
            aria-label={torchOn ? "Turn flashlight off" : "Turn flashlight on"}
            onClick={() => void toggleTorch()}
          >
            <Flashlight aria-hidden="true" className="size-5" />
          </button>
        ) : null}
        {canSwitch ? (
          <button
            type="button"
            className="inline-flex size-11 items-center justify-center rounded-full bg-black/45 text-white"
            aria-label="Switch camera"
            onClick={() => setFacing((current) => (current === "environment" ? "user" : "environment"))}
          >
            <SwitchCamera aria-hidden="true" className="size-5" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

async function startCamera(facing: "environment" | "user"): Promise<{
  status: ScannerStatus;
  stream?: MediaStream;
  canSwitch: boolean;
}> {
  if (!window.isSecureContext || navigator.mediaDevices?.getUserMedia === undefined) {
    return { status: "unavailable", canSwitch: false };
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: facing } },
    });
    const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
    const cameras = devices.filter((device) => device.kind === "videoinput");
    return { status: "ready", stream, canSwitch: cameras.length > 1 };
  } catch (error) {
    const denied = error instanceof DOMException && (error.name === "NotAllowedError" || error.name === "SecurityError");
    return { status: denied ? "denied" : "unavailable", canSwitch: false };
  }
}

async function readFrame(video: HTMLVideoElement): Promise<string | null> {
  const detector = barcodeDetector();
  if (detector !== null) {
    try {
      const codes = await detector.detect(video);
      const value = codes[0]?.rawValue?.trim() ?? "";
      if (value !== "") return value;
    } catch {
      // Fall through to the canvas decoder when the browser detector fails.
    }
  }
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  if (canvas.width === 0 || canvas.height === 0) return null;
  const context = canvas.getContext("2d");
  if (context === null) return null;
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const decoded = jsQR(image.data, image.width, image.height, { inversionAttempts: "dontInvert" });
  return decoded?.data?.trim() || null;
}

function barcodeDetector(): BarcodeDetectorLike | null {
  const Detector = (window as Window & { BarcodeDetector?: new (options: { formats: string[] }) => BarcodeDetectorLike }).BarcodeDetector;
  if (Detector === undefined) return null;
  try {
    return new Detector({ formats: ["qr_code"] });
  } catch {
    return null;
  }
}

function stopCamera(
  streamRef: { current: MediaStream | null },
  videoRef: { current: HTMLVideoElement | null },
  frameRef: { current: number },
) {
  window.clearTimeout(frameRef.current);
  streamRef.current?.getTracks().forEach((track) => track.stop());
  streamRef.current = null;
  if (videoRef.current !== null) videoRef.current.srcObject = null;
}
