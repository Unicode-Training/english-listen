/**
 * Máy trạng thái thuần của trình phát playlist (không phụ thuộc React / DOM).
 * Mọi mốc thời gian được truyền vào qua `now` (ms) để dễ test bằng fake timers.
 */

export type PlayerStatus =
  | "idle"
  | "loading"
  | "playing"
  | "paused"
  | "gap"
  | "ended"
  | "error";

/** Trạng thái trước khi tạm dừng, để `RESUME` quay lại đúng chỗ. */
export type PausedFrom = "playing" | "gap" | "error";

export interface PlayerState {
  status: PlayerStatus;
  trackCount: number;
  /** -1 khi chưa chọn bài nào. */
  currentIndex: number;
  gapSeconds: number;
  /** Mốc (ms) kết thúc đếm ngược đang chạy; null nếu không đếm. */
  gapEndsAt: number | null;
  /** Số ms còn lại của đếm ngược (giữ lại khi tạm dừng). */
  gapRemainingMs: number;
  /** Số giây còn lại để hiển thị (làm tròn lên). */
  countdown: number;
  pausedFrom: PausedFrom | null;
  error: string | null;
  /** Tăng mỗi lần bắt đầu tải một bài; dùng để bỏ qua kết quả tải cũ. */
  loadId: number;
}

export type PlayerAction =
  | { type: "RESET"; trackCount: number }
  | { type: "PLAY"; index: number }
  | { type: "STARTED"; loadId: number }
  | { type: "AUTOPLAY_BLOCKED"; loadId: number }
  | { type: "FAILED"; loadId: number; message: string; now: number }
  | { type: "PAUSE"; now: number }
  | { type: "RESUME"; now: number }
  | { type: "TRACK_ENDED"; now: number }
  | { type: "TICK"; now: number }
  | { type: "NEXT" }
  | { type: "PREV" }
  | { type: "SKIP_GAP" }
  | { type: "SET_GAP_SECONDS"; seconds: number; now: number };

export function createInitialState(
  trackCount: number,
  gapSeconds = 10,
): PlayerState {
  return {
    status: "idle",
    trackCount,
    currentIndex: -1,
    gapSeconds: normalizeSeconds(gapSeconds),
    gapEndsAt: null,
    gapRemainingMs: 0,
    countdown: 0,
    pausedFrom: null,
    error: null,
    loadId: 0,
  };
}

function normalizeSeconds(s: number): number {
  return Number.isFinite(s) ? Math.max(0, s) : 0;
}

const toCountdown = (ms: number) => Math.max(0, Math.ceil(ms / 1000));

const clearGap = {
  gapEndsAt: null,
  gapRemainingMs: 0,
  countdown: 0,
  pausedFrom: null,
} as const;

function load(state: PlayerState, index: number): PlayerState {
  return {
    ...state,
    ...clearGap,
    status: "loading",
    currentIndex: index,
    error: null,
    loadId: state.loadId + 1,
  };
}

/** Sang bài kế tiếp; hết danh sách thì quay lại bài đầu (phát lặp lại). */
function advance(state: PlayerState): PlayerState {
  if (state.trackCount <= 0) {
    return { ...state, ...clearGap, status: "ended", error: null };
  }
  return load(state, (state.currentIndex + 1) % state.trackCount);
}

/** Bắt đầu đếm ngược (`gap` sau khi hết bài, `error` sau khi lỗi). */
function startCountdown(
  state: PlayerState,
  status: "gap" | "error",
  now: number,
  error: string | null = null,
): PlayerState {
  const ms = state.gapSeconds * 1000;
  if (ms <= 0) return advance(state);
  return {
    ...state,
    status,
    error,
    gapEndsAt: now + ms,
    gapRemainingMs: ms,
    countdown: toCountdown(ms),
    pausedFrom: null,
  };
}

const isLast = (s: PlayerState) => s.currentIndex >= s.trackCount - 1;

const isCounting = (s: PlayerState) =>
  (s.status === "gap" || s.status === "error") && s.gapEndsAt !== null;

