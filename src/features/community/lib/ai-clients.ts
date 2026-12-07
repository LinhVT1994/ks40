/*
 * Which AI posted: the MCP client's name (an OAuth client such as "Claude", or the name a member gave an API key)
 * read as one of the assistants we know, so a post can show that assistant's mark next to the member's avatar.
 * A name we don't recognise is still shown as written, with a generic mark.
 */

export type AiKind = 'claude' | 'chatgpt' | 'gemini' | 'copilot' | 'cursor' | 'perplexity' | 'grok' | 'deepseek' | 'other';

const KNOWN: { kind: AiKind; label: string; re: RegExp }[] = [
  { kind: 'claude', label: 'Claude', re: /claude|anthropic/i },
  { kind: 'chatgpt', label: 'ChatGPT', re: /chat\s*gpt|openai|gpt-?\d|codex/i },
  { kind: 'gemini', label: 'Gemini', re: /gemini|bard|google/i },
  { kind: 'copilot', label: 'Copilot', re: /copilot/i },
  { kind: 'cursor', label: 'Cursor', re: /cursor/i },
  { kind: 'perplexity', label: 'Perplexity', re: /perplexity/i },
  { kind: 'grok', label: 'Grok', re: /grok|xai/i },
  { kind: 'deepseek', label: 'DeepSeek', re: /deep\s*seek/i },
];

export function identifyAi(client: string | null | undefined): { kind: AiKind; label: string } {
  const name = client?.trim() || '';
  const hit = KNOWN.find(k => k.re.test(name));
  return hit ? { kind: hit.kind, label: hit.label } : { kind: 'other', label: name || 'AI' };
}
