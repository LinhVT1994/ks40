/*
 * Lenote Brain: pure checks for what clients send. No database here, so it is unit-tested directly.
 * Every parser returns { ok: true, value } or { ok: false, error } with an error a client developer can act on.
 */

export const BRAIN_LIMITS = {
  bodyBytes: 2 * 1024 * 1024,
  recordBytes: 256 * 1024,
  recordsPerRequest: 100,
  logsPerRequest: 500,
  logMessageChars: 2000,
  logDataBytes: 16 * 1024,
  fingerprints: 20,
  fingerprintChars: 300,
  nameChars: 120,
  statusChars: 40,
  kindChars: 40,
  sourceChars: 100,
  sessionKeyChars: 200,
  titleChars: 200,
  idempotencyKeyChars: 200,
  pageDefault: 50,
  pageMax: 200,
  /** Per user. */
  projects: 200,
  records: 20_000,
  recordBytesTotal: 200 * 1024 * 1024,
  logs: 200_000,
  /** Files: per file, per request, and per user. */
  fileBytes: 25 * 1024 * 1024,
  filesPerRequest: 10,
  files: 2_000,
  fileBytesTotal: 1024 * 1024 * 1024,
  fileNameChars: 200,
  noteChars: 1000,
  /** Memories: per user, and per memory. */
  memories: 5_000,
  memoryChars: 8_000,
  memoryTags: 10,
  tagChars: 40,
  memoryKeyChars: 200,
  memoryLinks: 20_000,
  linksPerRequest: 20,
  conditionChars: 200,
} as const;

export const BRAIN_LOG_RETENTION_DAYS = 90;

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };
const ok = <T>(value: T): Parsed<T> => ({ ok: true, value });
const fail = (error: string): Parsed<never> => ({ ok: false, error });

