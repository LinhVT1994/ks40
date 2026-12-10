# Đăng nhập bằng Lenote cho ứng dụng desktop (Revit add-in)

Tài liệu này để giao cho người/AI viết code phía **client** (Revit add-in, công cụ desktop, CLI).
Server Lenote đã có sẵn mọi thứ cần cho luồng này, không phải sửa server.

- Chuẩn: **OAuth 2.1, Authorization Code + PKCE (S256)**, public client (không có client secret).
- Redirect về máy người dùng qua **loopback** `http://127.0.0.1:<port>/callback` (RFC 8252), port nào cũng được.
- Người dùng đăng nhập trên **trình duyệt**, ở trang của lenote.dev. Ứng dụng không bao giờ thấy mật khẩu.

---

## 1. Trải nghiệm người dùng

1. Trong Revit, người dùng bấm **"Đăng nhập bằng Lenote"**.
2. Trình duyệt mặc định mở trang lenote.dev. Nếu chưa đăng nhập Lenote thì đăng nhập (email/Google…), rồi thấy màn hình **"Cho phép truy cập"** với tên ứng dụng.
3. Người dùng bấm **Cho phép**. Trình duyệt chuyển về `127.0.0.1` và hiện trang "Đăng nhập xong, bạn có thể quay lại Revit".
4. Add-in hiện **"Đã đăng nhập: <tên>"** và nút **Đăng xuất**. Trong 90 ngày không phải đăng nhập lại, miễn là add-in được dùng ít nhất 1 lần trong khoảng đó.

---

## 2. Các endpoint

| Mục | Giá trị |
|---|---|
| Origin production | `https://lenote.dev` |
| Metadata (RFC 8414) | `GET /.well-known/oauth-authorization-server` |
| Đăng ký client (RFC 7591) | `POST /api/oauth/register` |
| Trang cho phép | `GET /oauth/authorize` (mở trong trình duyệt) |
| Đổi code / refresh token | `POST /api/oauth/token` |
| Scope | `read`, `write` (cách nhau bằng dấu cách) |

Có thể hard-code các URL trên, hoặc đọc từ metadata. Đọc từ metadata thì dễ đổi sang server dev hơn.

---

## 3. Luồng chi tiết

### Bước 1: Đăng ký client (chỉ làm 1 lần, lưu `client_id` lại)

```http
POST /api/oauth/register
Content-Type: application/json

{
  "client_name": "Revit Brain",
  "redirect_uris": ["http://127.0.0.1/callback"],
  "token_endpoint_auth_method": "none",
  "grant_types": ["authorization_code", "refresh_token"]
}
```

Phản hồi `201`:

```json
{ "client_id": "cm…", "client_name": "Revit Brain", "redirect_uris": ["http://127.0.0.1/callback"], "token_endpoint_auth_method": "none", ... }
```

- `client_name` hiện trên trang "Cho phép truy cập", nên đặt tên người dùng nhận ra được (tối đa 100 ký tự).
- Với loopback, server **bỏ qua port** khi so khớp (RFC 8252 §7.3). Đăng ký `http://127.0.0.1/callback` một lần, lúc chạy dùng port nào cũng được, miễn **host và path giống hệt**.
- Giới hạn: 20 lần đăng ký mỗi giờ mỗi IP. **Không đăng ký lại mỗi lần đăng nhập**: lưu `client_id` vào file cấu hình và dùng lại.
- Nếu sau này `/oauth/authorize` báo "Ứng dụng chưa đăng ký hoặc không hợp lệ" thì xoá `client_id` đã lưu và đăng ký lại.

### Bước 2: Tạo PKCE và state

- `code_verifier`: 32 byte ngẫu nhiên (CSPRNG), mã hoá base64url không padding (43 ký tự).
- `code_challenge` = base64url(SHA-256(ASCII(code_verifier))), không padding. **Bắt buộc đúng 43 ký tự** `[A-Za-z0-9_-]`.
- `state`: 16 byte ngẫu nhiên, base64url. Dùng để chống CSRF.

### Bước 3: Mở cổng nghe callback

- Chọn một port trống trên `127.0.0.1` (bind port 0 rồi đọc port được cấp).
- `redirect_uri = http://127.0.0.1:<port>/callback`. Phải dùng `127.0.0.1`, **không dùng `localhost`**, vì host phải khớp đúng với lúc đăng ký.
- Chỉ nghe trên loopback, không nghe `0.0.0.0`.

### Bước 4: Mở trình duyệt tới trang cho phép

```
https://lenote.dev/oauth/authorize
  ?response_type=code
  &client_id=<client_id>
  &redirect_uri=<url-encoded redirect_uri>
  &code_challenge=<code_challenge>
  &code_challenge_method=S256
  &state=<state>
  &scope=read%20write
```

