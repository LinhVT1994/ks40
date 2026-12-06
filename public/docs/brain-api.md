# Lenote Brain API

> This document is for people and AI agents writing **client** code (Revit add-ins, desktop tools, CLIs, scripts, agents).
> Everything described here already exists on the server; clients do not need server changes.
> Sign-in: see [oauth-desktop.md](https://lenote.dev/docs/oauth-desktop.md).

Lenote Brain is each Lenote account's private data store and the long-term memory of its AI tools. Clients write and read:

| Type | Used for |
|---|---|
| **Project** | One project (a Revit file, a repo…). Clients find it again by **fingerprint**, not by remembering its id |
| **Session** | One chat session in a project. Its name (`key`) is chosen by the client |
| **Record** | **Any** JSON object (chat message, status, note…), stored as sent |
| **Log** | One log line with `level`, `message`, `source` and a time |
| **File** | Images, PDFs and documents attached to a project or a session |
| **Memory** | What the AI must remember long-term: decisions, conventions, preferences. Memories link into chains of reasons and **decision trees** |

Only the account owner can read the data through the API. Another user's project always answers `404`. Lenote administrators can open any account's Brain in Studio (support and moderation); every view, download, edit and delete they make is recorded in the admin Activity log.

There are two ways in to the same data:
- **REST API** `https://lenote.dev/api/brain/…`: for client code. The rest of this document describes it.
- **MCP server** `https://lenote.dev/api/brain/mcp`: for AI assistants (Claude, Cursor…) to use directly. See the end of section 8.

User-facing text in Lenote is Vietnamese, and so is most of the data (titles, conditions such as `nhịp > 9 m` = "span > 9 m"). The API itself, field names and error codes are English.

---

## 0. Read this before writing code (for coding agents)

**What to build, by kind of client:**

| Client | Build | Read sections |
|---|---|---|
| Add-in or desktop tool with an AI chat | OAuth sign-in, `resolve` the project, store chat sessions and logs, read memories before answering, write a memory when the user settles something | oauth-desktop.md, 3, 4, 6, 8, 9 |
| Data sync script | API key, `resolve`, write records or files | 1, 3, 5, 7 |
| Rule / convention lookup tool | `recall`, `tree?format=text&q=…`, read `memories` | 8 |
| Existing AI assistant (Claude Code, Cursor) | No code: add the MCP server | 8, MCP part |

**Rules you must follow:**
1. **Never hard-code or persist project ids.** Each time a project is opened, call `POST /resolve` with its fingerprints to get the id.
2. Every `POST` that writes records or logs must send an **`Idempotency-Key`**. When resending after a network error, reuse the same key.
3. Send data on a **background thread** and queue it while the network is down. Never block the UI.
4. On `401`, refresh the token once and resend. On `403 quota_exceeded`, stop and tell the user. On `429`, wait the number of seconds in `Retry-After`.
5. Never send passwords, tokens or secret keys in records, logs, files or memories.
6. **Writing memories:**
   - Use one fixed `key` per topic, so a later write updates the same memory.
   - Only write what the user has settled. Never write guesses.
   - When creating a memory, read `similar` in the response. If it lists near duplicates, ask the user whether to merge them.
   - When a decision changes, use `POST /memories/{id}/replace` so the old version stays as history. Do not overwrite it with `PATCH`.
   - When one project follows a different rule than the shared one, use `POST /memories/{id}/override`.
7. **Answering with memories:**
   - Search with `/recall` or `/projects/{id}/recall`. When a result has `tree: true` or a `treeRoot`, walk the tree with `/tree?q=<the case>`, starting from the root.
   - Ignore memories whose `supersededBy` is not `null`.
   - When a memory has `unreviewed: true`, tell the user it has not been reviewed.
   - When the tree walk stops on something the case does not say (`walk.done: false`), ask the user to choose among `walk.options`. Never guess.
   - Cite the ids of the memories you used.

**Task template** (the user pastes this to a coding agent):

```
Read https://lenote.dev/docs/brain-api.md and https://lenote.dev/docs/oauth-desktop.md.
Add a Lenote Brain connection to <app name>:
- OAuth sign-in (PKCE, loopback), store the token securely, refresh it automatically.
- When <file/project> is opened: POST /resolve with fingerprints <…>.
- Store every chat turn in a session; batch logs; use Idempotency-Key and a retry queue.
- Before the AI answers a technical question: call /projects/{id}/recall; when a result is a decision tree, call /tree?format=text&q=<the case> and put the text in the prompt.
- When the user settles a decision: POST /projects/{id}/memories with a fixed key; report any `similar`.
Follow the rules in section 0 of the document.
```

---

## 1. General

- **Base URL:** `https://lenote.dev/api/brain`
- **Auth:** send `Authorization: Bearer <token>`. The token is an OAuth access token (`lnt_…`, see oauth-desktop.md) or an API key the user creates in Settings → MCP & API.
- **Body:** JSON (`Content-Type: application/json`), at most 2 MB per request.
- **Times:** ISO 8601 (`2026-12-05T09:12:03Z`).
- **CORS:** open to every origin. Auth is by header only, never cookies.
- **Rate limit:** 300 requests/minute per account. Above that you get `429` with `Retry-After: 60`.
- **Errors** always look like:

```json
{ "error": "invalid_request", "message": "fingerprints is required: a list of 1 to 20 strings" }
```

| HTTP | `error` | Meaning |
|---|---|---|
| 400 | `invalid_request` | The request is wrong. `message` says where |
| 401 | `unauthorized` / `invalid_token` | No token, or a wrong or expired one: refresh or sign in again |
| 403 | `quota_exceeded` | A quota is used up. Some data must be deleted |
| 404 | `not_found` | Does not exist, or is not yours |
| 409 | `conflict` / `fingerprint_taken` | Fingerprints point to several projects. See section 3 |
| 413 | `too_large` | Body over 2 MB |
| 429 | `rate_limited` | Too many requests |
| 500 | `server_error` | Error on Lenote's side. Try again later |

### Avoiding duplicate writes: `Idempotency-Key`

On every `POST` that writes records or logs, send `Idempotency-Key: <unique string>`, e.g. one UUID per send. If the network fails and you **resend the same request with the same key**, the server stores nothing new and counts it as `"skipped"`. A key is 1 to 200 visible ASCII characters.

### Pagination

List endpoints return:

```json
{ "items": [ ... ], "nextCursor": "cm4x…" }
```

Get the next page with `?cursor=<nextCursor>`. `nextCursor: null` means there is no more. `?limit=` is 1 to 200, default 50.

### Quotas per account

| | Limit |
|---|---|
| Projects | 200 |
| Records | 20,000 records, 200 MB in total. At most 256 KB per record and 100 records per request |
| Logs | 200,000 lines. At most 500 lines per request; `message` up to 2000 characters, `data` up to 16 KB |
| Log retention | Logs older than **90 days** are deleted automatically |
| Files | 2000 files, 1 GB in total. At most 25 MB per file and 10 files per request |
| Memories | 5000. Per memory: title ≤ 200 characters, content ≤ 8000 characters, up to 10 tags. 20,000 links between memories |

`GET /me` shows current usage.

---

## 2. Account

### `GET /me`

Checks the token; use it to show "Signed in as …".

```json
{
  "user": { "id": "cm…", "name": "Minh Tran", "username": "minh" },
  "usage":  { "projects": 3, "records": 812, "recordBytes": 1048576, "logs": 15230, "files": 12, "fileBytes": 5242880, "memories": 40 },
  "limits": { "projects": 200, "records": 20000, "recordBytes": 209715200, "logs": 200000, "logRetentionDays": 90,
              "files": 2000, "fileBytes": 1073741824, "fileBytesEach": 26214400, "memories": 5000 }
}
```

---

## 3. Projects and fingerprints

Clients **do not need to store project ids**. Each time a file is opened or work starts, the client sends what always identifies that project (its fingerprints). Lenote finds the right project, or creates one if there is none.

### Suggested fingerprints

From **most reliable** to least. The prefix is yours to choose; just use it consistently.

| Source | Fingerprint |
|---|---|
| Revit: `doc.ProjectInformation.UniqueId` | `revit:uid:<UniqueId>` (most stable; survives renaming and moving the file) |
| Revit cloud: `doc.GetCloudModelPath().GetModelGUID()` | `revit:cloud:<guid>` |
| Revit: `doc.ProjectInformation.Number` | `revit:number:<project number>` (typed by the user; a fallback) |
| File path: `doc.PathName` | `path:<path>` (least stable) |
| Git | `git:<remote url>` |

### `POST /resolve`: find or create a project

```json
{
  "fingerprints": ["revit:uid:5f3a9c21-…-0000c3e1", "revit:number:PN-2026-014", "path:D:/Projects/NhaPho_Q7.rvt"],
  "name": "Nhà phố Q7"
}
```

- `fingerprints`: 1 to 20 strings, each up to 300 characters. **Required.**
- `name`: optional, used only when a project is created. Without it the name comes from the first fingerprint.

The server:
- **No** fingerprint matches: creates a project, answers `201` with `"created": true`.
- Matches **one** project: answers `200` with it, and **adds** the new fingerprints to it, so a renamed file or one moved to the cloud is still recognised.
- Matches **several** projects: answers `409 conflict` with the list in `projects`. Nothing is merged automatically: tell the user, then merge (`/merge`) or delete the wrong fingerprint.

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

### Other operations

| | |
|---|---|
| `GET /projects?q=&limit=&cursor=` | Projects, most recently active first (`q` searches names) |
| `POST /projects` `{ "name", "status"?, "fingerprints"? }` | Create a project by name (for clients without fingerprints) |
| `GET /projects/{id}` | One project |
| `PATCH /projects/{id}` `{ "name"?, "status"? }` | Rename, or set a status. `status` is free text up to 40 characters, e.g. `in_progress`, `done`; `null` clears it |
| `DELETE /projects/{id}` | Delete the project and **all** its sessions, records, logs, files, memories and fingerprints |
| `POST /projects/{id}/merge` `{ "from": "<other id>" }` | Move everything from project `from` into this one, then delete `from`. Sessions with the same `key` are merged |
| `DELETE /projects/{id}/fingerprints?value=<fingerprint>` | Remove a wrongly matched fingerprint |

---

## 4. Sessions (chat sessions)

A session is **created automatically** with the first record or log sent to it. The client chooses its `key` (1 to 200 characters), e.g. `2026-12-05-01` or a UUID. **URL-encode** the key in paths.

| | |
|---|---|
| `POST /projects/{id}/sessions/{key}` | Add records to the session. Same body as `POST …/records` (section 5) |
| `GET /projects/{id}/sessions/{key}` | The session with its records **oldest first**. Also takes `?order=desc`, `?kind=`, `?limit=`, `?cursor=` |
| `GET /projects/{id}/sessions?q=&since=&until=` | Sessions, newest first |
| `PATCH /projects/{id}/sessions/{key}` `{ "title"?, "ended"? }` | Set a title, mark it ended (`"ended": true`) |
| `DELETE /projects/{id}/sessions/{key}` | Delete the session with its records and logs |

```json
GET /projects/cm4x…/sessions/2026-12-05-01
{
  "session": { "id": "…", "key": "2026-12-05-01", "title": "Vẽ cột tầng 2", "startedAt": "…", "lastAt": "…", "endedAt": null,
               "counts": { "records": 12, "logs": 40 } },
  "records": { "items": [ { "id": "…", "kind": "chat", "session": "2026-12-05-01", "data": { … }, "createdAt": "…" } ], "nextCursor": null }
}
```

---

## 5. Records (free-form JSON)

### `POST /projects/{id}/records[?session=<key>]`

The body is **one JSON object** or **an array of objects** (up to 100). Each object is stored **as sent**. A string field `kind` (up to 40 characters) becomes a label you can filter on; everything else is up to you.

```json
[
  { "kind": "chat", "role": "user", "content": "Vẽ cột trục A-D tầng 2" },
  { "kind": "chat", "role": "assistant", "model": "claude-opus-5-5", "content": "Đã vẽ 12 cột C300x300",
    "usage": { "inputTokens": 1830, "outputTokens": 412 } },
  { "kind": "tool", "name": "create_columns", "input": { "grid": "A-D", "level": "L2" }, "output": { "created": 12 } }
]
```

Response `201`:

```json
{ "created": 3, "skipped": 0, "ids": ["…", "…", "…"] }
```

Suggested shapes (optional), so the Brain pages show them well (chat bubbles, tool cards):
- Chat message: `{ "kind": "chat", "role": "user" | "assistant" | "system", "content": "…", "model"?: "…" }`
- Tool call: `{ "kind": "tool", "name": "…", "input": {…}, "output": {…} }`
- Project status: `{ "kind": "status", "status": "in_progress", "progress": 40, "note": "…" }`. Also `PATCH` the project's `status`.
- Decision: `{ "kind": "decision", "content": "…" }` (for decisions the AI should reuse, write a memory instead: section 8)

### `GET /projects/{id}/records`

Newest first. Filters:

| Parameter | |
|---|---|
| `session=<key>` | Only that session's records |
| `loose=1` | Only records in **no** session, e.g. status or general notes |
| `kind=chat` | By label |
| `where=field:value` | By a JSON field; `a.b:value` for nested fields. A `value` that looks like a number, `true`/`false` or `null` is compared as that type |
| `since=`, `until=` | When stored |
| `order=asc\|desc`, `limit=`, `cursor=` | |

Example: the project's latest status:

```
GET /projects/cm4x…/records?kind=status&limit=1
```

### `GET /projects/{id}/records/{recordId}`, `DELETE /projects/{id}/records/{recordId}`

Get or delete one record.

---

## 6. Logs

### `POST /projects/{id}/logs[?session=<key>]`

The body is one object or an array (up to 500 lines):

```json
[
  { "level": "info",  "source": "revit-addin", "message": "Mở file NhaPho_Q7.rvt", "at": "2026-12-05T09:10:00Z" },
  { "level": "info",  "source": "mcp-server",  "message": "create_columns: 12 cột", "session": "2026-12-05-01", "data": { "grid": "A-D", "ms": 840 } },
  { "level": "error", "source": "revit-addin", "message": "Không tìm thấy family C300x300", "data": { "elementId": 482193 } }
]
```

| Field | |
|---|---|
| `message` | **Required**, up to 2000 characters |
| `level` | `debug` \| `info` \| `warn` \| `error`, default `info`. `warning`, `fatal`, `trace`… are accepted too |
| `source` | What emitted it, up to 100 characters |
| `data` | Any JSON, up to 16 KB |
| `at` | When it happened; defaults to when the server received it. Send it when you batch logs |
| `session` | The session it belongs to; falls back to `?session=` in the URL |

Response `201`: `{ "created": 3, "skipped": 0 }`

### `GET /projects/{id}/logs`

Newest first, by `at`. Filters:
- `level=warn`: `warn` **and above** (`warn`, `error`).
- `source=`, `session=`.
- `q=`: search in `message`.
- `since=`, `until=` (by `at`).
- `order=`, `limit=`, `cursor=`.

### `DELETE /projects/{id}/logs?before=<time>`

Deletes logs older than the given time. **Without `before`, deletes all the project's logs.** Response: `{ "deleted": 120 }`.

---

## 7. Files

Store real files (PDFs, images, spreadsheets, drawings, CSV…) in a project, optionally attached to a session. Files are private: only the account owner can download them. Users can also upload and view them in the project's **File** tab on brain.lenote.dev.

### `POST /projects/{id}/files[?session=<key>]`

Send `multipart/form-data` with each file in a `file` field (up to 10 per request). Optional fields:

| Field | |
|---|---|
| `session` | Session key to attach the files to (or `?session=`). Created if missing |
| `kind` | Your label, e.g. `report`, `screenshot` (≤ 100 characters) |
| `note` | A short note (≤ 1000 characters) |

`kind` and `note` apply to every file in the request. The name comes from the uploaded file name (path and odd characters removed, up to 200 characters). Send an `Idempotency-Key` to resend safely after a network error: files already stored are not stored twice.

```bash
curl -X POST "https://lenote.dev/api/brain/projects/cm4x…/files?session=20261205-0930" \
  -H "Authorization: Bearer $LENOTE_KEY" -H "Idempotency-Key: export-42" \
  -F "file=@bao-cao.pdf" -F "file=@mat-bang.png" -F "kind=report"
```

```json
{
  "created": 2, "skipped": 0,
  "files": [
    { "id": "cm5f…", "name": "bao-cao.pdf", "mime": "application/pdf", "size": 182044, "sha256": "9f2c…",
      "kind": "report", "note": null, "session": "20261205-0930", "createdAt": "2026-12-05T02:30:00.000Z" }
  ]
}
```

A file over 25 MB answers `413 too_large`. Going over the file count or storage quota answers `403 quota_exceeded`.

### `GET /projects/{id}/files`

Files, newest first. Filter with `session=`, `kind=`, `q=` (name), `since=`, `until=`; paginated like other lists.

### `GET /projects/{id}/files/{fileId}`, `GET …/{fileId}/content`, `DELETE …/{fileId}`

- `GET …/{fileId}`: the file's metadata (like one item of `files` above).
- `GET …/{fileId}/content`: the bytes, always as an `attachment`. The `X-Content-SHA256` header lets you verify the download.
- `DELETE …/{fileId}`: delete it (`204`). Deleting a session or project deletes its files too.

---

## 8. Memories (long-term memory for AI)

What agents should remember between sessions: decisions, conventions, preferences, facts about a project. A memory belongs to one project, or is **shared** by all projects (`project` empty or `"global"`). Users view and edit them on the **Memory** page of brain.lenote.dev.

**How an agent should use them:**
1. When starting work on a project, read `GET /projects/{id}/memories`. It returns the project's memories and the shared ones, **pinned first**. Replaced memories, and shared rules this project has its own version of, are left out.
2. Before answering a question about the project, call `GET /projects/{id}/recall?q=…`. When a result is a decision tree, walk it with `GET /memories/{id}/tree?format=text&q=<the case>`.
3. When something worth remembering long-term is learned (not a detail of one chat turn), write it with `POST /projects/{id}/memories`, or `POST /memories` for a shared one. Read `similar` in the response to avoid duplicates.
4. Use one `key` per topic, e.g. `"beam-naming"`. Writing the same `key` again **updates** that memory instead of adding a copy.
5. Link a decision to its **reasons** (`causes`). When a decision changes, use `/replace`, which links the new version `supersedes` the old one.

### `POST /memories`

```json
{
  "title": "Đặt tên dầm D{rộng}x{cao}",
  "content": "Dầm đặt tên `D{b}x{h}` theo mm, ví dụ `D300x700`.",
  "kind": "convention",
  "tags": ["revit", "ket-cau"],
  "pinned": true,
  "project": "cm4x…",
  "session": "20261205-0930",
  "key": "beam-naming",
  "source": "claude-code"
}
```

| Field | |
|---|---|
| `title` | Required, ≤ 200 characters |
| `content` | Required, Markdown, ≤ 8000 characters |
| `kind` | Free, e.g. `note` (default), `decision`, `convention`, `preference`, `fact`, `todo` |
| `tags` | Up to 10, lower-cased |
| `pinned` | Pinned memories always come first |
| `project` | Project id, or empty / `"global"` for a shared memory |
| `session` | Key of the session where this was learned (needs `project`) |
| `key` | Stable key within the project (or among shared memories). Sending the same `key` again updates that memory |
| `source` | Name of the tool or agent writing it |

Answers `201` with `{ "memory": …, "created": true, "similar": […] }` when created, `200` with `"created": false` when a `key` matched and the memory was updated. On update, fields not sent (`kind`, `tags`, `pinned`, `session`, `source`) are **kept**.

`POST /projects/{id}/memories` takes the same body without `project`.

**Near duplicates:** on create, `similar` lists up to 3 memories with a similar title (same project or shared; a shared memory is compared with all memories). Each is `{ "id", "title", "kind", "project", "score" }`, `score` from 0.6 to 1. When it is not empty, merge into the existing memory (`PATCH`, or `/replace` below) and delete the new one, after asking the user. To check before writing: `GET /memories/similar?title=<title>[&project=<id>]` → `{ "similar": [...] }`.

### `GET /memories`, `GET /projects/{id}/memories`

| Parameter | |
|---|---|
| `project=<id>` | That project's memories and the shared ones. Add `shared=false` for the project's only |
| `project=global` | Shared memories only |
| `q=` | Search titles, content and tags |
| `kind=`, `tag=`, `pinned=true` | Filters |
| `since=`, `until=` | By last update |
| `unreviewed=true` | Only memories written by a tool (`source` set) that the user has not reviewed since their last change |
| `stale=true` | Only memories neither changed nor reviewed for 90 days |
| `superseded=` | `exclude` (default): leave out replaced memories. `include`: include them. `only`: only them |
| `limit=`, `cursor=` | Pagination |

Each memory also has `unreviewed`, `stale`, `reviewedAt`, `supersededBy` (`{ id, title }` or `null`), `overrides` and `overriddenIn` (see `/override`).

Without `project`, `GET /memories` returns all memories. Order: pinned first, then most recently updated.

### `GET /memories/{id}`, `PATCH /memories/{id}`, `DELETE /memories/{id}`

`PATCH` takes any of `title`, `content`, `kind`, `tags`, `pinned`, `project`. Changing `project` moves the memory to another project (or makes it shared with `"global"`). If the target already has a memory with the same `key`, it answers `409 key_taken`.

A `PATCH` through the API does **not** count as the user reviewing it: a memory changed by a tool stays unreviewed. Only the user editing it, or clicking "Đã xem" (Reviewed) on brain.lenote.dev, marks it reviewed.

### `POST /memories/{id}/replace`: replace with a newer version

Use it when a decision changes: unlike overwriting, it keeps the history of why it changed. Body: `{ "title", "content", "kind"?, "tags"?, "source"? }`; omitted fields come from the old version. The new memory:

- takes the old one's project, session, `key` and pin;
- takes the old one's place in decision trees (`branch` links in and out);
- gets copies of the `causes` links into the old one, so it keeps its reasons;
- is linked `supersedes` to the old one.

The old memory stays as history, unpinned and without `key`. It is then left out of default lists and ranked last by recall. Answers `201 { "memory": <new>, "replaced": "<old id>" }`, or `409` if the old one was already replaced (replace the newer version instead).

### `POST /memories/{id}/override`: a project's own version of a shared rule

Use it when one project follows a different rule than the shared one, e.g. the shared rule says "units are mm" but this project uses cm. Body: `{ "project", "title", "content", "kind"?, "tags"?, "source"? }`, where `{id}` is a shared memory. The API creates, in that project, a memory with the same `key` as the shared one (giving the shared one a key if it has none). From then on, **in that project**:

- `GET /projects/{id}/memories` (and `GET /memories?project=<id>`) return the project's version, not the shared rule;
- `/recall?project=<id>` returns the project's version where the shared rule would have appeared.

Other projects keep using the shared rule. Calling it again updates the project's version. Answers `201` when created, `200` when updated, `400 not_shared` if `{id}` is not a shared memory.

Same result another way: `POST /projects/{id}/memories` with the shared rule's `key`.

Memories in responses carry:
- `overrides`: the shared rule this one stands in for, `{ id, title }` or `null`;
- `overriddenIn`: on a shared rule, the projects with their own version, `[{ id, project }]`.

Deleting a project deletes its memories. Deleting a session keeps its memories (they just lose the session). Merging projects moves memories to the target; any whose `key` clashes with the target's loses its `key`.

### Links between memories

Memories link into **chains of reasons** and **decision trees**, so an agent knows not only "what the rule is" but also "why" and "which branch applies when". A link goes `from → to` with a `relation`:

| `relation` | Reads as | Used for |
|---|---|---|
| `causes` | `from` **leads to** `to` (`to` exists **because of** `from`) | Reasons for a decision, its consequences |
| `supersedes` | `from` **replaces** `to` | A new decision replacing an old one, which is kept as history |
| `branch` | `to` is a **branch** of `from`, with a `condition` | Decision trees: `from` is the question, each branch has a condition (`nhịp > 9 m`) |
| `related` | related | Anything else |

`condition` (≤ 200 characters) is for `branch` only. It is free text; numeric conditions such as `nhịp > 9 m` or `6 m < nhịp ≤ 9 m` are evaluated by the tree walk below.

**Link while creating a memory:** add `links` to the body of `POST /memories` (up to 20). `{ "to": <id> }` means new memory → `<id>`; `{ "from": <id> }` means `<id>` → new memory:

```json
{
  "title": "Dầm nhịp > 9 m tăng lên D300x800",
  "content": "…",
  "kind": "decision",
  "key": "long-span",
  "links": [
    { "from": "cm…grid", "relation": "causes" },
    { "to": "cm…old-rule", "relation": "supersedes" },
    { "from": "cm…beam-section", "relation": "branch", "condition": "nhịp > 9 m" }
  ]
}
```

| | |
|---|---|
| `GET /memories/{id}/links` | `{ "out": [...], "in": [...] }`, each link with the memory at its other end |
| `POST /memories/{id}/links` | One link `{ "to"|"from", "relation", "condition"? }` or `{ "links": [...] }`. Answers `201 { "links": [...] }`. Sending an existing link again only updates its `condition` |
| `DELETE /memories/{id}/links/{linkId}` | `204` |

A memory cannot link to itself (`400`). Ids that are not yours answer `404`. Up to 20,000 links per account. Deleting a memory deletes its links.

### `GET /memories/{id}/trace`: why, what it leads to, is it still current

```json
{
  "why":     [{ "id": "…", "depth": 1, "via": "branch", "condition": "nhịp > 9 m", "parent": "<id>", "memory": { "id": "…", "title": "Chọn tiết diện dầm theo nhịp", "kind": "decision", … } }],
  "leadsTo": [{ "id": "…", "depth": 1, "via": "causes", "condition": null, "parent": "<id>", "memory": { … } }],
  "current": { "id": "…", "title": "…" }
}
```

`why` follows `causes` and `branch` backwards, `leadsTo` follows `causes` forwards, up to 6 steps. `parent` says which step each one hangs from, to redraw the chain. A non-null `current` means this memory **was replaced**: use `current` (the newest in its `supersedes` chain).

### `GET /memories/{id}/tree`: decision tree

```json
{ "tree": { "memory": { "id": "…", "title": "Chọn tiết diện dầm theo nhịp", "excerpt": "…" }, "branches": [
  { "condition": "nhịp > 9 m", "node": { "memory": { … "title": "Dầm nhịp > 9 m tăng lên D300x800" }, "branches": [
    { "condition": "có tải tập trung lớn", "node": { "memory": { … }, "branches": [] } } ] } },
  { "condition": "nhịp ≤ 6 m", "node": { "memory": { … "title": "Dầm D200x400" }, "branches": [] } }
] }, "issues": [] }
```

To walk the tree, pick at each level the branch whose `condition` fits the case, until a node with no branches (the conclusion).

**Walk it for a case: `GET /memories/{id}/tree?q=<the case, in words>`.** Brain walks the tree for that case and finds the nodes matching its words:

```
GET /memories/{id}/tree?q=nhịp 9.6 m, có tải tập trung lớn
→ { "tree": …, "issues": [],
    "walk": { "steps": [ { "condition": "nhịp > 9 m", "by": "number", "memory": { "id": "…", "title": "Dầm nhịp > 9 m tăng lên D300x800" } },
                         { "condition": "có tải tập trung lớn", "by": "words", "memory": { … "title": "Kiểm tra võng L/400 …" } } ],
              "done": true, "end": { … }, "options": [] },
    "matches": [ { "memory": { … }, "conditions": ["nhịp > 9 m", "có tải tập trung lớn"] } ] }
```

At each level Brain picks a branch, in this order:
1. `by: "number"`: a numeric condition (`nhịp > 9 m`, `6 m < nhịp ≤ 9 m`, `cao = 3.6`) checked against the value the case gives, taken from the word before the number ("nhịp 9.6 m" → nhịp = 9.6).
2. `by: "words"`: a word condition with at least half its words in the case (diacritics ignored). A negative branch ("không có dầm phụ" = "no secondary beam") only matches when the case is negative too (`không`, `ko`, `chưa`, `no`, `not`, `without`).
3. `by: "otherwise"`: the single "otherwise" / negative branch (`ngược lại`, `còn lại`, `trường hợp khác`, `otherwise`, `else`, `default`), when the case talks about that level but no other branch matches.

When nothing decides, it stops: `done: false`, and `options` are the conditions to ask about. `matches` are the nodes whose title, content or conditions on the way contain the case's words, with the conditions from the root. A branch looping back to a node already on the path has `"cycle": true` and stops there. `GET /memories/trees` lists the memories that start a tree (have branches and are no one's branch).

