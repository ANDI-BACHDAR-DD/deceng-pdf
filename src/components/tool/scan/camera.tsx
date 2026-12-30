"use client";

import { AnimatePresence, motion } from "framer-motion";
import { SwitchCamera, X, Zap, ZapOff } from "lucide-react";
import { Dialog } from "radix-ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { FilePicker } from "@/components/tray/file-picker";
import { Button } from "@/components/ui/button";
import { makeCanvas, release, toBlob } from "@/lib/image/canvas";
import { findPageShares } from "@/lib/scan/detect";
import type { Quad } from "@/lib/scan/geometry";
import { SPRING } from "@/lib/utils";

type Problem = "denied" | "missing" | "busy";
/** Torch is in Chrome on Android, but not yet in the types of TypeScript. */
type TorchTrack = Omit<MediaStreamTrack, "getCapabilities"> & { getCapabilities?: () => MediaTrackCapabilities & { torch?: boolean } };

const PROBLEMS: Record<Problem, { title: string; help: string }> = {
  denied: { title: "The camera is blocked", help: "Allow the camera for this site in the settings of your browser, then try again. You can also choose photos you already have." },
  missing: { title: "No camera found", help: "Choose photos from this device instead." },
  busy: { title: "The camera is in use", help: "Another app or tab may be holding it. Close that, then try again." },
};

function problemOf(error: unknown): Problem {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "denied";
  return name === "NotReadableError" || name === "AbortError" ? "busy" : "missing";
}

