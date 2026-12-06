export class DriveError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "DriveError";
    this.status = status;
  }
}

export function driveErrorFromStatus(status: number): DriveError {
  switch (status) {
    case 403:
      return new DriveError(
        403,
        "Google Drive từ chối truy cập: API key sai, chưa bật Drive API hoặc đã hết hạn mức.",
      );
    case 404:
      return new DriveError(
        404,
        "Không tìm thấy thư mục: thư mục không tồn tại hoặc chưa được chia sẻ công khai.",
      );
    case 400:
      return new DriveError(400, "Yêu cầu tới Google Drive không hợp lệ (ID thư mục có thể sai).");
    default:
      return new DriveError(status, `Lỗi khi gọi Google Drive (HTTP ${status}).`);
  }
}
