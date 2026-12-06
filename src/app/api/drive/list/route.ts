import { NextResponse, type NextRequest } from "next/server";
import { DriveError, parseFolderId } from "@/lib/drive";
import { listAudioFiles } from "@/lib/drive/list-audio";


export async function GET(request: NextRequest) {
  const url = request.nextUrl.searchParams.get("url") ?? "";
  const folderId = parseFolderId(url);
  if (!folderId) {
    return NextResponse.json(
      { error: "Link hoặc ID thư mục Google Drive không hợp lệ." },
      { status: 400 },
    );
  }

  try {
    const tracks = await listAudioFiles(folderId);
    return NextResponse.json({ folderId, tracks });
  } catch (err) {
    if (err instanceof DriveError) {
      const status = err.status >= 400 && err.status < 600 ? err.status : 502;
      return NextResponse.json({ error: err.message }, { status });
    }
    console.error("Lỗi không mong đợi khi liệt kê thư mục Drive:", err);
    return NextResponse.json(
      { error: "Máy chủ gặp lỗi khi đọc thư mục Google Drive." },
      { status: 500 },
    );
  }
}
