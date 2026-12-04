# KS40

> **Cập nhật website đã có DB:** xem [hướng dẫn deploy giữ nguyên dữ liệu](docs/deployment-existing-db.md). Các bước khởi tạo DB phía dưới chỉ dành cho môi trường mới, không dùng để cập nhật production.

Nền tảng đọc và chia sẻ bài viết kỹ thuật, xây dựng bằng Next.js 15 App Router.

## Tech Stack

- **Framework:** Next.js 16 (App Router, Server Actions)
- **Auth:** NextAuth v5 (Credentials + Google OAuth)
- **Database:** PostgreSQL + Prisma ORM
- **Styling:** Tailwind CSS v4
- **Runtime:** Node.js 20+

---

## MCP server & plugin

Lenote có MCP server tại `/api/mcp` (Streamable HTTP). Không đăng nhập thì chỉ đọc nội dung công khai; có khóa API (Cài đặt → MCP & API) hoặc đăng nhập OAuth qua `/api/mcp/account` thì đọc theo quyền tài khoản và viết nháp, gửi duyệt bài. Hướng dẫn cho từng client nằm ở trang `/mcp`. Code: `src/features/mcp`, plugin: `plugins/lenote`.

Cài plugin cho Claude Code:

```
/plugin marketplace add LinhVT1994/ks40
/plugin install lenote@lenote
```

Sau đó gõ `/mcp`, chọn `plugin:lenote:lenote` → **Authenticate**, đăng nhập Lenote trên trình duyệt và bấm **Cho phép**. Plugin kết nối tới `https://lenote.dev/api/mcp/account`. Đặt biến `LENOTE_MCP_URL` để trỏ sang server khác (xem phần dưới).

### Thử MCP & plugin trên máy dev qua Cloudflare Tunnel

Claude.ai, Claude Desktop và Cowork kết nối connector từ máy chủ của Anthropic, nên không gọi được `localhost`. Để thử server dev, mở nó ra Internet bằng Cloudflare Tunnel.

> Dùng **tunnel có tên trên tên miền của mình** (ví dụ `dev.lenote.dev`). Với link tạm `*.trycloudflare.com` (`cloudflared tunnel --url …`), Claude vẫn đăng nhập và lấy được token nhưng các request kết nối sau đó không tới được server (Claude báo “couldn’t finish connecting” hoặc 404). Link tạm vẫn dùng được với Claude Code.

**1. Tạo tunnel** (một lần; tên miền phải quản lý DNS ở Cloudflare):

```bash
cloudflared tunnel login                                   # chọn tên miền lenote.dev
cloudflared tunnel create lenote-dev
cloudflared tunnel route dns lenote-dev dev.lenote.dev     # thêm bản ghi DNS trỏ vào tunnel
```

**2. Chạy tunnel** (để terminal này mở suốt lúc thử, cùng với `npm run dev`):

```bash
cloudflared tunnel run --url http://localhost:3000 lenote-dev
```

**3. Cấu hình `.env`** cho server dev:

```env
# Bỏ (comment) dòng này: AUTH_TRUST_HOST=true sẽ tự lấy địa chỉ theo request,
# nên đăng nhập qua tunnel không bị chuyển về localhost.
# NEXTAUTH_URL="http://localhost:3000"
AUTH_TRUST_HOST=true

# Link trên trang /mcp, link bài viết trong kết quả MCP… dùng địa chỉ tunnel.
NEXT_PUBLIC_BASE_URL="https://dev.lenote.dev"
```

`next.config.ts` đã cho phép `*.lenote.dev` và `*.trycloudflare.com` trong `allowedDevOrigins`. Khi chạy dev, OAuth (issuer, các endpoint, `iss` trả về app) và route đăng nhập NextAuth lấy địa chỉ từ `x-forwarded-host`, nên mọi bước đăng nhập ở lại trên địa chỉ tunnel.

**4. Kết nối**

