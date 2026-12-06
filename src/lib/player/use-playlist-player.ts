"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import type { AudioTrack } from "@/lib/drive/types";
import { AudioCache } from "./audio-cache";
import {
  createInitialState,
  playerReducer,
  type PlayerState,
  type PlayerStatus,
} from "./player-reducer";

export interface PlaylistPlayerOptions {
  /** Số giây nghỉ giữa các bài (giá trị ban đầu, đổi bằng `setGapSeconds`). */
  gapSeconds?: number;
  /** Số bài kế tiếp được tải trước khi đang phát. */
  prefetchAhead?: number;
}

export interface PlaylistPlayer {
  state: PlayerStatus;
  currentIndex: number;
  currentTrack: AudioTrack | null;
  /** Số giây còn lại của khoảng nghỉ (hoặc trước khi bỏ qua bài lỗi). */
  countdown: number;
  currentTime: number;
  duration: number;
  /** Tiến độ tải bài hiện tại, 0–100. */
  downloadProgress: number;
  error: string | null;
  gapSeconds: number;
  play: (index: number) => void;
  pause: () => void;
  resume: () => void;
  next: () => void;
  prev: () => void;
  skipGap: () => void;
  seek: (time: number) => void;
  setGapSeconds: (seconds: number) => void;
}

const TICK_MS = 200;

/**
 * WAV im lặng 1 giây (8 kHz, 8-bit mono). Dùng để:
 * - "mở khoá" audio trong thao tác người dùng (Safari/iOS);
 * - phát lặp trong lúc nghỉ/đang tải bài kế tiếp, giữ audio session hoạt động.
 *   iOS (nhất là PWA khi khoá màn hình) tắt audio session ngay khi element dừng;
 *   khi đó `play()` bài sau vẫn resolve nhưng không có tiếng và timer bị treo.
 */
function createSilentWavUrl(): string {
  const sampleRate = 8000;
  const dataSize = sampleRate; // 1 giây
  const buf = new ArrayBuffer(44 + dataSize);
  const v = new DataView(buf);
  const str = (o: number, t: string) => {
    for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i));
  };
  str(0, "RIFF");
  v.setUint32(4, 36 + dataSize, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate, true); // byte rate
  v.setUint16(32, 1, true); // block align
  v.setUint16(34, 8, true); // bits per sample
  str(36, "data");
  v.setUint32(40, dataSize, true);
  new Uint8Array(buf, 44).fill(128); // 8-bit unsigned: 128 = im lặng
  return URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
}

function errorName(e: unknown): string | undefined {
  return e instanceof Error || e instanceof DOMException ? e.name : undefined;
}

function errorMessage(e: unknown, fallback: string): string {
  return e instanceof Error && e.message ? e.message : fallback;
}

/**
 * Điều khiển phát playlist bằng một `HTMLAudioElement` duy nhất, có khoảng nghỉ
 * `gapSeconds` giữa các bài, tải trước bài kế tiếp qua `AudioCache`.
 *
 * Lần phát đầu tiên phải gọi từ thao tác người dùng (click) vì chính sách autoplay;
 * các lần chuyển bài sau dùng lại cùng audio element nên vẫn phát được.
 */
