/*
 * Files in a group's workspace (tab Tệp): what may be uploaded, how big, and the type each is served with. Pure,
 * shared by the upload route, the server and the panel.
 */

export const FILE_LIMITS = {
  /** One file. */
  maxBytes: 50 * 1024 * 1024,
  /** Files in one group. */
  perSpace: 300,
  /** Bytes in one group. */
  spaceBytes: 2 * 1024 * 1024 * 1024,
  /** Uploads by one member per hour. */
  perHour: 60,
  name: 200,
} as const;

/** Programs and pages a browser or an OS would run: never stored, whatever they are called. */
const BLOCKED = new Set([
  'exe', 'msi', 'bat', 'cmd', 'com', 'scr', 'pif', 'cpl', 'dll', 'sys', 'ps1', 'psm1', 'vbs', 'vbe', 'js', 'mjs', 'jse', 'wsf', 'wsh', 'hta',
  'jar', 'apk', 'app', 'dmg', 'pkg', 'deb', 'rpm', 'sh', 'command', 'lnk', 'reg', 'html', 'htm', 'xhtml', 'shtml', 'svg', 'svgz', 'xml', 'php',
]);

/** Types Lenote names; any other file is served as application/octet-stream. Always as a download. */
const MIME: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  csv: 'text/csv', txt: 'text/plain', md: 'text/markdown', json: 'application/json',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
  zip: 'application/zip', rar: 'application/vnd.rar', '7z': 'application/x-7z-compressed',
  dwg: 'image/vnd.dwg', dxf: 'image/vnd.dxf', ifc: 'application/x-step', rvt: 'application/octet-stream', rfa: 'application/octet-stream',
  mp4: 'video/mp4', mp3: 'audio/mpeg',
};

export const extOf = (name: string) => (/\.([a-z0-9]{1,10})$/i.exec(name)?.[1] ?? '').toLowerCase();

/** The name to keep: no folders, no control characters, at most FILE_LIMITS.name long (keeping the extension). */
export function cleanFileName(raw: string): string {
  const base = raw.replace(/\\/g, '/').split('/').pop() ?? '';
  // eslint-disable-next-line no-control-regex
  let name = base.replace(/[\u0000-\u001f\u007f"<>|*?:]/g, '').replace(/\s+/g, ' ').trim().replace(/^\.+/, '');
  if (name.length > FILE_LIMITS.name) {
    const ext = extOf(name);
    name = `${name.slice(0, FILE_LIMITS.name - ext.length - 2)}${ext ? `.${ext}` : ''}`;
  }
  return name || 'tep';
}

/** Why this file may not be uploaded, or null when it may. */
export function fileProblem(name: string, size: number): string | null {
  if (size <= 0) return 'Tệp đang trống.';
  if (size > FILE_LIMITS.maxBytes) return `Tệp tối đa ${formatBytes(FILE_LIMITS.maxBytes)}.`;
  // Every extension in the name: "a.pdf.exe" and "a.exe.pdf" alike.
  if (name.toLowerCase().split('.').slice(1).some(e => BLOCKED.has(e))) return 'Không nhận tệp chạy được (exe, script, html, svg…). Nén vào .zip nếu cần chia sẻ.';
  return null;
}

export const mimeOf = (name: string) => MIME[extOf(name)] ?? 'application/octet-stream';

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB'];
  let v = n / 1024, i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v >= 10 ? Math.round(v) : v.toFixed(1).replace(/\.0$/, '')} ${units[i]}`;
}

/** Content-Disposition for a download with this name: ASCII fallback plus the real name (RFC 6266 / 5987). */
export function attachmentHeader(name: string): string {
  const ascii = name.normalize('NFD').replace(/\p{M}+/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^\x20-\x7e]/g, '_').replace(/["\\;]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}