#### Where a tree can send a case down the wrong branch: `issues`

`/tree` also returns `issues`: places in the tree where an AI could pick the wrong branch. Each is `{ "kind", "message", "path", "at" }`, where `at` is the title of the node whose branches have the problem and `message` is in Vietnamese. Kinds:

| `kind` | Meaning |
|---|---|
| `overlap` | Two branches both hold for some case, e.g. `nhịp > 9 m` and `nhịp ≥ 8 m` both hold when span > 9 m |
| `gap` | Values no branch takes, e.g. "no branch for span ≤ 6 m". Checked only when every condition is numeric about one quantity and there is no "otherwise" branch |
| `duplicate` | Two branches with the same condition |
| `unconditioned` | A branch without a condition |
| `mixed` | Sibling branches test different quantities. Split them into levels, one quantity per level |
| `cycle` | A branch loops back to a node above |

With `format=text` they are listed under "Cần xem lại trong cây" (to review in the tree). The tree page shows them as well.

#### `?format=text`: the tree as compact text

`format=text` returns the tree as plain text (`text/plain`) instead of JSON: about half the size, about a quarter with `notes=false`, handy for a prompt. One line per branch, `condition → title`, with the first words of each node under it:

```
Chọn tiết diện dầm theo nhịp
│ Cây quyết định: chọn tiết diện dầm chính theo nhịp L.
├─ nhịp > 9 m → Dầm nhịp > 9 m tăng lên D300x850
│  │ Sau thẩm tra 05/12: tăng chiều cao lên 850 để đủ võng.
│  └─ có tải tập trung lớn → Kiểm tra võng L/400 và đặt sườn gia cường
├─ 6 m < nhịp ≤ 9 m → Dầm D250x600
│  ├─ có dầm phụ gác lên → Thêm thép đai dày ở vị trí dầm phụ gác
│  └─ không có dầm phụ → Bố trí thép theo bản vẽ điển hình
└─ nhịp ≤ 6 m → Dầm D200x400
```

