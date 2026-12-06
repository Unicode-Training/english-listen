# English Listen

Ứng dụng Next.js (App Router) để nghe tiếng Anh từ thư mục Google Drive.

## Tính năng

- Dán link thư mục Google Drive công khai, tự liệt kê file audio theo thứ tự tự nhiên (01, 02, ... 10).
- Phát lần lượt, nghỉ giữa các bài (mặc định 10 giây, chỉnh 0–60 giây, có nút bỏ qua nghỉ), tải trước các bài kế tiếp.
- Media Session: hiển thị tên bài và điều khiển phát/tạm dừng/trước/sau từ màn hình khoá hoặc tai nghe.
- Phím tắt (không hoạt động khi đang gõ trong ô nhập): `Space` phát/tạm dừng, `←`/`→` tua 5 giây, `Shift+←`/`Shift+→` hoặc `P`/`N` bài trước/sau.
- Lưu số giây nghỉ và bài đang nghe trong localStorage; tải lại cùng thư mục sẽ có nút "Nghe tiếp bài X".

## Giới hạn

- Thư mục phải công khai (Anyone with the link).
- File được giữ trong RAM của trình duyệt nên mất khi tải lại trang (mỗi lần phải tải lại từ Drive).
- File lớn hơn khoảng 100MB có thể bị Google chặn tải (cảnh báo quét virus).

## Tạo Google Drive API key

1. Vào [Google Cloud Console](https://console.cloud.google.com/), tạo hoặc chọn một project.
2. Vào **APIs & Services → Library**, tìm **Google Drive API** và bấm **Enable**.
3. Vào **APIs & Services → Credentials → Create credentials → API key**.
4. Bấm **Edit API key** → **API restrictions** → **Restrict key** → chỉ chọn **Google Drive API**.
5. Sao chép `.env.example` thành `.env.local` và điền key:

```
GOOGLE_DRIVE_API_KEY=your_key
```

Key chỉ dùng phía server, không đặt tiền tố `NEXT_PUBLIC_`.

## Thư mục Drive

Thư mục chứa file âm thanh phải được chia sẻ ở chế độ **Anyone with the link** (Bất kỳ ai có đường liên kết), nếu không API key sẽ không đọc được.

## Chạy dev

```bash
npm install
npm run dev
```

Mở http://localhost:3000. Các lệnh khác: `npm run build`, `npm run lint`, `npm test`.

## Deploy (systemd)

Trên server (Linux có systemd, đã cài Node/npm), clone repo, tạo `.env` từ `.env.example` rồi chạy bằng user deploy thường (không dùng `sudo`):

```bash
./deploy.sh
```

Script sẽ `git pull --ff-only` → `npm install` → `npm run build`. Lần đầu nó tạo `/etc/systemd/system/english-listen.service` và `systemctl enable --now`; các lần sau chỉ `systemctl restart`. Cuối cùng kiểm tra service đang chạy và app phản hồi HTTP.

- Đổi cổng: thêm `PORT=4000` (và tuỳ chọn `HOST=127.0.0.1`) vào `.env` rồi chạy lại `./deploy.sh`. Script đọc `PORT`/`HOST` từ `.env.production.local` > `.env.local` > `.env.production` > `.env`, thấy file unit khác cấu hình thì tự ghi lại và restart. (Chỉ để `PORT` trong `.env` mà không chạy lại script thì không có tác dụng: `next start` chọn cổng trước khi nạp `.env`.)
- Tuỳ chọn: `--no-pull` (bỏ git pull), `--reinstall-service` (luôn ghi lại file unit).
- Biến môi trường (ưu tiên hơn `.env`): `SERVICE_NAME` (mặc định `english-listen`), `PORT` (`3000`), `HOST` (`0.0.0.0`), `RUN_USER`, `NODE_BIN`.
- Xem log: `journalctl -u english-listen -f`.
