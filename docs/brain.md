# Lenote Brain

Tài liệu nội bộ của tính năng Brain: nó là gì, chạy thế nào, code nằm đâu, deploy và vận hành ra sao.

Tài liệu cho người viết code **phía client** (Revit add-in, MCP server, script) nằm riêng, và được phục vụ công khai:

| Tài liệu | Đường dẫn trong repo | URL sau khi deploy |
|---|---|---|
| Đăng nhập bằng Lenote cho ứng dụng desktop | `public/docs/oauth-desktop.md` | https://lenote.dev/docs/oauth-desktop.md |
| Brain API | `public/docs/brain-api.md` | https://lenote.dev/docs/brain-api.md |

Muốn nhờ AI viết code client thì chỉ cần đưa hai URL trên, ví dụ: *"Đọc https://lenote.dev/docs/oauth-desktop.md và https://lenote.dev/docs/brain-api.md rồi làm phần đăng nhập và gửi dữ liệu cho add-in Revit."*

---

## 1. Tổng quan

Brain là **kho dữ liệu riêng của mỗi tài khoản Lenote**. Các công cụ của người dùng chủ động gửi dữ liệu lên qua API:

- **Phiên chat:** người dùng hỏi gì, AI nào trả lời, trả lời gì, đã gọi tool nào.
- **Trạng thái dự án, quyết định, ghi chú:** JSON tự do.
- **Nhật ký (log)** của add-in hoặc MCP server.

Người dùng xem lại tất cả trên trang riêng **brain.lenote.dev** (khi chưa cấu hình subdomain thì ở `lenote.dev/brain`).

**Nguyên tắc thiết kế:**
1. **Client tự đẩy dữ liệu.** Lenote không tự "nghe" cuộc chat mà chỉ nhận những gì client gửi.
2. **JSON tự do.** Server không áp schema lên nội dung record. Trường `kind` chỉ là nhãn để lọc.
3. **Không bắt người dùng nhớ id project.** Client gửi fingerprint (ví dụ `ProjectInformation.UniqueId` của Revit), và server tự tìm ra đúng project.
4. **Đăng nhập bằng tài khoản Lenote,** dùng lại OAuth và API key sẵn có của MCP. Không có hệ thống đăng nhập mới.
5. **Riêng tư tuyệt đối.** Mọi truy vấn đều lọc theo `userId`. Project của người khác luôn trả `404`, không phải `403`, để không lộ là nó tồn tại.

---

## 2. Mô hình dữ liệu

```
User
 └─ BrainProject (name, status, lastActiveAt)
     ├─ BrainFingerprint (value)          unique (userId, value)
     ├─ BrainSession (key, title, startedAt, lastAt, endedAt)   unique (projectId, key)
     │    ├─ BrainRecord
     │    └─ BrainLog
     ├─ BrainRecord (kind?, data: jsonb, size, dedupeKey?)      ← sessionId null = "dữ liệu chung"
     └─ BrainLog (level, message, source?, data?, at, dedupeKey?)
```

| Bảng | Ghi chú |
|---|---|
| `BrainProject` | `status` là chuỗi tự do do client đặt (≤ 40 ký tự). `lastActiveAt` được cập nhật mỗi lần có dữ liệu mới, dùng để sắp xếp danh sách |
| `BrainFingerprint` | Unique theo **(userId, value)**: trong một tài khoản, mỗi fingerprint chỉ trỏ tới một project. Hai người mở cùng một file thì vẫn có hai project riêng |
| `BrainSession` | Được tạo tự động (upsert) khi có record hoặc log đầu tiên. `key` do client đặt |
| `BrainRecord` | `data` lưu nguyên object client gửi. `size` là số byte, dùng để tính dung lượng của người dùng. `userId` được lưu thừa để đếm hạn mức nhanh |
| `BrainLog` | `at` là thời điểm xảy ra theo client, còn `createdAt` là lúc server nhận. Xoá log cũ dựa theo `createdAt` |
| `dedupeKey` | Có dạng `<Idempotency-Key>:<vị trí trong lô>`, unique theo (projectId, dedupeKey). Gửi lại cùng key thì `createManyAndReturn({ skipDuplicates })` bỏ qua |

Mọi quan hệ đều `onDelete: Cascade`. Xoá User xoá luôn Brain; xoá project xoá hết bên dưới; xoá session xoá record và log của nó.

Migration: `prisma/migrations/20261215000000_brain/migration.sql`. Migration này chỉ thêm bảng, index và enum `BrainLogLevel`, không đụng dữ liệu cũ.

---

## 3. Các luồng chính

### 3.1 Đăng nhập

Brain không có cơ chế đăng nhập riêng. Endpoint `/api/brain/*` nhận `Authorization: Bearer <token>`, trong đó token là:
- **access token OAuth** (`lnt_…`, sống 24 giờ, có refresh token 90 ngày) lấy qua "Đăng nhập bằng Lenote" (`/oauth/authorize`, PKCE, loopback). Chi tiết ở `public/docs/oauth-desktop.md`;
- hoặc **API key** người dùng tự tạo trong Settings.

Token được kiểm tra bằng `viewerFromToken()` của MCP (`src/features/mcp/server/auth.ts`). Khi thiếu hoặc sai token, server trả `401` kèm header `WWW-Authenticate` trỏ tới `/.well-known/oauth-protected-resource/api/brain`, để các client chuẩn MCP/OAuth tự khởi động đăng nhập.

> **Lưu ý:** hiện **mọi token hợp lệ** đều đọc và ghi được Brain của chính tài khoản đó, kể cả token chỉ có scope `read`. Lý do: quyền `write` hiện chỉ cấp cho người viết bài, trong khi Brain dành cho mọi người dùng. Scope `brain` riêng nằm trong việc cần làm (mục 8).

### 3.2 Tìm project bằng fingerprint (`POST /api/brain/resolve`)

