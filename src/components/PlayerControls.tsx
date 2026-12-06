"use client";

import { useEffect, useRef } from "react";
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

const btn =
  "rounded-full border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-40";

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

  return (
    <div className="space-y-3 rounded-lg border border-zinc-200 bg-white p-3 sm:p-4">
      <div className="min-h-5 truncate text-sm font-medium">
        {p.currentTrack && !idle ? p.currentTrack.name : "Chưa phát bài nào"}
      </div>

      {p.state === "gap" && (
        <div className="flex items-center justify-between gap-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <span>Bài tiếp theo sau {p.countdown}s</span>
          <button type="button" onClick={p.skipGap} className="font-medium underline">
            Bỏ qua nghỉ
          </button>
        </div>
      )}
      {p.state === "loading" && (
        <p className="text-sm text-zinc-500">
          Đang tải bài... {Math.round(p.downloadProgress)}%
        </p>
      )}
      {p.state === "error" && (
        <div className="flex items-center justify-between gap-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          <span>{p.error ?? "Có lỗi khi phát."} Tự chuyển bài sau {p.countdown}s</span>
          <button type="button" onClick={p.skipGap} className="font-medium underline">
            Bỏ qua
          </button>
        </div>
      )}
      {p.state === "ended" && (
        <p className="text-sm text-zinc-500">Đã phát hết danh sách.</p>
      )}

      <div className="flex items-center gap-2 text-xs tabular-nums text-zinc-500">
        <span className="w-10 text-right">{fmt(p.currentTime)}</span>
        <input
          type="range"
          aria-label="Thanh tiến trình"
          min={0}
          max={p.duration || 0}
          step={0.1}
          value={Math.min(p.currentTime, p.duration || 0)}
          disabled={!canSeek}
          onChange={(e) => p.seek(Number(e.target.value))}
          className="min-w-0 flex-1 accent-blue-600"
        />
        <span className="w-10">{fmt(p.duration)}</span>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          className={btn}
          onClick={p.prev}
          disabled={idle || p.currentIndex <= 0}
        >
          ⏮ Trước
        </button>
        <button
          type="button"
          className={`${btn} !border-blue-600 !bg-blue-600 !text-white hover:!bg-blue-700`}
          onClick={toggle}
          disabled={trackCount === 0}
        >
          {playing ? "⏸ Tạm dừng" : "▶ Phát"}
        </button>
        <button
          type="button"
          className={btn}
          onClick={p.next}
          disabled={idle || p.currentIndex >= trackCount - 1}
        >
          Sau ⏭
        </button>
      </div>

      <label className="flex items-center justify-center gap-2 text-sm text-zinc-600">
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
          className="w-16 rounded-md border border-zinc-300 px-2 py-1 text-center"
        />
        giây
      </label>
      <p className="text-center text-xs text-zinc-400">
        Phím tắt: Space phát/dừng · ←/→ tua 5s · Shift+←/→ hoặc P/N bài trước/sau
      </p>
    </div>
  );
}
