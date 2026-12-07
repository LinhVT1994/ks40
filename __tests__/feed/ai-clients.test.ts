import { describe, expect, test } from 'vitest';
import { identifyAi } from '@/features/community/lib/ai-clients';

describe('identifyAi', () => {
  test('known assistants, whatever the client or key is called', () => {
    expect(identifyAi('Claude')).toEqual({ kind: 'claude', label: 'Claude' });
    expect(identifyAi('claude-code on my laptop')).toMatchObject({ kind: 'claude' });
    expect(identifyAi('ChatGPT')).toMatchObject({ kind: 'chatgpt', label: 'ChatGPT' });
    expect(identifyAi('OpenAI Codex')).toMatchObject({ kind: 'chatgpt' });
    expect(identifyAi('Gemini CLI')).toMatchObject({ kind: 'gemini' });
    expect(identifyAi('GitHub Copilot')).toMatchObject({ kind: 'copilot' });
  });
  test('an unknown name is kept as written; none at all is "AI"', () => {
    expect(identifyAi('Trợ lý của Linh')).toEqual({ kind: 'other', label: 'Trợ lý của Linh' });
    expect(identifyAi(null)).toEqual({ kind: 'other', label: 'AI' });
  });
});
