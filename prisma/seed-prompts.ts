import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { slugify } from '../src/lib/slugify';

/*
 * Starter prompts for the prompt library (/tools/prompts), so it opens with something in it.
 * Safe to run again: prompts are keyed by slug and only created when missing.
 *   npx tsx prisma/seed-prompts.ts
 */

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

/** The starting kinds of work; admins add and rename them in /admin/prompts/tasks. */
const TASKS = [
  { slug: 'viet', label: 'Viết & biên tập' },
  { slug: 'phan-tich', label: 'Phân tích & tóm tắt' },
  { slug: 'ke-hoach', label: 'Lên kế hoạch' },
  { slug: 'hoc', label: 'Học & giải thích' },
  { slug: 'code', label: 'Lập trình' },
  { slug: 'y-tuong', label: 'Ý tưởng & sáng tạo' },
];

/** Tags for the starter prompts. */
const TAGS: Record<string, string[]> = {
  'review-code': ['code review', 'bảo mật', 'hiệu năng'],
  'giai-thich-loi': ['debug', 'lỗi'],
  'viet-commit-message': ['git', 'commit'],
  'thuyet-minh-bim': ['BIM', 'BEP', 'Revit'],
  'kiem-tra-xung-dot': ['BIM', 'clash detection', 'Navisworks'],
  'phan-tich-bao-cao-tai-chinh': ['báo cáo tài chính', 'chỉ số'],
  'ke-hoach-chi-tieu': ['tài chính cá nhân', 'tiết kiệm'],
  'soan-giao-an': ['giáo án', 'giảng dạy'],
  'giai-thich-don-gian': ['tự học', 'giải thích'],
  'viet-bai-chuan-seo': ['SEO', 'content'],
  'email-chuyen-nghiep': ['email', 'giao tiếp'],
  'tom-tat-hop-dong': ['hợp đồng', 'pháp lý'],
  'tom-tat-tai-lieu': ['tóm tắt', 'báo cáo'],
  'bien-ban-hop': ['cuộc họp', 'biên bản'],
  'phong-van-thu': ['phỏng vấn', 'xin việc'],
  'y-tuong-noi-dung': ['mạng xã hội', 'content'],
  'viet-cau-truy-van-sql': ['SQL', 'database'],
  'viet-test': ['unit test', 'testing'],
  'du-toan-khoi-luong': ['khối lượng', 'dự toán'],
  'ke-hoach-hoc-tap': ['tự học', 'lộ trình'],
  'phan-hoi-khach-hang': ['chăm sóc khách hàng', 'giao tiếp'],
  'phan-bien-y-tuong': ['khởi nghiệp', 'phản biện'],
  'dich-tai-lieu-ky-thuat': ['dịch thuật', 'tài liệu'],
  'kich-ban-video-ngan': ['video ngắn', 'TikTok', 'content'],
};

type Seed = { slug: string; task: string; why: string; title: string; description: string; topic: string; body: string };

