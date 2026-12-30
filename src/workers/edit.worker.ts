import { lockPdf, unlockPdf } from "@/lib/pdf/lock";
import { cleanMetadata, inspectMetadata, type Finding, type Inspection } from "@/lib/pdf/metadata";
import { assemble, type PagePick } from "@/lib/pdf/organize";
import { stampPdf, type Placement, type Watermark } from "@/lib/pdf/stamp";

type Bytes = Uint8Array<ArrayBuffer>;

/** What a job needs, and what it gives back. */
export interface EditJobs {
  organize: { in: { files: Bytes[]; groups: PagePick[][] }; out: Bytes[] };
  stamp: { in: { file: Bytes; pictures: Bytes[]; places: Placement[]; watermark: Watermark | null; font: Bytes }; out: Bytes };
  inspect: { in: { file: Bytes }; out: Inspection };
  clean: { in: { file: Bytes }; out: { bytes: Bytes; left: Finding[] } };
  lock: { in: { file: Bytes; password: string }; out: Bytes };
  unlock: { in: { file: Bytes; password: string }; out: Bytes };
}
export type EditKind = keyof EditJobs;
export type EditMessage = { [K in EditKind]: { kind: K } & EditJobs[K]["in"] }[EditKind];
export type EditReply = { done: number } | { result: EditJobs[EditKind]["out"] } | { error: string; reason?: string };

declare const self: { location: Location; onmessage: ((event: MessageEvent<EditMessage>) => void) | null; postMessage: (message: EditReply) => void };

const wasm = () => new URL("/qpdf/qpdf.wasm", self.location.origin).href;

function run(job: EditMessage): Promise<EditJobs[EditKind]["out"]> {
  switch (job.kind) {
    case "organize":
      return assemble(job.files, job.groups, (done) => self.postMessage({ done }));
    case "stamp":
      return stampPdf(job.file, job.pictures, job.places, job.watermark, job.font);
    case "inspect":
      return inspectMetadata(job.file);
    case "clean":
      return cleanMetadata(job.file);
    case "lock":
      return lockPdf(job.file, job.password, wasm());
    case "unlock":
      return unlockPdf(job.file, job.password, wasm());
  }
}

self.onmessage = ({ data }) => {
  run(data).then(
    (result) => self.postMessage({ result }),
    (problem: unknown) => {
      const known = problem instanceof Error && problem.name === "LockError";
      self.postMessage({ error: known ? problem.message : "This PDF can't be changed. It may be damaged.", reason: known ? (problem as Error & { reason: string }).reason : undefined });
    },
  );
};
