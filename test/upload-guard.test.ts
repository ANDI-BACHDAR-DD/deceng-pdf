// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { inspectBody, installUploadGuard, MAX_TEXT_BYTES, outbound, UploadBlockedError } from "@/lib/upload-guard";

const network = vi.fn(async () => new Response("{}"));
const beacon = vi.fn(() => true);
const send = vi.fn();

beforeAll(() => {
  window.fetch = network;
  Object.defineProperty(window.navigator, "sendBeacon", { value: beacon, writable: true, configurable: true });
  window.XMLHttpRequest.prototype.send = send;
  installUploadGuard(window);
  installUploadGuard(window);
});
beforeEach(() => vi.clearAllMocks());

const pdf = new File(["%PDF-1.7"], "ijazah.pdf", { type: "application/pdf" });

describe("what may leave the page", () => {
  it("lets small texts through and counts them", async () => {
    const before = outbound.get();
    await window.fetch("/auth", { method: "POST", body: '{"email":"a"}' });
    expect(network).toHaveBeenCalledTimes(1);
    expect(outbound.get()).toEqual({ requests: before.requests + 1, bytes: before.bytes + 13, blocked: before.blocked });
  });
  it("does not count reading", async () => {
    const before = outbound.get();
    await window.fetch("/page");
    expect(outbound.get()).toEqual(before);
  });
  it("lets a drawn signature through", () => {
    expect(inspectBody(JSON.stringify({ data_url: `data:image/png;base64,${"A".repeat(400_000)}` })).allowed).toBe(true);
  });
});

describe("what may not", () => {
  const form = new FormData();
  form.append("document", pdf);
  it.each([
    ["a file", pdf],
    ["bytes", new Uint8Array([1, 2, 3])],
    ["a buffer", new ArrayBuffer(8)],
    ["a stream", new ReadableStream()],
    ["a form with a file", form],
    ["a PDF written as text", JSON.stringify({ x: "data:application/pdf;base64,JVBERi0=" })],
    ["a photo written as text", '"data:image/jpeg;base64,/9j/4AAQ"'],
    ["a very long text", "x".repeat(MAX_TEXT_BYTES + 1)],
  ])("stops %s before it reaches the network", async (_, body) => {
    const before = outbound.get().blocked;
    await expect(window.fetch("/anywhere", { method: "POST", body: body as BodyInit })).rejects.toThrow(UploadBlockedError);
    expect(network).not.toHaveBeenCalled();
    expect(outbound.get().blocked).toBe(before + 1);
  });
  it("watches the other two ways out as well", () => {
    expect(() => window.navigator.sendBeacon("/anywhere", pdf)).toThrow(UploadBlockedError);
    expect(beacon).not.toHaveBeenCalled();
    const request = new window.XMLHttpRequest();
    request.open("POST", "https://example.com");
    expect(() => request.send(pdf)).toThrow(UploadBlockedError);
    expect(send).not.toHaveBeenCalled();
  });
});