const PROMPTS: Seed[] = [
  {
    slug: 'review-code', task: 'code',
    why: 'Giao **vai trò** (senior), nêu **mục đích** của code để AI biết thế nào là đúng, và yêu cầu **sắp theo mức quan trọng** kèm code đã sửa. Câu "không cần khen" giúp câu trả lời gọn, chỉ còn việc cần làm.',
    topic: 'cong-nghe-thong-tin',
    title: 'Review code như một senior',
    description: 'Nhờ AI review một đoạn code: lỗi, bảo mật, hiệu năng, và đề xuất sửa cụ thể.',
    body: `Bạn là một kỹ sư phần mềm senior. Hãy review đoạn code {{Ngôn ngữ}} dưới đây.

Mục đích của đoạn code: {{Đoạn code làm gì}}

Hãy chỉ ra, theo thứ tự quan trọng:
1. Lỗi có thể xảy ra (kèm tình huống cụ thể gây lỗi)
2. Vấn đề bảo mật
3. Vấn đề hiệu năng
4. Chỗ có thể viết gọn, dễ đọc hơn

Với mỗi vấn đề, đưa ra đoạn code đã sửa. Không cần khen những chỗ đã ổn.

\`\`\`
{{Dán code vào đây}}
\`\`\``,
  },
  {
    slug: 'giai-thich-loi', task: 'code',
    why: 'Đưa **nguyên văn thông báo lỗi** và **bối cảnh** (đang làm gì, dùng công nghệ gì): AI không phải đoán. Yêu cầu xếp nguyên nhân theo khả năng và các bước theo thứ tự nên thử, nên bạn sửa được ngay.',
    topic: 'cong-nghe-thong-tin',
    title: 'Giải thích và sửa thông báo lỗi',
    description: 'Dán thông báo lỗi, nhận lời giải thích dễ hiểu và các bước sửa.',
    body: `Tôi gặp lỗi sau khi {{Đang làm gì}} với {{Công nghệ / framework}}:

\`\`\`
{{Dán thông báo lỗi}}
\`\`\`

Hãy giải thích:
1. Lỗi này nghĩa là gì, bằng ngôn ngữ dễ hiểu
2. Các nguyên nhân thường gặp, nguyên nhân nào khả năng cao nhất
3. Các bước kiểm tra và sửa, theo thứ tự nên thử`,
  },
  {
    slug: 'viet-commit-message', task: 'viet',
    why: 'Chỉ ra **chuẩn cần theo** (Conventional Commits) và **giới hạn đo được** (72 ký tự). Yêu cầu giải thích *vì sao* thay vì liệt kê, đó là thứ người đọc lịch sử commit cần.',
    topic: 'cong-nghe-thong-tin',
    title: 'Viết commit message chuẩn',
    description: 'Từ mô tả thay đổi, viết commit message theo Conventional Commits.',
    body: `Viết một commit message theo chuẩn Conventional Commits cho thay đổi sau:

{{Mô tả thay đổi hoặc dán git diff}}

Yêu cầu: dòng tiêu đề dưới 72 ký tự, viết bằng {{Ngôn ngữ (tiếng Anh / tiếng Việt)}}; phần thân giải thích vì sao thay đổi, không chỉ liệt kê đã làm gì.`,
  },
  {
    slug: 'thuyet-minh-bim', task: 'ke-hoach',
    why: 'Cung cấp đủ **thông số dự án** và liệt kê **các phần bắt buộc** của BEP, nên kết quả đầy đủ, không bỏ sót mục. Yêu cầu trình bày dạng bảng giúp dễ đưa vào hồ sơ.',
    topic: 'xay-dung-bim',
    title: 'Lập kế hoạch thực hiện BIM (BEP) sơ bộ',
    description: 'Khung BIM Execution Plan cho một dự án, theo quy mô và yêu cầu của bạn.',
    body: `Bạn là chuyên gia BIM. Hãy soạn khung BIM Execution Plan (BEP) sơ bộ cho dự án:

- Loại công trình: {{Loại công trình}}
- Quy mô: {{Quy mô (diện tích, số tầng)}}
- Phần mềm sử dụng: {{Phần mềm (Revit, Tekla...)}}
- Mức độ chi tiết yêu cầu: {{LOD yêu cầu}}

BEP gồm: mục tiêu BIM, vai trò và trách nhiệm, quy trình trao đổi dữ liệu, quy ước đặt tên, cấu trúc thư mục CDE, lịch phối hợp mô hình. Trình bày dạng bảng khi phù hợp.`,
  },
  {
    slug: 'kiem-tra-xung-dot', task: 'phan-tich',
    why: 'Đưa **dữ liệu thật** (danh sách xung đột) và yêu cầu ba bước rõ ràng: nhóm, xếp ưu tiên, đề xuất. AI làm việc phân tích chứ không trả lời chung chung.',
    topic: 'xay-dung-bim',
    title: 'Phân tích báo cáo va chạm (clash)',
    description: 'Phân loại các xung đột từ báo cáo clash detection và đề xuất hướng xử lý.',
    body: `Dưới đây là danh sách xung đột từ báo cáo clash detection giữa bộ môn {{Bộ môn 1}} và {{Bộ môn 2}}:

{{Dán danh sách xung đột}}

Hãy:
1. Nhóm các xung đột theo nguyên nhân
2. Đánh giá mức độ ưu tiên xử lý (cao / trung bình / thấp)
3. Đề xuất bộ môn nào nên điều chỉnh và cách điều chỉnh cho từng nhóm`,
  },
  {
    slug: 'phan-tich-bao-cao-tai-chinh', task: 'phan-tich',
    why: 'Nêu **các chỉ số cụ thể** cần tính và **định dạng kết luận** (3 điểm mạnh, 3 rủi ro). Câu lưu ý cuối giữ cho câu trả lời đúng mực.',
    topic: 'tai-chinh-ngan-hang',
    title: 'Đọc nhanh báo cáo tài chính',
    description: 'Tóm tắt sức khoẻ tài chính doanh nghiệp từ các chỉ số chính.',
    body: `Bạn là chuyên viên phân tích tài chính. Dựa trên số liệu của {{Tên doanh nghiệp}} năm {{Năm}}:

{{Dán số liệu: doanh thu, lợi nhuận, tài sản, nợ, dòng tiền...}}

Hãy tính và nhận xét: biên lợi nhuận, ROE, ROA, hệ số nợ/vốn chủ, khả năng thanh toán hiện hành, dòng tiền từ hoạt động kinh doanh. Kết thúc bằng 3 điểm mạnh, 3 rủi ro cần lưu ý. Lưu ý đây không phải lời khuyên đầu tư.`,
  },
  {
    slug: 'ke-hoach-chi-tieu', task: 'ke-hoach',
    why: 'Cho AI **số liệu và mục tiêu của chính bạn**, nên lời khuyên sát tình huống thay vì công thức chung. Yêu cầu giải thích lý do giúp bạn tự điều chỉnh về sau.',
    topic: 'tai-chinh-ngan-hang',
    title: 'Lập kế hoạch chi tiêu cá nhân',
    description: 'Chia thu nhập hằng tháng theo mục tiêu tiết kiệm của bạn.',
    body: `Thu nhập hằng tháng của tôi là {{Thu nhập}}. Các khoản cố định: {{Các khoản chi cố định}}.
Mục tiêu: {{Mục tiêu tiết kiệm (số tiền, thời hạn)}}.

Hãy đề xuất cách chia thu nhập theo từng nhóm (thiết yếu, tiết kiệm, đầu tư, cá nhân), giải thích lý do, và 5 mẹo cắt giảm chi tiêu phù hợp với tình huống của tôi.`,
  },
  {
    slug: 'soan-giao-an', task: 'ke-hoach',
    why: 'Xác định **đối tượng và thời lượng**, rồi liệt kê đủ **các phần của giáo án**. Yêu cầu mục tiêu theo thang Bloom và câu hỏi kèm đáp án giúp dùng được ngay trên lớp.',
    topic: 'giao-duc',
    title: 'Soạn giáo án một buổi học',
    description: 'Giáo án có mục tiêu, hoạt động, thời lượng và câu hỏi kiểm tra.',
    body: `Soạn giáo án cho buổi học:
- Môn / chủ đề: {{Chủ đề bài học}}
- Đối tượng: {{Đối tượng học (lớp, trình độ)}}
- Thời lượng: {{Thời lượng}}

Giáo án gồm: mục tiêu học tập (theo Bloom), chuẩn bị, các hoạt động kèm thời gian, câu hỏi gợi mở, bài tập củng cố và 5 câu hỏi kiểm tra cuối buổi kèm đáp án.`,
  },
  {
    slug: 'giai-thich-don-gian', task: 'hoc',
    why: 'Chỉ rõ **người nghe là ai**, nên mức độ giải thích vừa vặn. Câu hỏi tự kiểm tra ở cuối biến lời giải thích thành một bài học nhỏ.',
    topic: 'giao-duc',
    title: 'Giải thích một khái niệm thật đơn giản',
    description: 'Hiểu một khái niệm khó qua ví dụ đời thường, theo trình độ bạn chọn.',
    body: `Giải thích khái niệm "{{Khái niệm}}" cho {{Đối tượng (ví dụ: học sinh lớp 8, người mới đi làm)}}.

Dùng một ví dụ đời thường, tránh thuật ngữ chuyên môn; nếu buộc phải dùng thì giải thích ngay. Kết thúc bằng một câu tóm tắt và một câu hỏi để tôi tự kiểm tra đã hiểu chưa.`,
  },
  {
    slug: 'viet-bai-chuan-seo', task: 'viet',
    why: 'Đưa **từ khoá, người đọc và mục đích**, kèm **giới hạn ký tự** cho tiêu đề và mô tả meta, những con số mà công cụ tìm kiếm thực sự dùng.',
    topic: 'marketing-truyen-thong',
    title: 'Dàn ý bài viết chuẩn SEO',
    description: 'Dàn ý chi tiết theo từ khoá chính, kèm tiêu đề và mô tả meta.',
    body: `Lập dàn ý bài viết chuẩn SEO:
- Từ khoá chính: {{Từ khoá chính}}
- Người đọc: {{Người đọc mục tiêu}}
- Mục đích bài: {{Mục đích (thông tin, so sánh, hướng dẫn...)}}

Gồm: 3 tiêu đề gợi ý (dưới 60 ký tự), mô tả meta (dưới 155 ký tự), dàn ý H2/H3 kèm ý chính từng phần, câu hỏi thường gặp (FAQ) và gợi ý liên kết nội bộ.`,
  },
  {
    slug: 'email-chuyen-nghiep', task: 'viet',
    why: 'Nói rõ **người nhận, giọng điệu và hành động mong muốn**: một email tốt được viết ngược từ việc bạn muốn người đọc làm. Yêu cầu thêm bản ngắn cho bạn lựa chọn.',
    topic: 'kinh-doanh-quan-tri',
    title: 'Viết email công việc chuyên nghiệp',
    description: 'Email rõ ràng, đúng giọng điệu cho mọi tình huống công việc.',
    body: `Viết email gửi {{Người nhận (vai trò)}} về việc: {{Nội dung chính}}.

Giọng điệu: {{Giọng điệu (trang trọng, thân thiện, cứng rắn...)}}.
Điều tôi muốn người nhận làm sau khi đọc: {{Hành động mong muốn}}

Email ngắn gọn, có tiêu đề, đi thẳng vào vấn đề ở câu đầu. Đưa thêm một phiên bản ngắn hơn.`,
  },
  {
    slug: 'tom-tat-hop-dong', task: 'phan-tich',
    why: 'Cho AI biết **bạn đứng ở phía nào** của hợp đồng, nên nó tìm điều khoản bất lợi *cho bạn*. Danh sách câu hỏi nên hỏi lại giúp biến phân tích thành hành động.',
    topic: 'phap-ly-luat',
    title: 'Tóm tắt và rà soát hợp đồng',
    description: 'Tóm tắt điều khoản chính và chỉ ra điểm bất lợi cần lưu ý.',
    body: `Tôi là {{Vai trò của bạn trong hợp đồng (bên mua, bên thuê...)}}. Hãy đọc hợp đồng dưới đây:

{{Dán nội dung hợp đồng}}

1. Tóm tắt các điều khoản chính: nghĩa vụ hai bên, thanh toán, thời hạn, chấm dứt, phạt vi phạm
2. Chỉ ra điều khoản bất lợi hoặc mơ hồ với tôi
3. Gợi ý câu hỏi nên hỏi lại bên kia trước khi ký

Lưu ý: đây là tham khảo, không thay thế tư vấn của luật sư.`,
  },
  {
    slug: 'tom-tat-tai-lieu', task: 'phan-tich', topic: 'kinh-doanh-quan-tri',
    why: 'Nêu **mục đích đọc** và **người sẽ đọc bản tóm tắt**: cùng một tài liệu, tóm tắt cho sếp khác tóm tắt cho đội kỹ thuật. Định dạng cố định (ý chính, số liệu, việc cần làm) giúp đọc lướt được.',
    title: 'Tóm tắt tài liệu dài',
    description: 'Rút tài liệu dài thành ý chính, số liệu quan trọng và việc cần làm.',
    body: `Tóm tắt tài liệu dưới đây cho {{Người đọc bản tóm tắt}}. Tôi cần nó để {{Mục đích (ra quyết định, báo cáo, học...)}}.

Trình bày:
1. Năm ý chính, mỗi ý một câu
2. Các con số, mốc thời gian quan trọng
3. Việc cần làm hoặc quyết định cần đưa ra (nếu có)
4. Điều tài liệu chưa nói rõ, nên hỏi thêm

{{Dán tài liệu}}`,
  },
  {
    slug: 'bien-ban-hop', task: 'viet', topic: 'kinh-doanh-quan-tri',
    why: 'Biến **ghi chép rời rạc** thành biên bản có cấu trúc. Yêu cầu tách rõ *quyết định* và *việc cần làm kèm người phụ trách, hạn chót* là phần người dự họp cần nhất.',
    title: 'Viết biên bản cuộc họp',
    description: 'Từ ghi chép nhanh, ra biên bản có quyết định và việc cần làm rõ ràng.',
    body: `Từ ghi chép cuộc họp {{Tên cuộc họp}} ngày {{Ngày họp}} dưới đây, viết biên bản gồm:
- Thành phần tham dự
- Nội dung đã thảo luận (ngắn gọn)
- Các quyết định đã chốt
- Việc cần làm: bảng gồm việc, người phụ trách, hạn chót

Ghi chép:
{{Dán ghi chép}}`,
  },
  {
    slug: 'phong-van-thu', task: 'hoc', topic: 'kinh-doanh-quan-tri',
    why: 'Biến AI thành **người phỏng vấn tương tác**: hỏi từng câu một và chờ bạn trả lời, rồi mới nhận xét. Bạn luyện thật thay vì chỉ đọc danh sách câu hỏi.',
    title: 'Luyện phỏng vấn xin việc',
    description: 'AI đóng vai nhà tuyển dụng, hỏi từng câu và nhận xét câu trả lời của bạn.',
    body: `Bạn là nhà tuyển dụng cho vị trí {{Vị trí ứng tuyển}} tại {{Loại công ty}}. Kinh nghiệm của tôi: {{Tóm tắt kinh nghiệm}}.

Hãy phỏng vấn tôi: mỗi lần chỉ hỏi MỘT câu rồi chờ tôi trả lời. Sau mỗi câu trả lời, nhận xét ngắn (điểm tốt, điểm cần sửa, gợi ý câu trả lời hay hơn), rồi hỏi câu tiếp theo. Tổng cộng 8 câu, kết thúc bằng đánh giá chung.`,
  },
  {
    slug: 'y-tuong-noi-dung', task: 'y-tuong', topic: 'marketing-truyen-thong',
    why: 'Yêu cầu **số lượng lớn** và **đa dạng định dạng** để có nhiều lựa chọn, rồi bắt AI **tự chọn và giải thích** ba ý tốt nhất, bạn được cả độ rộng lẫn sự chọn lọc.',
    title: 'Lên ý tưởng nội dung mạng xã hội',
    description: '20 ý tưởng bài đăng theo sản phẩm và khách hàng của bạn, kèm ba ý nên làm trước.',
    body: `Tôi làm nội dung cho {{Sản phẩm / thương hiệu}}, khách hàng là {{Khách hàng mục tiêu}}, đăng trên {{Nền tảng (Facebook, TikTok...)}}.

Hãy đưa 20 ý tưởng bài đăng, đa dạng định dạng (video ngắn, carousel, câu hỏi, hậu trường, mẹo...). Mỗi ý: tiêu đề và một câu mô tả. Sau đó chọn 3 ý nên làm trước và giải thích vì sao.`,
  },
  {
    slug: 'viet-cau-truy-van-sql', task: 'code', topic: 'cong-nghe-thong-tin',
    why: 'Đưa **cấu trúc bảng thật** để AI không đoán tên cột, và yêu cầu **giải thích từng phần** của câu truy vấn để bạn kiểm tra được trước khi chạy trên dữ liệu thật.',
    title: 'Viết câu truy vấn SQL',
    description: 'Mô tả dữ liệu bạn cần bằng lời, nhận câu SQL kèm giải thích.',
    body: `Cơ sở dữ liệu {{Hệ quản trị (PostgreSQL, MySQL...)}} có các bảng:

{{Dán cấu trúc bảng (CREATE TABLE hoặc danh sách cột)}}

Viết câu truy vấn để: {{Dữ liệu cần lấy}}

Giải thích từng phần của câu truy vấn, và lưu ý nếu có chỗ có thể chậm khi bảng lớn.`,
  },
  {
    slug: 'viet-test', task: 'code', topic: 'cong-nghe-thong-tin',
    why: 'Yêu cầu liệt kê **các trường hợp cần kiểm tra trước** khi viết code test: bạn thấy được AI định kiểm tra những gì, kể cả trường hợp biên dễ bị quên.',
    title: 'Viết unit test cho một hàm',
    description: 'Liệt kê các trường hợp cần kiểm tra rồi viết test, kể cả trường hợp biên.',
    body: `Viết unit test bằng {{Thư viện test (Jest, Vitest, pytest...)}} cho hàm sau:

\`\`\`
{{Dán code của hàm}}
\`\`\`

Trước tiên liệt kê các trường hợp cần kiểm tra (bình thường, biên, lỗi), rồi viết test cho từng trường hợp. Không mock những gì không cần thiết.`,
  },
  {
    slug: 'du-toan-khoi-luong', task: 'phan-tich', topic: 'xay-dung-bim',
    why: 'Yêu cầu AI **nêu rõ giả định** và **trình bày cách tính** từng hạng mục, nên bạn kiểm tra và chỉnh được, thay vì nhận một con số không biết từ đâu ra.',
    title: 'Ước tính khối lượng sơ bộ',
    description: 'Ước tính khối lượng các hạng mục chính từ thông số công trình, kèm cách tính.',
    body: `Ước tính sơ bộ khối lượng các hạng mục chính cho công trình:
- Loại kết cấu: {{Loại kết cấu}}
- Kích thước: {{Kích thước (dài x rộng, số tầng, chiều cao tầng)}}
- Thông tin khác: {{Thông tin khác (móng, vật liệu...)}}

Với mỗi hạng mục (bê tông, cốt thép, ván khuôn, xây, trát...): nêu giả định, cách tính và kết quả. Trình bày dạng bảng. Lưu ý đây là ước tính sơ bộ, cần kiểm tra lại với bản vẽ.`,
  },
  {
    slug: 'ke-hoach-hoc-tap', task: 'ke-hoach', topic: 'giao-duc',
    why: 'Đưa **trình độ hiện tại, mục tiêu và thời gian có được mỗi tuần**: ba thông tin quyết định một lộ trình khả thi. Yêu cầu cách tự kiểm tra cuối mỗi tuần giúp bạn biết mình có đi đúng hướng.',
    title: 'Lập lộ trình tự học',
    description: 'Lộ trình theo tuần cho một kỹ năng mới, vừa với thời gian bạn có.',
    body: `Tôi muốn học {{Kỹ năng muốn học}}. Trình độ hiện tại: {{Trình độ hiện tại}}. Mục tiêu: {{Mục tiêu cụ thể}}. Tôi có {{Số giờ mỗi tuần}} giờ mỗi tuần trong {{Số tuần}} tuần.

Lập lộ trình theo tuần: nội dung cần học, tài liệu gợi ý (ưu tiên miễn phí), bài tập thực hành, và cách tự kiểm tra cuối mỗi tuần.`,
  },
  {
    slug: 'phan-hoi-khach-hang', task: 'viet', topic: 'kinh-doanh-quan-tri',
    why: 'Nêu **cảm xúc của khách** và **điều bạn có thể làm được**: câu trả lời vừa đồng cảm vừa không hứa quá khả năng. Hai phiên bản giúp chọn giọng phù hợp.',
    title: 'Trả lời khách hàng phàn nàn',
    description: 'Câu trả lời lịch sự, đồng cảm và đưa ra hướng giải quyết cụ thể.',
    body: `Khách hàng gửi phàn nàn sau:

"{{Dán lời phàn nàn}}"

Điều chúng tôi có thể làm: {{Hướng giải quyết có thể đưa ra}}.

Viết câu trả lời: thừa nhận vấn đề, xin lỗi đúng mức, nêu hướng giải quyết cụ thể và bước tiếp theo. Đưa hai phiên bản: một trang trọng, một thân thiện.`,
  },
  {
    slug: 'phan-bien-y-tuong', task: 'y-tuong', topic: 'kinh-doanh-quan-tri',
    why: 'AI thường có xu hướng đồng ý. Yêu cầu nó **đóng vai người phản biện** và tìm điểm yếu trước, bạn có góc nhìn khách quan hơn trước khi đầu tư thời gian và tiền.',
    title: 'Phản biện một ý tưởng',
    description: 'Nhờ AI đóng vai người phản biện, tìm điểm yếu trước khi bạn bắt tay làm.',
    body: `Đây là ý tưởng của tôi: {{Mô tả ý tưởng}}

Hãy đóng vai một nhà đầu tư khó tính. Đừng khen. Chỉ ra:
1. Năm rủi ro hoặc giả định yếu nhất
2. Câu hỏi tôi cần trả lời được trước khi bắt đầu
3. Cách kiểm chứng ý tưởng nhanh và rẻ nhất trong {{Thời gian}}`,
  },
  {
    slug: 'dich-tai-lieu-ky-thuat', task: 'viet', topic: 'cong-nghe-thong-tin',
    why: 'Yêu cầu **giữ nguyên thuật ngữ** và lập **bảng thuật ngữ** riêng: bản dịch kỹ thuật thường hỏng vì dịch cả những từ ngành vẫn dùng tiếng Anh.',
    title: 'Dịch tài liệu kỹ thuật sang tiếng Việt',
    description: 'Dịch tự nhiên, giữ đúng thuật ngữ chuyên ngành, kèm bảng thuật ngữ.',
    body: `Dịch đoạn tài liệu {{Lĩnh vực}} sau sang tiếng Việt cho {{Người đọc}}.

Yêu cầu: câu văn tự nhiên như người Việt viết; giữ nguyên các thuật ngữ mà người trong ngành vẫn dùng tiếng Anh, lần đầu xuất hiện thì ghi nghĩa trong ngoặc. Cuối bản dịch, lập bảng các thuật ngữ đã giữ nguyên.

{{Dán đoạn cần dịch}}`,
  },
  {
    slug: 'kich-ban-video-ngan', task: 'y-tuong', topic: 'marketing-truyen-thong',
    why: 'Chỉ định **độ dài và cấu trúc** của video ngắn (câu mở đầu giữ chân, nội dung, kêu gọi hành động), những thứ quyết định người xem có xem hết hay không.',
    title: 'Viết kịch bản video ngắn',
    description: 'Kịch bản 30 đến 60 giây có câu mở đầu giữ chân người xem và lời kêu gọi.',
    body: `Viết kịch bản video {{Độ dài (30s, 60s)}} về {{Chủ đề video}} cho {{Người xem}}.

Cấu trúc: 3 giây đầu là câu mở gây tò mò; phần chính chia theo cảnh (lời thoại + hình ảnh gợi ý); kết thúc bằng lời kêu gọi {{Hành động mong muốn}}. Đưa 3 phương án câu mở đầu để chọn.`,
  },
];