```
fingerprints = [revit:uid:…, revit:cloud:…, path:…]   (xếp từ tin cậy nhất trở xuống)
        │
        ▼
Tìm BrainFingerprint của user có value ∈ fingerprints
        │
 ┌──────┼───────────────┬──────────────────────────┐
 0 project            1 project                 ≥ 2 project
 tạo project mới      ghi thêm fingerprint mới   409 conflict + danh sách project
 (201)                vào project đó (200)       (không tự gộp, người dùng quyết)
```

- Khi hai request cùng tạo một fingerprint mới cùng lúc, ràng buộc unique sẽ bắt lỗi (P2002). Server khi đó thử lại tối đa 2 lần, nên cả hai request đều nhận về cùng một project. Hành vi này đã được kiểm tra với 3 request song song.
- Nhờ server **ghi thêm** fingerprint mới, khi file Revit bị đổi tên (fingerprint `path:` thay đổi) nhưng `revit:uid:` vẫn khớp, lần sau project vẫn được nhận ra kể cả khi không còn `revit:uid:`.

### 3.3 Gộp project (`POST /api/brain/projects/{id}/merge`)

Chạy trong một transaction (timeout 30 giây):
1. Session của project nguồn trùng `key` với project đích thì record và log của nó được chuyển sang session đích. Session đích lấy `startedAt` sớm nhất và `lastAt` muộn nhất, sau đó session nguồn bị xoá.
2. `dedupeKey` của nguồn nếu trùng với đích thì bị đặt về `NULL`, để gộp không bị lỗi unique.
3. Toàn bộ session, record, log và fingerprint còn lại chuyển sang project đích, rồi project nguồn bị xoá.

### 3.4 Ghi dữ liệu

`addRecords` / `addLogs`:
1. Kiểm tra project thuộc về user (`ownProject`), không thì trả 404.
2. Kiểm tra hạn mức (mục 6).
3. Upsert session cho từng `key` dùng trong lô, đồng thời cập nhật `lastAt`.
4. Chạy `createManyAndReturn` với `skipDuplicates`.
5. Cập nhật `project.lastActiveAt`.

Phản hồi: `{ created, skipped, ids? }`.

### 3.5 Xoá log cũ

`POST /api/cron` (đã có sẵn, chạy hằng giờ với `Authorization: Bearer $CRON_SECRET`) nay gọi thêm `pruneOldLogs()`, xoá log có `createdAt` cũ hơn **90 ngày** (`BRAIN_LOG_RETENTION_DAYS`). Kết quả nằm ở trường `brainLogs` trong phản hồi của cron.

---

## 4. API

Đặc tả đầy đủ cho client nằm trong `public/docs/brain-api.md`. Dưới đây chỉ là bảng tra nhanh, base là `/api/brain`.

| Method | Đường dẫn | Việc |
|---|---|---|
| GET | `/me` | Người dùng, mức đang dùng và hạn mức |
| POST | `/resolve` | Tìm hoặc tạo project theo fingerprint |
| GET, POST | `/projects` | Danh sách project / tạo project theo tên |
| GET, PATCH, DELETE | `/projects/{id}` | Xem, đổi tên hoặc trạng thái, xoá |
| POST | `/projects/{id}/merge` | Gộp `{ from }` vào project này |
| DELETE | `/projects/{id}/fingerprints?value=` | Bỏ một fingerprint |
| GET, POST | `/projects/{id}/records` | Đọc (`?session=`, `?loose=1`, `?kind=`, `?where=a.b:value`…) / ghi record |
| GET, DELETE | `/projects/{id}/records/{recordId}` | Một record |
| GET | `/projects/{id}/sessions` | Danh sách phiên |
| GET, POST, PATCH, DELETE | `/projects/{id}/sessions/{key}` | Phiên kèm record (cũ → mới) / ghi record vào phiên / đặt tiêu đề, kết thúc / xoá |
| GET, POST, DELETE | `/projects/{id}/logs` | Đọc (`?level=warn` lấy từ mức warn trở lên) / ghi / xoá (`?before=`) |

Quy ước chung:
- Mọi route bọc bởi `brainRoute()`. Hàm này đăng nhập người gọi, áp rate limit, rồi đổi `BrainError` thành JSON `{ error, message, …extra }`. Các lỗi khác được ghi log bằng pino và trả về `500 server_error` chung chung, không lộ chi tiết nội bộ.
- CORS mở `*`, vì chỉ xác thực bằng header và không dùng cookie.
- Phân trang theo cursor: `{ items, nextCursor }`.
- `{key}` của session trong URL được giải mã bằng `decodeSegment()`. Đã thử với key chứa dấu cách và `/`.

---

## 5. Giao diện (brain.lenote.dev)

Brain có khung riêng kiểu app (`BrainShell.tsx`), không dùng khung member của lenote.dev. Cửa sổ chia hai: thanh bên cố định bên trái gồm logo, mục Dự án / Bộ não / File (`BrainNav.tsx`, client, đánh dấu mục đang mở), 8 dự án gần nhất (chấm đỏ = có log ERROR trong 24 giờ, từ `sidebarData()`), thanh dung lượng, Tài liệu API, lenote.dev và tài khoản. Phần nội dung chiếm phần còn lại và tự cuộn (`BRAIN_PAGE`, tối đa 1440px); Bộ não lấp đầy cả vùng này (`BRAIN_PAGE_WIDE`). Dưới `lg`, thanh bên đổi thành thanh trên kèm các tab. Thao tác ghi gọi `revalidatePath('/brain', 'layout')` để thanh bên cập nhật.

Các trang nằm ở `src/app/(brain)/brain/**`, tức route `/brain/...` trong app. Trên host Brain, `proxy.ts` rewrite đường dẫn ngắn vào đó:

