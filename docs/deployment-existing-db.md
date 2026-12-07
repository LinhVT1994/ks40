# Cập nhật Lenote khi đã có database

Tài liệu này dành cho **cập nhật ứng dụng**, không phải khởi tạo hệ thống.

> **Bản 12/2026 (nhánh `feature/ui-apple`) có 10 migration mới** (`20261205000000` → `20261214000000`): đánh giá thành viên, ẩn lịch tư vấn cũ, tuỳ chọn email/bản tin, chi trả hằng tháng, series của người viết, thống kê lượt xem, ghim bài, đơn đăng ký cộng tác viên, từ khoá SEO, và **ủng hộ tác giả** (`Donation`). Đều chỉ **thêm** bảng/cột/enum, không sửa hay xoá dữ liệu đang có. Đã thử: dựng DB theo schema `release-mvp`, đánh dấu các migration cũ là đã chạy, rồi `migrate deploy` áp dụng đủ 18 migration từ `20261009000000` tới `20261214000000`; `migrate diff` với `schema.prisma` trống. **Bắt buộc chạy trước khi restart app.** Biến môi trường mới (tuỳ chọn): `CRON_SECRET`, xem [mục 3c](#3c-cấu-hình-sau-deploy-bản-122026). Build bằng `npm run build -- --webpack` như cũ.
>
> **Bản MCP (12/2026) có migration mới** `20261202000000_mcp_auth`: bảng `ApiKey` (khóa API cá nhân và token của ứng dụng đăng nhập qua OAuth, chỉ lưu SHA-256), `OAuthClient`, `OAuthCode`. Chỉ **thêm** bảng, chạy sau các migration cửa hàng. Endpoint mới: `/api/mcp` (công khai, khóa/token tùy chọn), `/api/mcp/account` (bắt buộc đăng nhập), `/api/oauth/register`, `/api/oauth/token`, `/.well-known/oauth-authorization-server`, `/.well-known/oauth-protected-resource`, trang `/oauth/authorize`. Không cần biến môi trường mới, nhưng `NEXT_PUBLIC_BASE_URL` phải đúng tên miền thật (OAuth dùng nó làm `issuer`). Nếu Nginx chặn đường dẫn bắt đầu bằng dấu chấm, cho phép `/.well-known/oauth-*` đi vào app.
>
> **Bản cửa hàng (11/2026) có migration mới** `20261130000000_shop`: cột `User.canSell`, enum `ProductStatus`/`OrderStatus`, bảng `Product`, `ProductFile`, `CartItem`, `Order`, `OrderItem`; kèm `20261201000000_product_versions` (lịch sử phiên bản, gói Thường/Full). Chỉ **thêm** bảng/cột, không đụng dữ liệu đang có; chạy sau các migration tư vấn. File sản phẩm lưu trong storage riêng tư (nhóm `products/`, cùng container với tài liệu riêng tư), không cần biến môi trường mới. Sau deploy: bật **Quyền bán sản phẩm** cho người bán trong Admin → Người dùng → Chỉnh sửa. Upload file sản phẩm tối đa 100 MB: kiểm tra `client_max_body_size` của Nginx ít nhất 100m (như upload tài liệu).
>
> **Bản đặt lịch tư vấn (10/2026) có 8 migration mới** (`20261001000000` → `20261019000000`): thêm bảng `ConsultationSettings`, `Consultation`, enum `ConsultationStatus` và 6 giá trị mới cho `NotificationType`, cột `User.canConsult`, `Consultation.guestTimezone`, gói tư vấn và bảng `ConsultationPayout`. Tất cả chỉ **thêm** bảng/cột/giá trị enum, không đụng dữ liệu đang có (migration `…020000` chỉ chuyển dữ liệu trong cột `blockedDates` mới thêm ở `…010000` rồi bỏ cột đó; `…20261009000000` bật sẵn `canConsult` cho người đã bật nhận tư vấn). **Bắt buộc chạy trước khi restart app.** Chỉ người được admin bật **Quyền nhận tư vấn** (Admin → Người dùng → Chỉnh sửa) mới nhận đặt lịch được. Sau khi deploy, admin cần nhập tài khoản ngân hàng nhận tiền thì tác giả mới đặt giá được. Xem [mục 3](#3-migration-database) và [mục 3b](#3b-cấu-hình-sau-deploy-đặt-lịch-tư-vấn). Bản này không sửa `docker-compose.yml`, không cần biến môi trường hay cron mới.
>
> **Bản cập nhật ảnh bìa trang cá nhân (09/2026) có migration mới:** `20260928000000_add_user_cover_image` thêm cột `User.coverImage` (TEXT, cho phép NULL). Migration chỉ **thêm** cột, không xóa/sửa dữ liệu, nhưng **bắt buộc chạy trước khi restart app** — code mới truy vấn cột này, thiếu cột thì trang hồ sơ, `/me`, cài đặt và ảnh OG profile sẽ lỗi. Xem [mục 3](#3-migration-database). Bản này không sửa `docker-compose.yml`.

## Những gì phải giữ nguyên

- `DATABASE_URL` đang trỏ tới database thật; không thay bằng URL ví dụ trong README.
- `AUTH_SECRET`, Google OAuth, email và Azure credentials hiện có.
- Dữ liệu PostgreSQL/volume Docker; thư mục ảnh/tài liệu đang sử dụng.
- `.env` production. Không chép `.env` từ máy dev và không chạy `cp .env.example .env` đè lên file đang có.

**Không chạy** `prisma migrate reset`, `prisma db push --force-reset`, `prisma db push --accept-data-loss`, `prisma db seed`, `prisma migrate dev`, `docker compose down -v`, hay script seed trong lần cập nhật này. Không dùng `prisma db push`. Bản cập nhật cần đúng một lệnh ghi DB là `prisma migrate deploy` (thêm `migrate resolve` nếu glossary đang pending), chỉ chạy sau khi đã kiểm tra `prisma migrate status` theo [mục 3](#3-migration-database). Nếu database production thiếu bảng/cột của phiên bản trước, dừng lại để kiểm tra schema/history, không tự reset để chữa lỗi.

`npm ci` chạy postinstall `prisma generate`; `npm run build` cũng chạy `prisma generate`. Các lệnh đó tạo Prisma Client trong ứng dụng, **không tạo/xóa bảng hoặc chạy seed**. Build có đọc DB để tạo sitemap.

## 1. Chuẩn bị trước khi cập nhật

1. Tạo snapshot/backup PostgreSQL bằng công cụ đang dùng; kiểm tra backup đọc được. Không có thao tác backup/restore nào được tự chạy từ dự án.
2. Sao lưu `.env` và uploads ngoài thư mục build/release; không đưa backup chứa dữ liệu vào Git hoặc web root.
3. Xác định nơi đang lưu file thật. Khi chạy standalone, Next đổi working directory sang `.next/standalone`; file upload có thể đang nằm trong `.next/standalone/public/uploads` hoặc `.next/standalone/storage/private`, không nhất thiết ở project root. **Không build đè release đang giữ những file duy nhất này.** Chuyển/mount chúng vào thư mục persistent sau khi đã kiểm tra và sao lưu, hoặc dùng release mới trỏ tới vị trí hiện có.
4. Dùng Node.js 22.12+ hoặc Node.js 24 LTS phù hợp với Prisma 7; không cần nâng database PostgreSQL.
5. Production phải có `NEXT_PUBLIC_BASE_URL=https://domain-cua-ban` khi build; `AUTH_URL`/`NEXTAUTH_URL` trỏ đúng domain. Giữ nguyên secret và DB URL. Không in `.env` vào log.

## 2. Lấy code và build

Commit nằm ở nhánh `release-mvp`. Commit local chưa đồng nghĩa đã push. Tính năng đặt lịch tư vấn đang ở nhánh `feature/consultation-booking`: cần merge vào `release-mvp` (qua PR hoặc `git merge` trên máy phát triển) trước khi deploy theo các bước dưới. Trên máy phát triển, khi đã kiểm tra đúng remote:

```bash
git push origin release-mvp
```

Nếu quy trình deploy đang có đã build trong một release riêng và giữ uploads/DB ở persistent storage, cập nhật bằng quy trình đó. Phần build tương ứng:

```bash
git status --short
git pull --ff-only origin release-mvp
npm ci
npm test
npm run build -- --webpack
```

Chỉ pull vào đúng nhánh/thư mục ứng dụng đã xác nhận. Nếu server có thay đổi local hoặc pull không fast-forward được: dừng lại, không `reset --hard`/`git clean` để ép deploy. `--webpack` là phương án build đã kiểm chứng cho bản này; không tác động DB. Build thất bại thì giữ nguyên bản đang phục vụ.

> **Thứ tự build và migration.** Build **đọc database thật** để tạo `sitemap.xml` (bài viết, sản phẩm, series…). Nếu bản mới thêm bảng mà sitemap dùng tới (ví dụ `Product` của cửa hàng) thì build trên database chưa migrate sẽ dừng ở bước prerender với lỗi `P2021 … table public.Product does not exist`. Khi đó **chạy migration trước** (mục 3: backup → `migrate status` → `migrate deploy`), rồi build lại. Làm vậy an toàn vì migration chỉ thêm bảng/cột, app cũ vẫn chạy bình thường trên schema mới. Lần deploy 12/2026 (từ bản 28/9 lên `15267ec`) đã phải đi theo thứ tự này: `npm ci` → `npm test` → backup → `migrate deploy` (23 migration) → build → chạy thử ở cổng nội bộ → chuyển PM2.

## 3. Migration database

Thứ tự: **`npm ci` + `npm test` qua → backup → `migrate status` → `migrate deploy` → build → chạy thử → restart app**. Có thể build trước rồi mới migrate khi bản mới không cần bảng mới để build, nhưng migrate trước luôn chạy được. Các migration chỉ thêm bảng/cột (cột mới cho phép NULL hoặc có default) nên app cũ đang chạy không bị ảnh hưởng trong lúc chờ restart.

Chạy trong thư mục release mới, với environment production (đúng `DATABASE_URL`):

```bash
npx prisma migrate status
```

Các migration có thể đang pending (tùy lần deploy trước đã tới đâu):

| Migration | Nội dung |
| --- | --- |
| `20260429000000_add_glossary_term` | Bảng thuật ngữ — **xem lưu ý bên dưới**, thường phải `resolve` thay vì chạy. |
| `20260928000000_add_user_cover_image` | Cột `User.coverImage`. |
| `20261001000000_add_consultations` | Bảng `ConsultationSettings`, `Consultation`, enum `ConsultationStatus`, 4 loại thông báo tư vấn, unique index chống đặt trùng giờ. |
| `20261001010000_add_consultation_blocked_dates` | Cột tạm `blockedDates` (bị thay ở migration sau). |
| `20261001020000_consultation_date_overrides` | Cột `dateOverrides` (giờ riêng theo ngày), chuyển dữ liệu từ `blockedDates` rồi bỏ cột đó. |
| `20261001030000_consultation_meeting_url` | Cột `Consultation.meetingUrl` (link họp từng buổi). |
| `20261001040000_consultation_payments` | Giá (`price`), mã thanh toán (`paymentCode`, unique), các mốc thanh toán/hoàn tiền, trạng thái `AWAITING_PAYMENT`, 2 loại thông báo thanh toán; tạo lại unique index để chỗ đang giữ (chờ thanh toán) cũng chặn đặt trùng. |
| `20261009000000_user_can_consult` | Cột `User.canConsult` (mặc định tắt): chỉ admin cấp quyền nhận tư vấn. Người đã bật nhận tư vấn được giữ quyền. |
| `20261009010000_consultation_guest_timezone` | Cột `Consultation.guestTimezone`: múi giờ của người đặt, để email/thông báo ghi theo giờ của họ. Lịch cũ để trống, dùng múi giờ của tác giả. |
| `20261019000000_consultation_packages_payouts` | Cột `ConsultationSettings.packages` (gói tư vấn) và `payoutAccount` (tài khoản nhận thu nhập của tác giả), `Consultation.packageName` và `platformFee`, bảng `ConsultationPayout` (các lần trả tiền cho tác giả). Tác giả đang nhận tư vấn chưa có gói được tự tạo gói từ giá/thời lượng cũ khi đọc, không cần chuyển dữ liệu. |
| `20261130000000_shop` | Cửa hàng: `User.canSell`, sản phẩm (`Product`, `ProductFile`), giỏ hàng (`CartItem`), đơn hàng (`Order`, `OrderItem` lưu tên, giá và phí nền tảng lúc mua). Thu nhập bán hàng dùng chung bảng `ConsultationPayout` để trả tiền. |
| `20261201000000_product_versions` | Phiên bản và gói sản phẩm: bảng `ProductRelease` (phiên bản, ghi chú) và bảng nối file ↔ bản phát hành; `ProductFile.removedAt` (file bỏ khỏi bản mới nhất vẫn giữ cho người đã mua); `Product.fullPrice` (gói Full tùy chọn); enum `ProductTier` và cột `tier` trên `CartItem`/`OrderItem`, `OrderItem.upgrade`. Chỉ thêm bảng/cột; đơn cũ mặc định là `FULL` nên người đã mua vẫn nhận mọi bản cập nhật. |
| `20261202000000_mcp_auth` | Đăng nhập cho MCP: `ApiKey` (khóa do người dùng tạo trong Cài đặt → MCP & API, hoặc token cấp cho ứng dụng qua OAuth; cột `canWrite`, `expiresAt`, refresh token), `OAuthClient` (ứng dụng tự đăng ký), `OAuthCode` (mã cấp quyền dùng một lần, hết hạn sau 10 phút). Chỉ thêm bảng. |
| `20261203000000_article_seo` | SEO riêng cho từng bài: thêm 4 cột tùy chọn vào `Article` (`seoTitle`, `seoDescription`, `canonicalUrl`, `ogImage`) cùng ràng buộc độ dài và `https://`. Để trống thì trang dùng tiêu đề, tóm tắt, ảnh bìa như cũ. Chỉ thêm cột. |
| `20261204000000_product_categories` | Danh mục cửa hàng do admin quản lý (Admin → Sản phẩm → Danh mục): bảng `ProductCategory`, tạo sẵn 5 danh mục cũ (`mcp`, `plugin`, `template`, `script`, `other`) để sản phẩm hiện có giữ nguyên danh mục. Chỉ thêm bảng. |
| `20261205000000_member_reviews` | Bảng `MemberReview`: người đặt tư vấn hoặc mua sản phẩm đánh giá tác giả. |
| `20261206000000_consultation_hide` | Cột `Consultation.hiddenByHost`, `hiddenByGuest` (mặc định `false`): mỗi bên tự ẩn lịch cũ khỏi danh sách của mình. |
| `20261207000000_notification_prefs` | Enum `DigestFrequency`, bảng `NotificationPrefs`: người dùng chọn loại email và tần suất bản tin. Chưa chọn thì dùng mặc định. |
| `20261208000000_monthly_payouts` | Chi trả hằng tháng: `ConsultationPayout.period` (dạng `YYYY-MM`, unique theo tác giả + tháng), cột `payoutId` trên `Consultation` và `OrderItem` để biết khoản nào đã được trả. |
| `20261209000000_series_author` | Cột `Series.authorId` (cho phép NULL): người viết tự tạo series; series cũ do admin quản lý giữ `NULL`. |
| `20261210000000_page_views` | Bảng `PageView` (lượt xem theo trang, nguồn truy cập) cho trang thống kê của người viết. Ghi qua `/api/track`. |
| `20261211000000_article_pin` | Cột `Article.pinnedAt`: ghim tối đa 3 bài lên đầu trang hồ sơ. |
| `20261212000000_contributor_application` | Enum `ContributorStatus`, bảng `ContributorApplication`: thành viên đăng ký viết bài, admin duyệt. |
| `20261213000000_article_focus_keyword` | Cột `Article.focusKeyword` (≤ 100 ký tự) cho phần kiểm tra từ khoá trong tab SEO. |
| `20261214000000_donations` | Bảng `Donation` (dùng lại enum `OrderStatus`): bạn đọc ủng hộ tác giả bằng chuyển khoản mã `LD…`; khoản đã xác nhận cộng vào thu nhập và chi trả hằng tháng. Ràng buộc số tiền > 0, lời nhắn ≤ 300 ký tự. |
| `20261215000000_brain` | Lenote Brain (nhánh `feature/second-brain`): bảng `BrainProject`, `BrainFingerprint`, `BrainSession`, `BrainRecord`, `BrainLog` và enum `BrainLogLevel`. Chỉ thêm mới. Log cũ hơn 90 ngày được xoá bởi `/api/cron` (cần `CRON_SECRET`). |
| `20261216000000_brain_files` | Bảng `BrainFile`: file trong dự án Brain (nội dung nằm ở kho file riêng tư, nhóm `brain`). Chỉ thêm mới. |
| `20261217000000_brain_memories` | Bảng `BrainMemory`: memory của người dùng, dùng chung hoặc theo dự án. Chỉ thêm mới. |
| `20261218000000_brain_memory_links` | Bảng `BrainMemoryLink`: liên kết giữa các memory (vì sao, dẫn tới, cây quyết định). Chỉ thêm mới. |
| `20261219000000_brain_memory_review` | Cột `BrainMemory.reviewedAt` (memory đã được xem lại). |
| `20261220000000_activity_brain_admin` | Thêm giá trị `BRAIN_ADMIN_ACCESS` vào enum `ActivityType`: ghi vào Nhật ký hoạt động mỗi lần admin xem hay sửa dữ liệu Brain của người dùng. |
| `20261221000000_shorts` | Bảng `Short`: video ngắn tóm tắt bài viết (link YouTube hoặc file video tải lên Azure Blob `videos/`, ảnh bìa, bài viết, chủ đề, lượt xem). Chỉ thêm mới. |
| `20261222000000_prompts` | Thư viện Prompt ở trang Tiện ích (`/tools/prompts`): bảng `Prompt`, `PromptTask` (loại công việc, admin quản lý ở `/admin/prompts/tasks`) và `PromptTag` (dùng chung bảng `Tag` của bài viết). Chỉ thêm mới. Sau khi deploy, tạo loại công việc và prompt mẫu (chạy lại được, không ghi đè thứ admin đã sửa): `npx tsx prisma/seed-prompts.ts`. |
| `20261223000000_feed` | Trang Cộng đồng (`/community`, trước là `/feed`): bảng `FeedSpace` (kênh do admin tạo, nhóm do thành viên tạo), `FeedMember`, `FeedPost`, `FeedPostLike`, `FeedComment`. Thành viên, hoặc AI của họ qua MCP (`post_to_feed`), đăng bài vào kênh/nhóm. Tạo sẵn 3 kênh: Chung, AI & công cụ, BIM & Xây dựng. Chỉ thêm mới. |
| `20261224000000_feed_replies` | Trả lời bình luận trên Cộng đồng: cột `FeedComment.parentId` (bình luận được trả lời, lồng một cấp), kèm index và khoá ngoại xoá theo; thêm giá trị `MENTION` vào enum `NotificationType` (thông báo khi được @nhắc tên). Chỉ thêm mới. |
| `20261225000000_feed_space_cover` | Cột `FeedSpace.coverImage`: ảnh bìa của kênh/nhóm trên Cộng đồng (chủ nhóm hoặc admin đổi ngay trên trang). Chỉ thêm mới. |
| `20261226000000_feed_questions` | Hỏi đáp trên Cộng đồng: cột `FeedPost.question` (bài là câu hỏi) và `FeedPost.answerId` (bình luận được chọn làm lời giải, duy nhất, khoá ngoại về `FeedComment`, xoá bình luận thì bỏ chọn); thêm giá trị `ANSWER_ACCEPTED` vào enum `NotificationType`. Chỉ thêm mới. |
| `20261227000000_feed_workspace` | Không gian làm việc của mỗi kênh/nhóm trên Cộng đồng: bảng `FeedPlan` (kế hoạch), `FeedTask` (việc: trạng thái, người nhận, hạn), `FeedDoc` (ghi chú), cột `FeedSpace.systemPrompt` (prompt hệ thống do chủ kênh/nhóm hoặc admin viết; AI của thành viên đọc qua MCP), các enum `FeedPlanStatus`, `FeedTaskStatus`; thêm giá trị `TASK_ASSIGNED` vào enum `NotificationType`. Chỉ thêm mới. |
| `20261228000000_feed_events` | Cột `FeedPost.event` (TEXT, có thể rỗng): dòng "👋 X đã tham gia nhóm" trên bảng tin của nhóm khi có người vào bằng link mời; không tính vào số bài, xếp hạng, thống kê. Chỉ thêm mới. |
| `20261229000000_feed_search` | Bật extension `unaccent` (có sẵn trong PostgreSQL, là trusted extension: role được quyền CREATE trên database là thêm được) để AI tìm trong hỏi đáp và Ghi chú của Cộng đồng bằng tiếng Việt có dấu hoặc không dấu (MCP `search_feed_answers`). Không đổi bảng hay dữ liệu. Nếu role của app không được tạo extension, nhờ superuser chạy `CREATE EXTENSION IF NOT EXISTS unaccent;` trước. |
| `20261230000000_feed_files` | Tab **Tệp** của nhóm trên Cộng đồng: bảng `FeedFile` (tên, dung lượng, kiểu, khoá lưu trữ, người tải lên), xoá nhóm thì xoá theo. Tệp lưu ở container Azure **riêng tư** `private-files` (đổi bằng biến `AZURE_STORAGE_PRIVATE_CONTAINER`; app tự tạo container lần đầu, không bật public access), chỉ thành viên nhóm tải được qua `/api/feed/files/<id>`. Không có Azure thì lưu ở `.data/private-files` cạnh app (cần ghi được, nên backup). Tối đa 50 MB mỗi tệp, 2 GB mỗi nhóm. Tab Prompt hệ thống đã bỏ; cột `FeedSpace.systemPrompt` giữ nguyên, không dùng nữa. Chỉ thêm mới. |
| `20261231000000_feed_answered_at` | Cộng đồng: cột `FeedPost.answeredAt` (lúc người hỏi chọn lời giải), để sự kiện "lời giải được chọn" của AI không lặp lại khi bài bị ẩn rồi hiện lại. Câu hỏi đã có lời giải được điền sẵn bằng `updatedAt`. Chỉ thêm mới. |
| `20270101000000_feed_polls` | Bình chọn trên Cộng đồng: bảng `FeedPoll` (một bài một bình chọn: chọn một/nhiều, cho AI bình chọn hay không, hạn kết thúc), `FeedPollOption` (các phương án) và `FeedPollVote` (ai chọn gì, phiếu nào qua AI). Xoá bài thì xoá theo. Chỉ thêm mới. |

Xử lý **đúng một** trong các trường hợp:

| `migrate status` báo chưa áp dụng | Việc cần làm |
| --- | --- |
| Chỉ các migration trong bảng trên, **không có** glossary | Chạy `npx prisma migrate deploy`. |
| Có cả `20260429000000_add_glossary_term` | Kiểm tra DB trước (bên dưới). Migration glossary **không chạy lại được** (`CREATE TABLE` sẽ lỗi nếu bảng đã có). |
| Migration không có trong bảng trên, hoặc báo drift/failed | Dừng lại, không deploy. Không `migrate reset`/`db push` để chữa. |

Kiểm tra **chỉ đọc** trạng thái các bảng/cột. Script không in secret và không đổi DB:

```bash
npx tsx scripts/check-migration-state.ts
```

- Glossary đang pending và **`glossaryTables.state: "all"`** (cả 3 bảng đã có, thường do trước đây dùng `db push`): đánh dấu migration glossary là đã áp dụng (chỉ ghi vào bảng lịch sử `_prisma_migrations`, không đổi schema), rồi deploy phần còn lại:
  ```bash
  npx prisma migrate resolve --applied 20260429000000_add_glossary_term
  npx prisma migrate deploy
  ```
- **`glossaryTables.state: "none"`:** chạy `npx prisma migrate deploy` bình thường, lệnh sẽ tạo glossary cùng các migration còn lại.
- **`glossaryTables.state: "partial"`:** dừng lại, kiểm tra thủ công. Không tự tạo/xóa bảng.
- **`consultations.state` trước khi deploy** phải là `"none"` (lần đầu lên bản tư vấn) hoặc khớp với những migration tư vấn đã áp dụng. Nếu thấy bảng tư vấn đã có mà `migrate status` vẫn báo `20261001000000_add_consultations` pending: dừng lại, không `resolve` — schema đó không do migration tạo ra.

Sau khi deploy, `npx prisma migrate status` phải báo `Database schema is up to date!` và chạy lại script phải thấy `"userCoverImageColumn": true` và `"consultations": { …, "state": "all" }`. Chỉ khi đó mới restart app ở bước tiếp theo.

> Đã thử trên bản sao schema của `release-mvp`: `migrate deploy` áp dụng đủ 5 migration tư vấn đầu, sau đó `prisma migrate diff` giữa DB và `schema.prisma` trống (không lệch). Các migration `…20261009…` và `…20261019000000` thêm sau, chỉ thêm cột/bảng.

Ảnh bìa tải lên dùng cùng nơi lưu với avatar: Azure container ảnh hiện có (thư mục `covers/`), hoặc `public/uploads/covers` nếu không cấu hình Azure — thư mục này nằm trong `public/uploads` đã mount persistent ở mục 4, không cần thêm mount mới.

## 3b. Cấu hình sau deploy: đặt lịch tư vấn

Không có biến môi trường mới. Email thông báo đặt lịch dùng cấu hình Resend hiện có; giữ chỗ hết hạn được xử lý tự động khi có người mở trang (không cần cron).

1. Đăng nhập tài khoản **ADMIN** → **Admin → Thanh toán** (`/admin/payments`).
2. Mục **Tài khoản nhận tiền**: chọn ngân hàng, nhập số tài khoản và tên chủ tài khoản (tự viết hoa, bỏ dấu), bấm **Lưu tài khoản**. Ảnh QR xem trước phải hiện đúng ngân hàng/chủ tài khoản — quét thử bằng app ngân hàng để chắc tên hiển thị đúng. Tài khoản được lưu trong bảng `SiteConfig` (key `consultation_payment`), không phải trong `.env`.
3. Chưa nhập tài khoản thì mọi buổi tư vấn là **miễn phí**: tác giả không đặt giá được, quy trình đặt lịch chạy như bản miễn phí.

Vận hành hằng ngày (admin):

- Tab **Đơn hàng cửa hàng**: đối chiếu đơn theo mã `LSxxxxxx` (tiền tố LS = cửa hàng, LN = tư vấn). **Đã nhận tiền** mở khóa sản phẩm cho người mua; **×** hủy đơn. Đơn quá 24 giờ chưa báo chuyển tự hủy, nhưng nếu tiền đến muộn vẫn xác nhận được. **Hoàn tiền** (sau khi đã chuyển trả thủ công) thu hồi quyền tải và trừ thu nhập người bán.
- **Admin → Sản phẩm**: ẩn sản phẩm vi phạm khỏi cửa hàng (người đã mua vẫn tải được).
- Tab **Chờ đối chiếu**: đối chiếu sao kê theo **mã thanh toán** (`LNxxxxxx`, là nội dung chuyển khoản) và số tiền. Đúng → **Đã nhận tiền** (yêu cầu mới tới tác giả). Không thấy giao dịch → **×** kèm lý do (giải phóng chỗ, báo cho người đặt).
- Tab **Cần hoàn tiền**: các buổi đã trả tiền nhưng bị tác giả từ chối/bị hủy, tác giả không phản hồi trước giờ hẹn, hoặc người đặt chuyển tiền sau khi hết 30 phút giữ chỗ. Chuyển trả thủ công cho người đặt rồi bấm **Đã hoàn tiền**.
- Tab **Thu nhập & trả tác giả**: đặt **phí nền tảng** (%, mặc định 0; chỉ áp dụng cho lịch đặt sau khi đổi). Bảng tác giả hiện thu nhập (giá − phí, chỉ tính buổi đã diễn ra), đã trả và còn phải trả. Chuyển khoản cho tác giả ngoài hệ thống (hộp thoại có QR theo tài khoản tác giả khai trong **Lịch tư vấn → Thu nhập**), rồi bấm **Đã chuyển** để ghi nhận; tác giả nhận thông báo và email.

Ảnh QR lấy từ `img.vietqr.io`; CSP hiện tại (`img-src … https:`) đã cho phép, không cần sửa Nginx/CSP.

## 3c. Cấu hình sau deploy: bản 12/2026

1. **Ủng hộ tác giả.** Không cần cấu hình thêm: dùng tài khoản nhận tiền hệ thống (Admin → Thanh toán) và mức phí nền tảng hiện có. Nút **Donate** chỉ hiện với tác giả (có quyền viết, tư vấn hoặc bán) **đã nhập tài khoản nhận tiền** trong Cài đặt → Nhận tiền hoặc trang Thu nhập. Admin đối chiếu khoản ủng hộ ở Admin → Thanh toán → **Ủng hộ tác giả** (mã `LD…`), như đơn hàng (`LS…`) và tư vấn (`LN…`).
2. **Việc định kỳ (tuỳ chọn).** Đặt `CRON_SECRET` (chuỗi ngẫu nhiên dài) trong `.env` production rồi gọi mỗi giờ:
   ```bash
   curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://lenote.dev/api/cron
   ```
   Endpoint gửi bản tin email đến hạn và nhắc admin chi trả hằng tháng. Không đặt `CRON_SECRET` thì endpoint trả 404 và hai việc này không chạy; phần còn lại của app vẫn bình thường.
3. **MCP.** Có thêm công cụ tải ảnh: ảnh lưu cùng chỗ với ảnh bài viết (Azure container ảnh, hoặc `public/uploads/images`). `/api/upload` nhận ảnh tới 50 MB: kiểm tra `client_max_body_size` của Nginx (đang ≥ 100m cho tài liệu là đủ). Plugin Claude được đóng gói lại khi build (`prebuild`), phiên bản 1.5.0.
4. **Kiểm tra nhanh sau restart:** mở một bài viết khi đã đăng nhập bằng tài khoản không phải tác giả; mở `/admin/payments?queue=donations`; mở `/settings?tab=payout` bằng tài khoản người viết.

## 4. VPS/PM2/Nginx: chạy standalone đúng cách

Nếu deploy trên VPS, dùng một **release mới chưa chạy và không chứa dữ liệu upload duy nhất**. Không thay cấu hình PM2 bằng tên giả định: kiểm tra `pm2 list` và `pm2 describe TEN_APP` trước.

Standalone cần đủ `.next/static`, `public`, font OG đã được tracing và môi trường production. Chép static trong release mới:

```bash
mkdir -p .next/standalone/.next/static
cp -a .next/static/. .next/standalone/.next/static/
mkdir -p .next/standalone/public
cp -a public/. .next/standalone/public/
```

Không dùng bản sao uploads trong release làm nơi lưu lâu dài. Đặt các liên kết/mount sau tới **đúng thư mục hiện có đã xác nhận**, không trỏ tới thư mục rỗng:

| Đường dẫn trong standalone | Đích persistent |
| --- | --- |
| `.next/standalone/public/uploads` | Thư mục uploads đang dùng |
| `.next/standalone/storage/private` | Thư mục tài liệu private bền vững |

Nếu đích trong release đã tồn tại, kiểm tra và giữ lại bản sao trước khi thay bằng symlink; không dùng `rm -rf` hoặc `ln -sfn` để ép ghi đè. Với Azure, giữ nguyên connection string/container ảnh; container tài liệu private dùng tên khác, mặc định `private-documents`.

Ví dụ **chỉ dùng sau khi thay đường dẫn/tên ứng dụng cho đúng server**, khởi động thử release mới ở cổng 3001 bằng user dịch vụ hiện có:

```bash
NODE_ENV=production HOSTNAME=127.0.0.1 PORT=3001 \
node --env-file=/duong-dan/env-production-hien-co \
  /duong-dan/release-moi/.next/standalone/server.js
```

Kiểm tra ứng dụng ở cổng thử. Sau đó cập nhật PM2 trỏ tới `server.js` của release mới với env/cổng production hiện tại và restart đúng app. Không restart/recreate container database. Lưu cấu hình PM2 khi bản mới khỏe. Không chạy `next start` cho cấu hình standalone; dùng `server.js` đã build. File `.env` có thể được Next copy vào artifact: artifact phải là riêng tư, không phục vụ trực tiếp qua Nginx/CDN.

Nginx phải proxy qua app, chặn hai đường tài liệu legacy (kể cả khi có static alias):

```nginx
location ^~ /uploads/files/ { return 404; }
location ^~ /uploads/shared/ { return 404; }
```

Chỉ reload Nginx sau `nginx -t` thành công. Giữ các cấu hình TLS/domain đang hoạt động; không thay cả virtual host bằng mẫu.

## 5. Docker hoặc nền tảng khác

`docker-compose.yml` trong repo hiện **chỉ khai báo PostgreSQL**, không có service web. Không chạy lại compose như một cách deploy giao diện. Dùng pipeline/container ứng dụng hiện có, giữ nguyên DB connection và volumes; nếu muốn dựng service web mới, cần cấu hình riêng trước. Với Vercel, dùng environment production và external DB hiện có, không dùng local filesystem làm persistent storage.

## 6. Kiểm tra và rollback

- `/explore`, `/robots.txt`, `/sitemap.xml` trả 200; profile có `og:image` và ảnh PNG 1200×630.
- Ảnh bìa: mở `/@username` của một tài khoản có sẵn (hiện nền mặc định, không lỗi). Đăng nhập, vào **Cài đặt → Hồ sơ → Ảnh bìa**: chọn một nền có sẵn, tải thử một ảnh, rồi "Về nền mặc định"; mỗi lần đổi, trang `/me` và ảnh OG `/og/profile/<id>` cập nhật theo.
- Avatar: đổi avatar rồi mở một bài viết của chính tài khoản đó — avatar tác giả phải đổi ngay (không chờ cache 1 giờ). Với tài khoản Google: đăng xuất, đăng nhập lại bằng Google, avatar/tên đã đặt trên Lenote phải được giữ nguyên. Nếu avatar đã bị ảnh Google ghi đè từ bản cũ, tải lại avatar một lần.
- Đặt lịch tư vấn (dùng tài khoản thử, xóa sau khi kiểm tra):
  - Admin: **Admin → Người dùng → Chỉnh sửa** tài khoản thử, bật **Quyền nhận tư vấn**. Tài khoản chưa được bật không thấy tab thiết lập.
  - Tài khoản đó: **menu tài khoản → Lịch tư vấn → Thiết lập nhận tư vấn**, **Gói tư vấn → Tạo gói** (ví dụ 30 phút · 10.000đ), kéo chọn một khung giờ trên lịch, lưu; mở **Cài đặt**, bật nhận đặt lịch.
  - Tài khoản khác: mở trang cá nhân tác giả → **Đặt lịch tư vấn** → chọn giờ → nhập câu hỏi → **Tiếp tục thanh toán**: phải hiện QR, số tiền và mã `LN…`. Bấm **Tôi đã chuyển khoản**.
  - Admin: `/admin/payments` thấy mã đó ở **Chờ đối chiếu** → **Đã nhận tiền**; tác giả nhận thông báo và email, thấy yêu cầu ở tab **Lịch hẹn**.
  - Tác giả từ chối → admin thấy ở **Cần hoàn tiền** → **Đã hoàn tiền**. Sau đó xóa hoặc sửa gói thử. Tab **Thu nhập & trả tác giả** hiện đúng phí nền tảng và số còn phải trả khi có buổi có phí đã diễn ra.
- Đăng nhập bằng tài khoản đang có, kiểm tra số lượng bài/người dùng và tải một file có sẵn. Bản vá yêu cầu phiên cũ đăng nhập lại; link reset mật khẩu phát hành trước bản vá phải yêu cầu lại.
- Chạy `npx tsx scripts/audit-document-storage.ts` bằng environment production để kiểm kê **chỉ đọc**, không in URL/secret và không đổi DB. Nếu còn tài liệu Azure public cũ, xem [security-rollout.md](security-rollout.md) trước khi kết luận đã khóa hoàn toàn quyền tải.
- Nếu bản mới lỗi: trỏ process/reverse proxy về release cũ và restart **ứng dụng**. Giữ nguyên DB, env và persistent storage; không restore DB cũ đè lên dữ liệu mới chỉ để rollback code. Code cũ bỏ qua cột `coverImage` và các bảng/cột tư vấn, nên **không cần và không được** xóa cột, bảng hay migration khi rollback.
- Rollback từ bản tư vấn về bản cũ: Prisma Client cũ **không đọc được** thông báo mang loại mới (`CONSULTATION_*`), nên chuông/trang thông báo của người đã nhận các thông báo này sẽ lỗi. Chỉ khi thực sự rollback, chuyển các thông báo đó sang loại `SYSTEM` (giữ nguyên nội dung, không xóa):
  ```sql
  UPDATE "Notification" SET type = 'SYSTEM' WHERE type::text LIKE 'CONSULTATION\_%';
  ```
  Nếu còn khoản đang chờ đối chiếu hoặc cần hoàn tiền (`/admin/payments`), ghi lại danh sách trước khi rollback để xử lý thủ công — code cũ không có màn hình này.

## Tham khảo chính thức

- [Next.js standalone output](https://nextjs.org/docs/app/api-reference/config/next-config-js/output)
- [PM2 application configuration](https://pm2.keymetrics.io/docs/usage/application-declaration/)