- Mở bằng trình duyệt **mặc định của hệ thống**, không dùng WebView nhúng trong add-in. Google chặn đăng nhập trong WebView, và người dùng cũng không tin WebView.
- `scope=read write` thì trang cho phép có thêm ô chọn quyền ghi. Ô này chỉ có tác dụng với tài khoản có quyền viết bài. Chỉ cần đọc thì dùng `scope=read`.
- Đặt timeout chờ khoảng **5 phút**. Hết giờ thì đóng listener và báo "Hết thời gian đăng nhập".

### Bước 5: Nhận callback

Trình duyệt gọi về:

```
http://127.0.0.1:<port>/callback?code=lnc_…&state=…&iss=https://lenote.dev
```

hoặc khi người dùng từ chối hay có lỗi:

```
http://127.0.0.1:<port>/callback?error=access_denied&state=…&iss=…
```

Client phải:

1. Kiểm tra `state` trùng với state đã tạo. Không trùng thì huỷ và báo lỗi.
2. Kiểm tra `iss` bằng origin Lenote đang dùng (RFC 9207). Không trùng thì huỷ.
3. Có `error` thì báo người dùng (`access_denied` → "Bạn đã từ chối kết nối").
4. Trả cho trình duyệt một trang HTML ngắn, ví dụ "Đăng nhập xong, bạn có thể đóng tab này và quay lại Revit", rồi đóng listener.
5. `code` (tiền tố `lnc_`) **chỉ dùng được 1 lần và hết hạn sau 10 phút**, nên đổi lấy token ngay.

### Bước 6: Đổi code lấy token

```http
POST /api/oauth/token
Content-Type: application/x-www-form-urlencoded

grant_type=authorization_code
&code=lnc_…
&redirect_uri=http://127.0.0.1:<port>/callback      ← phải GIỐNG HỆT bước 4, kể cả port
&client_id=<client_id>
&code_verifier=<code_verifier>
```

Server nhận cả `application/json` với các trường như trên.

Phản hồi `200`:

```json
{
  "access_token": "lnt_…",
  "token_type": "Bearer",
  "expires_in": 86400,
  "refresh_token": "lnr_…",
  "scope": "read write"
}
```

- `access_token` sống **24 giờ**. `refresh_token` sống **90 ngày**.
- `scope` trả về là quyền **thực sự được cấp**. Có thể chỉ là `read` dù đã xin `read write`, nếu người dùng không tick ô ghi hoặc tài khoản không có quyền viết.

### Bước 7: Gọi API

```http
Authorization: Bearer lnt_…
```

### Bước 8: Làm mới token

Gọi khi `access_token` sắp hết hạn (còn dưới 5 phút) hoặc khi API trả `401`:

```http
POST /api/oauth/token
Content-Type: application/x-www-form-urlencoded

grant_type=refresh_token&refresh_token=lnr_…&client_id=<client_id>
```

- Phản hồi có dạng giống bước 6, với **cả hai token mới**.
- Refresh token **xoay vòng**: refresh token cũ hết hiệu lực ngay khi dùng. **Phải lưu refresh token mới trước khi làm việc khác.**
- Chỉ cho **một** lần refresh chạy tại một thời điểm (dùng lock hoặc semaphore). Hai luồng cùng refresh thì một luồng sẽ nhận `invalid_grant`.
- Nhận `400 invalid_grant` khi refresh nghĩa là phiên đã hết (quá 90 ngày, bị thu hồi, hoặc tài khoản bị khoá). Khi đó xoá token đã lưu và chuyển về trạng thái "Chưa đăng nhập".

---

## 4. Lưu trữ token

- Lưu `client_id`, `refresh_token`, `access_token` và thời điểm hết hạn của access token, tính bằng `now + expires_in`.
- Trên Windows, **mã hoá bằng DPAPI**: `ProtectedData.Protect(..., DataProtectionScope.CurrentUser)`. Lưu vào `%APPDATA%\<TenUngDung>\lenote-auth.bin`.
- Không ghi token ra log, không đưa vào message lỗi, không lưu dạng plain text.
- **Đăng xuất**: xoá file token. Hiện server chưa có endpoint thu hồi. Muốn thu hồi hẳn thì người dùng xoá kết nối trong phần API keys trên lenote.dev. Endpoint `POST /api/oauth/revoke` sẽ được thêm sau.

---

## 5. Bảng lỗi

