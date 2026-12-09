import { describe, expect, it } from 'vitest';
import { canonicalPath, isNotesHost, notesEntryUrl, notesHostRoute, notesHref, notesOrigin, pageHref } from '@/features/notes/host';

describe('Sổ note on its own host', () => {
  it('reads the configured origin, and nothing else', () => {
    expect(notesOrigin('https://notes.lenote.dev/x')).toBe('https://notes.lenote.dev');
    expect(notesOrigin('javascript:alert(1)')).toBeNull();
    expect(notesOrigin(undefined)).toBeNull();
  });

  it('knows the notes host', () => {
    expect(isNotesHost('notes.lenote.dev', 'https://notes.lenote.dev')).toBe(true);
    expect(isNotesHost('notes.localhost:3000', null)).toBe(true);
    expect(isNotesHost('lenote.dev', 'https://notes.lenote.dev')).toBe(false);
    expect(isNotesHost('brain.lenote.dev', null)).toBe(false);
  });

  it('serves "/x" from /notes/x, shortens /notes links, and leaves sign-in, the API and files alone', () => {
    expect(notesHostRoute('/')).toEqual({ kind: 'rewrite', to: '/notes' });
    expect(notesHostRoute('/board')).toEqual({ kind: 'rewrite', to: '/notes/board' });
    expect(notesHostRoute('/notes/board')).toEqual({ kind: 'redirect', to: '/board' });
    expect(notesHostRoute('/notes')).toEqual({ kind: 'redirect', to: '/' });
    expect(notesHostRoute('/login')).toEqual({ kind: 'pass' });
    expect(notesHostRoute('/api/auth/session')).toEqual({ kind: 'pass' });
    expect(notesHostRoute('/favicon.ico')).toEqual({ kind: 'pass' });
  });

  it('builds its own links for either host', () => {
    expect(notesHref('', '/')).toBe('/');
    expect(notesHref('', '/?kind=note')).toBe('/?kind=note');
    expect(notesHref('/notes', '/')).toBe('/notes');
    expect(notesHref('/notes', '/?kind=note')).toBe('/notes?kind=note');
    expect(notesHref('/notes', '/board')).toBe('/notes/board');
  });

  it('keeps sticky notes under one address on either host', () => {
    expect(canonicalPath('/board', true)).toBe('/notes/board');
    expect(canonicalPath('/', true)).toBe('/notes');
    expect(canonicalPath('/notes/board', false)).toBe('/notes/board');
    expect(canonicalPath('/article/x', false)).toBe('/article/x');
  });

  it('sends a note to its page: the notebook stays home, the rest is on the Lenote site', () => {
    expect(pageHref('/notes/board', '', 'https://lenote.dev')).toBe('/board');
    expect(pageHref('/notes/board', '/notes', '')).toBe('/notes/board');
    expect(pageHref('/article/a?noteId=1', '', 'https://lenote.dev')).toBe('https://lenote.dev/article/a?noteId=1');
    expect(pageHref('/article/a', '/notes', '')).toBe('/article/a');
  });

  it('is entered at its host when it has one', () => {
    expect(notesEntryUrl('https://notes.lenote.dev')).toBe('https://notes.lenote.dev/');
    expect(notesEntryUrl(null)).toBe('/notes');
  });
});
