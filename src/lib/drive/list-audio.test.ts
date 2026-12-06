import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { DriveError } from "./drive-error";
import { listAudioFiles } from "./list-audio";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("listAudioFiles", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubEnv("GOOGLE_DRIVE_API_KEY", "test-key");
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("lặp qua 2 trang, natural-sort kết quả", async () => {
    fetchMock
      .mockResolvedValueOnce(
        json({
          nextPageToken: "tok2",
          files: [
            { id: "a", name: "10.mp3", mimeType: "audio/mpeg", size: "300" },
            { id: "b", name: "2.mp3", mimeType: "audio/mpeg", size: "100" },
          ],
        }),
      )
      .mockResolvedValueOnce(json({ files: [{ id: "c", name: "1.mp3", mimeType: "audio/mpeg" }] }));

    const tracks = await listAudioFiles("FOLDER12345");

    expect(tracks.map((t) => t.name)).toEqual(["1.mp3", "2.mp3", "10.mp3"]);
    expect(tracks[0].size).toBeNull();
    expect(tracks[1]).toEqual({ id: "b", name: "2.mp3", size: 100, mimeType: "audio/mpeg" });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const u1 = new URL(fetchMock.mock.calls[0][0]);
    expect(u1.origin + u1.pathname).toBe("https://www.googleapis.com/drive/v3/files");
    expect(u1.searchParams.get("key")).toBe("test-key");
    expect(u1.searchParams.get("q")).toContain("'FOLDER12345' in parents and trashed=false");
    expect(u1.searchParams.get("pageSize")).toBe("1000");
    expect(u1.searchParams.get("supportsAllDrives")).toBe("true");
    expect(u1.searchParams.get("includeItemsFromAllDrives")).toBe("true");
    expect(u1.searchParams.get("fields")).toBe("nextPageToken,files(id,name,mimeType,size)");
    expect(u1.searchParams.has("pageToken")).toBe(false);
    expect(new URL(fetchMock.mock.calls[1][0]).searchParams.get("pageToken")).toBe("tok2");
  });

  it("map lỗi 404 thành DriveError tiếng Việt", async () => {
    fetchMock.mockResolvedValueOnce(json({ error: {} }, 404));
    const err = await listAudioFiles("FOLDER12345").catch((e) => e);
    expect(err).toBeInstanceOf(DriveError);
    expect(err.status).toBe(404);
    expect(err.message).toContain("Không tìm thấy thư mục");
  });

  it("map lỗi 403", async () => {
    fetchMock.mockResolvedValueOnce(json({}, 403));
    await expect(listAudioFiles("FOLDER12345")).rejects.toMatchObject({ status: 403 });
  });
});