export function usePlaylistPlayer(
  tracks: AudioTrack[],
  options: PlaylistPlayerOptions = {},
): PlaylistPlayer {
  const { gapSeconds: initialGap = 10, prefetchAhead: rawAhead = 2 } = options;
  const prefetchAhead = Math.max(0, Math.floor(rawAhead));

  const tracksKey = tracks.map((t) => t.id).join("\n");
  const ids = useMemo(() => (tracksKey ? tracksKey.split("\n") : []), [tracksKey]);

  const [state, dispatch] = useReducer(playerReducer, undefined, () =>
    createInitialState(ids.length, initialGap),
  );
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [progress, setProgress] = useState<{ id: string | null; percent: number }>({
    id: null,
    percent: 0,
  });

  // Danh sách bài đổi → đặt lại state ngay trong lúc render (mẫu "state từ props").
  const [prevKey, setPrevKey] = useState(tracksKey);
  if (prevKey !== tracksKey) {
    setPrevKey(tracksKey);
    dispatch({ type: "RESET", trackCount: ids.length });
    setCurrentTime(0);
    setDuration(0);
    setProgress({ id: null, percent: 0 });
  }

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const cacheRef = useRef<AudioCache | null>(null);
  const stateRef = useRef<PlayerState>(state);
  const currentIdRef = useRef<string | null>(null);
  /** objectUrl của bài đang gán cho audio; sự kiện từ src khác bị bỏ qua. */
  const currentUrlRef = useRef<string | null>(null);
  const unlockedRef = useRef(false);
  /** objectUrl của WAV im lặng (tạo khi mount). */
  const silentUrlRef = useRef<string | null>(null);

  /** Phát lặp đoạn im lặng (giữ audio session iOS) nếu chưa phát. */
  const startSilence = useCallback(() => {
    const audio = audioRef.current;
    const silent = silentUrlRef.current;
    if (!audio || !silent) return;
    if (audio.src === silent && !audio.paused) return;
    currentUrlRef.current = null;
    audio.loop = true;
    if (audio.src !== silent) audio.src = silent;
    audio.play().catch(() => {});
  }, []);

  const currentId = ids[state.currentIndex] ?? null;

  useEffect(() => {
    stateRef.current = state;
    currentIdRef.current = currentId;
  });

  // Tạo audio element duy nhất và gắn sự kiện.
  useEffect(() => {
    const audio = new Audio();
    audio.preload = "auto";
    audioRef.current = audio;
    const silentUrl = createSilentWavUrl();
    silentUrlRef.current = silentUrl;
    const own = () =>
      currentUrlRef.current !== null && audio.src === currentUrlRef.current;

    const onEnded = () => {
      if (!own()) return;
      dispatch({ type: "TRACK_ENDED", now: Date.now() });
      // Chuyển ngay sang im lặng ngay trong handler (không chờ render) để iOS
      // không kịp tắt audio session khi đang khoá màn hình.
      startSilence();
    };
    const onTimeUpdate = () => {
      if (own()) setCurrentTime(audio.currentTime);
      // Khi khoá màn hình, setInterval có thể bị giãn; timeupdate của đoạn im lặng
      // là nhịp dự phòng cho đồng hồ nghỉ.
      else if (audio.src === silentUrl) dispatch({ type: "TICK", now: Date.now() });
    };
    const onDuration = () => {
      if (own()) setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
    };
    // Đồng bộ khi bị dừng/phát từ bên ngoài (phím media, tai nghe...).
    // Sự kiện `pause` cũng bắn ngay trước `ended` → bỏ qua khi `audio.ended`.
    const onPause = () => {
      if (own() && !audio.ended && stateRef.current.status === "playing") {
        dispatch({ type: "PAUSE", now: Date.now() });
      }
    };
    const onPlay = () => {
      const s = stateRef.current;
      if (own() && s.status === "paused" && s.pausedFrom === "playing") {
        dispatch({ type: "RESUME", now: Date.now() });
      }
    };
    const onError = () => {
      if (!own()) return;
      dispatch({
        type: "FAILED",
        loadId: stateRef.current.loadId,
        message: "Không phát được file audio này.",
        now: Date.now(),
      });
      startSilence();
    };

    audio.addEventListener("ended", onEnded);
    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("durationchange", onDuration);
    audio.addEventListener("loadedmetadata", onDuration);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("play", onPlay);
    audio.addEventListener("error", onError);
    return () => {
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("durationchange", onDuration);
      audio.removeEventListener("loadedmetadata", onDuration);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("error", onError);
      currentUrlRef.current = null;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      if (audioRef.current === audio) audioRef.current = null;
      if (silentUrlRef.current === silentUrl) silentUrlRef.current = null;
      URL.revokeObjectURL(silentUrl);
      unlockedRef.current = false;
    };
  }, [startSilence]);

  // Một AudioCache cho mỗi danh sách bài; dọn sạch (abort + revoke) khi đổi/unmount.
  // Không giới hạn maxItems: cửa sổ giữ lại do `keepWindow` trong effect prefetch quyết định.
  useEffect(() => {
    const cache = new AudioCache({ maxItems: Number.POSITIVE_INFINITY });
    cacheRef.current = cache;
    const unsubscribe = cache.subscribe((id, percent) => {
      if (id !== currentIdRef.current) return;
      setProgress((p) => (p.id === id && p.percent === percent ? p : { id, percent }));
    });
    return () => {
      unsubscribe();
      cache.dispose();
      if (cacheRef.current === cache) cacheRef.current = null;
      currentUrlRef.current = null;
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      }
    };
  }, [tracksKey]);

  // loading: lấy objectUrl từ cache → gán src → play().
  useEffect(() => {
    if (state.status !== "loading" || !currentId) return;
    const cache = cacheRef.current;
    const audio = audioRef.current;
    if (!cache || !audio) return;
    const loadId = state.loadId;
    let cancelled = false;

    cache.get(currentId).then(
      (url) => {
        if (cancelled) return;
        setProgress({ id: currentId, percent: 100 });
        setCurrentTime(0);
        setDuration(0);
        currentUrlRef.current = url;
        audio.loop = false;
        audio.src = url;
        audio.play().then(
          () => {
            if (!cancelled) dispatch({ type: "STARTED", loadId });
          },
          (e: unknown) => {
            const name = errorName(e);
            if (cancelled || name === "AbortError") return;
            if (name === "NotAllowedError") {
              // Trình duyệt chặn autoplay: chờ người dùng bấm resume().
              dispatch({ type: "AUTOPLAY_BLOCKED", loadId });
            } else {
              dispatch({
                type: "FAILED",
                loadId,
                message: errorMessage(e, "Không phát được file audio này."),
                now: Date.now(),
              });
            }
          },
        );
      },
      (e: unknown) => {
        if (cancelled || errorName(e) === "AbortError") return;
        dispatch({
          type: "FAILED",
          loadId,
          message: errorMessage(e, "Tải file audio thất bại."),
          now: Date.now(),
        });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [state.status, state.loadId, currentId]);

  // Đồng hồ đếm ngược khoảng nghỉ (dựa trên timestamp, interval chỉ để cập nhật).
  const counting =
    (state.status === "gap" || state.status === "error") && state.gapEndsAt !== null;
  useEffect(() => {
    if (!counting) return;
    const timer = setInterval(() => dispatch({ type: "TICK", now: Date.now() }), TICK_MS);
    return () => clearInterval(timer);
  }, [counting]);

  // Giữ đoạn im lặng chạy trong lúc nghỉ / chờ tải; dừng khi không còn cần.
  // (Lúc `loading` effect tải sẽ tự thay src, nên không dừng ở đây.)
  useEffect(() => {
    const audio = audioRef.current;
    const silent = silentUrlRef.current;
    if (!audio || !silent) return;
    if (counting) startSilence();
    else if (state.status !== "loading" && audio.src === silent && !audio.paused) {
      audio.pause();
    }
  }, [counting, state.status, startSilence]);

  // Đang phát: tải trước các bài kế tiếp và bỏ bài cũ khỏi bộ nhớ.
  useEffect(() => {
    if (state.status !== "playing") return;
    const cache = cacheRef.current;
    if (!cache) return;
    const i = state.currentIndex;
    // Danh sách phát lặp lại: gần cuối thì tải trước các bài đầu.
    const ahead: string[] = [];
    for (let k = 1; k <= Math.min(prefetchAhead, ids.length - 1); k++) {
      ahead.push(ids[(i + k) % ids.length]);
    }
    const keep = AudioCache.keepWindow(ids, i, 0, 1);
    cache.evict([...keep, ...ahead.filter((id) => !keep.includes(id))]);
    cache.prefetch(ahead);
  }, [state.status, state.currentIndex, ids, prefetchAhead]);

  /** Gọi trong thao tác người dùng để trình duyệt cho phép phát các lần sau. */
  const unlock = useCallback(() => {
    if (!audioRef.current || unlockedRef.current) return;
    unlockedRef.current = true;
    startSilence();
  }, [startSilence]);

  const play = useCallback(
    (index: number) => {
      unlock();
      dispatch({ type: "PLAY", index });
    },
    [unlock],
  );

  const pause = useCallback(() => {
    const wasPlaying = stateRef.current.status === "playing";
    dispatch({ type: "PAUSE", now: Date.now() });
    if (wasPlaying) audioRef.current?.pause();
  }, []);

  const resume = useCallback(() => {
    const s = stateRef.current;
    if (s.status !== "paused") return;
    dispatch({ type: "RESUME", now: Date.now() });
    if (s.pausedFrom !== "playing") {
      unlock();
      // Trong thao tác người dùng: bật lại im lặng ngay cho khoảng nghỉ còn lại.
      startSilence();
      return;
    }
    audioRef.current?.play().catch((e: unknown) => {
      if (errorName(e) !== "AbortError") dispatch({ type: "PAUSE", now: Date.now() });
    });
  }, [unlock, startSilence]);

  const next = useCallback(() => {
    unlock();
    dispatch({ type: "NEXT" });
  }, [unlock]);

  const prev = useCallback(() => {
    unlock();
    dispatch({ type: "PREV" });
  }, [unlock]);

  const skipGap = useCallback(() => {
    unlock();
    dispatch({ type: "SKIP_GAP" });
  }, [unlock]);

  const seek = useCallback((time: number) => {
    const audio = audioRef.current;
    if (!audio || !currentUrlRef.current || audio.src !== currentUrlRef.current) return;
    if (!Number.isFinite(time)) return;
    const max = Number.isFinite(audio.duration) ? audio.duration : Infinity;
    const t = Math.min(Math.max(0, time), max);
    audio.currentTime = t;
    setCurrentTime(t);
  }, []);

  const setGapSeconds = useCallback((seconds: number) => {
    dispatch({ type: "SET_GAP_SECONDS", seconds, now: Date.now() });
  }, []);

  return {
    state: state.status,
    currentIndex: state.currentIndex,
    currentTrack: tracks[state.currentIndex] ?? null,
    countdown: state.countdown,
    currentTime,
    duration,
    downloadProgress: progress.id !== null && progress.id === currentId ? progress.percent : 0,
    error: state.error,
    gapSeconds: state.gapSeconds,
    play,
    pause,
    resume,
    next,
    prev,
    skipGap,
    seek,
    setGapSeconds,
  };
}
