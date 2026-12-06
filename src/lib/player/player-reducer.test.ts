import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createInitialState,
  playerReducer,
  type PlayerAction,
  type PlayerState,
} from "./player-reducer";

function run(state: PlayerState, ...actions: PlayerAction[]): PlayerState {
  return actions.reduce(playerReducer, state);
}

/** Đang phát bài `index` trong playlist `count` bài. */
function playing(index: number, count = 3, gapSeconds = 10): PlayerState {
  const s = run(createInitialState(count, gapSeconds), { type: "PLAY", index });
  return run(s, { type: "STARTED", loadId: s.loadId });
}

/**
 * Mô phỏng hook: một store nhỏ + setInterval gửi TICK theo Date.now(),
 * chạy bằng fake timers.
 */
function createDriver(initial: PlayerState) {
  let state = initial;
  let timer: ReturnType<typeof setInterval> | null = null;
  const sync = () => {
    const counting =
      (state.status === "gap" || state.status === "error") && state.gapEndsAt !== null;
    if (counting && !timer) {
      timer = setInterval(() => dispatch({ type: "TICK", now: Date.now() }), 200);
    } else if (!counting && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
  const dispatch = (a: PlayerAction) => {
    state = playerReducer(state, a);
    sync();
  };
  return {
    get state() {
      return state;
    },
    dispatch,
    get timerActive() {
      return timer !== null;
    },
  };
}

describe("playerReducer — chuyển trạng thái cơ bản", () => {
  it("bắt đầu ở idle", () => {
    const s = createInitialState(3);
    expect(s).toMatchObject({ status: "idle", currentIndex: -1, gapSeconds: 10 });
  });

  it("PLAY → loading, STARTED → playing", () => {
    let s = run(createInitialState(3), { type: "PLAY", index: 1 });
    expect(s).toMatchObject({ status: "loading", currentIndex: 1, loadId: 1 });
    s = run(s, { type: "STARTED", loadId: 1 });
    expect(s.status).toBe("playing");
  });

  it("PLAY với index ngoài phạm vi bị bỏ qua", () => {
    const s = createInitialState(2);
    expect(run(s, { type: "PLAY", index: 5 })).toBe(s);
    expect(run(s, { type: "PLAY", index: -1 })).toBe(s);
  });

  it("bỏ qua STARTED / FAILED của lần tải cũ", () => {
    let s = run(createInitialState(3), { type: "PLAY", index: 0 }, { type: "NEXT" });
    expect(s.loadId).toBe(2);
    s = run(s, { type: "STARTED", loadId: 1 });
    expect(s.status).toBe("loading");
    s = run(s, { type: "FAILED", loadId: 1, message: "x", now: 0 });
    expect(s.status).toBe("loading");
  });

  it("autoplay bị chặn → paused, resume → playing", () => {
    let s = run(createInitialState(2), { type: "PLAY", index: 0 });
    s = run(s, { type: "AUTOPLAY_BLOCKED", loadId: s.loadId });
    expect(s).toMatchObject({ status: "paused", pausedFrom: "playing" });
    s = run(s, { type: "RESUME", now: 0 });
    expect(s.status).toBe("playing");
  });

  it("pause / resume khi đang phát", () => {
    let s = run(playing(0), { type: "PAUSE", now: 0 });
    expect(s).toMatchObject({ status: "paused", pausedFrom: "playing" });
    s = run(s, { type: "RESUME", now: 0 });
    expect(s).toMatchObject({ status: "playing", pausedFrom: null });
  });

  it("pause khi đang loading là no-op", () => {
    const s = run(createInitialState(2), { type: "PLAY", index: 0 });
    expect(run(s, { type: "PAUSE", now: 0 })).toBe(s);
  });

  it("NEXT / PREV", () => {
    let s = run(playing(1), { type: "NEXT" });
    expect(s).toMatchObject({ status: "loading", currentIndex: 2 });
    // Bài cuối → quay về bài đầu.
    expect(run(s, { type: "NEXT" })).toMatchObject({ status: "loading", currentIndex: 0 });
    s = run(s, { type: "PREV" }, { type: "PREV" }, { type: "PREV" });
    expect(s.currentIndex).toBe(0);
  });

  it("NEXT từ idle phát bài đầu; PREV từ idle là no-op", () => {
    const s = createInitialState(2);
    expect(run(s, { type: "NEXT" }).currentIndex).toBe(0);
    expect(run(s, { type: "PREV" })).toBe(s);
  });

  it("hết bài cuối → nghỉ như thường rồi phát lại từ bài đầu", () => {
    let s = run(playing(2), { type: "TRACK_ENDED", now: 0 });
    expect(s).toMatchObject({ status: "gap", currentIndex: 2, countdown: 10 });
    s = run(s, { type: "TICK", now: 10_000 });
    expect(s).toMatchObject({ status: "loading", currentIndex: 0, countdown: 0 });
  });

  it("hết bài cuối + bỏ qua nghỉ → bài đầu", () => {
    const s = run(playing(2), { type: "TRACK_ENDED", now: 0 }, { type: "SKIP_GAP" });
    expect(s).toMatchObject({ status: "loading", currentIndex: 0 });
  });

  it("gapSeconds = 0: hết bài cuối phát ngay bài đầu", () => {
    const s = run(playing(2, 3, 0), { type: "TRACK_ENDED", now: 0 });
    expect(s).toMatchObject({ status: "loading", currentIndex: 0 });
  });

  it("danh sách 1 bài: phát lặp lại chính bài đó (loadId mới)", () => {
    const start = playing(0, 1, 0);
    const s = run(start, { type: "TRACK_ENDED", now: 0 });
    expect(s).toMatchObject({ status: "loading", currentIndex: 0 });
    expect(s.loadId).toBeGreaterThan(start.loadId);
  });

  it("TRACK_ENDED khi không phát bị bỏ qua", () => {
    const s = run(createInitialState(2), { type: "PLAY", index: 0 });
    expect(run(s, { type: "TRACK_ENDED", now: 0 })).toBe(s);
  });

  it("RESET giữ gapSeconds, về idle", () => {
    let s = run(playing(1, 3, 5), { type: "RESET", trackCount: 7 });
    expect(s).toMatchObject({ status: "idle", currentIndex: -1, trackCount: 7, gapSeconds: 5 });
    s = run(s, { type: "PLAY", index: 6 });
    expect(s.currentIndex).toBe(6);
  });
});

describe("playerReducer — khoảng nghỉ (fake timers)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("ended → gap đếm ngược 10 giây rồi sang bài kế tiếp", () => {
    const d = createDriver(playing(0));
    d.dispatch({ type: "TRACK_ENDED", now: Date.now() });
    expect(d.state).toMatchObject({ status: "gap", countdown: 10 });
    expect(d.timerActive).toBe(true);

    vi.advanceTimersByTime(3000);
    expect(d.state).toMatchObject({ status: "gap", countdown: 7 });

    vi.advanceTimersByTime(6900);
    expect(d.state).toMatchObject({ status: "gap", countdown: 1 });

    vi.advanceTimersByTime(200);
    expect(d.state).toMatchObject({ status: "loading", currentIndex: 1, countdown: 0 });
    expect(d.timerActive).toBe(false);
  });

  it("pause trong lúc gap tạm dừng đếm ngược, resume đếm tiếp", () => {
    const d = createDriver(playing(0));
    d.dispatch({ type: "TRACK_ENDED", now: Date.now() });
    vi.advanceTimersByTime(4000);
    d.dispatch({ type: "PAUSE", now: Date.now() });
    expect(d.state).toMatchObject({ status: "paused", pausedFrom: "gap", countdown: 6 });
    expect(d.timerActive).toBe(false);

    vi.advanceTimersByTime(60_000);
    expect(d.state).toMatchObject({ status: "paused", countdown: 6 });

    d.dispatch({ type: "RESUME", now: Date.now() });
    expect(d.state.status).toBe("gap");
    vi.advanceTimersByTime(5800);
    expect(d.state).toMatchObject({ status: "gap", countdown: 1 });
    vi.advanceTimersByTime(400);
    expect(d.state).toMatchObject({ status: "loading", currentIndex: 1 });
  });

  it("skipGap chuyển ngay, kể cả khi đang tạm dừng trong gap", () => {
    let s = run(playing(0), { type: "TRACK_ENDED", now: 0 }, { type: "SKIP_GAP" });
    expect(s).toMatchObject({ status: "loading", currentIndex: 1 });

    s = run(
      playing(0),
      { type: "TRACK_ENDED", now: 0 },
      { type: "PAUSE", now: 1000 },
      { type: "SKIP_GAP" },
    );
    expect(s).toMatchObject({ status: "loading", currentIndex: 1, pausedFrom: null });
  });

  it("skipGap khi không ở gap là no-op", () => {
    const s = playing(0);
    expect(run(s, { type: "SKIP_GAP" })).toBe(s);
  });

  it("gapSeconds = 0 → sang bài kế tiếp ngay", () => {
    const s = run(playing(0, 3, 0), { type: "TRACK_ENDED", now: 0 });
    expect(s).toMatchObject({ status: "loading", currentIndex: 1 });
  });

  it("lỗi tải → error + đếm ngược rồi tự bỏ qua sang bài sau", () => {
    const start = run(createInitialState(3), { type: "PLAY", index: 0 });
    const d = createDriver(start);
    d.dispatch({ type: "FAILED", loadId: start.loadId, message: "Hỏng", now: Date.now() });
    expect(d.state).toMatchObject({ status: "error", error: "Hỏng", countdown: 10 });

    vi.advanceTimersByTime(10_000);
    expect(d.state).toMatchObject({ status: "loading", currentIndex: 1, error: null });
  });

  it("lỗi ở bài cuối → giữ trạng thái error, không đếm ngược", () => {
    const start = run(createInitialState(2), { type: "PLAY", index: 1 });
    const d = createDriver(start);
    d.dispatch({ type: "FAILED", loadId: start.loadId, message: "Hỏng", now: Date.now() });
    expect(d.state).toMatchObject({ status: "error", gapEndsAt: null, currentIndex: 1 });
    expect(d.timerActive).toBe(false);
    vi.advanceTimersByTime(20_000);
    expect(d.state.status).toBe("error");
  });

  it("pause trong lúc đếm ngược lỗi rồi resume quay lại error", () => {
    const start = run(createInitialState(3), { type: "PLAY", index: 0 });
    const d = createDriver(start);
    d.dispatch({ type: "FAILED", loadId: start.loadId, message: "Hỏng", now: Date.now() });
    vi.advanceTimersByTime(2000);
    d.dispatch({ type: "PAUSE", now: Date.now() });
    expect(d.state).toMatchObject({ status: "paused", pausedFrom: "error", countdown: 8 });
    d.dispatch({ type: "RESUME", now: Date.now() });
    expect(d.state).toMatchObject({ status: "error", error: "Hỏng" });
    vi.advanceTimersByTime(8000);
    expect(d.state.currentIndex).toBe(1);
  });

  it("setGapSeconds khi đang gap điều chỉnh thời gian còn lại", () => {
    const d = createDriver(playing(0));
    d.dispatch({ type: "TRACK_ENDED", now: Date.now() });
    vi.advanceTimersByTime(2000);
    d.dispatch({ type: "SET_GAP_SECONDS", seconds: 5, now: Date.now() });
    expect(d.state).toMatchObject({ gapSeconds: 5, countdown: 3 });
    vi.advanceTimersByTime(3000);
    expect(d.state).toMatchObject({ status: "loading", currentIndex: 1 });
  });

  it("setGapSeconds rút ngắn quá thời gian đã trôi → chuyển bài ngay", () => {
    const d = createDriver(playing(0));
    d.dispatch({ type: "TRACK_ENDED", now: Date.now() });
    vi.advanceTimersByTime(4000);
    d.dispatch({ type: "SET_GAP_SECONDS", seconds: 3, now: Date.now() });
    expect(d.state).toMatchObject({ status: "loading", currentIndex: 1 });
  });

  it("setGapSeconds khi đang tạm dừng trong gap", () => {
    const s = run(
      playing(0),
      { type: "TRACK_ENDED", now: 0 },
      { type: "PAUSE", now: 4000 },
      { type: "SET_GAP_SECONDS", seconds: 20, now: 9999 },
    );
    expect(s).toMatchObject({ status: "paused", gapSeconds: 20, countdown: 16 });
  });

  it("setGapSeconds chuẩn hoá giá trị âm / NaN về 0 và áp dụng cho gap sau", () => {
    let s = run(playing(0), { type: "SET_GAP_SECONDS", seconds: -3, now: 0 });
    expect(s.gapSeconds).toBe(0);
    s = run(s, { type: "SET_GAP_SECONDS", seconds: Number.NaN, now: 0 });
    expect(s.gapSeconds).toBe(0);
    s = run(s, { type: "SET_GAP_SECONDS", seconds: 2, now: 0 }, { type: "TRACK_ENDED", now: 0 });
    expect(s).toMatchObject({ status: "gap", countdown: 2, gapEndsAt: 2000 });
  });

  it("TICK không tạo object mới khi không có gì thay đổi", () => {
    const s = run(playing(0), { type: "TRACK_ENDED", now: 0 });
    const t = run(s, { type: "TICK", now: 500 });
    expect(t.countdown).toBe(10);
    expect(run(t, { type: "TICK", now: 500 })).toBe(t);
    expect(run(playing(0), { type: "TICK", now: 1 }).status).toBe("playing");
  });
});
