# Lenote Brain API

> Tài liệu này viết cho người/AI lập trình phía **client** (Revit add-in, MCP server, script…).
> Đăng nhập: xem [oauth-desktop.md](https://lenote.dev/docs/oauth-desktop.md).

Lenote Brain là kho dữ liệu riêng của mỗi tài khoản Lenote. Client tự gửi lên:

| Loại | Dùng cho |
|---|---|
| **Project** | Một dự án (một file Revit, một repo…). Client tìm lại project bằng **fingerprint**, không phải nhớ id |
| **Session** | Một phiên chat trong project. Tên (`key`) do client tự đặt |
| **Record** | Một JSON **bất kỳ** (tin nhắn chat, trạng thái, ghi chú…), lưu nguyên văn |
| **Log** | Một dòng nhật ký có `level`, `message`, `source`, thời gian |

Dữ liệu chỉ chủ tài khoản đọc được. Project của người khác luôn trả `404`.

---

## 1. Chung

- **Base URL:** `https://lenote.dev/api/brain`
- **Xác thực:** gửi header `Authorization: Bearer <token>`. Token là access token OAuth (`lnt_…`, lấy theo oauth-desktop.md) hoặc API key người dùng tạo trong Settings.
- **Body:** JSON (`Content-Type: application/json`), tối đa 2 MB mỗi request.
- **Thời gian:** ISO 8601 (`2026-12-05T09:12:03Z`).
- **CORS:** mở cho mọi origin. Chỉ xác thực bằng header, không dùng cookie.
- **Rate limit:** 300 request/phút cho mỗi tài khoản. Vượt quá thì nhận `429` kèm `Retry-After: 60`.
- **Lỗi** luôn có dạng:

```json
{ "error": "invalid_request", "message": "fingerprints is required: a list of 1 to 20 strings" }
```

| HTTP | `error` | Nghĩa |
|---|---|---|
| 400 | `invalid_request` | Dữ liệu gửi lên sai. Đọc `message` để biết chỗ sai |
| 401 | `unauthorized` / `invalid_token` | Thiếu token, hoặc token sai/hết hạn: refresh hoặc đăng nhập lại |
| 403 | `quota_exceeded` | Hết hạn mức. Phải xoá bớt dữ liệu |
| 404 | `not_found` | Không có, hoặc không phải của bạn |
| 409 | `conflict` / `fingerprint_taken` | Fingerprint trỏ tới nhiều project. Xem mục 3 |
| 413 | `too_large` | Body quá 2 MB |
| 429 | `rate_limited` | Gửi quá nhanh |
| 500 | `server_error` | Lỗi phía Lenote. Thử lại sau |

### Chống ghi trùng: `Idempotency-Key`

Với mọi `POST` ghi record hoặc log, nên gửi header `Idempotency-Key: <chuỗi duy nhất>`, ví dụ một UUID cho mỗi lần gửi. Nếu mạng lỗi và bạn **gửi lại đúng request đó với cùng key**, server không lưu thêm và trả `"skipped"`. Key gồm 1 đến 200 ký tự ASCII nhìn thấy được.

### Phân trang

Các endpoint danh sách trả về:

```json
{ "items": [ ... ], "nextCursor": "cm4x…" }
```

Lấy trang tiếp bằng `?cursor=<nextCursor>`. Khi `nextCursor` là `null` thì đã hết. Tham số `?limit=` từ 1 đến 200, mặc định 50.

### Hạn mức mỗi tài khoản

| | Giới hạn |
|---|---|
| Project | 200 |
| Record | 20 000 record, tổng 200 MB. Mỗi record tối đa 256 KB. Mỗi request tối đa 100 record |
| Log | 200 000 dòng. Mỗi request tối đa 500 dòng. `message` tối đa 2000 ký tự, `data` tối đa 16 KB |
| Lưu log | Log cũ hơn **90 ngày** tự bị xoá |

Xem mức đang dùng bằng `GET /me`.

---

## 2. Tài khoản

### `GET /me`

Kiểm tra token, dùng để hiển thị "Đã đăng nhập: …".

```json
{
  "user": { "id": "cm…", "name": "Rin", "username": "rin" },
  "usage":  { "projects": 3, "records": 812, "recordBytes": 1048576, "logs": 15230 },
  "limits": { "projects": 200, "records": 20000, "recordBytes": 209715200, "logs": 200000, "logRetentionDays": 90 }
}
```

---

## 3. Project và fingerprint

Client **không cần tự lưu project id lâu dài**. Mỗi lần mở file hay bắt đầu làm việc, client gửi những gì luôn giống nhau với dự án đó (fingerprint). Lenote sẽ tìm ra đúng project, hoặc tạo project mới nếu chưa có.

### Gợi ý fingerprint

Xếp từ **tin cậy nhất** xuống. Tiền tố do bạn tự đặt, chỉ cần dùng nhất quán.

| Nguồn | Fingerprint |
|---|---|
| Revit: `doc.ProjectInformation.UniqueId` | `revit:uid:<UniqueId>` (ổn định nhất, giữ nguyên khi đổi tên hay di chuyển file) |
| Revit cloud: `doc.GetCloudModelPath().GetModelGUID()` | `revit:cloud:<guid>` |
| Revit: `doc.ProjectInformation.Number` | `revit:number:<số dự án>` (người dùng tự nhập, dùng làm dự phòng) |
| Đường dẫn file: `doc.PathName` | `path:<đường dẫn>` (kém ổn định nhất) |
| Git | `git:<remote url>` |

### `POST /resolve`: tìm hoặc tạo project

```json
{
  "fingerprints": ["revit:uid:5f3a9c21-…-0000c3e1", "revit:number:PN-2026-014", "path:D:/Projects/NhaPho_Q7.rvt"],
  "name": "Nhà phố Q7"
}
```

- `fingerprints` gồm 1 đến 20 chuỗi, mỗi chuỗi tối đa 300 ký tự. **Bắt buộc.**
- `name` không bắt buộc. Nó chỉ được dùng khi tạo project mới. Nếu bỏ trống, tên project lấy theo fingerprint đầu tiên.

Server xử lý như sau:
- **Không** fingerprint nào khớp: tạo project mới, trả `201` với `"created": true`.
- Khớp **một** project: trả `200` với project đó. Server cũng **ghi thêm** các fingerprint mới, nhờ vậy file bị đổi tên hay chuyển lên cloud vẫn nhận ra được.
- Khớp **nhiều** project: trả `409 conflict` kèm danh sách `projects`. Server không tự gộp. Hãy báo người dùng, rồi gộp (`/merge`) hoặc xoá fingerprint sai.

```json
{
  "project": {
    "id": "cm4x…", "name": "Nhà phố Q7", "status": null,
    "fingerprints": ["revit:uid:…", "revit:number:PN-2026-014", "path:D:/Projects/NhaPho_Q7.rvt"],
    "counts": { "sessions": 4, "records": 120, "logs": 900 },
    "createdAt": "…", "updatedAt": "…", "lastActiveAt": "…"
  },
  "created": false,
  "matched": "revit:uid:…"
}
```

### Các thao tác khác

| | |
|---|---|
| `GET /projects?q=&limit=&cursor=` | Danh sách project, project hoạt động gần nhất lên đầu (`q` tìm theo tên) |
| `POST /projects` `{ "name", "status"?, "fingerprints"? }` | Tạo project theo tên (dành cho client không có fingerprint) |
| `GET /projects/{id}` | Một project |
| `PATCH /projects/{id}` `{ "name"?, "status"? }` | Đổi tên hoặc đặt trạng thái. `status` là chuỗi tự do tối đa 40 ký tự, ví dụ `in_progress`, `done`. Gửi `null` để xoá |
| `DELETE /projects/{id}` | Xoá project và **toàn bộ** session, record, log, fingerprint của nó |
| `POST /projects/{id}/merge` `{ "from": "<id khác>" }` | Chuyển mọi thứ của project `from` sang project này rồi xoá `from`. Hai session trùng `key` được gộp làm một |
| `DELETE /projects/{id}/fingerprints?value=<fingerprint>` | Xoá một fingerprint đã nhận sai |

---

## 4. Session (phiên chat)

Session **tự được tạo** khi bạn gửi record hoặc log đầu tiên cho nó. `key` do client đặt (1 đến 200 ký tự), ví dụ `2026-12-05-01` hoặc một UUID. Trong URL nhớ **URL-encode** key.

| | |
|---|---|
| `POST /projects/{id}/sessions/{key}` | Gửi record vào phiên. Body giống `POST …/records` ở mục 5 |
| `GET /projects/{id}/sessions/{key}` | Thông tin phiên kèm các record **theo thứ tự cũ → mới**. Nhận thêm `?order=desc`, `?kind=`, `?limit=`, `?cursor=` |
| `GET /projects/{id}/sessions?q=&since=&until=` | Danh sách phiên, phiên mới nhất lên đầu |
| `PATCH /projects/{id}/sessions/{key}` `{ "title"?, "ended"? }` | Đặt tiêu đề, đánh dấu kết thúc (`"ended": true`) |
| `DELETE /projects/{id}/sessions/{key}` | Xoá phiên cùng record và log của nó |

```json
GET /projects/cm4x…/sessions/2026-12-05-01
{
  "session": { "id": "…", "key": "2026-12-05-01", "title": "Vẽ cột tầng 2", "startedAt": "…", "lastAt": "…", "endedAt": null,
               "counts": { "records": 12, "logs": 40 } },
  "records": { "items": [ { "id": "…", "kind": "chat", "session": "2026-12-05-01", "data": { … }, "createdAt": "…" } ], "nextCursor": null }
}
```

---

## 5. Record (JSON tự do)

### `POST /projects/{id}/records[?session=<key>]`

Body là **một object JSON** hoặc **một mảng object** (tối đa 100). Mỗi object được lưu **nguyên văn**. Nếu object có trường `kind` kiểu chuỗi (tối đa 40 ký tự), giá trị đó được dùng làm nhãn để lọc. Ngoài ra cấu trúc bên trong do bạn quyết định.

```json
[
  { "kind": "chat", "role": "user", "content": "Vẽ cột trục A-D tầng 2" },
  { "kind": "chat", "role": "assistant", "model": "claude-opus-5-5", "content": "Đã vẽ 12 cột C300x300",
    "usage": { "inputTokens": 1830, "outputTokens": 412 } },
  { "kind": "tool", "name": "create_columns", "input": { "grid": "A-D", "level": "L2" }, "output": { "created": 12 } }
]
```

Phản hồi `201`:

```json
{ "created": 3, "skipped": 0, "ids": ["…", "…", "…"] }
```

Gợi ý quy ước (không bắt buộc), để trang `/brain` (sắp có) hiển thị đẹp:
- Tin nhắn chat: `{ "kind": "chat", "role": "user" | "assistant" | "system", "content": "…", "model"?: "…" }`
- Lời gọi tool: `{ "kind": "tool", "name": "…", "input": {…}, "output": {…} }`
- Trạng thái dự án: `{ "kind": "status", "status": "in_progress", "progress": 40, "note": "…" }`. Nên `PATCH` cả `status` của project.
- Quyết định: `{ "kind": "decision", "content": "…" }`

### `GET /projects/{id}/records`

Trả về record mới nhất lên đầu. Các bộ lọc:

| Tham số | |
|---|---|
| `session=<key>` | Chỉ record của phiên đó |
| `loose=1` | Chỉ record **không** thuộc phiên nào, ví dụ status hay ghi chú chung |
| `kind=chat` | Theo nhãn |
| `where=field:value` | Theo một trường trong JSON. Viết `a.b:value` cho trường lồng nhau. `value` có dạng số, `true`/`false` hoặc `null` thì được so theo kiểu tương ứng |
| `since=`, `until=` | Khoảng thời gian lưu |
| `order=asc\|desc`, `limit=`, `cursor=` | |

Ví dụ: lấy trạng thái mới nhất của project:

```
GET /projects/cm4x…/records?kind=status&limit=1
```

### `GET /projects/{id}/records/{recordId}`, `DELETE /projects/{id}/records/{recordId}`

Lấy hoặc xoá một record.

---

## 6. Log (nhật ký)

### `POST /projects/{id}/logs[?session=<key>]`

Body là một object hoặc một mảng (tối đa 500 dòng):

```json
[
  { "level": "info",  "source": "revit-addin", "message": "Mở file NhaPho_Q7.rvt", "at": "2026-12-05T09:10:00Z" },
  { "level": "info",  "source": "mcp-server",  "message": "create_columns: 12 cột", "session": "2026-12-05-01", "data": { "grid": "A-D", "ms": 840 } },
  { "level": "error", "source": "revit-addin", "message": "Không tìm thấy family C300x300", "data": { "elementId": 482193 } }
]
```

| Trường | |
|---|---|
| `message` | **Bắt buộc**, tối đa 2000 ký tự |
| `level` | `debug` \| `info` \| `warn` \| `error`. Mặc định `info`. Server cũng nhận `warning`, `fatal`, `trace`… |
| `source` | Nơi phát ra log, tối đa 100 ký tự |
| `data` | JSON bất kỳ, tối đa 16 KB |
| `at` | Lúc xảy ra. Mặc định là lúc server nhận. Nên gửi kèm khi bạn gom log rồi gửi sau |
| `session` | Gắn vào phiên. Nếu dòng log không có, server dùng `?session=` trên URL |

Phản hồi `201`: `{ "created": 3, "skipped": 0 }`

### `GET /projects/{id}/logs`

Trả về log mới nhất lên đầu, sắp theo `at`. Các bộ lọc:
- `level=warn`: lấy mức `warn` **trở lên** (`warn` và `error`).
- `source=`, `session=`.
- `q=`: tìm trong `message`.
- `since=`, `until=` (theo `at`).
- `order=`, `limit=`, `cursor=`.

### `DELETE /projects/{id}/logs?before=<thời gian>`

Xoá log cũ hơn mốc thời gian đã cho. **Không có `before` thì xoá toàn bộ log của project.** Phản hồi: `{ "deleted": 120 }`.

---

## 7. Luồng gợi ý cho Revit add-in

```
Mở file .rvt
  └─ POST /resolve  { fingerprints: [revit:uid…, revit:cloud…, revit:number…, path…], name: <tên file> }
       → giữ project.id trong bộ nhớ cho file đang mở

Bắt đầu một phiên chat
  └─ sessionKey = UUID mới (hoặc yyyy-MM-dd-HHmm)
  └─ (tuỳ chọn) GET /projects/{id}/records?kind=status&limit=1
                GET /projects/{id}/sessions?limit=1  → đưa vào context cho AI

Mỗi lượt hỏi đáp
  └─ POST /projects/{id}/sessions/{sessionKey}   [user msg, assistant msg, tool calls]
       Idempotency-Key: <uuid của lượt này>

Log của add-in
  └─ gom vào hàng đợi, cứ 5–10 giây hoặc khi đủ 100 dòng thì
     POST /projects/{id}/logs   (gửi kèm "at" cho từng dòng)

Kết thúc phiên
  └─ PATCH /projects/{id}/sessions/{sessionKey}  { "ended": true, "title": "…" }
```

Lưu ý khi triển khai:
- Gửi dữ liệu ở **thread nền**, đừng chặn UI của Revit. Mạng lỗi thì giữ lại trong hàng đợi và thử lại sau, **dùng lại cùng `Idempotency-Key`**.
- Gặp `401` thì refresh token một lần (xem oauth-desktop.md) rồi gửi lại. Gặp `403 quota_exceeded` thì ngừng gửi và báo người dùng.
- Không gửi mật khẩu hay token vào record hoặc log.

### Ví dụ curl

```bash
TOKEN=lnt_...
curl -s https://lenote.dev/api/brain/resolve -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"fingerprints":["revit:uid:5f3a9c21"],"name":"Nhà phố Q7"}'

curl -s "https://lenote.dev/api/brain/projects/$PROJECT/sessions/2026-12-05-01" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -H "Idempotency-Key: $(uuidgen)" \
  -d '[{"kind":"chat","role":"user","content":"Vẽ cột trục A-D"},{"kind":"chat","role":"assistant","content":"Đã vẽ 12 cột"}]'

curl -s "https://lenote.dev/api/brain/projects/$PROJECT/logs?level=warn" -H "Authorization: Bearer $TOKEN"
```