- `notes=false`: conditions and titles only.
- `ids=true`: `[id]` after each title, to call `GET /memories/{id}` next.
- With `q=`, a last line gives the walk for that case, e.g. `Trường hợp “nhịp 12 m”: nhịp > 9 m ⇒ Dầm nhịp > 9 m tăng lên D300x850 (dừng: trường hợp chưa nói “có tải tập trung lớn”)` ("Case …: … ⇒ … (stopped: the case does not say …)").

### `GET /memories/path?from=<id>&to=<id>`: how two memories connect

Returns the cheapest path: through links first, then shared tags, then a shared project. Each step has a `node` (memory, tag `#…` or project) and `via` (the hop taken: `{ "type": "link", "relation", "forward", "condition" }`, `{ "type": "tag", "tag" }` or `{ "type": "project" }`). Answers `{ "path": null }` when they do not connect.

### `GET /recall?q=<question>[&project=<id>][&limit=]`: ask Brain

Also as `GET /projects/{id}/recall?q=`. Returns the memories that answer the question, most relevant first:

1. Memories whose words match the question (title weighs most, then tags, then content; diacritics ignored).
2. Memories linked to those through links or shared tags, scoring less with each step. So "dầm nhịp 9.6 m dùng tiết diện gì" ("which section for a 9.6 m span beam") also brings the decision tree's branches, the reason (column grid changed) and the consequence (lowered ceiling).
3. Replaced memories are ranked last and carry `supersededBy`.

