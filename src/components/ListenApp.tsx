"use client";

import { useEffect, useRef, useState } from "react";
import type { AudioTrack } from "@/lib/drive/types";
import { loadSettings, saveSettings } from "@/lib/player/saved-settings";
import { useMediaSession } from "@/lib/player/use-media-session";
import { usePlaylistPlayer } from "@/lib/player/use-playlist-player";
import FolderForm from "./FolderForm";
import PlayerControls from "./PlayerControls";
import TrackList from "./TrackList";

export default function ListenApp() {
  const [tracks, setTracks] = useState<AudioTrack[]>([]);
  const [folderId, setFolderId] = useState("");
  const [resumeIndex, setResumeIndex] = useState<number | null>(null);
  const player = usePlaylistPlayer(tracks, { gapSeconds: 10 });
  useMediaSession(player, tracks.length);

  const { setGapSeconds } = player;
  const loadedGap = useRef(false);
  useEffect(() => {
    const g = loadSettings().gapSeconds;
    if (g !== undefined) setGapSeconds(g);
    loadedGap.current = true;
  }, [setGapSeconds]);

  useEffect(() => {
    if (loadedGap.current) saveSettings({ gapSeconds: player.gapSeconds });
  }, [player.gapSeconds]);

  const active = player.state !== "idle";
  useEffect(() => {
    if (active && folderId) {
      saveSettings({ folderId, index: player.currentIndex });
    }
  }, [active, folderId, player.currentIndex]);

  function onLoaded(list: AudioTrack[], id: string) {
    setTracks(list);
    setFolderId(id);
    const s = loadSettings();
    setResumeIndex(
      s.folderId === id && s.index !== undefined && s.index < list.length
        ? s.index
        : null,
    );
  }

  const showResume = resumeIndex !== null && !active && tracks[resumeIndex];

  return (
    <div className="space-y-4">
      <FolderForm onLoaded={onLoaded} />
      {tracks.length > 0 && (
        <>
          {showResume && (
            <button
              type="button"
              onClick={() => player.play(resumeIndex)}
              className="w-full rounded-lg border border-blue-600 bg-blue-50 px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-100 dark:border-blue-500 dark:bg-blue-500/10 dark:text-blue-300 dark:hover:bg-blue-500/20"
            >
              ▶ Nghe tiếp bài {resumeIndex + 1}: {tracks[resumeIndex].name}
            </button>
          )}
          <PlayerControls player={player} trackCount={tracks.length} />
          <TrackList
            tracks={tracks}
            currentIndex={player.currentIndex}
            state={player.state}
            downloadProgress={player.downloadProgress}
            onSelect={player.play}
          />
        </>
      )}
    </div>
  );
}
