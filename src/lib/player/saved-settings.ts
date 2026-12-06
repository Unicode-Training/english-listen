const KEY = "english-listen:settings";

export interface SavedSettings {
  gapSeconds?: number;
  folderId?: string;
  index?: number;
}

export function loadSettings(): SavedSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const d = JSON.parse(raw);
    const out: SavedSettings = {};
    if (typeof d?.gapSeconds === "number" && d.gapSeconds >= 0 && d.gapSeconds <= 60) {
      out.gapSeconds = Math.round(d.gapSeconds);
    }
    if (typeof d?.folderId === "string") out.folderId = d.folderId;
    if (Number.isInteger(d?.index) && d.index >= 0) out.index = d.index;
    return out;
  } catch {
    return {};
  }
}

export function saveSettings(patch: SavedSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...loadSettings(), ...patch }));
  } catch {
    /* localStorage không khả dụng */
  }
}
