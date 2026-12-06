/**
 * Bộ nhớ đệm audio trong RAM (phía trình duyệt, không phụ thuộc React).
 * Tải file qua `/api/drive/file/[id]`, giữ blob + objectUrl theo trackId.
 */

export interface AudioCacheOptions {
  /** Số bài tối đa được giữ lại khi evict (mặc định 4 = hiện tại + 2 kế tiếp + 1 trước). */
  maxItems?: number;
  /** Số lần thử lại khi lỗi mạng / 5xx (mặc định 2). */
  retries?: number;
  /** Thời gian chờ cơ bản giữa các lần thử (ms), nhân dần theo số lần thử. */
  retryDelayMs?: number;
  /** URL gốc của API, mặc định `/api/drive/file/`. */
  baseUrl?: string;
}

export type ProgressListener = (id: string, percent: number) => void;

interface Entry {
  blob: Blob;
  objectUrl: string;
}

class HttpError extends Error {
  constructor(readonly status: number) {
    super(`Tải file thất bại (HTTP ${status})`);
  }
}

function isAbort(e: unknown): boolean {
  return e instanceof Error && e.name === "AbortError";
}

export class AudioCache {
  private readonly entries = new Map<string, Entry>();
  private readonly inflight = new Map<string, Promise<string>>();
  private readonly controllers = new Map<string, AbortController>();
  private readonly progress = new Map<string, number>();
  private readonly listeners = new Set<ProgressListener>();
  private readonly maxItems: number;
  private readonly retries: number;
  private readonly retryDelayMs: number;
  private readonly baseUrl: string;

  constructor(options: AudioCacheOptions = {}) {
    this.maxItems = options.maxItems ?? 4;
    this.retries = options.retries ?? 2;
    this.retryDelayMs = options.retryDelayMs ?? 500;
    this.baseUrl = options.baseUrl ?? "/api/drive/file/";
  }

  /** Chọn các id cần giữ: bài hiện tại + `next` bài kế tiếp + `prev` bài trước. */
  static keepWindow(
    ids: string[],
    currentIndex: number,
    next = 2,
    prev = 1,
  ): string[] {
    if (currentIndex < 0 || currentIndex >= ids.length) return [];
    return ids.slice(
      Math.max(0, currentIndex - prev),
      Math.min(ids.length, currentIndex + next + 1),
    );
  }

  has(id: string): boolean {
    return this.entries.has(id);
  }

  /** Phần trăm đã tải (0–100). Bài đã có trong cache = 100; chưa tải = 0. */
  getProgress(id: string): number {
    if (this.entries.has(id)) return 100;
    return this.progress.get(id) ?? 0;
  }

  /** Đăng ký nhận tiến độ tải; trả về hàm huỷ đăng ký. */
  subscribe(listener: ProgressListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Lấy objectUrl của bài; tải nếu chưa có, gộp các request trùng. */
  get(id: string): Promise<string> {
    const cached = this.entries.get(id);
    if (cached) return Promise.resolve(cached.objectUrl);
    const running = this.inflight.get(id);
    if (running) return running;

    const controller = new AbortController();
    this.controllers.set(id, controller);
    const promise = this.load(id, controller.signal)
      .then((entry) => {
        this.entries.set(id, entry);
        this.emit(id, 100);
        return entry.objectUrl;
      })
      .finally(() => {
        this.inflight.delete(id);
        this.controllers.delete(id);
        this.progress.delete(id);
      });
    this.inflight.set(id, promise);
    return promise;
  }

  /** Tải trước các bài, lỗi được nuốt (sẽ báo lại khi `get`). */
  prefetch(ids: string[]): void {
    for (const id of ids) {
      this.get(id).catch(() => {});
    }
  }

  /**
   * Chỉ giữ các id trong `keepIds` (tối đa `maxItems` id đầu tiên);
   * revoke objectUrl và huỷ request đang chạy của các bài còn lại.
   */
  evict(keepIds: string[]): void {
    const keep = new Set(keepIds.slice(0, this.maxItems));
    for (const [id, entry] of [...this.entries]) {
      if (!keep.has(id)) {
        URL.revokeObjectURL(entry.objectUrl);
        this.entries.delete(id);
      }
    }
    for (const [id, controller] of [...this.controllers]) {
      if (!keep.has(id)) controller.abort();
    }
  }

  /** Huỷ mọi request đang chạy (cache đã tải vẫn giữ nguyên). */
  abortAll(): void {
    for (const controller of this.controllers.values()) controller.abort();
  }

  /** Huỷ request, revoke toàn bộ URL, xoá cache và listener. */
  dispose(): void {
    this.abortAll();
    for (const entry of this.entries.values()) {
      URL.revokeObjectURL(entry.objectUrl);
    }
    this.entries.clear();
    this.progress.clear();
    this.listeners.clear();
  }

  private emit(id: string, percent: number): void {
    this.progress.set(id, percent);
    for (const l of [...this.listeners]) l(id, percent);
  }

  private async load(id: string, signal: AbortSignal): Promise<Entry> {
    let attempt = 0;
    for (;;) {
      try {
        const blob = await this.download(id, signal);
        return { blob, objectUrl: URL.createObjectURL(blob) };
      } catch (e) {
        const retryable =
          !signal.aborted &&
          !isAbort(e) &&
          (!(e instanceof HttpError) || e.status >= 500);
        if (!retryable || attempt >= this.retries) throw e;
        attempt++;
        await this.sleep(this.retryDelayMs * attempt, signal);
      }
    }
  }

  private sleep(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      const onAbort = () => {
        clearTimeout(timer);
        reject(new DOMException("Đã huỷ", "AbortError"));
      };
      const timer = setTimeout(() => {
        signal.removeEventListener("abort", onAbort);
        resolve();
      }, ms);
      if (signal.aborted) return onAbort();
      signal.addEventListener("abort", onAbort, { once: true });
    });
  }

  private async download(id: string, signal: AbortSignal): Promise<Blob> {
    this.emit(id, 0);
    const res = await fetch(this.baseUrl + encodeURIComponent(id), { signal });
    if (!res.ok) throw new HttpError(res.status);

    const type = res.headers.get("Content-Type") ?? "audio/mpeg";
    const total = Number(res.headers.get("Content-Length")) || 0;
    if (!res.body) return res.blob();

    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.byteLength;
      if (total > 0) {
        this.emit(id, Math.min(99, Math.floor((received / total) * 100)));
      }
    }
    return new Blob(chunks as BlobPart[], { type });
  }
}
