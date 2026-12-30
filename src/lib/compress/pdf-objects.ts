import { decodePDFRawStream, PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, PDFRef, type PDFContext, type PDFDocument, type PDFObject } from "pdf-lib";

const N = (name: string) => PDFName.of(name);

/** Removes everything that no page and no other part of the document points to: old versions, leftovers of earlier edits. */
export function dropUnreachable(context: PDFContext): number {
  const reached = new Set<PDFRef>();
  const open: PDFObject[] = [];
  const { Root, Info, Encrypt, ID } = context.trailerInfo;
  for (const start of [Root, Info, Encrypt, ID]) if (start) open.push(start);
  while (open.length > 0) {
    const item = open.pop()!;
    if (item instanceof PDFRef) {
      if (reached.has(item)) continue;
      reached.add(item);
      const target = context.lookup(item);
      if (target) open.push(target);
    } else if (item instanceof PDFArray) {
      for (let i = 0; i < item.size(); i += 1) open.push(item.get(i));
    } else if (item instanceof PDFDict) {
      open.push(...item.values());
    } else if (item instanceof PDFRawStream) {
      open.push(...item.dict.values());
    }
  }
  let dropped = 0;
  for (const [ref] of context.enumerateIndirectObjects()) {
    if (reached.has(ref)) continue;
    context.delete(ref);
    dropped += 1;
  }
  return dropped;
}

type Matrix = readonly [number, number, number, number, number, number];
const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[1] * n[2],
  m[0] * n[1] + m[1] * n[3],
  m[2] * n[0] + m[3] * n[2],
  m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4],
  m[4] * n[1] + m[5] * n[3] + n[5],
];

/** The operators that say where pictures go: q, Q, cm and Do. Text, comments and inline pictures are stepped over. */
export function* placements(content: Uint8Array): Generator<{ op: "q" } | { op: "Q" } | { op: "cm"; matrix: Matrix } | { op: "Do"; name: string }> {
  const text = new TextDecoder("latin1").decode(content);
  const token = /%[^\r\n]*|\/[^\s()<>[\]{}/%]*|[^\s()<>[\]{}/%]+|[()<>[\]{}]/g;
  let operands: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = token.exec(text))) {
    const word = match[0];
    if (word[0] === "%") continue;
    if (word === "(") {
      let depth = 1;
      let at = token.lastIndex;
      for (; at < text.length && depth > 0; at += 1) {
        if (text[at] === "\\") at += 1;
        else if (text[at] === "(") depth += 1;
        else if (text[at] === ")") depth -= 1;
      }
      token.lastIndex = at;
      operands.push("()");
    } else if (word === "ID") {
      // The bytes of an inline picture can look like anything. They end at EI between white space.
      const end = /\sEI(?=\s|$)/g;
      end.lastIndex = token.lastIndex;
      if (!end.exec(text)) return;
      token.lastIndex = end.lastIndex;
      operands = [];
    } else if (word === "q" || word === "Q") {
      yield { op: word };
      operands = [];
    } else if (word === "cm") {
      const matrix = operands.slice(-6).map(Number);
      if (matrix.length === 6 && matrix.every(Number.isFinite)) yield { op: "cm", matrix: matrix as unknown as Matrix };
      operands = [];
    } else if (word === "Do") {
      const name = operands.at(-1);
      if (name?.startsWith("/")) yield { op: "Do", name: name.slice(1) };
      operands = [];
    } else if (/^[A-Za-z'"*]/.test(word)) {
      operands = [];
    } else {
      operands.push(word);
    }
  }
}

function contentOf(page: PDFDict, context: PDFContext): Uint8Array {
  const contents = context.lookup(page.get(N("Contents")));
  const streams = contents instanceof PDFArray ? contents.asArray().map((item) => context.lookup(item)) : [contents];
  const parts = streams.flatMap((stream) => (stream instanceof PDFRawStream ? [decodePDFRawStream(stream).decode(), Uint8Array.of(10)] : []));
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** The largest size, in points, at which every picture of the document is drawn. Needed to say how many dots per inch it has. */
export function drawnSizes(pdf: PDFDocument): Map<PDFRef, { width: number; height: number }> {
  const { context } = pdf;
  const sizes = new Map<PDFRef, { width: number; height: number }>();

  function walk(content: Uint8Array, resources: PDFDict | undefined, start: Matrix, depth: number): void {
    const objects = resources ? context.lookupMaybe(resources.get(N("XObject")), PDFDict) : undefined;
    let current = start;
    const saved: Matrix[] = [];
    for (const step of placements(content)) {
      if (step.op === "q") saved.push(current);
      else if (step.op === "Q") current = saved.pop() ?? current;
      else if (step.op === "cm") current = multiply(step.matrix, current);
      else {
        const ref = objects?.get(PDFName.of(step.name));
        const target = context.lookup(ref);
        if (!(target instanceof PDFRawStream)) continue;
        const kind = target.dict.get(N("Subtype"));
        if (kind === N("Image") && ref instanceof PDFRef) {
          const old = sizes.get(ref);
          const [a, b, c, d] = current;
          sizes.set(ref, { width: Math.max(old?.width ?? 0, Math.hypot(a, b)), height: Math.max(old?.height ?? 0, Math.hypot(c, d)) });
        } else if (kind === N("Form") && depth < 6) {
          const own = context.lookupMaybe(target.dict.get(N("Matrix")), PDFArray);
          const matrix = own?.asArray().map((item) => context.lookupMaybe(item, PDFNumber)?.asNumber() ?? 0);
          walk(decodePDFRawStream(target).decode(), context.lookupMaybe(target.dict.get(N("Resources")), PDFDict) ?? resources, matrix?.length === 6 ? multiply(matrix as unknown as Matrix, current) : current, depth + 1);
        }
      }
    }
  }

  for (const page of pdf.getPages()) {
    try {
      walk(contentOf(page.node, context), page.node.Resources(), [1, 0, 0, 1, 0, 0], 0);
    } catch {
      // A page whose instructions can't be read keeps its pictures at the size of the whole page, see the caller.
    }
  }
  return sizes;
}

export { N as name };
