export function getDriveApiKey(): string {
  const key = process.env.GOOGLE_DRIVE_API_KEY?.trim();
  if (!key) {
    throw new Error(
      "Thiếu biến môi trường GOOGLE_DRIVE_API_KEY. Hãy sao chép .env.example thành .env.local và điền API key Google Drive.",
    );
  }
  return key;
}
