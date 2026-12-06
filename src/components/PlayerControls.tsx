"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import type { PlaylistPlayer } from "@/lib/player/use-playlist-player";

function fmt(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

interface Props {
  player: PlaylistPlayer;
  trackCount: number;
}


export default function PlayerControls({ player: p, trackCount }: Props) {
  const idle = p.state === "idle";
  const playing = p.state === "playing";
  const canSeek = p.state === "playing" || (p.state === "paused" && p.duration > 0);

  function toggle() {
    if (idle || p.state === "ended") p.play(0);
    else if (playing) p.pause();
    else if (p.state === "paused") p.resume();
  }

  const ref = useRef({ p, toggle, trackCount });
  useEffect(() => {
    ref.current = { p, toggle, trackCount };
  });

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.isContentEditable ||
          ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))
      ) {
        return;
      }
      const { p, toggle, trackCount } = ref.current;
      if (trackCount === 0) return;
      const active = p.state !== "idle";
      const key = e.key.toLowerCase();
      if (e.key === " ") {
        if (t?.tagName === "BUTTON") return; // để nút tự xử lý Space
        e.preventDefault();
        toggle();
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        if (!active) return;
        if (e.shiftKey) {
          if (e.key === "ArrowLeft") p.prev();
          else p.next();
        } else if (p.state === "playing" || (p.state === "paused" && p.duration > 0)) {
          const d = e.key === "ArrowLeft" ? -5 : 5;
          p.seek(Math.min(p.duration, Math.max(0, p.currentTime + d)));
        }
      } else if (!e.shiftKey && (key === "n" || key === "p")) {
        if (!active) return;
        if (key === "n") p.next();
        else p.prev();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);


  const hasTrack = !!p.currentTrack && !idle;
  const max = p.duration || 0;
  const value = Math.min(p.currentTime, max);
  const pct = max > 0 ? (value / max) * 100 : 0;

  let statusLabel = `Sẵn sàng · ${trackCount} bài`;
  if (hasTrack) {
    const pos = `Bài ${p.currentIndex + 1}/${trackCount}`;
    const word =
      p.state === "playing"
        ? "Đang phát"
        : p.state === "paused"
          ? "Tạm dừng"
          : p.state === "loading"
            ? "Đang tải"
            : p.state === "gap"
              ? "Đang nghỉ"
              : p.state === "error"
                ? "Lỗi"
                : "Đã xong";
    statusLabel = `${word} · ${pos}`;
  }

  return (
    <section
      aria-label="Trình phát"
      className="overflow-hidden rounded-2xl border border-zinc-200 bg-white text-zinc-900 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
    >
      <div className="space-y-4 p-4 sm:p-6">
        <div className="flex items-center gap-3">
          <div
            aria-hidden
            className={`flex size-12 shrink-0 items-center justify-center rounded-xl ${
              playing
                ? "bg-blue-600 text-white"
                : "bg-zinc-100 text-zinc-400 dark:bg-zinc-800 dark:text-zinc-500"
            }`}
          >
            <MusicIcon className="size-6" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium uppercase tracking-wide text-blue-600 dark:text-blue-400">
              {statusLabel}
            </p>
            <p
              className={`truncate text-base font-semibold ${
                hasTrack ? "" : "text-zinc-400 dark:text-zinc-500"
              }`}
              title={hasTrack ? p.currentTrack!.name : undefined}
            >
              {hasTrack ? p.currentTrack!.name : "Chưa phát bài nào"}
            </p>
          </div>
        </div>

        {p.state === "gap" && (
          <div className="flex items-center justify-between gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
            <span>
              {p.currentIndex >= trackCount - 1 ? "Hết danh sách, phát lại từ đầu sau" : "Bài tiếp theo sau"}{" "}
              <b className="tabular-nums">{p.countdown}s</b>
            </span>
            <button type="button" onClick={p.skipGap} className="font-medium underline underline-offset-2">
              Bỏ qua nghỉ
            </button>
          </div>
        )}
        {p.state === "loading" && (
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Đang tải bài... {Math.round(p.downloadProgress)}%
          </p>
        )}
        {p.state === "error" && (
          <div className="flex items-center justify-between gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">
            <span>
              {p.error ?? "Có lỗi khi phát."} Tự chuyển bài sau {p.countdown}s
            </span>
            <button type="button" onClick={p.skipGap} className="shrink-0 font-medium underline underline-offset-2">
              Bỏ qua
            </button>
          </div>
        )}
        {p.state === "ended" && (
          <p className="text-sm text-zinc-500 dark:text-zinc-400">Đã phát hết danh sách.</p>
        )}

        <div>
          <input
            type="range"
            aria-label="Thanh tiến trình"
            min={0}
            max={max}
            step={0.1}
            value={value}
            disabled={!canSeek}
            onChange={(e) => p.seek(Number(e.target.value))}
            className="seek-bar"
            style={{ "--seek-pct": `${pct}%` } as CSSProperties}
          />
          <div className="mt-1 flex justify-between text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
            <span>{fmt(p.currentTime)}</span>
            <span>{fmt(p.duration)}</span>
          </div>
        </div>

        <div className="flex items-center justify-center gap-4 sm:gap-6">
          <button
            type="button"
            aria-label="Bài trước"
            title="Bài trước (P)"
            className={iconBtn}
            onClick={p.prev}
            disabled={idle || p.currentIndex <= 0}
          >
            <PrevIcon className="size-5" />
          </button>
          <button
            type="button"
            aria-label={playing ? "Tạm dừng" : "Phát"}
            title={playing ? "Tạm dừng (Space)" : "Phát (Space)"}
            className="flex size-16 items-center justify-center rounded-full bg-blue-600 text-white shadow-md shadow-blue-600/30 transition hover:bg-blue-700 active:scale-95 disabled:opacity-40 disabled:shadow-none focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-300 dark:focus-visible:ring-blue-800"
            onClick={toggle}
            disabled={trackCount === 0}
          >
            {playing ? <PauseIcon className="size-7" /> : <PlayIcon className="ml-1 size-7" />}
          </button>
          <button
            type="button"
            aria-label="Bài sau"
            title="Bài sau (N)"
            className={iconBtn}
            onClick={p.next}
            disabled={idle || trackCount === 0}
          >
            <NextIcon className="size-5" />
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-3 border-t border-zinc-200 bg-zinc-50 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-6 dark:border-zinc-800 dark:bg-zinc-950/40">
        <label className="flex items-center gap-2 text-zinc-600 dark:text-zinc-300">
          Nghỉ giữa các bài
          <input
            type="number"
            min={0}
            max={60}
            value={p.gapSeconds}
            onChange={(e) => {
              const n = Math.round(Number(e.target.value));
              p.setGapSeconds(Number.isFinite(n) ? Math.min(60, Math.max(0, n)) : 10);
            }}
            className="w-14 rounded-md border border-zinc-300 bg-white px-2 py-1 text-center tabular-nums text-zinc-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:ring-blue-900"
          />
          giây
        </label>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
          <span>
            <Kbd>Space</Kbd> phát/dừng
          </span>
          <span>
            <Kbd>←</Kbd>
            <Kbd>→</Kbd> tua 5s
          </span>
          <span>
            <Kbd>P</Kbd>
            <Kbd>N</Kbd> bài trước/sau
          </span>
        </p>
      </div>
    </section>
  );
}

