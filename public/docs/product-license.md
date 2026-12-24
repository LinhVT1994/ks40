# Kiểm tra bản quyền và dùng thử cho sản phẩm bán trên Lenote

Tài liệu này để giao cho người/AI viết code phía **client**: MCP server, add-in AutoCAD/Revit, công cụ desktop, CLI
bán trên cửa hàng Lenote và chạy trên máy người dùng. Server Lenote đã có sẵn mọi thứ, không phải sửa server.

- Sản phẩm hỏi Lenote "người này có quyền dùng không" qua **một endpoint**: `GET /api/shop/license`.
- Có quyền thì nhận một **license ký số Ed25519**. Sản phẩm tự kiểm chữ ký bằng khoá công khai của Lenote,
  nên **chạy được offline tối đa 7 ngày** (hoặc đến lúc hết dùng thử).
- Có quyền khi: đã mua (đơn đã thanh toán, chưa hoàn tiền), là người bán sản phẩm, hoặc **đang dùng thử**.
- Người dùng đăng nhập bằng OAuth như [oauth-desktop.md](https://lenote.dev/docs/oauth-desktop.md), hoặc dán API key.

---

## 1. Trải nghiệm người dùng

1. Người dùng cài sản phẩm, bấm **"Đăng nhập bằng Lenote"** (luồng OAuth trong oauth-desktop.md).
2. Chưa mua, sản phẩm có dùng thử: thời gian thử **bắt đầu ngay lần chạy đầu**. Sản phẩm hiện "Đang dùng thử, còn N ngày" kèm link mua.
3. Đã mua: mọi tính năng mở. Không cần mạng trong tối đa 7 ngày.
4. Hết thử hoặc chưa mua: chỉ mở tính năng miễn phí (nếu có), hiện thông báo và link mua.
5. Mua xong: lần kiểm tra kế tiếp tự mở khoá, không phải nhập key.

---

## 2. Endpoint

| Mục | Giá trị |
|---|---|
| Origin production | `https://lenote.dev` |
| Kiểm tra bản quyền | `GET /api/shop/license?product=<slug>&device=<id máy>` |
| Khoá công khai (PEM) | `GET /api/shop/license/public-key` |
| Xác thực | `Authorization: Bearer <access token OAuth hoặc API key>` |
| Giới hạn | 120 request / 15 phút mỗi tài khoản |

- `product` (bắt buộc): slug sản phẩm, phần cuối link `https://lenote.dev/shop/<slug>`.
- `device` (nên có): id máy, tối đa 128 ký tự gồm chữ, số và `. _ : -`. Có `device` thì license chỉ hợp lệ trên máy đó
  và **mỗi máy chỉ dùng thử một lần** (tạo tài khoản mới trên cùng máy không thử lại được). Nên gửi hash của một id ổn định,
  không gửi id thô (xem mục 6).
- **Khoá công khai phải gắn cứng vào sản phẩm** lúc build. Không tải về lúc chạy: ai chặn được mạng sẽ thay được khoá.

---

## 3. Phản hồi

```http
GET /api/shop/license?product=autocad-mcp&device=3f9a…
Authorization: Bearer lnt_…
```

Đã mua:

```json
{
  "found": true, "product": "autocad-mcp", "buyUrl": "https://lenote.dev/shop/autocad-mcp",
  "access": "owner", "owned": true, "tier": "FULL",
  "expiresAt": "2026-12-16T12:00:00.000Z",
  "license": "lic1.eyJzdWIiOi….Mx2k…"
}
```

Đang dùng thử:

```json
{
  "found": true, "product": "autocad-mcp", "buyUrl": "https://lenote.dev/shop/autocad-mcp",
  "access": "trial", "owned": false, "tier": "TRIAL",
  "trial": { "status": "active", "endsAt": "2026-12-16T12:00:00.000Z", "daysLeft": 7 },
  "expiresAt": "2026-12-16T12:00:00.000Z",
  "license": "lic1.…"
}
```

| Tình huống | HTTP | Nội dung | Client xử lý |
|---|---|---|---|
| Đã mua, hoặc là người bán | 200 | `access: "owner"`, `tier: "FULL"` hoặc `"STANDARD"`, `updatesUntil`?, `license` | Lưu license, mở mọi tính năng |
| Đang dùng thử | 200 | `access: "trial"`, `tier: "TRIAL"`, `trial.daysLeft`, `license` | Lưu license, mở tính năng, nhắc số ngày còn lại + link mua |
| Hết hạn dùng thử | 200 | `access: "none"`, `trial: { status: "ended", endsAt }` | Xoá license đã lưu, khoá, hiện link mua |
| Máy đã có tài khoản khác dùng thử | 200 | `access: "none"`, `trial: { status: "used_on_device" }` | Như trên, báo "Máy này đã dùng thử" |
| Chưa mua, không có dùng thử, đã hoàn tiền | 200 | `access: "none"` | Xoá license đã lưu, khoá, hiện link mua |
| Thiếu `product`, `device` sai định dạng | 400 | `{ "error": "…" }` | Lỗi lập trình |
| Token sai hoặc hết hạn | 401 | `{ "error": "…" }` + `WWW-Authenticate` | Refresh token 1 lần (oauth-desktop.md bước 8), vẫn 401 thì đăng xuất |
| Không có sản phẩm | 404 | `{ "error": "…" }` | Sai slug, hoặc sản phẩm còn là bản nháp |
| Gọi quá nhanh | 429 | `{ "error": "…" }` + `Retry-After` | Dùng license đã lưu, thử lại sau |
| Mất mạng, lỗi 5xx | — | — | Dùng license đã lưu nếu còn hợp lệ |

- `license` là `null` nếu server chưa cấu hình khoá ký. Khi đó coi như không dùng offline được.
- `buyUrl` là link đầy đủ tới trang sản phẩm.
- `expiresAt` là lúc license hết hạn offline, không phải lúc hết bản quyền. Bản quyền đã mua không hết hạn.

---

## 4. License

Dạng: `lic1.<base64url(JSON claims)>.<base64url(chữ ký)>` (base64url không padding).
Chữ ký Ed25519 phủ đúng chuỗi ASCII `lic1.<base64url(JSON claims)>`, tức hai phần đầu nối bằng dấu chấm.

| Claim | Ý nghĩa |
|---|---|
| `sub` | Id tài khoản Lenote |
| `product` | Slug sản phẩm |
| `tier` | `FULL`: mọi phiên bản. `STANDARD`: các bản phát hành trước `updatesUntil`. `TRIAL`: đủ tính năng đến hết thử |
| `updatesUntil` | Chỉ có với `STANDARD`: ngày mua (ISO 8601) |
| `device` | Có khi request gửi `device` |
| `iat`, `exp` | Lúc cấp và lúc hết hạn, **mili-giây** từ epoch. `exp` = 7 ngày sau, hoặc lúc hết thử nếu sớm hơn |

Client coi license là **hợp lệ** khi đủ cả 5 điều:

1. Đúng 3 phần, phần đầu là `lic1`.
2. Chữ ký Ed25519 khớp với khoá công khai gắn trong sản phẩm.
3. `exp` > thời điểm hiện tại.
4. `product` = slug của sản phẩm, và nếu có `device` thì bằng id máy hiện tại.
5. Nếu `tier` = `STANDARD`: ngày phát hành của bản đang chạy ≤ `updatesUntil`. Bản ra sau ngày mua thuộc gói Full.

Đồng hồ máy có thể bị chỉnh lùi để kéo dài license. Nên lưu thêm thời điểm lớn nhất đã thấy (`max(now)`) và coi
license hết hạn nếu đồng hồ lùi quá vài phút so với mốc đó.

---

## 5. Luồng chi tiết

### Bước 1: Khi khởi động

1. Có token (OAuth hoặc API key) thì gọi `GET /api/shop/license?product=<slug>&device=<id>`.
2. Nhận `access` là `owner` hoặc `trial`: **ghi đè** license đã lưu bằng `license` mới, rồi kiểm (mục 4).
3. Nhận `access: "none"`: **xoá** license đã lưu (ví dụ người dùng đã được hoàn tiền) và khoá.
4. Nhận `401`: refresh token rồi gọi lại 1 lần.
5. Lỗi mạng, `429`, `5xx`: bỏ qua, dùng license đã lưu.
6. Cuối cùng kiểm license đang có. Hợp lệ thì mở, không thì khoá.

### Bước 2: Trong lúc chạy

- Không gọi API mỗi lần dùng tool. Gọi khi khởi động, và gọi lại khi license còn dưới 1 ngày.
- Chạy lâu (MCP server chạy cả tuần): kiểm `exp` trước mỗi tool trả phí, hết hạn thì gọi lại API.

### Bước 3: Đăng xuất

- Xoá token và license đã lưu.

---

## 6. Lưu trữ và id máy

- Lưu license cạnh token: Windows `%APPDATA%\<TenUngDung>\license.txt`, macOS/Linux `~/.config/<ten-ung-dung>/license`.
  License không phải bí mật (đã ký, gắn với máy), nhưng token thì có: mã hoá token theo oauth-desktop.md mục 4.
- Id máy: lấy một id ổn định rồi **băm SHA-256, lấy 32 ký tự hex đầu**:
  - Windows: registry `HKLM\SOFTWARE\Microsoft\Cryptography\MachineGuid`.
  - macOS: `IOPlatformUUID` (`ioreg -rd1 -c IOPlatformExpertDevice`).
  - Linux: `/etc/machine-id`.
  - Node: gói `node-machine-id` (`machineIdSync()` đã trả về bản băm).
- Băm thêm cả slug sản phẩm (`sha256(machineGuid + ":" + slug)`) để id không dùng để nối các sản phẩm với nhau.

---

## 7. Code mẫu C# (AutoCAD / Revit add-in)

Dùng gói NuGet **BouncyCastle.Cryptography** (thuần .NET, chạy được cả .NET Framework 4.8 lẫn .NET 8).
.NET chưa có Ed25519 sẵn. Đây là khung tham khảo; người triển khai thêm UI và log.

```csharp
using System.Linq;
using System.Net;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Win32;
using Org.BouncyCastle.Crypto;
using Org.BouncyCastle.Crypto.Signers;
using Org.BouncyCastle.Security;

public sealed record LicenseInfo(string Tier, DateTimeOffset ExpiresAt, string? UpdatesUntil);

public sealed class LenoteLicense
{
    const string Origin = "https://lenote.dev";
    const string Product = "autocad-mcp";                         // slug sản phẩm
    static readonly DateTime ReleasedAt = new(2026, 12, 1);        // ngày phát hành bản này
    const string PublicKeyPem = """
        -----BEGIN PUBLIC KEY-----
        …dán từ https://lenote.dev/api/shop/license/public-key…
        -----END PUBLIC KEY-----
        """;

    static readonly HttpClient Http = new() { Timeout = TimeSpan.FromSeconds(10) };
    readonly string _cachePath = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "AutocadMcp", "license.txt");

    public string Device { get; } = MachineId();

    /// Gọi khi khởi động. Trả về license hợp lệ, hoặc null kèm thông báo cho người dùng.
    public async Task<(LicenseInfo? License, string? Message)> CheckAsync(string token)
    {
        string? message = null;
        try
        {
            var req = new HttpRequestMessage(HttpMethod.Get,
                $"{Origin}/api/shop/license?product={Product}&device={Device}");
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            var res = await Http.SendAsync(req);
            if (res.StatusCode == HttpStatusCode.Unauthorized) return (null, "Hãy đăng nhập Lenote lại.");
            if (res.IsSuccessStatusCode)
            {
                using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync());
                var j = doc.RootElement;
                var access = j.GetProperty("access").GetString();
                var buyUrl = j.GetProperty("buyUrl").GetString();
                if (access == "none")
                {
                    if (File.Exists(_cachePath)) File.Delete(_cachePath);   // ví dụ đã hoàn tiền
                    var status = j.TryGetProperty("trial", out var t) ? t.GetProperty("status").GetString() : null;
                    var why = status switch
                    {
                        "ended" => "Đã hết thời gian dùng thử.",
                        "used_on_device" => "Máy này đã dùng thử sản phẩm.",
                        _ => "Bạn chưa có bản quyền.",
                    };
                    return (null, $"{why} Mua tại {buyUrl}");
                }
                if (j.TryGetProperty("license", out var lic) && lic.ValueKind == JsonValueKind.String)
                {
                    Directory.CreateDirectory(Path.GetDirectoryName(_cachePath)!);
                    File.WriteAllText(_cachePath, lic.GetString());
                }
                if (access == "trial")
                    message = $"Đang dùng thử, còn {j.GetProperty("trial").GetProperty("daysLeft").GetInt32()} ngày. Mua tại {buyUrl}";
            }
            // 429, 5xx: dùng license đã lưu
        }
        catch (HttpRequestException) { }      // mất mạng: dùng license đã lưu
        catch (TaskCanceledException) { }     // timeout

        var cached = File.Exists(_cachePath) ? File.ReadAllText(_cachePath) : "";
        var info = Verify(cached);
        return info is null
            ? (null, "License không hợp lệ hoặc đã hết hạn. Hãy kết nối mạng để kiểm tra lại.")
            : (info, message);
    }

    LicenseInfo? Verify(string license)
    {
        var parts = license.Trim().Split('.');
        if (parts.Length != 3 || parts[0] != "lic1") return null;

        var key = (AsymmetricKeyParameter)PublicKeyFactory.CreateKey(PemToDer(PublicKeyPem));
        var signer = new Ed25519Signer();
        signer.Init(false, key);
        var signed = Encoding.ASCII.GetBytes($"{parts[0]}.{parts[1]}");
        signer.BlockUpdate(signed, 0, signed.Length);
        if (!signer.VerifySignature(B64UrlDecode(parts[2]))) return null;

        using var doc = JsonDocument.Parse(B64UrlDecode(parts[1]));
        var c = doc.RootElement;
        var exp = DateTimeOffset.FromUnixTimeMilliseconds(c.GetProperty("exp").GetInt64());
        if (exp <= DateTimeOffset.UtcNow) return null;
        if (c.GetProperty("product").GetString() != Product) return null;
        if (c.TryGetProperty("device", out var d) && d.GetString() != Device) return null;

        var tier = c.GetProperty("tier").GetString()!;
        string? until = c.TryGetProperty("updatesUntil", out var u) ? u.GetString() : null;
        if (tier == "STANDARD" && until != null && ReleasedAt > DateTime.Parse(until).ToUniversalTime()) return null;
        return new LicenseInfo(tier, exp, until);
    }

    static string MachineId()
    {
        using var k = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64)
            .OpenSubKey(@"SOFTWARE\Microsoft\Cryptography");
        var guid = k?.GetValue("MachineGuid") as string ?? Environment.MachineName;
        using var sha = SHA256.Create();
        var hash = sha.ComputeHash(Encoding.UTF8.GetBytes($"{guid}:{Product}"));
        return BitConverter.ToString(hash).Replace("-", "").ToLowerInvariant().Substring(0, 32);
    }

    static byte[] PemToDer(string pem) => Convert.FromBase64String(string.Concat(
        pem.Split('\n').Select(l => l.Trim()).Where(l => l.Length > 0 && !l.StartsWith("-----"))));

    static byte[] B64UrlDecode(string s)
    {
        s = s.Replace('-', '+').Replace('_', '/');
        return Convert.FromBase64String(s.PadRight(s.Length + (4 - s.Length % 4) % 4, '='));
    }
}
```

### Lưu ý riêng cho AutoCAD / Revit
- Gọi `CheckAsync` trên thread nền khi add-in nạp (`IExtensionApplication.Initialize` / `IExternalApplication.OnStartup`),
  **không chặn UI**. Lệnh trả phí chờ kết quả, hoặc báo "Đang kiểm tra bản quyền…".
- .NET Framework 4.8 (AutoCAD/Revit 2024 trở về trước): dùng `System.Text.Json` qua NuGet, hoặc đổi sang Newtonsoft.Json.
  Raw string literal `"""…"""` cần C# 11; với bản cũ hơn, viết PEM bằng chuỗi `@"…"`.

---

## 8. Code mẫu Node / TypeScript (MCP server)

```ts
import { createPublicKey, verify } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { machineIdSync } from 'node-machine-id';

const ORIGIN = 'https://lenote.dev';
const PRODUCT = 'autocad-mcp';
const RELEASED_AT = '2026-12-01';
const PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
…dán từ https://lenote.dev/api/shop/license/public-key…
-----END PUBLIC KEY-----`;
const CACHE = join(homedir(), '.config', PRODUCT, 'license');
const DEVICE = machineIdSync().slice(0, 32);

type Claims = { sub: string; product: string; tier: 'FULL' | 'STANDARD' | 'TRIAL'; updatesUntil?: string; device?: string; iat: number; exp: number };

export function verifyLicense(lic: string): Claims | null {
  const [p, body, sig] = lic.trim().split('.');
  if (p !== 'lic1' || !body || !sig) return null;
  if (!verify(null, Buffer.from(`${p}.${body}`), createPublicKey(PUBLIC_KEY), Buffer.from(sig, 'base64url'))) return null;
  const c: Claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  if (c.exp <= Date.now() || c.product !== PRODUCT || (c.device && c.device !== DEVICE)) return null;
  if (c.tier === 'STANDARD' && c.updatesUntil && new Date(RELEASED_AT) > new Date(c.updatesUntil)) return null;
  return c;
}

/** Gọi khi khởi động. Trả về claims khi có quyền, ném lỗi (thông báo cho người dùng) khi không. */
export async function requireLicense(token: string): Promise<Claims> {
  let note = '';
  try {
    const r = await fetch(`${ORIGIN}/api/shop/license?product=${PRODUCT}&device=${DEVICE}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (r.status === 401) throw new Error('Hãy đăng nhập Lenote lại.');
    if (r.ok) {
      const j = await r.json();
      if (j.access === 'none') {
        await rm(CACHE, { force: true });                       // ví dụ đã hoàn tiền
        const why = j.trial?.status === 'ended' ? 'Đã hết thời gian dùng thử.'
          : j.trial?.status === 'used_on_device' ? 'Máy này đã dùng thử sản phẩm.' : 'Bạn chưa có bản quyền.';
        throw new Error(`${why} Mua tại ${j.buyUrl}`);
      }
      if (j.license) {
        await mkdir(dirname(CACHE), { recursive: true });
        await writeFile(CACHE, j.license);
      }
      if (j.access === 'trial') note = `Đang dùng thử, còn ${j.trial.daysLeft} ngày. Mua tại ${j.buyUrl}`;
    }
  } catch (e) {
    // fetch ném TypeError khi mất mạng, TimeoutError khi quá hạn: dùng license đã lưu
    if (!(e instanceof TypeError) && (e as Error).name !== 'TimeoutError') throw e;
  }
  const c = verifyLicense(await readFile(CACHE, 'utf8').catch(() => ''));
  if (!c) throw new Error('License không hợp lệ hoặc đã hết hạn. Hãy kết nối mạng để kiểm tra lại.');
  if (note) console.error(note);                                // MCP stdio: log ra stderr, không ra stdout
  return c;
}
```

Python: dùng `cryptography` (`Ed25519PublicKey`, `load_pem_public_key(...).verify(sig, data)`), các bước như trên.

---

## 9. Bật dùng thử (người bán)

- Trang sửa sản phẩm trên lenote.dev → mục Giá → tick **Cho dùng thử** → số ngày (1–90). Chỉ có với sản phẩm có phí.
- Qua MCP của Lenote: `create_product_draft` với `trial_days`.
- Trang sản phẩm có nút **Tải bản dùng thử**: ai đăng nhập cũng tải được các file hiện tại và xem hướng dẫn cài, chưa cần mua (link riêng vẫn chỉ cho người mua). Vì vậy sản phẩm **phải tự khoá** theo mục 3 khi hết hạn. Hết ngày thử thì không tải được nữa.
- Thời gian thử của mỗi người bắt đầu ở lần đầu sản phẩm gọi API, lưu trên server. Đổi số ngày không ảnh hưởng ai đang thử.
- Sản phẩm bị ẩn hoặc chuyển về nháp không mở lượt thử mới. Người đã mua vẫn dùng được sản phẩm bị ẩn.

---

## 10. Chặn được gì

| Cách lách | Kết quả |
|---|---|
| Sửa license (đổi `tier`, kéo dài `exp`) | Chặn: chữ ký không khớp |
| Chép license sang máy khác | Chặn khi gửi `device` |
| Dùng tiếp sau khi được hoàn tiền | Chặn, chậm nhất sau 7 ngày |
| Cài lại để dùng thử lại | Chặn: ngày bắt đầu lưu trên server |
| Tạo tài khoản mới để thử lại | Chặn trên cùng máy khi gửi `device` |
| Chỉnh đồng hồ lùi | Chặn nếu client lưu mốc thời gian (mục 4) |
| Sửa code sản phẩm để bỏ bước kiểm tra | **Không chặn được** |

Code chạy trên máy người dùng thì luôn sửa được. Muốn chắc hơn, đặt phần lõi trả phí trên server của bạn: sản phẩm
gửi token lên server đó, server gọi `/api/shop/license` rồi mới xử lý.

---

## 11. Tiêu chí nghiệm thu

- [ ] Tài khoản đã mua: mọi tính năng mở; tắt mạng, khởi động lại vẫn mở.
- [ ] Tài khoản chưa mua, sản phẩm có dùng thử: lần đầu chạy hiện "Đang dùng thử, còn N ngày".
- [ ] Gỡ cài đặt, xoá thư mục cache, cài lại: số ngày dùng thử **không** reset.
- [ ] Tài khoản thứ hai trên cùng máy: báo "Máy này đã dùng thử".
- [ ] Hết thử: khoá tính năng trả phí, hiện link mua; mua xong, khởi động lại thì mở.
- [ ] Sửa một ký tự trong file license: sản phẩm coi là không hợp lệ.
- [ ] Copy file license sang máy khác: không hợp lệ.
- [ ] Token hết hạn: refresh 1 lần, người dùng không thấy gì.
- [ ] Không gọi API mỗi lần dùng tool; không có token trong log.