| URL người dùng thấy | Route trong app |
|---|---|
| `brain.lenote.dev/` | `/brain` |
| `brain.lenote.dev/map` | `/brain/map` (Bộ não) |
| `brain.lenote.dev/memory` | `/brain/memory` (Memory: lọc theo phạm vi, loại, thẻ; thêm, sửa, ghim, xoá; Hỏi Brain `?ask=`) |
| `brain.lenote.dev/memory/<id>` | `/brain/memory/<id>` (một memory: liên kết, vì sao / dẫn tới, cây quyết định, tìm đường) |
| `brain.lenote.dev/files` | `/brain/files` (mọi file: lọc theo loại và dự án, xem dạng lưới hoặc danh sách, `listAllFiles()`) |
| `brain.lenote.dev/{id}` | `/brain/{id}` |
| `brain.lenote.dev/{id}/sessions/{key}` | `/brain/{id}/sessions/{key}` |
| `brain.lenote.dev/brain/...` | 308 về dạng ngắn |
| `brain.lenote.dev/login`, `/register`, `/oauth/...`, file tĩnh | giữ nguyên, không rewrite |
| `lenote.dev/brain/...` | 308 sang `brain.lenote.dev/...` (khi có `NEXT_PUBLIC_BRAIN_URL`) |

Link trong trang được tạo bằng `brainLinks().href()` (`server/base.ts`): ngắn trên host Brain, có tiền tố `/brain` ở chỗ khác. Logic thuần nằm ở `lib/host.ts` (có test). Server action vẫn revalidate theo route `/brain/...`.

Đăng nhập: hai host dùng chung cookie phiên khi đặt `AUTH_COOKIE_DOMAIN=.lenote.dev`. Khi chưa đăng nhập, trang Brain chuyển về `lenote.dev/login?callbackUrl=https://brain.lenote.dev/...`. Callback `redirect` của next-auth chỉ cho quay về chính site hoặc host Brain (`allowedRedirect`), nên callbackUrl lạ sẽ bị bỏ.


| Trang | Nội dung |
|---|---|
| `/brain` | Danh sách project (tìm theo tên, phân trang) và 4 ô mức dùng / hạn mức. Khi chưa có dữ liệu, trang hiện nút "Tài liệu tích hợp" |
| `/brain/{id}` | Tab **Phiên chat** (danh sách phiên, xoá), **Dữ liệu** (record không thuộc phiên, xoá), **Nhật ký** (bảng có lọc level, source, phiên, từ khoá; bấm một dòng để xem `data`), **Cài đặt** (đổi tên và trạng thái, xoá fingerprint, gộp, xoá project) |
| `/brain/{id}/sessions/{key}` | Xem phiên dạng hội thoại. Có nút "Hiện nhật ký xen kẽ" để chèn log của phiên vào theo thời gian |

**Memory** (trang `/memory`, tab `?tab=memory` của dự án, `components/Memory.tsx`): những điều agent cần nhớ giữa các phiên. Bảng `BrainMemory`: `projectId` null là dùng chung; `scopeKey` = `"<projectId|global>:<key>"` duy nhất theo user, nên ghi lại cùng `key` thì cập nhật (`saveMemory()`), các trường không gửi giữ nguyên. Phiên bị xoá thì memory còn (`SetNull`), project bị xoá thì memory mất theo; gộp project đổi tiền tố `scopeKey`, trùng thì bỏ key. Trang Memory có cột lọc (phạm vi, loại, thẻ từ `memoryFacets()`), ô thêm mới, thẻ memory render Markdown bằng react-markdown (không HTML thô). Tab Memory của dự án hiện memory của dự án và memory dùng chung đã ghim. Trên Bộ não, memory là nút hồng ở mức "Liên kết" (tối đa 5 mục mỗi dự án, ghim trước), panel hiện đoạn đầu nội dung. Nhãn loại nằm ở `lib/ui.ts` (module thường, vì trang server cũng dùng).

**Liên kết memory** (`BrainMemoryLink`: `fromId → toId`, `relation` causes | supersedes | related | branch, `condition` cho nhánh; duy nhất theo bộ ba from/to/relation). Thuật toán nằm ở `lib/memoryGraph.ts`, thuần và có test: `trace()` (vì sao / dẫn tới / bản mới nhất), `decisionTree()`, `shortestPath()` (Dijkstra; liên kết 1, thẻ chung 2.5, cùng dự án 5, để chuỗi liên kết tới 4 bước vẫn thắng đường tắt qua dự án), `walkTree()` (đi cây theo trường hợp: điều kiện số tính bằng `conditionTest()` với giá trị từ `caseFacts()`, rồi khớp từ, rồi nhánh "ngược lại"), `findInTree()`, `recall()` (điểm khớp từ không dấu, lan theo liên kết/thẻ tối đa 2 bước, bản bị thay ×0.2). `loadMemoryGraph()` nạp toàn bộ memory và liên kết của user mỗi lần gọi (tối đa 5000 mục nên vẫn nhẹ); `recallMemories()` gộp các bản trùng tiêu đề và nội dung ở nhiều dự án (`alsoIn`). Giao diện: trang `/memory/[id]` (`MemoryLinks.tsx`: sửa liên kết, cây quyết định vẽ thành sơ đồ (bố cục ở `lib/treeLayout.ts`, hộp HTML trên đường cong SVG, bấm hộp hoặc nhãn điều kiện để đi tới đó), tìm đường), ô "Hỏi Brain" (`/memory?ask=`) và danh sách gốc cây quyết định trên trang Memory. Trên Bộ não, liên kết giữa memory là cạnh đậm (memory có liên kết được ưu tiên lên bản đồ, tối đa 8 mỗi dự án). Nút "Tìm đường tới…" trong panel bật chế độ chọn đích; `routeBetween()` (`lib/graph.ts`) tìm đường rẻ nhất, cạnh memory–memory 1 và cạnh khác 1.5, rồi tô sáng đường qua reducer của sigma.

