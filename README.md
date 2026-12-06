# English Listen

Ứng dụng Next.js (App Router) để nghe tiếng Anh từ thư mục Google Drive.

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
