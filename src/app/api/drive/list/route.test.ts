import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));
const listAudioFiles = vi.fn();
vi.mock("@/lib/drive/list-audio", () => ({ listAudioFiles: (id: string) => listAudioFiles(id) }));

import { DriveError } from "@/lib/drive/drive-error";
import { GET } from "./route";

const call = (url?: string) =>
  GET(
    new NextRequest(
      "http://localhost/api/drive/list" + (url === undefined ? "" : `?url=${encodeURIComponent(url)}`),
    ),
  );

describe("GET /api/drive/list", () => {
  beforeEach(() => {
    listAudioFiles.mockReset();
  });

  it("trả 400 khi thiếu hoặc sai url", async () => {
    for (const u of [undefined, "", "https://example.com/abc"]) {
      const res = await call(u);
      expect(res.status).toBe(400);
      expect((await res.json()).error).toMatch(/không hợp lệ/);
    }
    expect(listAudioFiles).not.toHaveBeenCalled();
  });

  it("trả folderId và tracks", async () => {
    const tracks = [{ id: "a", name: "1.mp3", size: 10, mimeType: "audio/mpeg" }];
    listAudioFiles.mockResolvedValue(tracks);
    const id = "1U7eKS5IE4OScuFViQBZ5F79ASXYZfpeb";
    const res = await call(`https://drive.google.com/drive/u/0/folders/${id}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ folderId: id, tracks });
    expect(listAudioFiles).toHaveBeenCalledWith(id);
  });

  it("chuyển DriveError thành status tương ứng", async () => {
    listAudioFiles.mockImplementation(async () => {
      throw new DriveError(404, "Không tìm thấy thư mục");
    });
    const res = await call("1U7eKS5IE4OScuFViQBZ5F79ASXYZfpeb");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Không tìm thấy thư mục" });
  });

  it("lỗi mạng (status 0) thành 502, lỗi lạ thành 500", async () => {
    listAudioFiles.mockRejectedValueOnce(new DriveError(0, "Không thể kết nối"));
    expect((await call("1U7eKS5IE4OScuFViQBZ5F79ASXYZfpeb")).status).toBe(502);
    vi.spyOn(console, "error").mockImplementation(() => {});
    listAudioFiles.mockRejectedValueOnce(new Error("boom"));
    expect((await call("1U7eKS5IE4OScuFViQBZ5F79ASXYZfpeb")).status).toBe(500);
  });
});