- **Claude.ai / Claude Desktop / Cowork:** Settings → Connectors → Add custom connector, URL `https://dev.lenote.dev/api/mcp/account`, để trống phần OAuth Client ID/Secret (Lenote tự đăng ký app). Không cần đăng nhập thì dùng `https://dev.lenote.dev/api/mcp`.
- **Claude Code (plugin):** tạo `.claude/settings.local.json` trong repo (file này không được commit) để plugin trỏ tới tunnel, rồi mở phiên Claude Code mới và Authenticate như trên:

  ```json
  { "env": { "LENOTE_MCP_URL": "https://dev.lenote.dev/api/mcp/account" } }
  ```

  Cài plugin từ repo đang sửa (không cần push): `claude plugin marketplace add /đường/dẫn/tới/ks40` rồi `claude plugin install lenote@lenote`.

**Lưu ý**

- Đăng nhập Google qua tunnel cần thêm `https://dev.lenote.dev/api/auth/callback/google` vào Authorized redirect URIs trong Google Cloud Console; nếu chưa thêm thì đăng nhập bằng email và mật khẩu.
- Mạng công ty có tường lửa giải mã HTTPS (FortiGate, Zscaler…) sẽ làm Claude Code báo `unable to verify the first certificate` khi gọi `lenote.dev`. Đặt `NODE_EXTRA_CA_CERTS` trỏ tới chứng chỉ gốc của công ty.
- Thử xong: xoá `NEXT_PUBLIC_BASE_URL`, bỏ comment `NEXTAUTH_URL`, xoá `.claude/settings.local.json`, dừng `cloudflared`. Xoá hẳn tunnel: `cloudflared tunnel delete lenote-dev` (và xoá bản ghi DNS `dev` trong Cloudflare).

---

## Yêu cầu

- Node.js >= 20
- npm >= 10
- Docker (để chạy PostgreSQL)

---

## Cài đặt & Build

### 1. Clone và cài dependencies

```bash
git clone <repo-url>
cd KS40
npm install
```

### 2. Cấu hình biến môi trường

```bash
cp .env.example .env
```

Chỉnh sửa `.env` với các giá trị phù hợp:

```env
# Database
POSTGRES_USER=postgres
POSTGRES_PASSWORD=password
POSTGRES_DB=ks40
DATABASE_URL="postgresql://postgres:password@localhost:5466/ks40?schema=public"

# NextAuth
NEXTAUTH_URL="http://localhost:3000"
AUTH_SECRET="your-secret-here"

# Google OAuth (tùy chọn)
AUTH_GOOGLE_ID="..."
AUTH_GOOGLE_SECRET="..."

# Resend (email, tùy chọn)
RESEND_API_KEY="..."
```

### 3. Khởi động database

```bash
docker compose up -d
```

PostgreSQL sẽ chạy tại `localhost:5466`.

### 4. Khởi tạo database

```bash
# Đẩy schema Prisma lên DB và generate client
npx prisma db push
```

### 5. Chạy môi trường development

```bash
npm run dev
```