export const LOG_LEVELS = ['DEBUG', 'INFO', 'WARN', 'ERROR'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const byteLength = (s: string) => new TextEncoder().encode(s).length;

/** A single-line label: trimmed, inner whitespace collapsed, no control characters. */
function cleanLine(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const s = v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return s && s.length <= max ? s : null;
}

/** An optional label: undefined/null/"" mean none; anything else must be valid. */
function optLine(v: unknown, max: number, field: string): Parsed<string | null> {
  if (v === undefined || v === null || v === '') return ok(null);
  const s = cleanLine(v, max);
  return s === null ? fail(`${field} must be a string of 1 to ${max} characters`) : ok(s);
}

/* ── Projects ─────────────────────────────────────────────────── */

export function parseProjectName(v: unknown): Parsed<string | null> {
  return optLine(v, BRAIN_LIMITS.nameChars, 'name');
}

export function parseProjectStatus(v: unknown): Parsed<string | null> {
  return optLine(v, BRAIN_LIMITS.statusChars, 'status');
}

/** Fingerprints in the order sent (most reliable first), without duplicates. */
export function parseFingerprints(v: unknown, { required }: { required: boolean }): Parsed<string[]> {
  if (v === undefined || v === null) return required ? fail('fingerprints is required: a list of 1 to 20 strings') : ok([]);
  if (!Array.isArray(v)) return fail('fingerprints must be a list of strings');
  if (v.length > BRAIN_LIMITS.fingerprints) return fail(`fingerprints may list at most ${BRAIN_LIMITS.fingerprints} values`);
  const out: string[] = [];
  for (const f of v) {
    if (typeof f !== 'string') return fail('each fingerprint must be a string');
    const s = f.trim();
    if (!s || s.length > BRAIN_LIMITS.fingerprintChars) return fail(`each fingerprint must be 1 to ${BRAIN_LIMITS.fingerprintChars} characters`);
    if (!out.includes(s)) out.push(s);
  }
  if (required && out.length === 0) return fail('fingerprints must list at least one value');
  return ok(out);
}

export type ResolveInput = { fingerprints: string[]; name: string | null };

export function parseResolve(body: unknown): Parsed<ResolveInput> {
  if (!isPlainObject(body)) return fail('Body must be a JSON object');
  const fp = parseFingerprints(body.fingerprints, { required: true });
  if (!fp.ok) return fp;
  const name = parseProjectName(body.name);
  if (!name.ok) return name;
  return ok({ fingerprints: fp.value, name: name.value });
}

export type ProjectCreate = { name: string; status: string | null; fingerprints: string[] };

export function parseProjectCreate(body: unknown): Parsed<ProjectCreate> {
  if (!isPlainObject(body)) return fail('Body must be a JSON object');
  const name = parseProjectName(body.name);
  if (!name.ok) return name;
  if (!name.value) return fail('name is required');
  const status = parseProjectStatus(body.status);
  if (!status.ok) return status;
  const fp = parseFingerprints(body.fingerprints, { required: false });
  if (!fp.ok) return fp;
  return ok({ name: name.value, status: status.value, fingerprints: fp.value });
}

export type ProjectPatch = { name?: string; status?: string | null };

export function parseProjectPatch(body: unknown): Parsed<ProjectPatch> {
  if (!isPlainObject(body)) return fail('Body must be a JSON object');
  const out: ProjectPatch = {};
  if ('name' in body) {
    const name = parseProjectName(body.name);
    if (!name.ok) return name;
    if (!name.value) return fail('name cannot be empty');
    out.name = name.value;
  }
  if ('status' in body) {
    const status = parseProjectStatus(body.status);
    if (!status.ok) return status;
    out.status = status.value;
  }
  if (!('name' in out) && !('status' in out)) return fail('Send name and/or status');
  return ok(out);
}

/** The project a fingerprint list points at: none, exactly one, or several (which the user must sort out). */
export function resolveOutcome(matches: { projectId: string }[]): { kind: 'none' } | { kind: 'one'; projectId: string } | { kind: 'conflict'; projectIds: string[] } {
  const ids = [...new Set(matches.map(m => m.projectId))];
  if (ids.length === 0) return { kind: 'none' };
  if (ids.length === 1) return { kind: 'one', projectId: ids[0] };
  return { kind: 'conflict', projectIds: ids };
}

/* ── Sessions ─────────────────────────────────────────────────── */

export function parseSessionKey(v: unknown): Parsed<string> {
  const s = cleanLine(v, BRAIN_LIMITS.sessionKeyChars);
  return s === null ? fail(`session must be a string of 1 to ${BRAIN_LIMITS.sessionKeyChars} characters`) : ok(s);
}

/** A session key from a URL segment, which may still be percent-encoded; falls back to the raw text. */
export function decodeSegment(raw: string): string {
  try { return decodeURIComponent(raw); } catch { return raw; }
}

export type SessionPatch = { title?: string | null; ended?: boolean };

export function parseSessionPatch(body: unknown): Parsed<SessionPatch> {
  if (!isPlainObject(body)) return fail('Body must be a JSON object');
  const out: SessionPatch = {};
  if ('title' in body) {
    const t = optLine(body.title, BRAIN_LIMITS.titleChars, 'title');
    if (!t.ok) return t;
    out.title = t.value;
  }
  if ('ended' in body) {
    if (typeof body.ended !== 'boolean') return fail('ended must be true or false');
    out.ended = body.ended;
  }
  if (!('title' in out) && !('ended' in out)) return fail('Send title and/or ended');
  return ok(out);
}

/* ── Records ──────────────────────────────────────────────────── */

export type RecordInput = { kind: string | null; data: Record<string, unknown>; size: number };

/**
 * One JSON object, or a list of them, stored as sent. A top-level string `kind` becomes the record's
 * label for filtering; the object itself is kept whole, `kind` included.
 */
export function parseRecords(body: unknown): Parsed<RecordInput[]> {
  const items = Array.isArray(body) ? body : [body];
  if (items.length === 0) return fail('Send a JSON object or a non-empty list of objects');
  if (items.length > BRAIN_LIMITS.recordsPerRequest) return fail(`At most ${BRAIN_LIMITS.recordsPerRequest} records per request`);
  const out: RecordInput[] = [];
  for (const [i, item] of items.entries()) {
    const at = Array.isArray(body) ? ` (item ${i})` : '';
    if (!isPlainObject(item)) return fail(`Each record must be a JSON object${at}`);
    const size = byteLength(JSON.stringify(item));
    if (size > BRAIN_LIMITS.recordBytes) return fail(`A record may be at most ${BRAIN_LIMITS.recordBytes / 1024} KB${at}`);
    let kind: string | null = null;
    if (item.kind !== undefined && item.kind !== null) {
      kind = cleanLine(item.kind, BRAIN_LIMITS.kindChars);
      if (kind === null) return fail(`kind must be a string of 1 to ${BRAIN_LIMITS.kindChars} characters${at}`);
    }
    out.push({ kind, data: item, size });
  }
  return ok(out);
}

/* ── Logs ─────────────────────────────────────────────────────── */

export type LogInput = {
  level: LogLevel;
  message: string;
  source: string | null;
  data: unknown;
  at: Date;
  session: string | null;
};

const LEVEL_ALIASES: Record<string, LogLevel> = {
  debug: 'DEBUG', trace: 'DEBUG', verbose: 'DEBUG',
  info: 'INFO', information: 'INFO',
  warn: 'WARN', warning: 'WARN',
  error: 'ERROR', fatal: 'ERROR', critical: 'ERROR',
};

export function parseLevel(v: unknown): LogLevel | null {
  return typeof v === 'string' ? LEVEL_ALIASES[v.trim().toLowerCase()] ?? null : null;
}

/** The levels at or above `min`, for "?level=warn gives warnings and errors". */
export function levelsFrom(min: LogLevel): LogLevel[] {
  return LOG_LEVELS.slice(LOG_LEVELS.indexOf(min));
}

const FUTURE_SLACK_MS = 24 * 3600_000;

export function parseLogs(body: unknown, now = new Date()): Parsed<LogInput[]> {
  const items = Array.isArray(body) ? body : [body];
  if (items.length === 0) return fail('Send a log object or a non-empty list of them');
  if (items.length > BRAIN_LIMITS.logsPerRequest) return fail(`At most ${BRAIN_LIMITS.logsPerRequest} log lines per request`);
  const out: LogInput[] = [];
  for (const [i, item] of items.entries()) {
    const at = Array.isArray(body) ? ` (item ${i})` : '';
    if (!isPlainObject(item)) return fail(`Each log line must be a JSON object${at}`);

    let level: LogLevel = 'INFO';
    if (item.level !== undefined && item.level !== null) {
      const l = parseLevel(item.level);
      if (!l) return fail(`level must be debug, info, warn or error${at}`);
      level = l;
    }
    if (typeof item.message !== 'string' || !item.message.trim()) return fail(`message is required${at}`);
    const message = item.message.trim();
    if (message.length > BRAIN_LIMITS.logMessageChars) return fail(`message may be at most ${BRAIN_LIMITS.logMessageChars} characters${at}`);

    const source = optLine(item.source, BRAIN_LIMITS.sourceChars, `source${at}`);
    if (!source.ok) return source;

    let data: unknown = null;
    if (item.data !== undefined && item.data !== null) {
      if (byteLength(JSON.stringify(item.data)) > BRAIN_LIMITS.logDataBytes) return fail(`data may be at most ${BRAIN_LIMITS.logDataBytes / 1024} KB${at}`);
      data = item.data;
    }

    let when = now;
    if (item.at !== undefined && item.at !== null) {
      const d = typeof item.at === 'string' || typeof item.at === 'number' ? new Date(item.at) : null;
      if (!d || Number.isNaN(d.getTime())) return fail(`at must be an ISO 8601 time${at}`);
      if (d.getTime() > now.getTime() + FUTURE_SLACK_MS) return fail(`at is too far in the future${at}`);
      when = d;
    }

    let session: string | null = null;
    if (item.session !== undefined && item.session !== null) {
      const s = parseSessionKey(item.session);
      if (!s.ok) return fail(`${s.error}${at}`);
      session = s.value;
    }
    out.push({ level, message, source: source.value, data, at: when, session });
  }
  return ok(out);
}

/* ── Requests ─────────────────────────────────────────────────── */

/** Idempotency-Key header: a retried request with the same key stores nothing new. */
export function parseIdempotencyKey(v: string | null): Parsed<string | null> {
  if (v === null) return ok(null);
  const s = v.trim();
  if (!s) return ok(null);
  if (s.length > BRAIN_LIMITS.idempotencyKeyChars || !/^[\x21-\x7e]+$/.test(s)) {
    return fail(`Idempotency-Key must be 1 to ${BRAIN_LIMITS.idempotencyKeyChars} visible ASCII characters`);
  }
  return ok(s);
}

/** The dedupe key of item `i` of a request: unique per request key, so a batch keeps all its items. */
export const dedupeKeyOf = (key: string | null, i: number) => (key ? `${key}:${i}` : null);

export type ListQuery = {
  limit: number;
  cursor: string | null;
  since: Date | null;
  until: Date | null;
  kind: string | null;
  session: string | null;
  level: LogLevel | null;
  source: string | null;
  q: string | null;
  /** ?where=a.b:value → the JSON path ["a","b"] equals "value" (or the number/boolean it spells). */
  where: { path: string[]; value: string | number | boolean | null } | null;
  order: 'asc' | 'desc';
};

function parseDateParam(v: string | null, field: string): Parsed<Date | null> {
  if (v === null || v === '') return ok(null);
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? fail(`${field} must be an ISO 8601 time`) : ok(d);
}

function whereValue(raw: string): string | number | boolean | null {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (raw === 'null') return null;
  if (/^-?\d+(\.\d+)?$/.test(raw) && raw.length < 16) return Number(raw);
  return raw;
}

export function parseListQuery(sp: URLSearchParams, { defaultOrder = 'desc' as 'asc' | 'desc' } = {}): Parsed<ListQuery> {
  const rawLimit = sp.get('limit');
  let limit: number = BRAIN_LIMITS.pageDefault;
  if (rawLimit !== null) {
    const n = Number(rawLimit);
    if (!Number.isInteger(n) || n < 1 || n > BRAIN_LIMITS.pageMax) return fail(`limit must be 1 to ${BRAIN_LIMITS.pageMax}`);
    limit = n;
  }
  const since = parseDateParam(sp.get('since'), 'since');
  if (!since.ok) return since;
  const until = parseDateParam(sp.get('until'), 'until');
  if (!until.ok) return until;

  const kind = optLine(sp.get('kind'), BRAIN_LIMITS.kindChars, 'kind');
  if (!kind.ok) return kind;
  const source = optLine(sp.get('source'), BRAIN_LIMITS.sourceChars, 'source');
  if (!source.ok) return source;
  let session: string | null = null;
  if (sp.get('session')) {
    const s = parseSessionKey(sp.get('session'));
    if (!s.ok) return s;
    session = s.value;
  }
  let level: LogLevel | null = null;
  if (sp.get('level')) {
    level = parseLevel(sp.get('level'));
    if (!level) return fail('level must be debug, info, warn or error');
  }
  const q = optLine(sp.get('q'), 200, 'q');
  if (!q.ok) return q;

  let where: ListQuery['where'] = null;
  const w = sp.get('where');
  if (w) {
    const colon = w.indexOf(':');
    const path = colon > 0 ? w.slice(0, colon).split('.') : [];
    if (colon <= 0 || path.length > 5 || path.some(p => !/^[A-Za-z0-9_-]{1,64}$/.test(p))) {
      return fail('where must look like field:value or a.b:value (letters, digits, _ and - in field names)');
    }
    where = { path, value: whereValue(w.slice(colon + 1)) };
  }

  const cursor = sp.get('cursor');
  if (cursor !== null && !/^[a-z0-9]{10,40}$/.test(cursor)) return fail('cursor is not valid');
  const order = sp.get('order');
  if (order !== null && order !== 'asc' && order !== 'desc') return fail('order must be asc or desc');

  return ok({
    limit, cursor, since: since.value, until: until.value, kind: kind.value, session, level,
    source: source.value, q: q.value, where, order: (order as 'asc' | 'desc' | null) ?? defaultOrder,
  });
}

/* ── Files ────────────────────────────────────────────────────── */

/**
 * A file name safe to store and show: the last path segment, no control or reserved characters,
 * at most fileNameChars (the extension is kept when it has to be shortened).
 */
export function cleanFileName(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? '';
  const s = base.normalize('NFC').replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '_').replace(/\s+/g, ' ').trim().replace(/^\.+/, '');
  if (!s) return 'file';
  if (s.length <= BRAIN_LIMITS.fileNameChars) return s;
  const dot = s.lastIndexOf('.');
  const ext = dot > 0 && s.length - dot <= 12 ? s.slice(dot) : '';
  return s.slice(0, BRAIN_LIMITS.fileNameChars - ext.length) + ext;
}

