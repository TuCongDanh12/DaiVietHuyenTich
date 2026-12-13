# Hướng dẫn Deploy Miễn Phí (Cách 1: Render + Vercel)

## Bước 1: Đẩy code lên GitHub
1. Tạo repository mới trên GitHub.
2. Push toàn bộ dự án này lên GitHub (`apps/web/public/cards/` chứa sẵn bộ ảnh thẻ bài đã được track trong Git).

---

## Bước 2: Deploy Backend (`@dvht/server`) lên Render.com (Free)
Repo đã có sẵn file `render.yaml`:
1. Đăng nhập [Render](https://render.com) bằng GitHub.
2. Chọn **New +** → **Blueprint** (hoặc **Web Service** nếu cấu hình tay) và chọn repo của bạn.
3. Nếu cấu hình tay, dùng các thông số sau:
   - **Runtime:** `Node`
   - **Plan:** `Free`
   - **Build Command:** `npm install --include=dev && npm run build --workspace=@dvht/shared-engine && npm run build --workspace=@dvht/server`
   - **Start Command:** `NODE_ENV=production npm run start --workspace=@dvht/server`
   - **Health Check Path:** `/health`
   - **Environment Variables:** `CORS_ORIGIN=*` (sau khi có domain Vercel thì đổi thành domain Vercel, ví dụ `https://dai-viet-huyen-tich.vercel.app`)
4. Chờ deploy xong và copy URL server (ví dụ `https://dai-viet-huyen-tich-server.onrender.com`).

---

## Bước 3: Deploy Frontend (`@dvht/web`) lên Vercel (Free)
Repo đã có sẵn file `vercel.json`:
1. Đăng nhập [Vercel](https://vercel.com) bằng GitHub → **Add New...** → **Project**.
2. Chọn repo của bạn, giữ nguyên **Root Directory** là thư mục gốc (`.`).
3. Thêm **Environment Variable**:
   - Name: `VITE_SERVER_URL`
   - Value: URL Render vừa copy ở Bước 2 (ví dụ `https://dai-viet-huyen-tich-server.onrender.com`).
4. Bấm **Deploy**.

> **Mẹo & Lưu tài khoản chéo thiết bị (tuỳ chọn, Free):**
> - Nếu bạn dùng **Cloudflare Pages** thay cho Vercel, dùng Build Command `npm run build --workspace=@dvht/shared-engine && npm run build --workspace=@dvht/web`, Output Directory `apps/web/dist`, và biến môi trường `VITE_SERVER_URL`. File `apps/web/public/_redirects` đã được cấu hình sẵn.
> - Sau khi có link Vercel, bạn có thể quay lại Render cập nhật `CORS_ORIGIN` đúng bằng link Vercel để bảo mật hơn.
> - Trên gói Free của Render, server sẽ ngủ sau 15 phút không có người dùng (vào phòng online lần đầu chờ ~30–50s; còn chế độ `/solo` đánh với máy và `/deck-builder` chạy ngay lập tức trên trình duyệt, bộ bài tự tạo vẫn được lưu an toàn trong `localStorage` của trình duyệt).
> - Nếu muốn lưu tài khoản & bộ bài vĩnh viễn chéo nhiều máy/điện thoại ngay cả khi Render ngủ, chỉ cần thêm **1 trong 2 cặp biến** miễn phí vào Environment Variables trên Render:
>   - **Upstash Redis Free:** `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`
>   - **Hoặc Supabase Free** (tạo bảng `dvht_accounts(username text primary key, data jsonb, updated_at timestamptz)`): `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`