**Quản lý memory** (giữ cho memory gọn và đúng):
- *Cảnh báo trùng:* `titleSimilarity()` dùng hệ số Dice trên các từ không dấu, đã bỏ từ đệm; ngưỡng là 0.6. Hàm `findSimilarMemories()` chạy khi tạo memory qua API (`similar` trong kết quả, hoặc `GET /memories/similar`) và trong ô thêm mới. Ô thêm mới gọi `similarMemoriesAction` sau 450 ms người dùng ngừng gõ.
- *Chưa duyệt:* cột `reviewedAt` thêm ở migration `20261219000000`. Một mục là "chưa duyệt" khi `source` khác null **và** (`reviewedAt` null hoặc `reviewedAt < updatedAt`); phép so sánh dùng field reference của Prisma. Sửa trên giao diện (`updateMemory(…, { byUser: true })`) đặt `reviewedAt` và `updatedAt` cùng một thời điểm. Nút "Đã xem" (`markMemoryReviewed()`) chỉ đặt `reviewedAt` và giữ nguyên `updatedAt`.
- *Lâu chưa xem:* cả `updatedAt` lẫn `reviewedAt` đều cũ hơn 90 ngày (`BRAIN_STALE_DAYS`).
- *Thay bằng bản mới:* `replaceMemory()` chạy trong một transaction. Các bước, chi tiết ở brain-api.md:
  - chuyển nhánh `branch` sang bản mới;
  - chép các liên kết `causes` trỏ vào bản cũ;
  - nối bản mới `supersedes` bản cũ;
  - bỏ key và bỏ ghim bản cũ.
  Thay một bản đã bị thay thì trả `409`.
- Danh sách mặc định ẩn các bản đã bị thay (`superseded=exclude`).
- *Luật riêng của dự án:* một memory trong dự án có cùng `key` với một memory dùng chung sẽ thay memory chung đó trong dự án ấy. Các nơi xử lý việc này:
  - `listMemories()` bỏ memory chung qua `shadowedKeys()`.
  - `recallMemories()` đổi kết quả sang bản riêng.
  - Tab Memory của dự án lọc bỏ memory chung đã ghim nếu dự án có bản riêng.
  - `withOverrides()` thêm hai trường `overrides` và `overriddenIn`.
  - `overrideMemory()` đặt key cho memory chung nếu chưa có, nhưng giữ nguyên `updatedAt`.
  - Trên giao diện, thẻ memory dùng chung có nút “Bản riêng cho một dự án”, kèm nhãn “Thay luật chung” và “Có bản riêng ở N dự án”.
- *Kiểm tra cây:* `checkBranches()` và `checkTree()` nằm trong `lib/memoryGraph.ts`. `conditionTest()` biến mỗi điều kiện số thành một khoảng giá trị. Từ đó code tìm được chỗ hai nhánh chồng nhau, giá trị từ 0 trở lên mà không nhánh nào nhận, nhánh trùng điều kiện, nhánh không ghi điều kiện, nhánh xét nhiều đại lượng, và nhánh quay vòng. Kết quả hiện ở ba nơi: `issues` của `/tree`, phần “Cần xem lại” của `memoryTreeText()`, và khung vàng trên trang cây.
- *MCP riêng:* endpoint là `/api/brain/mcp`, không phải MCP của Lenote (`/api/mcp`). Server tên `lenote-brain`, bắt buộc đăng nhập bằng API key hoặc OAuth.
  - Code nằm ở `server/mcp.ts`. Endpoint dùng chung `handleMcpPost()` với MCP của Lenote, nhưng truyền vào `BRAIN_MCP`, gồm thông tin server, bộ tool riêng và rate key riêng.
  - Các tool: `recall`, `tree`, `memory`, `remember` và `projects`.
  - `remember` không đòi quyền viết bài của key. Cách này giống Brain API: key nào hợp lệ cũng ghi được Brain của chính tài khoản đó.
  - Metadata OAuth: `/.well-known/oauth-protected-resource/api/brain/mcp`.
  - Trang Memory có nút “Kết nối AI” cạnh ô tìm kiếm, mở ra địa chỉ endpoint kèm nút chép (`components/McpConnect.tsx`).
  - Kết quả recall có `treeRoot`, tức gốc cây khi memory là một nhánh. Nhờ vậy AI đi cây từ gốc.
  - Lời dặn dùng đúng luật được ghi vào mô tả tool và vào kết quả trả về.
- Trên trang Memory, cột "Cần xem" có ba bộ lọc: `?review=unreviewed|stale|replaced`.
- Thẻ memory có các thành phần:
  - nhãn "AI ghi · chưa duyệt" và "Lâu chưa xem";
  - nút "Đã xem";
  - nút "Thay bằng bản mới";
  - dải "Đã bị thay bởi …" trên bản cũ.

**File** (tab `?tab=files` của trang dự án, và mục "File của phiên" trên trang phiên): danh sách file (`FileList.tsx`, ảnh PNG/JPEG/WebP/GIF/AVIF có ảnh xem trước), tìm theo tên, tải về, xoá. `FileUploader.tsx` cho kéo thả hoặc chọn file, có thanh tiến độ, gửi qua `POST /api/brain-site/projects/{id}/files` (cookie, kiểm tra Origin cùng host). Tải về qua `GET /api/brain-site/projects/{id}/files/{fileId}`, luôn `attachment` kèm CSP sandbox; `?inline=1` chỉ có tác dụng với ảnh raster (không SVG). Trên Bộ não, file là nút xám ở mức "Chi tiết", nối với phiên nếu phiên đang hiện, nếu không thì nối với dự án (tối đa 6 file mới nhất mỗi dự án, 300 file cả bản đồ). Bấm vào nút file có nút "Tải về".

**Bản đồ phiên** (tab `?tab=graph` của trang dự án, `SessionGraph.tsx`): lịch sử một dự án vẽ như `git log --graph`, mới nhất ở trên. Đường chính là dự án (bản ghi không thuộc phiên nào). Mỗi phiên chat là một nhánh: tách ra ở `startedAt`, gộp lại ở `endedAt`; phiên chưa kết thúc là nhánh mở, có nhãn "đang mở" nếu hoạt động trong 24 giờ qua. Mỗi chấm là một lượt bản ghi của cùng một phiên gửi cách nhau không quá 15 phút. Log WARN/ERROR là chấm vàng/đỏ. Phiên chạy song song nằm ở các làn khác nhau, và làn được dùng lại sau khi nhánh đã gộp. Trang vẽ tối đa 150 mốc từ 400 bản ghi và 80 dòng cảnh báo mới nhất. Dữ liệu lấy từ `timelineData()` trong `store.ts`, phần dựng thuần nằm trong `buildTimeline()` của `lib/timeline.ts` (có test). SVG render trên server, không cần JS ở trình duyệt.