async function main() {
  const topics = await db.topic.findMany({ select: { id: true, slug: true } });
  const topicId = (slug: string) => topics.find(t => t.slug === slug)?.id ?? null;
  const admin = await db.user.findFirst({ where: { role: 'ADMIN' }, orderBy: { createdAt: 'asc' }, select: { id: true } });

  // Kinds of work: created when missing; an admin's renames and order are kept.
  const taskIds = new Map<string, string>();
  for (const [order, t] of TASKS.entries()) {
    const row = await db.promptTask.upsert({ where: { slug: t.slug }, update: {}, create: { ...t, order }, select: { id: true } });
    taskIds.set(t.slug, row.id);
  }

  const tagIds = async (names: string[]) => {
    const ids: string[] = [];
    for (const name of names) {
      const slug = slugify(name);
      const row = await db.tag.findUnique({ where: { slug }, select: { id: true } })
        ?? await db.tag.findUnique({ where: { name }, select: { id: true } })
        ?? await db.tag.create({ data: { name, slug }, select: { id: true } });
      ids.push(row.id);
    }
    return ids;
  };

  let created = 0;
  let updated = 0;
  for (const p of PROMPTS) {
    const exists = await db.prompt.findUnique({ where: { slug: p.slug }, select: { id: true, taskId: true, whyItWorks: true, _count: { select: { tags: true } } } });
    if (exists) {
      // Fill in what older seeds didn't have, without touching anything an admin changed.
      const missingTags = exists._count.tags === 0 && !!TAGS[p.slug]?.length;
      if (!exists.taskId || !exists.whyItWorks || missingTags) {
        await db.prompt.update({ where: { id: exists.id }, data: { taskId: exists.taskId ?? taskIds.get(p.task) ?? null, whyItWorks: exists.whyItWorks ?? p.why } });
        if (missingTags) await db.promptTag.createMany({ data: (await tagIds(TAGS[p.slug])).map(tagId => ({ promptId: exists.id, tagId })), skipDuplicates: true });
        updated++;
      }
      continue;
    }
    const row = await db.prompt.create({
      data: {
        slug: p.slug, title: p.title, description: p.description, body: p.body, whyItWorks: p.why,
        taskId: taskIds.get(p.task) ?? null, topicId: topicId(p.topic), authorId: admin?.id ?? null,
      },
      select: { id: true },
    });
    if (TAGS[p.slug]?.length) await db.promptTag.createMany({ data: (await tagIds(TAGS[p.slug])).map(tagId => ({ promptId: row.id, tagId })), skipDuplicates: true });
    created++;
  }
  console.log(`Prompts: ${created} created, ${updated} filled in, ${PROMPTS.length - created - updated} unchanged.`);
}

main().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => db.$disconnect());
