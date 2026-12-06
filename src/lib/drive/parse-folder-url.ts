const BARE_ID = /^[A-Za-z0-9_-]{10,}$/;

/** Trích ID thư mục Google Drive từ link hoặc chuỗi ID trần. */
export function parseFolderId(input: string): string | null {
  const value = input?.trim();
  if (!value) return null;
  if (BARE_ID.test(value)) return value;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (!/(^|\.)drive\.google\.com$/.test(url.hostname)) return null;

  const m = url.pathname.match(/\/folders\/([A-Za-z0-9_-]{10,})/);
  if (m) return m[1];

  const id = url.searchParams.get("id");
  if (id && BARE_ID.test(id)) return id;
  return null;
}