Mở [http://localhost:3000](http://localhost:3000).

---

## Build production

```bash
npm run build
npm run start
```

---

## Deploy

App được cấu hình với `output: 'standalone'` — Next.js tự đóng gói toàn bộ dependency cần thiết vào `.next/standalone`, không cần `node_modules` trên server.

### Chuẩn bị chung

1. Build trên máy local (hoặc CI):
   ```bash
   npm run build
   ```

2. Copy các thư mục sau lên server:
   ```
   .next/standalone/   ← app đã bundle (bao gồm server.js)
   .next/static/       → copy vào .next/standalone/.next/static/
   public/             → copy vào .next/standalone/public/
   ```

   Hoặc dùng script:
   ```bash
   cp -r .next/static   .next/standalone/.next/static
   cp -r public         .next/standalone/public
   ```

3. Cấu hình biến môi trường trên server (xem phần **Biến môi trường** ở trên). Tối thiểu cần:
   - `DATABASE_URL`
   - `AUTH_SECRET`
   - `NEXTAUTH_URL` — URL thực tế của app (ví dụ `https://ks40.example.com`)

---

### Tùy chọn 1: Chạy thẳng với Node.js + PM2

Phù hợp khi deploy lên VPS (Ubuntu, Debian...).

```bash
# Cài PM2 (một lần)
npm install -g pm2

# Khởi động app
pm2 start .next/standalone/server.js --name ks40

# Tự khởi động lại khi server reboot
pm2 startup
pm2 save

# Xem logs
pm2 logs ks40

# Restart / reload không downtime
pm2 reload ks40
```

---

### Tùy chọn 2: Docker

Tạo `Dockerfile` tại root:

```dockerfile
FROM node:20-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

COPY .next/standalone ./
COPY .next/static ./.next/static
COPY public ./public

EXPOSE 3000
CMD ["node", "server.js"]
```

Build và chạy:

```bash
# Build image (sau khi đã npm run build)
docker build -t ks40 .

# Chạy container (truyền env qua file)
docker run -d \
  --name ks40 \
  -p 3000:3000 \
  --env-file .env.production \
  ks40
```

---

### Tùy chọn 3: Vercel

```bash
npm install -g vercel
vercel --prod
```

Vercel tự detect Next.js, không cần cấu hình thêm. Thêm biến môi trường tại **Project Settings → Environment Variables**.

---

## Logging

App dùng **pino** để ghi structured log. Mỗi entry có đầy đủ context (module, userId, event...).

### Dev — log có màu, dễ đọc

```bash
npm run dev
```

```
10:30:00 INFO  Server khởi động  runtime=nodejs
10:30:05 INFO  auth/login  Đăng nhập  email=user@example.com
10:30:05 WARN  auth/login  Đăng nhập thất bại: sai email hoặc mật khẩu
```

### Production — JSON output

```bash
npm start
# hoặc với PM2:
pm2 logs ks40
```

```json
{"level":30,"time":"2026-04-15T10:30:00.000Z","module":"auth/login","email":"user@example.com","msg":"Đăng nhập"}
{"level":40,"time":"2026-04-15T10:30:05.000Z","module":"auth/login","email":"user@example.com","msg":"Đăng nhập thất bại: sai email hoặc mật khẩu"}
```

### Lọc log nhanh

```bash
# Chỉ xem lỗi (level 50 = error)
pm2 logs ks40 --raw | grep '"level":50'

# Lọc theo module
pm2 logs ks40 --raw | grep '"module":"auth'

# Lọc theo userId
pm2 logs ks40 --raw | grep '"userId":"abc123"'

# Lọc event listener failures
pm2 logs ks40 --raw | grep '"module":"events/listeners'
```

### Biến môi trường cho logging

| Biến | Giá trị | Mô tả |
|------|---------|-------|
| `LOG_LEVEL` | `debug` / `info` / `warn` / `error` | Mặc định: `info` (production), `debug` (dev) |

---

## Các lệnh hữu ích

| Lệnh | Mô tả |
|---|---|
| `npm run dev` | Chạy dev server (hot reload) |
| `npm run build` | Build production |
| `npm run start` | Chạy production server |
| `npm run lint` | Kiểm tra lỗi ESLint |
| `npm run test` | Chạy unit tests (Vitest) |
| `npm run test:watch` | Chạy tests ở chế độ watch |
| `npx prisma studio` | Mở Prisma Studio để xem DB |
| `npx prisma db push` | Sync schema Prisma → DB |
| `npx prisma generate` | Generate Prisma Client |

---

## Cấu trúc thư mục

```
src/
├── app/                  # Next.js App Router (pages, layouts, API routes)
│   ├── (auth)/           # Trang đăng nhập, đăng ký
│   ├── (member)/         # Trang dành cho người dùng
│   ├── (admin)/          # Trang quản trị
│   └── api/              # API routes
├── features/             # Tính năng theo domain
│   ├── articles/
│   ├── auth/
│   ├── member/
│   ├── admin/
│   └── notifications/
├── components/           # UI components dùng chung
├── lib/                  # Tiện ích (db, auth, email...)
└── middleware.ts         # Auth middleware
docs/                     # Tài liệu kỹ thuật và kế hoạch
prisma/                   # Schema và migrations
```