**Bộ não** (`/map`, `BrainMap.tsx` + `BrainMapPanel.tsx`): mọi dự án vẽ thành một mạng lưới. Nút xanh là dự án (to theo số bản ghi, viền đỏ khi có log ERROR, viền vàng khi có WARN), nút tím là tối đa 6 phiên mới nhất của mỗi dự án. Vòng cam là loại bản ghi (`kind`) và vòng xanh lá là nguồn log (`source`), mỗi loại tối đa 30 nút. Cách vẽ:

- **graphology** dựng đồ thị trong trình duyệt.
- **ForceAtlas2** tính vị trí: mục có liên kết hút nhau, mọi mục đẩy nhau, nên dự án dùng chung loại bản ghi hoặc nguồn log tự tụ thành cụm. Chạy 150 vòng đồng bộ trước khi vẽ, rồi tinh chỉnh trong web worker vài giây và dừng (không chạy nếu người dùng bật giảm chuyển động). Worker được tạo từ URL `blob:`, nên CSP trong `next.config.ts` có `worker-src 'self' blob:`.
- **sigma v3** vẽ bằng WebGL (`@sigma/node-border` cho viền nút, `@sigma/edge-curve` cho cạnh cong) và lo phóng to, rê chuột, bấm chọn, kéo nút. Lọc và làm nổi bật đi qua `nodeReducer`/`edgeReducer`. Không dùng sigma v4: bản 4.0.x bỏ sót nút ở mép khi ở mức phóng mặc định.
- **React** lo thanh công cụ (cấp Dự án / Liên kết / Chi tiết, bật tắt từng loại nút, tìm kiếm) và panel bên phải (tổng quan hoặc chi tiết nút đang chọn, có link mở dự án, phiên, nhật ký lỗi).

Chuyển động (`brainMotion.ts`, vẽ trên một canvas sigma chèn giữa lớp cạnh và lớp nút): lúc mở trang các nút lớn dần lên, dự án trước, rồi loại bản ghi và nguồn log, rồi phiên. Sau đó tín hiệu sáng chạy dọc các dây nối như nơ-ron; khi chọn hoặc rê chuột vào một nút, tín hiệu bắn từ nút đó sang các nút kề, dày hơn, kèm sóng tỏa quanh nút. Dự án có lỗi hoặc cảnh báo có vòng đỏ hoặc vàng tỏa chậm. Vòng lặp dừng khi tab bị ẩn hoặc bản đồ ra khỏi màn hình, và không chạy nếu người dùng bật giảm chuyển động.

Bấm để chọn, nhấp đúp để mở, Esc để bỏ chọn. Dữ liệu lấy từ `graphData()` trong `store.ts`, đồ thị dựng bằng `buildBrainGraph()` trong `lib/graph.ts` (có test).

Cách hiển thị record (`RecordItem.tsx`), không bắt buộc client tuân theo:
- Có `role` (hoặc `from`/`author`) và `content` (hoặc `text`/`message`): hiện thành **bong bóng chat**. `user` nằm bên phải, `assistant` bên trái kèm `model`. Các trường còn lại hiện dạng JSON nhỏ phía dưới.
- `kind: "tool"` hoặc có trường `tool`: hiện thành **thẻ tool** với tên tool và phần input/output.
- Còn lại: hiện **JSON** kèm nhãn `kind`. JSON dài hơn 14 dòng được thu gọn.

Lưu ý: Postgres `jsonb` **không giữ thứ tự key**, nên JSON hiển thị lại có thể khác thứ tự lúc gửi. Nội dung thì không đổi.

Mục "Brain" có trong menu avatar (`UserMenu.tsx`, dưới "Trang cá nhân") và nhóm cá nhân của menu bên trái (`MemberHeader.tsx`). Cả hai trỏ tới `brainEntryUrl()`: host Brain khi đã cấu hình, nếu không thì `/brain`.

Các thao tác ghi trên trang đi qua server action trong `src/features/brain/actions.ts`. Mỗi action đăng nhập lại người dùng và gọi cùng các hàm của `store.ts` như API.

### Quản trị: Studio → Brain (`/admin/brain`)

Admin xem và quản lý Brain của mọi người dùng, trên host chính (không phải brain.lenote.dev).

- `/admin/brain`: danh sách người có dữ liệu Brain, kèm số lượng và thanh hạn mức (dự án, memory, bản ghi theo dung lượng, nhật ký, file), sắp theo hoạt động gần nhất, tìm theo tên/email. Dữ liệu từ `brainUsers()` trong `src/features/admin/server/brain.ts`.
- `/admin/brain/[user]`: thống kê dùng so với hạn mức. Có các tab:
  - Dự án: mở hoặc xoá.
  - Memory: lọc "Đang dùng"/"Đã bị thay thế"; sửa tại chỗ hoặc xoá (`AdminMemoryItem`).
  - File: tải về hoặc xoá.
- `/admin/brain/[user]/[project]`: có các tab:
  - Phiên chat: có link lọc theo phiên và nút xoá phiên.
  - Bản ghi: lọc theo `kind`, xoá từng bản ghi.
  - Nhật ký: lọc theo mức/source/q, nút xoá toàn bộ.
  - File.
  - Ngoài các tab còn có nút xoá dự án.