/** The extension used for the storage key: lower-case letters and digits only, "bin" otherwise. */
export function storageExtension(name: string): string {
  const m = /\.([a-zA-Z0-9]{1,10})$/.exec(name);
  return m ? m[1].toLowerCase() : 'bin';
}

/** A content type as sent, or application/octet-stream when missing or malformed. */
export function cleanMime(v: string | null | undefined): string {
  const t = (v ?? '').split(';')[0].trim().toLowerCase();
  return /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/.test(t) && t.length <= 100 ? t : 'application/octet-stream';
}

export type FileMeta = { kind: string | null; note: string | null };

/** The optional `kind` and `note` form fields sent with an upload. */
export function parseFileMeta(kind: unknown, note: unknown): Parsed<FileMeta> {
  const k = optLine(kind, BRAIN_LIMITS.kindChars, 'kind');
  if (!k.ok) return k;
  if (note !== undefined && note !== null && note !== '' && (typeof note !== 'string' || note.length > BRAIN_LIMITS.noteChars)) {
    return fail(`note must be a string of at most ${BRAIN_LIMITS.noteChars} characters`);
  }
  const n = typeof note === 'string' ? note.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim() : '';
  return ok({ kind: k.value, note: n || null });
}

/* ── Memories ─────────────────────────────────────────────────── */