export function playerReducer(
  state: PlayerState,
  action: PlayerAction,
): PlayerState {
  switch (action.type) {
    case "RESET":
      return createInitialState(action.trackCount, state.gapSeconds);

    case "PLAY":
      if (
        !Number.isInteger(action.index) ||
        action.index < 0 ||
        action.index >= state.trackCount
      ) {
        return state;
      }
      return load(state, action.index);

    case "STARTED":
      if (state.status !== "loading" || action.loadId !== state.loadId) {
        return state;
      }
      return { ...state, status: "playing" };

    case "AUTOPLAY_BLOCKED":
      if (state.status !== "loading" || action.loadId !== state.loadId) {
        return state;
      }
      return { ...state, status: "paused", pausedFrom: "playing" };

    case "FAILED": {
      if (action.loadId !== state.loadId) return state;
      const active =
        state.status === "loading" ||
        state.status === "playing" ||
        (state.status === "paused" && state.pausedFrom === "playing");
      if (!active) return state;
      // Bài cuối: không còn bài để bỏ qua, giữ nguyên lỗi để người dùng thấy.
      if (isLast(state)) {
        return { ...state, ...clearGap, status: "error", error: action.message };
      }
      return startCountdown(state, "error", action.now, action.message);
    }

    case "TRACK_ENDED":
      if (state.status !== "playing") return state;
      // Bài cuối cũng nghỉ như thường rồi quay lại bài đầu (xem `advance`).
      return startCountdown(state, "gap", action.now);

    case "TICK": {
      if (!isCounting(state)) return state;
      const remaining = state.gapEndsAt! - action.now;
      if (remaining <= 0) return advance(state);
      const countdown = toCountdown(remaining);
      if (countdown === state.countdown && remaining === state.gapRemainingMs) {
        return state;
      }
      return { ...state, gapRemainingMs: remaining, countdown };
    }

    case "PAUSE":
      if (state.status === "playing") {
        return { ...state, status: "paused", pausedFrom: "playing" };
      }
      if (isCounting(state)) {
        const remaining = Math.max(0, state.gapEndsAt! - action.now);
        return {
          ...state,
          status: "paused",
          pausedFrom: state.status as "gap" | "error",
          gapEndsAt: null,
          gapRemainingMs: remaining,
          countdown: toCountdown(remaining),
        };
      }
      return state;

    case "RESUME":
      if (state.status !== "paused" || !state.pausedFrom) return state;
      if (state.pausedFrom === "playing") {
        return { ...state, status: "playing", pausedFrom: null };
      }
      return {
        ...state,
        status: state.pausedFrom,
        pausedFrom: null,
        gapEndsAt: action.now + state.gapRemainingMs,
      };

    case "NEXT":
      if (state.trackCount === 0) return state;
      // Đang ở bài cuối → quay về bài đầu.
      return load(state, (state.currentIndex + 1) % state.trackCount);

    case "PREV":
      if (state.currentIndex < 0 || state.trackCount === 0) return state;
      return load(state, Math.max(0, state.currentIndex - 1));

    case "SKIP_GAP": {
      const inGap =
        isCounting(state) ||
        (state.status === "paused" &&
          (state.pausedFrom === "gap" || state.pausedFrom === "error"));
      return inGap ? advance(state) : state;
    }

    case "SET_GAP_SECONDS": {
      const gapSeconds = normalizeSeconds(action.seconds);
      if (gapSeconds === state.gapSeconds) return state;
      const deltaMs = (gapSeconds - state.gapSeconds) * 1000;
      const next = { ...state, gapSeconds };
      // Điều chỉnh luôn đếm ngược đang diễn ra theo độ chênh lệch.
      if (isCounting(state)) {
        const gapEndsAt = state.gapEndsAt! + deltaMs;
        const remaining = gapEndsAt - action.now;
        if (remaining <= 0) return advance(next);
        return {
          ...next,
          gapEndsAt,
          gapRemainingMs: remaining,
          countdown: toCountdown(remaining),
        };
      }
      if (
        state.status === "paused" &&
        (state.pausedFrom === "gap" || state.pausedFrom === "error")
      ) {
        const remaining = Math.max(0, state.gapRemainingMs + deltaMs);
        return {
          ...next,
          gapRemainingMs: remaining,
          countdown: toCountdown(remaining),
        };
      }
      return next;
    }
  }
}
