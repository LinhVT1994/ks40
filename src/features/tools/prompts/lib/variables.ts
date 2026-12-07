/*
 * Prompt variables: a prompt's body marks the parts the reader fills in as {{Tên biến}}.
 * The same name used twice is one variable, filled once.
 *
 * A variable may say more about its field:
 *   {{Giọng văn: lịch sự | thân mật | trang trọng}}  a choice: the reader picks one from a list
 *   {{Lý do ? ví dụ: việc gia đình}}                  a hint shown greyed out in the empty field
 *   {{Giọng văn: lịch sự | thân mật ? chọn một}}      both: the choices first, then the hint
 * Choices need a "|"; without one, a ":" is part of the name, so {{Giờ: phút}} stays a plain field.
 */

const VAR_RE = /\{\{\s*([^{}]+?)\s*\}\}/g;

/** A field the reader fills in: its name (the label), and the choices or the hint the prompt gives it. */
export type PromptField = { name: string; options?: string[]; hint?: string };

/** Reads what is inside one {{...}}. */
export function parseVariable(raw: string): PromptField {
  let head = raw.trim();
  let hint: string | undefined;
  const q = head.indexOf('?');
  if (q >= 0 && head.slice(q + 1).trim()) {
    hint = head.slice(q + 1).trim();
    head = head.slice(0, q).trim();
  }
  const colon = head.indexOf(':');
  if (colon > 0 && head.includes('|', colon)) {
    const options = [...new Set(head.slice(colon + 1).split('|').map(o => o.trim()).filter(Boolean))];
    const name = head.slice(0, colon).trim();
    if (name && options.length > 0) return { name, options, ...(hint && { hint }) };
  }
  return { name: head, ...(hint && { hint }) };
}

/** The fields of a prompt, in order of first appearance, one per name. A repeat may add the choices or hint the first left out. */
export function promptFields(body: string): PromptField[] {
  const fields = new Map<string, PromptField>();
  for (const m of body.matchAll(VAR_RE)) {
    const f = parseVariable(m[1]);
    const seen = fields.get(f.name);
    if (!seen) fields.set(f.name, f);
    else fields.set(f.name, { name: f.name, options: seen.options ?? f.options, hint: seen.hint ?? f.hint });
  }
  return [...fields.values()].map(f => ({ name: f.name, ...(f.options && { options: f.options }), ...(f.hint && { hint: f.hint }) }));
}

/** The variable names in a prompt body, in order of first appearance, without repeats. */
export function promptVariables(body: string): string[] {
  return promptFields(body).map(f => f.name);
}

/** The body with each variable replaced by its value; a variable left empty stays as [Tên biến]. */
export function fillPrompt(body: string, values: Record<string, string>): string {
  return body.replace(VAR_RE, (_, raw: string) => {
    const { name } = parseVariable(raw);
    return values[name]?.trim() || `[${name}]`;
  });
}

/** Splits the body into text and variable parts, for showing the variables highlighted. */
export function promptParts(body: string): { text: string; variable?: string }[] {
  const parts: { text: string; variable?: string }[] = [];
  let last = 0;
  for (const m of body.matchAll(VAR_RE)) {
    if (m.index > last) parts.push({ text: body.slice(last, m.index) });
    parts.push({ text: m[0], variable: parseVariable(m[1]).name });
    last = m.index + m[0].length;
  }
  if (last < body.length) parts.push({ text: body.slice(last) });
  return parts;
}