| Tình huống | Server trả | Client xử lý |
|---|---|---|
| `client_id` không tồn tại hoặc redirect URI không khớp | Trang lỗi "Không thể kết nối" trên trình duyệt, **không** redirect về | Hết timeout thì báo lỗi. Thử xoá `client_id` và đăng ký lại |
| `code_challenge` sai định dạng | Redirect `?error=invalid_request` | Lỗi lập trình, xem lại PKCE |
| Người dùng bấm Từ chối | Redirect `?error=access_denied` | Báo "Bạn đã từ chối kết nối" |
| Code sai, hết hạn hoặc đã dùng | `400 {"error":"invalid_grant"}` | Bắt đầu lại từ bước 2 |
| PKCE không khớp | `400 invalid_grant` "PKCE verification failed" | Lỗi lập trình (verifier/challenge) |
| Refresh token hết hạn, đã dùng hoặc bị thu hồi | `400 invalid_grant` | Xoá token, yêu cầu đăng nhập lại |
| Gọi quá nhanh | `429` | Chờ rồi thử lại (token endpoint cho 60 request/phút/IP) |
| Access token hết hạn khi gọi API | `401` + header `WWW-Authenticate` | Refresh 1 lần rồi gọi lại. Vẫn `401` thì đăng xuất |

---

## 6. Code mẫu C# (.NET 8)

Đây là khung tham khảo. Người triển khai cần thêm xử lý lỗi, timeout và UI.

```csharp
using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

public sealed class LenoteAuth
{
    const string Origin = "https://lenote.dev";
    static readonly HttpClient Http = new();
    readonly SemaphoreSlim _refreshLock = new(1, 1);

    public async Task<string> RegisterClientAsync()
    {
        var res = await Http.PostAsJsonAsync($"{Origin}/api/oauth/register", new
        {
            client_name = "Revit Brain",
            redirect_uris = new[] { "http://127.0.0.1/callback" },
            token_endpoint_auth_method = "none",
            grant_types = new[] { "authorization_code", "refresh_token" },
        });
        res.EnsureSuccessStatusCode();
        var json = await res.Content.ReadFromJsonAsync<JsonElement>();
        return json.GetProperty("client_id").GetString()!;
    }

    public async Task<TokenSet> SignInAsync(string clientId, CancellationToken ct)
    {
        var verifier  = B64Url(RandomNumberGenerator.GetBytes(32));
        var challenge = B64Url(SHA256.HashData(Encoding.ASCII.GetBytes(verifier)));
        var state     = B64Url(RandomNumberGenerator.GetBytes(16));

        var port = FreePort();
        var redirect = $"http://127.0.0.1:{port}/callback";
        using var listener = new HttpListener();
        listener.Prefixes.Add($"http://127.0.0.1:{port}/");
        listener.Start();

        var url = $"{Origin}/oauth/authorize?response_type=code" +
                  $"&client_id={Uri.EscapeDataString(clientId)}" +
                  $"&redirect_uri={Uri.EscapeDataString(redirect)}" +
                  $"&code_challenge={challenge}&code_challenge_method=S256" +
                  $"&state={state}&scope=read%20write";
        Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });

        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromMinutes(5));
        HttpListenerContext ctx;
        while (true)
        {
            ctx = await listener.GetContextAsync().WaitAsync(timeout.Token);
            if (ctx.Request.Url!.AbsolutePath == "/callback") break;
            ctx.Response.StatusCode = 404; ctx.Response.Close();     // ví dụ /favicon.ico
        }

        var q = ctx.Request.QueryString;
        await RespondHtml(ctx, q["error"] is null
            ? "Đăng nhập xong, bạn có thể đóng tab này và quay lại Revit."
            : "Đăng nhập không thành công. Hãy quay lại Revit.");

        if (q["state"] != state) throw new InvalidOperationException("state không khớp");
        if (q["iss"] is { } iss && iss != Origin) throw new InvalidOperationException("iss không khớp");
        if (q["error"] is { } err) throw new LenoteAuthException(err);   // access_denied...

        return await TokenRequestAsync(new()
        {
            ["grant_type"] = "authorization_code",
            ["code"] = q["code"]!,
            ["redirect_uri"] = redirect,
            ["client_id"] = clientId,
            ["code_verifier"] = verifier,
        });
    }

    public async Task<TokenSet> RefreshAsync(string clientId, string refreshToken)
    {
        await _refreshLock.WaitAsync();
        try
        {
            return await TokenRequestAsync(new()
            {
                ["grant_type"] = "refresh_token",
                ["refresh_token"] = refreshToken,
                ["client_id"] = clientId,
            });   // nhớ lưu NGAY refresh_token mới
        }
        finally { _refreshLock.Release(); }
    }

    static async Task<TokenSet> TokenRequestAsync(Dictionary<string, string> form)
    {
        var res = await Http.PostAsync($"{Origin}/api/oauth/token", new FormUrlEncodedContent(form));
        var json = await res.Content.ReadFromJsonAsync<JsonElement>();
        if (!res.IsSuccessStatusCode) throw new LenoteAuthException(json.GetProperty("error").GetString()!);
        return new TokenSet(
            json.GetProperty("access_token").GetString()!,
            json.GetProperty("refresh_token").GetString()!,
            DateTimeOffset.UtcNow.AddSeconds(json.GetProperty("expires_in").GetInt32()),
            json.GetProperty("scope").GetString()!);
    }

    static int FreePort()
    {
        var l = new TcpListener(IPAddress.Loopback, 0); l.Start();
        var port = ((IPEndPoint)l.LocalEndpoint).Port; l.Stop(); return port;
    }

    static async Task RespondHtml(HttpListenerContext ctx, string message)
    {
        var html = $"<!doctype html><meta charset=utf-8><title>Lenote</title><p style='font:16px system-ui;margin:3rem'>{WebUtility.HtmlEncode(message)}</p>";
        var bytes = Encoding.UTF8.GetBytes(html);
        ctx.Response.ContentType = "text/html; charset=utf-8";
        await ctx.Response.OutputStream.WriteAsync(bytes);
        ctx.Response.Close();
    }

    static string B64Url(byte[] b) => Convert.ToBase64String(b).TrimEnd('=').Replace('+', '-').Replace('/', '_');
}

public record TokenSet(string AccessToken, string RefreshToken, DateTimeOffset ExpiresAt, string Scope);
public sealed class LenoteAuthException(string code) : Exception(code) { public string Code { get; } = code; }
```

