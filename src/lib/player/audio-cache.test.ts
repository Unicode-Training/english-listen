import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AudioCache } from "./audio-cache";

let n = 0;
const fetchMock = vi.fn();
const revoke = vi.fn();

function okResponse(bytes = 4) {
  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: { "Content-Type": "audio/mpeg", "Content-Length": String(bytes) },
  });
}

beforeEach(() => {
  n = 0;
  fetchMock.mockReset();
  revoke.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  URL.createObjectURL = vi.fn(() => `blob:mock-${++n}`);
  URL.revokeObjectURL = revoke;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("AudioCache", () => {
  it("gộp request trùng và dùng lại cache", async () => {
    fetchMock.mockImplementation(async () => okResponse());
    const cache = new AudioCache();
    const [a, b] = await Promise.all([cache.get("x"), cache.get("x")]);
    expect(a).toBe(b);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(cache.has("x")).toBe(true);
    expect(cache.getProgress("x")).toBe(100);
    await cache.get("x");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("báo tiến độ qua subscribe", async () => {
    fetchMock.mockImplementation(async () => okResponse(10));
    const cache = new AudioCache();
    const seen: number[] = [];
    cache.subscribe((_id, p) => seen.push(p));
    await cache.get("x");
    expect(seen[0]).toBe(0);
    expect(seen.at(-1)).toBe(100);
  });

  it("evict revoke URL các bài bị loại", async () => {
    fetchMock.mockImplementation(async () => okResponse());
    const cache = new AudioCache();
    const urlA = await cache.get("a");
    await cache.get("b");
    cache.evict(["b"]);
    expect(revoke).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledWith(urlA);
    expect(cache.has("a")).toBe(false);
    expect(cache.has("b")).toBe(true);
  });

  it("keepWindow chọn 1 bài trước + hiện tại + 2 bài sau", () => {
    const ids = ["a", "b", "c", "d", "e", "f"];
    expect(AudioCache.keepWindow(ids, 2)).toEqual(["b", "c", "d", "e"]);
    expect(AudioCache.keepWindow(ids, 0)).toEqual(["a", "b", "c"]);
  });

  it("abortAll huỷ request đang chạy", async () => {
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_res, rej) => {
          init.signal!.addEventListener("abort", () =>
            rej(new DOMException("Aborted", "AbortError")),
          );
        }),
    );
    const cache = new AudioCache();
    const p = cache.get("x");
    cache.abortAll();
    await expect(p).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(cache.has("x")).toBe(false);
  });

  it("dispose revoke toàn bộ URL", async () => {
    fetchMock.mockImplementation(async () => okResponse());
    const cache = new AudioCache();
    await cache.get("a");
    await cache.get("b");
    cache.dispose();
    expect(revoke).toHaveBeenCalledTimes(2);
    expect(cache.has("a")).toBe(false);
  });

  it("thử lại khi lỗi mạng rồi thành công", async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError("network"))
      .mockImplementation(async () => okResponse());
    const cache = new AudioCache({ retryDelayMs: 1 });
    await expect(cache.get("x")).resolves.toMatch(/^blob:/);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("không retry lỗi 404 và ném lỗi sau khi hết lượt", async () => {
    fetchMock.mockImplementation(async () => new Response("", { status: 404 }));
    const cache = new AudioCache({ retryDelayMs: 1 });
    await expect(cache.get("x")).rejects.toThrow("404");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockReset();
    fetchMock.mockRejectedValue(new TypeError("network"));
    await expect(cache.get("y")).rejects.toThrow("network");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
