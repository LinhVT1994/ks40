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
