"use client";

import type { AudioTrack } from "@/lib/drive/types";
import type { PlayerStatus } from "@/lib/player/player-reducer";

interface Props {
  tracks: AudioTrack[];
  currentIndex: number;
  state: PlayerStatus;
  downloadProgress: number;
  onSelect: (index: number) => void;
}

export default function TrackList({
  tracks,
  currentIndex,
  state,
  downloadProgress,
  onSelect,
}: Props) {
  if (tracks.length === 0) return null;
  const started = state !== "idle";

  return (
    <ol className="divide-y divide-zinc-200 overflow-hidden rounded-lg border border-zinc-200 bg-white">
      {tracks.map((t, i) => {
        const active = started && i === currentIndex;
        let status = "";
        if (active) {
          if (state === "loading" && downloadProgress < 100)
            status = `Đang tải ${Math.round(downloadProgress)}%`;
          else if (state === "error") status = "Lỗi";
          else status = "Đã tải vào RAM";
        }
        return (
          <li key={t.id}>
            <button
              type="button"
              onClick={() => onSelect(i)}
              aria-current={active ? "true" : undefined}
              className={`flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm hover:bg-zinc-50 ${
                active ? "bg-blue-50 font-medium text-blue-900" : "text-zinc-800"
              }`}
            >
              <span className="w-6 shrink-0 text-right tabular-nums text-zinc-400">
                {active && state === "playing" ? "▶" : i + 1}
              </span>
              <span className="min-w-0 flex-1 truncate">{t.name}</span>
              {status && (
                <span className="shrink-0 text-xs text-zinc-500">{status}</span>
              )}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