```json
{ "results": [
  { "memory": { …as GET /memories/{id}… }, "score": 2.13, "reason": "linked",
    "path": [{ "id": "…", "via": null, "node": { "type": "memory", "label": "Chọn tiết diện dầm theo nhịp", … } },
             { "id": "…", "via": { "type": "link", "relation": "branch", "forward": true, "condition": "nhịp > 9 m" }, "node": { … } }],
    "supersededBy": null, "alsoIn": 0, "tree": false, "treeRoot": { "id": "…", "title": "Chọn tiết diện dầm theo nhịp" } }
] }
```

- `reason`: `match` (matched directly) or `linked` (reached through `path`).
- `alsoIn`: how many copies with the same title and content in other projects were folded into this result.
- `tree`: `true` when the memory has branches below it.
- `treeRoot`: when the memory is a branch of a larger tree, that tree's root (`{ id, title }`), else `null`. Walk from the root to be sure this branch fits the case.

With `project`, only that project's memories and the shared ones are considered, and the project's own versions stand in for shared rules (see `/override`). `limit` is 1 to 30, default 12.

### Brain's own MCP server: `/api/brain/mcp`

Brain has its own MCP server, separate from Lenote's (`/api/mcp`). Signing in is required. Two ways to connect:

- **Claude Code with an API key** (create one at lenote.dev → Settings → MCP & API):
  ```bash
  claude mcp add --transport http brain https://lenote.dev/api/brain/mcp --header "Authorization: Bearer <API key>"
  ```