/** The camera over the whole screen. It stays open for page after page, and outlines the paper it sees. */
export function Camera({ open, onClose, onPhoto }: { open: boolean; onClose: () => void; onPhoto: (photo: Blob) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [attempt, setAttempt] = useState(0);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [outline, setOutline] = useState<Quad | null>(null);
  const [torch, setTorch] = useState<boolean | null>(null);
  const [several, setSeveral] = useState(false);
  const [shots, setShots] = useState<string[]>([]);
  const [flash, setFlash] = useState(0);
  const track = useRef<MediaStreamTrack | null>(null);

  useEffect(() => {
    if (!open) return;
    let stream: MediaStream | null = null;
    let current = true;
    setProblem(null);
    setSize(null);
    setTorch(null);
    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) throw new DOMException("", "NotFoundError");
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 3840 }, height: { ideal: 2160 } } });
      if (!current) return stream.getTracks().forEach((item) => item.stop());
      const [first] = stream.getVideoTracks();
      track.current = first ?? null;
      const capabilities = (first as TorchTrack | undefined)?.getCapabilities?.();
      setTorch(capabilities?.torch ? false : null);
      if (video.current) {
        video.current.srcObject = stream;
        await video.current.play().catch(() => undefined);
      }
      const devices = await navigator.mediaDevices.enumerateDevices();
      if (current) setSeveral(devices.filter((device) => device.kind === "videoinput").length > 1);
    };
    start().catch((error: unknown) => current && setProblem(problemOf(error)));
    return () => {
      current = false;
      stream?.getTracks().forEach((item) => item.stop());
      track.current = null;
    };
  }, [open, facing, attempt]);

  // Looks for the paper a few times a second on a thumbnail of the picture, which costs next to nothing.
  useEffect(() => {
    if (!open || !size) return;
    const factor = 180 / Math.max(size.width, size.height);
    const width = Math.round(size.width * factor);
    const height = Math.round(size.height * factor);
    const { canvas, context } = makeCanvas(width, height);
    const timer = setInterval(() => {
      if (!video.current || video.current.readyState < 2) return;
      context.drawImage(video.current, 0, 0, width, height);
      const { data } = context.getImageData(0, 0, width, height);
      setOutline(findPageShares({ data: data as Uint8ClampedArray<ArrayBuffer>, width, height }));
    }, 220);
    return () => {
      clearInterval(timer);
      release(canvas);
    };
  }, [open, size]);

  useEffect(() => {
    if (open) return;
    setShots((old) => {
      old.forEach((url) => URL.revokeObjectURL(url));
      return [];
    });
    setOutline(null);
  }, [open]);

  const shoot = useCallback(async () => {
    const source = video.current;
    if (!source || source.videoWidth === 0) return;
    setFlash((count) => count + 1);
    navigator.vibrate?.(15);
    const { canvas, context } = makeCanvas(source.videoWidth, source.videoHeight);
    context.drawImage(source, 0, 0);
    const photo = await toBlob(canvas, "image/jpeg", 0.94);
    release(canvas);
    setShots((old) => [...old, URL.createObjectURL(photo)]);
    onPhoto(photo);
  }, [onPhoto]);

  async function toggleTorch() {
    const next = !torch;
    try {
      await track.current?.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorch(next);
    } catch {
      setTorch(null);
    }
  }

  const round = "grid size-12 place-items-center rounded-full bg-white/12 text-white transition-colors hover:bg-white/22 [&_svg]:size-[21px]";
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Content aria-describedby={undefined} className="fixed inset-0 z-50 flex flex-col bg-black pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-white outline-none">
          <Dialog.Title className="sr-only">Camera</Dialog.Title>
          <div className="flex h-16 shrink-0 items-center justify-between px-4">
            <button type="button" aria-label="Close the camera" onClick={onClose} className={round}><X /></button>
            <p role="status" className="text-[13.5px] font-medium">{problem ? "" : outline ? "Page found" : size ? "Hold the page inside the frame" : "Starting the camera…"}</p>
            {torch === null ? <span className="size-12" /> : <button type="button" aria-label={torch ? "Turn the light off" : "Turn the light on"} aria-pressed={torch} onClick={() => void toggleTorch()} className={round}>{torch ? <Zap /> : <ZapOff />}</button>}
          </div>

          <div className="relative grid min-h-0 flex-1 place-items-center [container-type:size]">
            {problem ? (
              <div className="max-w-[360px] px-6 text-center">
                <p className="text-xl font-semibold tracking-[-0.02em]">{PROBLEMS[problem].title}</p>
                <p className="mt-2 text-[15px] leading-relaxed text-white/70">{PROBLEMS[problem].help}</p>
                <div className="mt-6 flex justify-center gap-2">
                  {problem !== "missing" ? <Button className="border-white/25 bg-white/10 text-white hover:bg-white/20" onClick={() => setAttempt((count) => count + 1)}>Try again</Button> : null}
                  <FilePicker kinds={["image"]}>{(choose) => <Button variant="primary" onClick={() => { onClose(); choose(); }}>Choose photos</Button>}</FilePicker>
                </div>
              </div>
            ) : (
              <div className="relative overflow-hidden rounded-2xl" style={size ? { aspectRatio: size.width / size.height, width: `min(100cqw, calc(100cqh * ${size.width / size.height}))` } : undefined}>
                <video ref={video} playsInline muted autoPlay onLoadedMetadata={(event) => setSize({ width: event.currentTarget.videoWidth, height: event.currentTarget.videoHeight })} onResize={(event) => setSize({ width: event.currentTarget.videoWidth, height: event.currentTarget.videoHeight })} className="size-full" />
                {size ? (
                  <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full" aria-hidden="true">
                    {outline ? (
                      <motion.path initial={false} animate={{ d: `M${outline.map(({ x, y }) => `${(x * 100).toFixed(2)},${(y * 100).toFixed(2)}`).join("L")}Z` }} transition={{ duration: 0.2, ease: "linear" }} fill="rgb(16 185 129 / 0.18)" stroke="#34d399" strokeWidth="3" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
                    ) : (
                      ["M8,16V8H16", "M84,8H92V16", "M92,84V92H84", "M16,92H8V84"].map((d) => <path key={d} d={d} fill="none" stroke="#fff" strokeOpacity="0.8" strokeWidth="3" vectorEffect="non-scaling-stroke" strokeLinecap="round" />)
                    )}
                  </svg>
                ) : null}
                <AnimatePresence>{flash > 0 ? <motion.div key={flash} className="pointer-events-none absolute inset-0 bg-white" initial={{ opacity: 0.75 }} animate={{ opacity: 0 }} transition={{ duration: 0.28 }} /> : null}</AnimatePresence>
              </div>
            )}
          </div>

          <div className="grid h-[132px] shrink-0 grid-cols-3 items-center px-6">
            <div className="flex items-center">
              {shots.length > 0 ? (
                <button type="button" onClick={onClose} aria-label={`${shots.length} pages taken. Go to them.`} className="relative h-[68px] w-[54px]">
                  {shots.slice(-3).map((url, index, list) => (
                     
                    <motion.img key={url} src={url} alt="" initial={{ scale: 1.6, opacity: 0 }} animate={{ scale: 1, opacity: 1, rotate: (index - list.length + 1) * -7 }} transition={SPRING} className="absolute inset-0 size-full rounded-md border-2 border-white object-cover" />
                  ))}
                  <span className="absolute -top-2 -right-2 grid h-6 min-w-6 place-items-center rounded-full bg-coral px-1.5 font-mono text-xs font-bold text-on-coral">{shots.length}</span>
                </button>
              ) : null}
            </div>
            <button type="button" aria-label="Take the photo" disabled={!size || problem !== null} onClick={() => void shoot()} className="mx-auto grid size-[78px] place-items-center rounded-full border-4 border-white transition-transform active:scale-92 disabled:opacity-30"><span className="size-[60px] rounded-full bg-coral" /></button>
            <div className="flex items-center justify-end gap-2">
              {shots.length > 0 ? <Button variant="primary" onClick={onClose}>Done</Button> : several ? <button type="button" aria-label="Switch camera" onClick={() => setFacing(facing === "environment" ? "user" : "environment")} className={round}><SwitchCamera /></button> : null}
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
