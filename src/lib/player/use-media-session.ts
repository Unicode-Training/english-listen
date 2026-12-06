"use client";

import { useEffect, useRef } from "react";
import type { PlaylistPlayer } from "./use-playlist-player";

/** Tích hợp Media Session API: metadata và điều khiển từ màn hình khoá/tai nghe. */
export function useMediaSession(player: PlaylistPlayer, trackCount: number): void {
  const ref = useRef(player);
  useEffect(() => {
    ref.current = player;
  });

  const supported = typeof navigator !== "undefined" && "mediaSession" in navigator;
  const title = player.currentTrack?.name ?? null;
  const idle = player.state === "idle";
  // Trong lúc nghỉ/đang tải vẫn đang phát đoạn im lặng → báo "playing" cho màn hình khoá.
  const playing =
    player.state === "playing" || player.state === "gap" || player.state === "loading";

  useEffect(() => {
    if (!supported) return;
    if (!title || idle) {
      navigator.mediaSession.metadata = null;
      return;
    }
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title,
        artist: "English Listen",
        album: "Google Drive",
      });
    } catch {
      /* MediaMetadata không khả dụng */
    }
  }, [supported, title, idle]);

  useEffect(() => {
    if (!supported) return;
    navigator.mediaSession.playbackState = idle ? "none" : playing ? "playing" : "paused";
  }, [supported, idle, playing]);

  useEffect(() => {
    if (!supported) return;
    const ms = navigator.mediaSession;
    const set = (a: MediaSessionAction, h: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(a, h);
      } catch {
        /* action không được hỗ trợ */
      }
    };
    set("play", () => {
      const p = ref.current;
      if (p.state === "idle" || p.state === "ended") p.play(0);
      else if (p.state === "paused") p.resume();
    });
    set("pause", () => {
      const s = ref.current.state;
      if (s === "playing" || s === "gap") ref.current.pause();
    });
    set("previoustrack", () => ref.current.prev());
    set("nexttrack", () => ref.current.next());
    return () => {
      set("play", null);
      set("pause", null);
      set("previoustrack", null);
      set("nexttrack", null);
    };
  }, [supported, trackCount]);
}