### Lưu ý riêng cho Revit
- Revit API chỉ chạy trên main thread. Chạy luồng đăng nhập bằng `async` hoặc trên thread nền, **không chặn UI của Revit** trong lúc chờ trình duyệt.
- Revit 2024 trở về trước chạy .NET Framework 4.8, nên `HttpListener`, `ProtectedData` và `RandomNumberGenerator.GetBytes` cần đổi sang API tương ứng (`RNGCryptoServiceProvider`, `SHA256.Create()`…). Revit 2025 trở đi chạy .NET 8 và dùng được đoạn code trên.
- Nếu `HttpListener` báo `Access denied` khi mở port, kiểm tra prefix phải là `http://127.0.0.1:<port>/`. Không dùng `+` hay `*`, vì hai dạng đó cần quyền admin.

---

## 7. Phương án dự phòng: API key

Khi không làm được OAuth (đang thử nghiệm, chạy script), người dùng có thể tạo API key thủ công trên lenote.dev (Settings → API keys). Key có dạng `lnt_…` và không tự hết hạn. Người dùng dán key vào ô cài đặt của add-in, rồi gửi bằng `Authorization: Bearer lnt_…` giống access token. Với API key thì **không có refresh**.

---

## 8. Tiêu chí nghiệm thu

- [ ] Lần đầu: bấm "Đăng nhập bằng Lenote", trình duyệt mở, cho phép, add-in hiện "Đã đăng nhập".
- [ ] Đã đăng nhập Lenote sẵn trên trình duyệt thì chỉ cần bấm "Cho phép", không phải nhập lại mật khẩu.
- [ ] Bấm "Từ chối" thì add-in báo rõ, không treo.
- [ ] Đóng trình duyệt không làm gì thì sau 5 phút add-in báo hết thời gian và giải phóng port.
- [ ] Khởi động lại Revit vẫn giữ trạng thái đăng nhập (token đọc lại từ file DPAPI).
- [ ] Sau 24 giờ, access token tự được làm mới, người dùng không thấy gì.
- [ ] Refresh token bị thu hồi hoặc hết hạn thì add-in chuyển về "Chưa đăng nhập", không crash.
- [ ] Không có token nào xuất hiện trong log hay file cấu hình dạng plain text.
- [ ] `client_id` được lưu và dùng lại, không đăng ký client mới mỗi lần đăng nhập.
- [ ] Gọi 2 request song song khi token vừa hết hạn chỉ sinh ra **một** lần refresh.

---

## 9. Sau khi đăng nhập

- Kiểm tra token và lấy tên để hiện "Đã đăng nhập: …": `GET https://lenote.dev/api/brain/me` với `Authorization: Bearer <access_token>`. Phản hồi `200` gồm `{ "user": { "id", "name", "username" }, … }`, còn `401` nghĩa là cần refresh.
- Gửi dữ liệu dự án (phiên chat, record, log): xem [brain-api.md](https://lenote.dev/docs/brain-api.md).
- Sản phẩm bán trên Lenote cần kiểm tra bản quyền hoặc cho dùng thử: xem [product-license.md](https://lenote.dev/docs/product-license.md).

## 10. Phần server sẽ làm thêm (chưa có)

- `POST /api/oauth/revoke` (RFC 7009): đăng xuất phía server.
- Scope `brain`: quyền chỉ ghi dữ liệu Brain, tách khỏi quyền viết bài. Hiện mọi token hợp lệ đều đọc và ghi được Brain của chính tài khoản đó.
- Đăng nhập bằng mã (device flow, trang `lenote.dev/connect`): phương án dự phòng khi không mở được cổng loopback.
