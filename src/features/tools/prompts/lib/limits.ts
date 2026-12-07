/** Limits for a contributed prompt, shared by the form and the server check. */
export const PROMPT_LIMITS = {
  title: 120,
  description: 240,
  body: 8000,
  example: 8000,
  whyItWorks: 2000,
  /** Prompts one member may have waiting for review at once. */
  pending: 10,
} as const;

/** Slugs taken by the library's own pages (/tools/prompts/new, /tools/prompts/mine). */
export const RESERVED_SLUGS = new Set(['new', 'mine', 'edit']);