- `/admin/brain/map` (và `?user=` cho một người): **bản đồ Brain** toàn hệ thống, kiểu graph view của Obsidian.
  - Dữ liệu: `atlasData()` chỉ đọc tên và số đếm, không đọc nội dung bản ghi hay log.
  - Bố cục ban đầu tính trong O(n) bằng `buildAtlas()` (`src/features/admin/lib/brainAtlas.ts`): các cụm xếp theo xoắn ốc góc vàng, lớn trước. Kết quả gửi xuống dạng mảng theo cột.
  - Có giới hạn số nút: 12 phiên và 40 memory mỗi dự án, 40 000 nút tổng. Bản đồ một người được 60 phiên và 200 memory mỗi dự án.
  - Mô phỏng lực kiểu d3 (`forceSim.ts`: Barnes–Hut, lò xo, hút tâm, alpha nguội dần) chạy trong web worker `atlasForce.worker.ts`.
  - Worker chỉ gửi khung mới sau khi trang đã vẽ khung trước, và ngủ khi đồ thị ổn định.
  - Vẽ bằng sigma (WebGL), kích thước nút theo toạ độ đồ thị.
  - **Liên kết gom nhóm**: hub thẻ memory (`#tag`), loại bản ghi và nguồn log. Một hub chỉ hiện khi có từ 2 nút dùng chung, và được đặt ở trọng tâm các nút đó. Dự án và memory cùng chủ đề, kể cả của người khác nhau, sẽ bị kéo lại gần nhau.
  - **Tô màu theo cụm** (mặc định): `communities.ts` phát hiện cụm bằng label propagation có trọng số. Liên kết memory nặng ×2, cạnh hub ×0,35, hub quá phổ biến không được bầu. Bảng cài đặt liệt kê các cụm lớn nhất, đặt tên theo nút nhiều liên kết nhất. Có thể chuyển sang "Theo loại".
  - Có kéo thả nút, nhãn hiện dần khi phóng to, rê chuột để làm sáng hàng xóm.
  - Bảng cài đặt: bộ lọc/nhóm, hiển thị, lực.
  - Cài đặt bản đồ (bộ lọc, tô màu, Hiển thị, Lực, hiệu ứng, bảng và mục nào đang mở) lưu trong `localStorage` (`lenote:brain-atlas:v1`), đọc lại trước khung vẽ đầu tiên; giá trị lạ hoặc hỏng thì dùng mặc định. Mỗi host (lenote.dev, brain.lenote.dev) lưu riêng.
  - Màu theo theme sáng/tối của trang (`next-themes`): nền, chữ, cạnh, màu loại, màu cụm và hiệu ứng đều có bảng màu riêng (`PALETTE` trong `BrainAtlas.tsx`). Đổi theme không dựng lại bản đồ.
  - **Trực tiếp**: `store.ts` phát sự kiện qua `emitBrain()` (`src/features/brain/server/live.ts`) khi có dự án, bản ghi, log, file, memory, liên kết hoặc khi xoá. `GET /api/admin/brain/stream` (SSE, chỉ admin, `?user=` để lọc) gom sự kiện 300 ms một lần. `AtlasModel` (`lib/atlasModel.ts`, có test) thêm nút/cạnh mới, worker nhận thêm nút mà không chạy lại từ đầu. Có nút tạm dừng và danh sách "Hoạt động trực tiếp".
    - Giới hạn: EventEmitter nằm trong bộ nhớ một tiến trình. Chạy nhiều instance thì admin chỉ thấy sự kiện của instance mình đang kết nối (cần Redis pub/sub hoặc Postgres `LISTEN/NOTIFY` nếu scale ngang).
  - **Hoạt ảnh** (`lib/atlasMotion.ts`, một lớp canvas giữa cạnh và nút): nút mọc dần lúc mở (người dùng → dự án → phần còn lại), nút mới mọc từ nút cha, nút bị xoá co lại. Khi có hoạt động: sóng lan ở nơi xảy ra, tín hiệu chạy theo cạnh phiên → dự án → người dùng (màu theo loại: bản ghi, log, lỗi, file, memory), quầng sáng mờ dần trong 7 giây. Vòng lặp chỉ chạy khi có gì đang chuyển động và dừng khi tab bị ẩn. Có công tắc tắt hiệu ứng, nút "Phát lại", và tự tắt khi người dùng bật giảm chuyển động.
  - Đo thử 32 670 nút: dựng 116–140 ms, mô phỏng khoảng 31 bước/s, kéo bản đồ khoảng 58 fps.
- **Trang Quản trị trong Brain** (`brain.lenote.dev/admin`, hoặc `/brain/admin` trên site chính; `src/app/(brain)/brain/admin/page.tsx`): cùng bản đồ trực tiếp như Studio, kèm số liệu toàn hệ thống và người dùng hoạt động gần nhất (`?user=` để xem riêng một người). Chỉ admin thấy mục "Quản trị" trong sidebar Brain; người khác vào URL sẽ nhận 404. Bấm nút trên bản đồ mở trang Studio ở site chính (`studio` = `SITE_URL` khi chạy trên host Brain). Mỗi lần xem cũng được ghi vào Nhật ký hoạt động.
- Tải file: `GET /api/admin/brain/[user]/[project]/files/[id]`.
- Các trang và action dùng lại hàm của `store.ts` với `userId` của chủ dữ liệu. Server action ở `src/features/admin/actions/brain.ts`; mỗi action gọi `requireAdmin()`.
- Memory admin sửa **không** được tính là chủ đã duyệt (không truyền `byUser`).
- **Nhật ký:** mọi lần xem, tải, sửa hay xoá đều ghi một `Activity` loại `BRAIN_ADMIN_ACCESS` (migration `20261220000000_activity_brain_admin`). Bản ghi gồm `actorId` = admin, `link`, và `metadata.action` / `ownerId`. Lần xem cùng trang của cùng admin trong 10 phút chỉ ghi một lần. Lỗi khi ghi nhật ký không làm hỏng trang. Lọc trong Studio → Hoạt động → "Brain".
- Trang có dòng nhắc rằng đây là dữ liệu riêng và mọi thao tác đều được ghi lại.

---

## 6. Giới hạn

Tất cả nằm trong `BRAIN_LIMITS` (`src/features/brain/lib/input.ts`).

