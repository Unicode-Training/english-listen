"use client";

import { useState } from "react";
import type { AudioTrack } from "@/lib/drive/types";
import { usePlaylistPlayer } from "@/lib/player/use-playlist-player";
import FolderForm from "./FolderForm";
import PlayerControls from "./PlayerControls";
import TrackList from "./TrackList";

export default function ListenApp() {
  const [tracks, setTracks] = useState<AudioTrack[]>([]);
  const player = usePlaylistPlayer(tracks, { gapSeconds: 10 });

  return (
    <div className="space-y-4">
      <FolderForm onLoaded={setTracks} />
      {tracks.length > 0 && (
        <>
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