/** kind, tags, pinned, session and source are null when not sent: a new memory takes the defaults, a keyed update keeps what it had. */
export type MemoryInput = {
  title: string;
  content: string;
  kind: string | null;
  tags: string[] | null;
  pinned: boolean | null;
  /** A project id, or null for a memory shared by all projects. */
  project: string | null;
  session: string | null;
  key: string | null;
  source: string | null;
  /** Links to existing memories, sent with the memory: see parseLinks (direction "out" = from this memory). */
  links: LinkInput[];
};
export type MemoryPatch = { title?: string; content?: string; kind?: string; tags?: string[]; pinned?: boolean; project?: string | null };

/** Markdown text: control characters other than tab and newline dropped, line ends normalised, trimmed. */
function cleanText(v: unknown, max: number, field: string): Parsed<string> {
  if (typeof v !== 'string') return fail(`${field} must be a string`);
  const s = v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim();
  if (!s) return fail(`${field} must not be empty`);
  if (s.length > max) return fail(`${field} may be at most ${max} characters`);
  return ok(s);
}

/** Tags: lower-case labels, without duplicates, in the order sent. */
export function parseTags(v: unknown): Parsed<string[]> {
  if (v === undefined || v === null) return ok([]);
  if (!Array.isArray(v)) return fail('tags must be a list of strings');
  const out: string[] = [];
  for (const t of v) {
    const s = cleanLine(t, BRAIN_LIMITS.tagChars);
    if (s === null) return fail(`each tag must be a string of 1 to ${BRAIN_LIMITS.tagChars} characters`);
    const low = s.toLowerCase().replace(/^#/, '');
    if (low && !out.includes(low)) out.push(low);
  }
  if (out.length > BRAIN_LIMITS.memoryTags) return fail(`a memory may have at most ${BRAIN_LIMITS.memoryTags} tags`);
  return ok(out);
}

/** The project a memory belongs to: an id, or "global" / null for one shared by all projects. */
export function parseScope(v: unknown): Parsed<string | null> {
  if (v === undefined || v === null || v === '' || v === 'global') return ok(null);
  if (typeof v !== 'string' || !/^[a-z0-9]{10,40}$/i.test(v)) return fail('project must be a project id, or "global"');
  return ok(v);
}

export function parseMemoryCreate(body: unknown): Parsed<MemoryInput> {
  if (!isPlainObject(body)) return fail('The body must be a JSON object: { "title": …, "content": … }');
  const title = cleanLine(body.title, BRAIN_LIMITS.titleChars);
  if (title === null) return fail(`title is required: a string of 1 to ${BRAIN_LIMITS.titleChars} characters`);
  const content = cleanText(body.content, BRAIN_LIMITS.memoryChars, 'content');
  if (!content.ok) return content;
  const kind = optLine(body.kind, BRAIN_LIMITS.kindChars, 'kind');
  if (!kind.ok) return kind;
  const tags = parseTags(body.tags);
  if (!tags.ok) return tags;
  if (body.pinned !== undefined && typeof body.pinned !== 'boolean') return fail('pinned must be true or false');
  const project = parseScope(body.project);
  if (!project.ok) return project;
  let session: string | null = null;
  if (body.session !== undefined && body.session !== null && body.session !== '') {
    if (!project.value) return fail('session needs a project: a shared memory belongs to no session');
    const k = parseSessionKey(body.session);
    if (!k.ok) return k;
    session = k.value;
  }
  const key = optLine(body.key, BRAIN_LIMITS.memoryKeyChars, 'key');
  if (!key.ok) return key;
  const source = optLine(body.source, BRAIN_LIMITS.sourceChars, 'source');
  if (!source.ok) return source;
  const links = parseLinks(body.links);
  if (!links.ok) return links;
  return ok({
    title, content: content.value, kind: kind.value?.toLowerCase() ?? null, tags: body.tags === undefined || body.tags === null ? null : tags.value,
    pinned: typeof body.pinned === 'boolean' ? body.pinned : null,
    project: project.value, session, key: key.value, source: source.value, links: links.value,
  });
}

export function parseMemoryPatch(body: unknown): Parsed<MemoryPatch> {
  if (!isPlainObject(body)) return fail('The body must be a JSON object');
  const out: MemoryPatch = {};
  if (body.title !== undefined) {
    const t = cleanLine(body.title, BRAIN_LIMITS.titleChars);
    if (t === null) return fail(`title must be a string of 1 to ${BRAIN_LIMITS.titleChars} characters`);
    out.title = t;
  }
  if (body.content !== undefined) {
    const c = cleanText(body.content, BRAIN_LIMITS.memoryChars, 'content');
    if (!c.ok) return c;
    out.content = c.value;
  }
  if (body.kind !== undefined) {
    const k = optLine(body.kind, BRAIN_LIMITS.kindChars, 'kind');
    if (!k.ok) return k;
    out.kind = k.value?.toLowerCase() ?? 'note';
  }
  if (body.tags !== undefined) {
    const t = parseTags(body.tags);
    if (!t.ok) return t;
    out.tags = t.value;
  }
  if (body.pinned !== undefined) {
    if (typeof body.pinned !== 'boolean') return fail('pinned must be true or false');
    out.pinned = body.pinned;
  }
  if (body.project !== undefined) {
    const p = parseScope(body.project);
    if (!p.ok) return p;
    out.project = p.value;
  }
  if (Object.keys(out).length === 0) return fail('Send at least one of: title, content, kind, tags, pinned, project');
  return ok(out);
}

/** "exclude" (default): only memories still in force; "include": also replaced ones; "only": only replaced ones. */
export type SupersededMode = 'exclude' | 'include' | 'only';
export type MemoryQuery = {
  project?: string | null; includeGlobal: boolean; tag: string | null; pinned: boolean;
  /** Written by a tool and not looked over since its last change. */
  unreviewed: boolean;
  /** Neither changed nor looked over for BRAIN_STALE_DAYS. */
  stale: boolean;
  superseded: SupersededMode;
};

/** A memory nobody changed or looked over for this long is "lâu chưa xem". */
export const BRAIN_STALE_DAYS = 90;

/**
 * Memory filters from the query string: ?project=<id> (that project's and shared ones; add ?shared=false for the
 * project's only), ?project=global (shared ones only), ?tag=, ?pinned=true, ?unreviewed=true, ?stale=true,
 * ?superseded=include|only (default: replaced memories are left out). No project: every memory.
 */
export function parseMemoryQuery(sp: URLSearchParams): Parsed<MemoryQuery> {
  const raw = sp.get('project');
  let project: string | null | undefined;
  if (raw !== null && raw !== '') {
    const p = parseScope(raw);
    if (!p.ok) return p;
    project = p.value;
  }
  const shared = sp.get('shared');
  if (shared !== null && shared !== 'true' && shared !== 'false') return fail('shared must be true or false');
  let tag: string | null = null;
  if (sp.get('tag')) {
    const t = parseTags([sp.get('tag')]);
    if (!t.ok) return t;
    tag = t.value[0] ?? null;
  }
  const pinned = sp.get('pinned');
  if (pinned !== null && pinned !== 'true' && pinned !== 'false') return fail('pinned must be true or false');
  const flags: Record<string, boolean> = {};
  for (const k of ['unreviewed', 'stale']) {
    const v = sp.get(k);
    if (v !== null && v !== 'true' && v !== 'false') return fail(`${k} must be true or false`);
    flags[k] = v === 'true';
  }
  const sup = sp.get('superseded') ?? 'exclude';
  if (sup !== 'exclude' && sup !== 'include' && sup !== 'only') return fail('superseded must be exclude, include or only');
  return ok({ project, includeGlobal: shared !== 'false', tag, pinned: pinned === 'true', unreviewed: flags.unreviewed, stale: flags.stale, superseded: sup });
}

/* ── Memory links ─────────────────────────────────────────────── */

export const MEMORY_RELATIONS = ['causes', 'supersedes', 'related', 'branch'] as const;
export type MemoryRelation = (typeof MEMORY_RELATIONS)[number];

/**
 * A link between this memory and another one. `direction` "out" (default) links this → other, "in" links
 * other → this, so a new memory can say both "this leads to X" and "this exists because of Y" (Y causes this).
 */
export type LinkInput = { other: string; relation: MemoryRelation; condition: string | null; direction: 'out' | 'in' };

const MEMORY_ID = /^[a-z0-9]{10,40}$/i;

export function parseLink(v: unknown): Parsed<LinkInput> {
  if (!isPlainObject(v)) return fail('a link must be an object: { "to": <memory id>, "relation": … } or { "from": <memory id>, "relation": … }');
  const to = v.to, from = v.from;
  if ((to === undefined) === (from === undefined)) return fail('a link needs exactly one of "to" and "from"');
  const other = to ?? from;
  if (typeof other !== 'string' || !MEMORY_ID.test(other)) return fail('to/from must be a memory id');
  if (typeof v.relation !== 'string' || !(MEMORY_RELATIONS as readonly string[]).includes(v.relation)) {
    return fail(`relation must be one of ${MEMORY_RELATIONS.join(', ')}`);
  }
  const condition = optLine(v.condition, BRAIN_LIMITS.conditionChars, 'condition');
  if (!condition.ok) return condition;
  if (condition.value && v.relation !== 'branch') return fail('only a "branch" link takes a condition');
  return ok({ other, relation: v.relation as MemoryRelation, condition: condition.value, direction: to !== undefined ? 'out' : 'in' });
}

export function parseLinks(v: unknown): Parsed<LinkInput[]> {
  if (v === undefined || v === null) return ok([]);
  if (!Array.isArray(v)) return fail('links must be a list');
  if (v.length > BRAIN_LIMITS.linksPerRequest) return fail(`at most ${BRAIN_LIMITS.linksPerRequest} links at once`);
  const out: LinkInput[] = [];
  for (const l of v) {
    const p = parseLink(l);
    if (!p.ok) return p;
    out.push(p.value);
  }
  return ok(out);
}

/** POST /memories/{id}/links takes one link or { "links": [...] }. */
export function parseLinkBody(body: unknown): Parsed<LinkInput[]> {
  if (isPlainObject(body) && 'links' in body) {
    const l = parseLinks(body.links);
    if (l.ok && !l.value.length) return fail('links is empty');
    return l;
  }
  const one = parseLink(body);
  return one.ok ? ok([one.value]) : one;
}

export type RecallQuery = { q: string; project: string | null; limit: number };

/** ?q=<question> (required) &project=<id> &limit=1..30 (default 12). */
export function parseRecallQuery(sp: URLSearchParams): Parsed<RecallQuery> {
  const q = (sp.get('q') ?? '').trim();
  if (!q) return fail('q (the question) is required');
  if (q.length > 500) return fail('q is at most 500 characters');
  const project = sp.get('project');
  if (project !== null && !MEMORY_ID.test(project)) return fail('project must be a project id');
  const rawLimit = sp.get('limit');
  const limit = rawLimit === null ? 12 : Number(rawLimit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 30) return fail('limit must be 1 to 30');
  return ok({ q, project, limit });
}
