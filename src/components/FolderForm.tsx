"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { AudioTrack } from "@/lib/drive/types";

const STORAGE_KEY = "english-listen:last-url";

interface Props {
  onLoaded: (tracks: AudioTrack[], folderId: string) => void;
}

export default function FolderForm({ onLoaded }: Props) {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved) setUrl(saved);
    } catch {
      /* localStorage không khả dụng */
    }
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const value = url.trim();
    if (!value) {
      setError("Vui lòng dán link thư mục Google Drive.");
      return;
    }
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch(`/api/drive/list?url=${encodeURIComponent(value)}`);
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error ?? "Không tải được danh sách bài.");
      }
      const tracks: AudioTrack[] = data.tracks ?? [];
      try {
        localStorage.setItem(STORAGE_KEY, value);
      } catch {
        /* bỏ qua */
      }
      onLoaded(tracks, String(data.folderId ?? ""));
      setInfo(
        tracks.length
          ? `Đã tải ${tracks.length} bài.`
          : "Thư mục không có file audio nào.",
      );
    } catch (err) {
      setError(
        err instanceof TypeError
          ? "Lỗi mạng, vui lòng thử lại."
          : err instanceof Error
            ? err.message
            : "Đã có lỗi xảy ra.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      <label htmlFor="folder-url" className="block text-sm font-medium">
        Link thư mục Google Drive
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id="folder-url"
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://drive.google.com/drive/folders/..."
          className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:ring-blue-900"
        />
        <button
          type="submit"
          disabled={loading}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
        >
          {loading ? "Đang tải..." : "Tải danh sách"}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      {info && !error && <p className="text-sm text-zinc-500">{info}</p>}
    </form>
  );
}
