/**
 * Watches everything this page sends, and refuses files.
 *
 * The Content-Security-Policy already limits where a request may go. This is the second lock, and the source of the numbers in the
 * privacy panel: fetch, XMLHttpRequest and sendBeacon pass through here, text is counted, and anything binary is stopped with an error.
 */
export interface OutboundStats {
  requests: number;
  bytes: number;
  blocked: number;
}

/** Long enough for a drawn signature, the largest thing the account stores. */
export const MAX_TEXT_BYTES = 600 * 1024;

const FILE_DATA_URL = /data:(application|image\/(jpeg|webp|tiff|heic)|text\/csv)[^"',]*;base64,/i;

export type BodyVerdict = { allowed: true; bytes: number } | { allowed: false; reason: string };

export function inspectBody(body: unknown): BodyVerdict {
  if (body === null || body === undefined) return { allowed: true, bytes: 0 };
  if (body instanceof URLSearchParams) return inspectBody(body.toString());
  if (typeof FormData !== "undefined" && body instanceof FormData) {
    let bytes = 0;
    for (const [name, value] of body.entries()) {
      if (typeof value !== "string") return { allowed: false, reason: "a form with a file in it" };
      const verdict = inspectBody(name + value);
      if (!verdict.allowed) return verdict;
      bytes += verdict.bytes;
    }
    return { allowed: true, bytes };
  }
  if (typeof body === "string") {
    const bytes = new TextEncoder().encode(body).length;
    if (bytes > MAX_TEXT_BYTES) return { allowed: false, reason: "a text as large as a document" };
    if (FILE_DATA_URL.test(body)) return { allowed: false, reason: "a file written out as text" };
    return { allowed: true, bytes };
  }
  return { allowed: false, reason: "binary data" };
}

export class UploadBlockedError extends TypeError {
  constructor(reason: string) {
    super(`Deceng PDF does not upload files. It stopped a request that carried ${reason}.`);
    this.name = "UploadBlockedError";
  }
}

let stats: OutboundStats = { requests: 0, bytes: 0, blocked: 0 };
const listeners = new Set<() => void>();

function update(change: Partial<OutboundStats>): void {
  stats = { ...stats, ...change };
  listeners.forEach((listener) => listener());
}

export const outbound = {
  get: (): OutboundStats => stats,
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

function check(body: unknown): void {
  const verdict = inspectBody(body);
  if (!verdict.allowed) {
    update({ blocked: stats.blocked + 1 });
    throw new UploadBlockedError(verdict.reason);
  }
  if (verdict.bytes > 0) update({ requests: stats.requests + 1, bytes: stats.bytes + verdict.bytes });
}

type Guarded = Window & typeof globalThis & { __decengGuard?: true };

export function installUploadGuard(target: Guarded): void {
  if (target.__decengGuard) return;
  target.__decengGuard = true;

  const originalFetch = target.fetch.bind(target);
  target.fetch = async (input, init) => {
    check(init?.body ?? (input instanceof Request ? input.body : null));
    return originalFetch(input, init);
  };

  const originalSend = target.XMLHttpRequest.prototype.send;
  target.XMLHttpRequest.prototype.send = function send(this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
    check(body);
    return originalSend.call(this, body);
  };

  if (typeof target.navigator.sendBeacon === "function") {
    const originalBeacon = target.navigator.sendBeacon.bind(target.navigator);
    target.navigator.sendBeacon = (url, data) => {
      check(data);
      return originalBeacon(url, data);
    };
  }
}
