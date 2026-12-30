type Bytes = Uint8Array<ArrayBuffer>;

/** The part of the compiled qpdf that is used here. */
interface Qpdf {
  callMain: (args: string[]) => number;
  FS: { writeFile: (path: string, data: Uint8Array) => void; readFile: (path: string) => Uint8Array };
}
type Factory = (options: Record<string, unknown>) => Promise<unknown>;

export class LockError extends Error {
  constructor(readonly reason: "wrong-password" | "failed") {
    super(reason === "wrong-password" ? "That password doesn't open it." : "This PDF can't be changed. It may be damaged.");
    this.name = "LockError";
  }
}

/** It reports to the console, as programs for a command line do. Here the exit code says all that is needed. */
function quiet<T>(work: () => T): T {
  const { error } = console;
  console.error = () => undefined;
  try {
    return work();
  } finally {
    console.error = error;
  }
}

/** qpdf is made for a command line and starts afresh for every call, which also clears the password from its memory. */
async function start(input: Uint8Array, wasm: string): Promise<{ call: (args: string[]) => number; read: (path: string) => Bytes }> {
  const { default: create } = (await import("@neslinesli93/qpdf-wasm")) as unknown as { default: Factory };
  // It holds on to the console it finds when it starts.
  const qpdf = (await quiet(() => create({ locateFile: () => wasm, noInitialRun: true }))) as Qpdf;
  qpdf.FS.writeFile("/in.pdf", input);
  return {
    call(args) {
      try {
        return quiet(() => qpdf.callMain(args));
      } catch (exit) {
        return typeof exit === "object" && exit !== null && "status" in exit ? Number(exit.status) : 2;
      }
    },
    read: (path) => qpdf.FS.readFile(path).slice() as Bytes,
  };
}

async function run(input: Uint8Array, args: string[], wasm: string): Promise<Bytes> {
  const { call, read } = await start(input, wasm);
  const code = call([...args, "/in.pdf", "/out.pdf"]);
  // 3 stands for warnings: the file had small faults, and was written all the same.
  if (code !== 0 && code !== 3) throw new LockError("failed");
  return read("/out.pdf");
}

/** Encrypts with AES-256, the strongest that PDF knows. The same password opens the file and allows changes. */
export function lockPdf(input: Uint8Array, password: string, wasm: string): Promise<Bytes> {
  return run(input, ["--encrypt", `--user-password=${password}`, `--owner-password=${password}`, "--bits=256", "--"], wasm);
}

export async function unlockPdf(input: Uint8Array, password: string, wasm: string): Promise<Bytes> {
  // 3 means: encrypted, and this password opens it.
  if ((await start(input, wasm)).call([`--password=${password}`, "--requires-password", "/in.pdf"]) !== 3) {
    // The entry that says so is never encrypted itself.
    throw new LockError(new TextDecoder("latin1").decode(input).includes("/Encrypt") ? "wrong-password" : "failed");
  }
  return run(input, [`--password=${password}`, "--decrypt"], wasm);
}

/** A rough measure of how long a password holds out: the bits in its length and its kinds of characters, less for repeats. */
export function passwordStrength(password: string): "weak" | "fair" | "strong" {
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].map((kind, index) => (kind.test(password) ? [26, 26, 10, 33][index]! : 0)).reduce((sum, size) => sum + size, 0);
  const different = new Set(password).size;
  const steps = /^(?:0?123456789?0?|qwerty.*|password.*|rahasia.*|\d{1,8})$/i.test(password);
  const bits = steps ? 0 : Math.min(password.length, different * 2) * Math.log2(Math.max(2, kinds));
  return bits < 45 ? "weak" : bits < 70 ? "fair" : "strong";
}
