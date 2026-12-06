import "server-only";
import { getDriveApiKey } from "@/lib/env";
import { DriveError, driveErrorFromStatus } from "./drive-error";
import { naturalCompare } from "./natural-sort";
import type { AudioTrack } from "./types";

const FILES_URL = "https://www.googleapis.com/drive/v3/files";

interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
}
interface DriveListResponse {
  nextPageToken?: string;
  files?: DriveFile[];
}

export async function listAudioFiles(folderId: string): Promise<AudioTrack[]> {
  const key = getDriveApiKey();
  const tracks: AudioTrack[] = [];
  let pageToken: string | undefined;

  do {
    const params = new URLSearchParams({
      key,
      q: `'${folderId.replace(/['\\]/g, "")}' in parents and trashed=false and (mimeType contains 'audio/' or name contains '.mp3')`,
      fields: "nextPageToken,files(id,name,mimeType,size)",
      pageSize: "1000",
      supportsAllDrives: "true",
      includeItemsFromAllDrives: "true",
    });
    if (pageToken) params.set("pageToken", pageToken);

    let res: Response;
    try {
      res = await fetch(`${FILES_URL}?${params}`, { cache: "no-store" });
    } catch {
      throw new DriveError(0, "Không thể kết nối tới Google Drive. Vui lòng thử lại.");
    }
    if (!res.ok) throw driveErrorFromStatus(res.status);

    const data = (await res.json()) as DriveListResponse;
    for (const f of data.files ?? []) {
      tracks.push({
        id: f.id,
        name: f.name,
        mimeType: f.mimeType,
        size: f.size !== undefined ? Number(f.size) : null,
      });
    }
    pageToken = data.nextPageToken;
  } while (pageToken);

  return tracks.sort((a, b) => naturalCompare(a.name, b.name));
}
