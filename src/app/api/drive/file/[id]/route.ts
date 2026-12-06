import { getDriveApiKey } from "@/lib/env";


const ID_REGEX = /^[A-Za-z0-9_-]{10,100}$/;

function errorResponse(status: number, error: string) {
  return Response.json({ error }, { status });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!ID_REGEX.test(id)) {
    return errorResponse(400, "ID file Google Drive không hợp lệ.");
  }

  let key: string;
  try {
    key = getDriveApiKey();
  } catch {
    return errorResponse(500, "Máy chủ chưa được cấu hình API key Google Drive.");
  }

  const qs = new URLSearchParams({ alt: "media", key, supportsAllDrives: "true" });
  const headers: Record<string, string> = {};
  const range = request.headers.get("range");
  if (range) headers.Range = range;

  let upstream: Response;
  try {
    upstream = await fetch(
      `https://www.googleapis.com/drive/v3/files/${id}?${qs}`,
      { headers, cache: "no-store", signal: request.signal },
    );
  } catch {
    return errorResponse(502, "Không thể kết nối tới Google Drive. Vui lòng thử lại.");
  }

  if (!upstream.ok && upstream.status !== 206) {
    const status = upstream.status === 416 ? 416 : upstream.status;
    const message =
      status === 404
        ? "Không tìm thấy file âm thanh hoặc file chưa được chia sẻ công khai."
        : status === 403
          ? "Google Drive từ chối truy cập file (sai API key, hết hạn mức hoặc file bị hạn chế)."
          : status === 416
            ? "Khoảng byte yêu cầu không hợp lệ."
            : `Lỗi khi tải file từ Google Drive (HTTP ${status}).`;
    await upstream.body?.cancel().catch(() => {});
    return errorResponse(status, message);
  }

  const out = new Headers();
  const type = upstream.headers.get("content-type");
  out.set(
    "Content-Type",
    type && /^(audio|video)\//i.test(type) ? type : "audio/mpeg",
  );
  for (const h of ["content-length", "content-range"]) {
    const v = upstream.headers.get(h);
    if (v) out.set(h, v);
  }
  out.set("Accept-Ranges", upstream.headers.get("accept-ranges") ?? "bytes");
  out.set("Cache-Control", "private, max-age=3600");

  return new Response(upstream.body, { status: upstream.status, headers: out });
}