const iconBtn =
  "flex size-11 items-center justify-center rounded-full border border-zinc-200 text-zinc-700 transition hover:bg-zinc-100 active:scale-95 disabled:pointer-events-none disabled:opacity-35 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:focus-visible:ring-blue-900";

function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="mr-0.5 inline-flex min-w-5 items-center justify-center rounded border border-zinc-300 bg-white px-1 font-sans text-[11px] text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
      {children}
    </kbd>
  );
}

type IconProps = { className?: string };

function PlayIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
      <path d="M7 4.5v15a1 1 0 0 0 1.52.85l12-7.5a1 1 0 0 0 0-1.7l-12-7.5A1 1 0 0 0 7 4.5Z" />
    </svg>
  );
}

function PauseIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
      <rect x="6" y="4" width="4" height="16" rx="1" />
      <rect x="14" y="4" width="4" height="16" rx="1" />
    </svg>
  );
}

function PrevIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
      <rect x="4" y="5" width="2.5" height="14" rx="1" />
      <path d="M20 5.9v12.2a1 1 0 0 1-1.55.83L9.3 12.83a1 1 0 0 1 0-1.66l9.15-6.1A1 1 0 0 1 20 5.9Z" />
    </svg>
  );
}

function NextIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
      <rect x="17.5" y="5" width="2.5" height="14" rx="1" />
      <path d="M4 5.9v12.2a1 1 0 0 0 1.55.83l9.15-6.1a1 1 0 0 0 0-1.66l-9.15-6.1A1 1 0 0 0 4 5.9Z" />
    </svg>
  );
}

function MusicIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      <path d="M9 18V5l12-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="16" r="3" />
    </svg>
  );
}