| | Giá trị |
|---|---|
| Body mỗi request | 2 MB (JSON). Upload file kiểm tra riêng theo giới hạn file |
| Rate limit | 300 request/phút mỗi tài khoản (dùng bộ đếm Postgres `allowApiRequest`, scope `brain`) |
| Project mỗi tài khoản | 200 |
| Record mỗi tài khoản | 20 000, tổng 200 MB. Mỗi record ≤ 256 KB, mỗi request ≤ 100 |
| Log mỗi tài khoản | 200 000 dòng. Mỗi request ≤ 500. `message` ≤ 2000 ký tự, `data` ≤ 16 KB |
| Lưu log | 90 ngày (`BRAIN_LOG_RETENTION_DAYS`) |
| Memory | 5000 mục mỗi tài khoản. Tiêu đề ≤ 200, nội dung ≤ 8000 ký tự, ≤ 10 thẻ. 20 000 liên kết, ≤ 20 mỗi request, `condition` ≤ 200 |
| File | 2000 file, tổng 1 GB mỗi tài khoản. Mỗi file ≤ 25 MB, mỗi request ≤ 10 file. Tên ≤ 200 ký tự, `note` ≤ 1000 |
| Fingerprint | ≤ 20 mỗi lần gửi, mỗi cái ≤ 300 ký tự |
| Trang danh sách | `limit` 1–200, mặc định 50 |

Vượt hạn mức thì trả `403 quota_exceeded`. Hạn mức được kiểm tra bằng `count`/`aggregate` trước khi ghi. Vì không khoá, hai request song song có thể vượt hạn mức một chút; chấp nhận được với mục đích hiện tại.

---

## 7. Code nằm ở đâu

```
prisma/
  schema.prisma                                  BrainProject, BrainFingerprint, BrainSession, BrainRecord, BrainLog, BrainLogLevel, BrainFile, BrainMemory, BrainMemoryLink
  migrations/20261215000000_brain/               migration
  migrations/20261216000000_brain_files/         bảng BrainFile
  migrations/20261217000000_brain_memories/      bảng BrainMemory
  migrations/20261218000000_brain_memory_links/  bảng BrainMemoryLink
  migrations/20261219000000_brain_memory_review/ cột BrainMemory.reviewedAt
  migrations/20261220000000_activity_brain_admin/ ActivityType thêm BRAIN_ADMIN_ACCESS

src/features/brain/
  lib/input.ts         thuần (không DB): giới hạn, kiểm tra input, parse query — có unit test
  lib/graph.ts         thuần: dựng đồ thị Bộ não từ số liệu — có unit test
  lib/memoryGraph.ts   thuần: trace, cây quyết định, đường đi (Dijkstra), recall (hỏi Brain), độ giống tiêu đề (cảnh báo trùng) trên memory — có unit test
  lib/treeLayout.ts    thuần: bố cục cây quyết định để vẽ (mỗi lá một cột, nút cha nằm giữa) và treeOutline() (cây dạng văn bản gọn, cho `/tree?format=text` và nút "Chép dạng văn bản") — có unit test
  lib/timeline.ts      thuần: dựng bản đồ phiên kiểu git của một dự án — có unit test
  lib/host.ts          thuần: nhận diện host Brain, rewrite/redirect, link, redirect sau đăng nhập — có unit test
  server/base.ts       brainLinks() (link theo host), redirectToLogin()
  server/store.ts      mọi truy vấn DB, BrainError, resolve/merge/quota/prune
  server/http.ts       CORS, reply/problem, requireViewer (bearer + rate limit), readJson
  server/route.ts      brainRoute(): bọc handler, đổi BrainError → JSON
  server/site.ts       siteRoute(): route cookie cho giao diện (upload/tải file), kiểm tra cùng origin khi ghi
  actions.ts           server actions cho trang /brain
  components/          BrainShell, BrainMap (+ BrainMapPanel), SessionGraph, FileUploader, FileList, RecordItem, JsonView, ProjectSettings, ConfirmButton, format

src/app/api/brain/**                             route handlers (mỏng: parse → store → reply)
src/app/api/brain-site/**                        route cookie cho giao diện: upload và tải file
src/lib/private-files.ts                         + nhóm lưu trữ `brain`, deleteStoredFile, ảnh xem inline
src/app/(brain)/layout.tsx, (brain)/brain/**     khung Brain + 3 trang giao diện
src/proxy.ts                                     rewrite trên host Brain, 308 /brain → host Brain
src/auth.config.ts                               cookie dùng chung, redirect callback, bỏ qua authorized trên host Brain
src/app/api/cron/route.ts                        + pruneOldLogs()
src/app/.well-known/oauth-protected-resource/…  + resource /api/brain
src/features/member/components/MemberHeader.tsx, UserMenu.tsx  + mục "Brain" trong menu

__tests__/brain/{input,host,graph,timeline}.test.ts       unit test input, định tuyến host, đồ thị
public/docs/brain-api.md, oauth-desktop.md       tài liệu cho client
```

Muốn thêm một endpoint thì làm theo quy ước:
1. Thêm hàm kiểm tra input vào `lib/input.ts`, kèm test.
2. Thêm hàm DB vào `store.ts`. Hàm luôn nhận `userId` và bắt đầu bằng `ownProject()`.
3. Viết route handler mỏng bằng `brainRoute()`.

---

## 8. Deploy và vận hành

1. **Migration:** chạy `npx prisma migrate deploy` **trước khi** restart app. Migration `20261215000000_brain` chỉ thêm mới. Đã kiểm tra: dựng schema cũ, chạy file SQL, rồi `migrate diff` với `schema.prisma` không còn khác biệt. Migration cũng đã được ghi vào `docs/deployment-existing-db.md`.
2. **Cron:** cần đặt `CRON_SECRET`, và scheduler phải gọi `POST /api/cron` mỗi giờ để log cũ được xoá. Không có cron thì log chỉ dừng lại ở hạn mức 200 000 dòng.
3. **Subdomain brain.lenote.dev:**
   - DNS: bản ghi `A` (hoặc `CNAME`) `brain` trỏ về cùng server với lenote.dev.
   - Nginx: thêm `brain.lenote.dev` vào `server_name` của server block hiện có (cùng `proxy_pass` tới app). Bắt buộc giữ `proxy_set_header Host $host`, vì app dựa vào Host để biết đang ở host Brain.
   - TLS: cấp lại chứng chỉ có cả hai tên, ví dụ `sudo certbot --nginx -d lenote.dev -d brain.lenote.dev`.
   - Biến môi trường (đặt **trước khi build**, vì `NEXT_PUBLIC_*` được nhúng lúc build):
     ```env
     NEXT_PUBLIC_BRAIN_URL=https://brain.lenote.dev
     AUTH_COOKIE_DOMAIN=.lenote.dev
     ```
   - Google OAuth: không cần thêm redirect URI, vì đăng nhập vẫn diễn ra ở lenote.dev.
   - **Lưu ý:** bật `AUTH_COOKIE_DOMAIN` sẽ đổi tên cookie phiên (`__Secure-lenote.session-token`), nên mọi người dùng phải **đăng nhập lại một lần**.
   - Không đặt hai biến trên thì Brain vẫn chạy ở `lenote.dev/brain` như cũ.