- **Claude.ai, Claude Desktop, Cursor, VS Code with OAuth:** add a connector with the URL `https://lenote.dev/api/brain/mcp`. The app opens Lenote for you to sign in and allow access.

Tools:

| Tool | Does |
|---|---|
| `recall` | Finds the rules for a question. `question`, `project` (id or name), `limit` |
| `tree` | The decision tree as text, with ids, what to review in it, and the walk for `case` |
| `memory` | One memory in full, with its state (replaced, unreviewed, project's own version) |
| `remember` | Writes or updates a memory (`title`, `content`, `kind`, `tags`, `project`, `key`, `pinned`) and reports near duplicates. Memories written through MCP have `source: "mcp"` and show as unreviewed |
| `projects` | Lists projects with their ids |

The server sends the AI its usage instructions, and every tool result spells out the rules: do not use replaced rules, say when a rule is unreviewed, ask when the case lacks what a branch needs, cite ids. Tool results are in Vietnamese.

---

## 9. Suggested flow for a Revit add-in

```
Open a .rvt file
  └─ POST /resolve  { fingerprints: [revit:uid…, revit:cloud…, revit:number…, path…], name: <file name> }
       → keep project.id in memory for the open file

Start a chat session
  └─ sessionKey = new UUID (or yyyy-MM-dd-HHmm)
  └─ (optional) GET /projects/{id}/records?kind=status&limit=1
                GET /projects/{id}/sessions?limit=1  → add to the AI's context

Each question and answer
  └─ POST /projects/{id}/sessions/{sessionKey}   [user msg, assistant msg, tool calls]
       Idempotency-Key: <uuid of this turn>

Add-in logs
  └─ queue them; every 5–10 seconds or at 100 lines
     POST /projects/{id}/logs   (with "at" on each line)

Before the AI answers a technical question
  └─ GET /projects/{id}/recall?q=<question>&limit=5
       → a result with tree: true or a treeRoot:
         GET /memories/{root}/tree?format=text&q=<the case>   → put the text in the prompt
       → drop results with supersededBy; for unreviewed ones the AI must say they are unreviewed

The user settles a decision or convention
  └─ POST /projects/{id}/memories  { title, content, kind: "decision", key: "<topic>", source: "revit-addin" }
       → non-empty similar: ask the user whether to merge

End the session
  └─ PATCH /projects/{id}/sessions/{sessionKey}  { "ended": true, "title": "…" }
```

Implementation notes:
- Send on a **background thread**; never block Revit's UI. On network errors keep the data queued and retry later **with the same `Idempotency-Key`**.
- On `401`, refresh the token once (see oauth-desktop.md) and resend. On `403 quota_exceeded`, stop sending and tell the user.
- Never put passwords or tokens in records or logs.

### curl examples

```bash
TOKEN=lnt_...
curl -s https://lenote.dev/api/brain/resolve -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"fingerprints":["revit:uid:5f3a9c21"],"name":"Nhà phố Q7"}'

curl -s "https://lenote.dev/api/brain/projects/$PROJECT/sessions/2026-12-05-01" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -H "Idempotency-Key: $(uuidgen)" \
  -d '[{"kind":"chat","role":"user","content":"Vẽ cột trục A-D"},{"kind":"chat","role":"assistant","content":"Đã vẽ 12 cột"}]'

curl -s "https://lenote.dev/api/brain/projects/$PROJECT/logs?level=warn" -H "Authorization: Bearer $TOKEN"

# Ask Brain within a project, then walk a decision tree for a case
curl -s -G "https://lenote.dev/api/brain/projects/$PROJECT/recall" -H "Authorization: Bearer $TOKEN" \
  --data-urlencode "q=dầm nhịp 9.6 m dùng tiết diện gì"
curl -s -G "https://lenote.dev/api/brain/memories/$TREE/tree" -H "Authorization: Bearer $TOKEN" \
  --data-urlencode "format=text" --data-urlencode "q=nhịp 9.6 m, có tải tập trung"

# Write a decision (the same key updates it)
curl -s "https://lenote.dev/api/brain/projects/$PROJECT/memories" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"title":"Dầm nhịp > 9 m dùng D300x850","content":"Sau thẩm tra 05/12: đủ võng.","kind":"decision","key":"long-span","source":"revit-addin"}'
```

---

## 10. Instructions for an AI assistant using Brain while it works

Paste this into `CLAUDE.md`, `AGENTS.md` or the assistant's instructions, after adding the MCP server `brain` (section 8):

```
## Lenote Brain (MCP server "brain")
- Before a technical decision, or when answering about the project's conventions: call `recall` with the question and project "<project name>".
- When a result is a decision tree (or a branch of one): call `tree` with the root id and a `case` describing the situation, with numbers and units.
- Never use replaced memories. Say so when a memory is unreviewed. When the tree stops for lack of facts, ask; do not guess.
- When I settle a decision or convention: call `remember` (with the project and a fixed key). If it reports similar memories, ask me whether to merge.
- Cite the ids of the memories you used.
```