4. **File:**
   - Migration `20261216000000_brain_files` chỉ thêm bảng `BrainFile`.
   - Byte của file nằm ở nơi lưu file riêng tư hiện có (`AZURE_STORAGE_CONNECTION_STRING`, container `AZURE_PRIVATE_CONTAINER_NAME`, mặc định `private-documents`; không có Azure thì ở `storage/private/brain/` trên đĩa). Key có dạng `brain/<uuid>.<ext>`.
   - Nginx: một request upload có thể tới 10 × 25 MB. Đặt `client_max_body_size 260m;` cho server block (ít nhất cho `/api/brain` và `/api/brain-site`), nếu không nginx trả `413` trước khi tới app.
   - Xoá file, phiên, project hoặc gộp project đều dọn byte tương ứng. Riêng khi **xoá cả tài khoản**, hàng DB bị xoá cascade nhưng byte trong storage còn lại (blob mồ côi); cần dọn tay nếu muốn.
5. **Kiểm tra nhanh sau deploy:**
   ```bash
   curl -s https://lenote.dev/api/brain/me -H "Authorization: Bearer <API key>"
   ```
   Kết quả mong đợi là `200` với `user.name` đúng. Sau đó mở `https://brain.lenote.dev` khi đã đăng nhập ở lenote.dev (không phải đăng nhập lại), và kiểm tra `https://lenote.dev/brain` chuyển sang đó.
6. **Memory:** cần chạy các migration `20261217000000_brain_memories`, `20261218000000_brain_memory_links` và `20261219000000_brain_memory_review`. Cả ba chỉ thêm bảng hoặc cột (`reviewedAt` cho phép null), không đụng dữ liệu cũ. Sau khi deploy, mọi memory do công cụ ghi sẽ hiện là "AI ghi · chưa duyệt" cho tới khi người dùng xem lại.
7. **Studio → Brain:** chạy migration `20261220000000_activity_brain_admin` (`ALTER TYPE "ActivityType" ADD VALUE`, không đụng dữ liệu). Chưa chạy thì trang vẫn mở được, nhưng việc ghi nhật ký báo lỗi trong log server.
8. **Máy dev:** database dev (`localhost:5466`) được tạo bằng `db push`, chưa có lịch sử migration, nên cần chạy `npx prisma db push` để có bảng Brain. Chạy xong nhớ khởi động lại `next dev`, vì Prisma client đã được generate lại. Muốn thử subdomain thì mở `http://brain.localhost:3000` (mọi host bắt đầu bằng `brain.` đều được coi là host Brain). Ở máy dev không có cookie dùng chung, nên phải đăng nhập riêng trên host đó.

---

## 9. Đã kiểm tra

- **Unit test:** `__tests__/brain/input.test.ts`, 15 test cho fingerprint, record, log, query, idempotency key. Toàn bộ 314 test của dự án vẫn qua.
- **Tích hợp trên database thật:**
  - Tạo, tìm lại, ghi thêm fingerprint mới.
  - Tách dữ liệu giữa hai user.
  - Resolve gọi song song.
  - Conflict.
  - Gửi trùng `Idempotency-Key`.
  - Lọc `where`, `kind`, `loose`, phân trang.
  - Gộp project có session trùng key.
  - Xoá cascade.
  - `pruneOldLogs`.
- **HTTP:**
  - 401 kèm `WWW-Authenticate`.
  - 400 khi JSON sai hoặc input sai.
  - 404 khi truy cập project của người khác.
  - CORS.
  - Metadata OAuth cho `/api/brain`.
  - Key phiên có ký tự đặc biệt trên server chạy thật.
- **Build production:** chạy thành công, kể cả bước kiểm tra kiểu route của Next.
- **Giao diện:** đã xem đủ 3 trang và 4 tab trên trình duyệt, và thử lưu tên/trạng thái. Các nút xoá và gộp dùng `confirm()` của trình duyệt nên chưa bấm thử tự động; phần xử lý phía sau đã được kiểm tra ở mức store.

---

## 10. Việc còn lại / ý tưởng tiếp theo

| Việc | Ghi chú |
|---|---|
| Scope `brain` | Cho phép token chỉ có quyền Brain, tách khỏi `read`/`write` của bài viết. Cần thêm cột trên `ApiKey`, cập nhật trang "Cho phép truy cập" và kiểm tra trong `requireViewer` |
| `POST /api/oauth/revoke` | Để client đăng xuất phía server |
| Đăng nhập bằng mã (device flow) | Trang `lenote.dev/connect`, dùng khi không mở được cổng loopback |
| MCP chỉ đọc cho Brain | Các tool `get_project_status`, `search_history`, `search_logs` để AI tự tra lại lịch sử |
| File đính kèm | Bản vẽ và ảnh: link upload ngắn hạn, lưu vào container Azure private sẵn có |
| Tìm kiếm trong nội dung record | Hiện chỉ lọc theo `kind` và `where`. Có thể thêm full-text (`tsvector`) hoặc embedding |
| Xuất dữ liệu | Export JSON cho một project hoặc cả tài khoản |
| Hạn mức theo gói hội viên | Hiện là hằng số chung cho mọi người |
