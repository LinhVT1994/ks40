'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { AnimatePresence } from 'framer-motion';
import ChapterSidebar from './ChapterSidebar';
import ChapterReader from './ChapterReader';
import FloatingTOC from './FloatingTOC';
import MobileNavHub from './MobileNavHub';
import FocusMode from './FocusMode';
import TextSelectionToolbar from './notes/TextSelectionToolbar';
import ChapterNotesPanel from './notes/ChapterNotesPanel';
import InlineNoteEditor from './notes/InlineNoteEditor';
import NotePopover from './notes/NotePopover';
import HighlightActionToolbar from './notes/HighlightActionToolbar';
import { saveChapterProgressAction } from '@/features/member/actions/book';
import type { BookDesign } from '@/features/books/design/types';

/** The reader's last choice of scroll or pages, kept on this device so the next chapter opens the same way. */

type ChapterLink = { title: string; slug: string } | null;

interface ChapterReaderLayoutProps {
  book: {
    title: string; slug: string; audience: string;
    chapters: { id: string; title: string; slug: string; order: number; isFree: boolean; isCompleted: boolean }[];
  };
  currentChapter: { id: string; title: string; slug: string; content: string; readTime: number };
  prevChapter: ChapterLink;
  nextChapter: ChapterLink;
  headings: { level: number; text: string; id: string }[];
  design?: BookDesign | null;
  /** This chapter's text came back (free, or the book is open to the reader). */
  hasAccess: boolean;
  /** Every chapter is open to the reader, not just the free ones. */
  canAccessBook: boolean;
  signedIn: boolean;
  /** Already marked read: nothing to save. */
  alreadyRead: boolean;
}

export default function ChapterReaderLayout({ 
  book, 
  currentChapter, 
  prevChapter, 
  nextChapter,
  headings,
  design,
  hasAccess,
  canAccessBook,
  signedIn,
  alreadyRead,
}: ChapterReaderLayoutProps) {
  const [syllabusOpen, setSyllabusOpen] = useState(false);
  const [tocOpen, setTocOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [activeNoteSelection, setActiveNoteSelection] = useState<{ text: string; range: Range; rect: DOMRect; tempMark?: HTMLElement } | null>(null);
  const [activePopover, setActivePopover] = useState<{ rect: DOMRect; content: string } | null>(null);
  const [hoveredHighlight, setHoveredHighlight] = useState<{ element: HTMLElement; rect: DOMRect } | null>(null);
  const hoverTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isHoveringRef = useRef(false);
  const index = book.chapters.findIndex(c => c.slug === currentChapter.slug);
  const [done, setDone] = useState(alreadyRead);
  const canPage = hasAccess && !!currentChapter.content;

  // Reading progress, saved once per chapter.
  const saving = useRef(false);
  const markRead = useCallback(() => {
    if (!signedIn || !hasAccess || alreadyRead || saving.current) return;
    saving.current = true;
    saveChapterProgressAction(currentChapter.id).then(r => { if (r.success) setDone(true); else saving.current = false; });
  }, [signedIn, hasAccess, alreadyRead, currentChapter.id]);

  // Scrolling: a chapter counts as read once its end comes into view (or the page is too short to scroll).
  useEffect(() => {
    if (!signedIn || !hasAccess || alreadyRead) return;
    const check = () => {
      if (saving.current) return;
      const el = document.documentElement;
      const end = document.querySelector('[data-chapter-end]');
      const reached = end ? end.getBoundingClientRect().top < window.innerHeight : (el.scrollTop + el.clientHeight) / el.scrollHeight >= 0.85;
      if (reached) markRead();
    };
    // Give the markdown a moment to render before judging a short page.
    const t = setTimeout(check, 2500);
    window.addEventListener('scroll', check, { passive: true });
    return () => { clearTimeout(t); window.removeEventListener('scroll', check); };
  }, [currentChapter.id, signedIn, hasAccess, alreadyRead, markRead]);

  // ── Global Event Handlers ─────────────────────────────────────
  useEffect(() => {
    const handleToggleNotes = () => setNotesOpen(prev => !prev);
    window.addEventListener('toggle-chapter-notes', handleToggleNotes);
    
    const handleNoteClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.matches('.ks-highlight-note')) {
        const rect = target.getBoundingClientRect();
        const content = target.getAttribute('data-note') || 'Ghi chú thử nghiệm cho đoạn văn này.';
        setActivePopover({ rect, content });
      }
    };
    document.addEventListener('click', handleNoteClick);

    // ── Highlight Hover Handling ──────────────────────────────
    const handleMouseOver = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      const highlight = target.closest('.ks-highlight') as HTMLElement;
      const toolbar = target.closest('[data-highlight-toolbar]');
      
      if (highlight || toolbar) {
        isHoveringRef.current = true;
        if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
        if (highlight) {
          setHoveredHighlight({
            element: highlight,
            rect: highlight.getBoundingClientRect()
          });
        }
      }
    };

    const handleMouseOut = (e: MouseEvent) => {
      const related = e.relatedTarget as HTMLElement;
      if (related?.closest('.ks-highlight') || related?.closest('[data-highlight-toolbar]')) {
        return;
      }

      isHoveringRef.current = false;
      if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
      hoverTimeoutRef.current = setTimeout(() => {
        if (!isHoveringRef.current) {
          setHoveredHighlight(null);
        }
      }, 400); // Optimized delay: 400ms
    };

    document.addEventListener('mouseover', handleMouseOver);
    document.addEventListener('mouseout', handleMouseOut);

    return () => {
      window.removeEventListener('toggle-chapter-notes', handleToggleNotes);
      document.removeEventListener('click', handleNoteClick);
      document.removeEventListener('mouseover', handleMouseOver);
      document.removeEventListener('mouseout', handleMouseOut);
      if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
    };
  }, []);

  return (
    <div className="relative">
      {/* Universal Focus Mode Controller */}
      <FocusMode 
        readTime={currentChapter.readTime} 
        headings={headings} 
        onToggleNotes={() => setNotesOpen(!notesOpen)}
      />

      {/* Floating Toolbar for Text Selection */}
      <TextSelectionToolbar 
        onAddNote={(text, range) => {
          const rect = range.getBoundingClientRect();
          
          let tempMark: HTMLElement | undefined;
          const mark = document.createElement('mark');
          mark.className = 'bg-blue-500/20 text-inherit ks-temp-note-selection rounded flex-inline transition-colors duration-300';
          
          try {
            range.surroundContents(mark);
            tempMark = mark;
          } catch (e) {
            const fragment = range.extractContents();
            mark.appendChild(fragment);
            range.insertNode(mark);
            tempMark = mark;
          }
          window.getSelection()?.removeAllRanges();
          
          setActiveNoteSelection({ text, range, rect, tempMark });
        }}
        onHighlight={(text, range, color) => {
          const mark = document.createElement('mark');
          mark.className = 'ks-highlight animate-in fade-in duration-500';
          
          // Map hex back to color ID for CSS variables
          const colorObj = [
            { id: 'yellow', color: '#fef08a' },
            { id: 'green',  color: '#bbf7d0' },
            { id: 'blue',   color: '#bfdbfe' },
            { id: 'pink',   color: '#fbcfe8' },
          ].find(c => c.color === color);
          
          if (colorObj) {
            mark.dataset.color = colorObj.id;
          } else {
            mark.style.backgroundColor = color; // Fallback
          }
          
          mark.title = 'Click để xem tùy chọn';
          
          try {
            range.surroundContents(mark);
          } catch (e) {
            const fragment = range.extractContents();
            mark.appendChild(fragment);
            range.insertNode(mark);
          }
          window.getSelection()?.removeAllRanges();
        }}
        onRemoveHighlight={(range) => {
          const mark = range.startContainer.parentElement?.closest('.ks-highlight') || 
                       range.endContainer.parentElement?.closest('.ks-highlight');
          if (mark) {
            const el = mark as HTMLElement;
            const p = el.parentNode;
            if (p) {
              while (el.firstChild) p.insertBefore(el.firstChild, el);
              p.removeChild(el);
            }
          }
        }}
      />

      {/* Slide-over Notes Panel */}
      <ChapterNotesPanel 
        isOpen={notesOpen}
        onClose={() => setNotesOpen(false)}
        chapterTitle={currentChapter.title}
      />

      {/* Highlight Action Toolbar */}
      {hoveredHighlight && (
        <HighlightActionToolbar 
          isVisible={!!hoveredHighlight}
          element={hoveredHighlight.element}
          rect={hoveredHighlight.rect}
          onDelete={() => {
            const el = hoveredHighlight.element;
            const p = el.parentNode;
            if (p) {
              while (el.firstChild) p.insertBefore(el.firstChild, el);
              p.removeChild(el);
              setHoveredHighlight(null);
            }
          }}
          onMouseEnter={() => {
            isHoveringRef.current = true;
            if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
          }}
          onMouseLeave={() => {
            isHoveringRef.current = false;
            if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
            hoverTimeoutRef.current = setTimeout(() => {
              if (!isHoveringRef.current) setHoveredHighlight(null);
            }, 400);
          }}
          onChangeColor={(colorId) => {
            if (hoveredHighlight.element) {
              hoveredHighlight.element.dataset.color = colorId;
              hoveredHighlight.element.style.backgroundColor = ''; // Remove inline style to use CSS variable opacity
            }
          }}
        />
      )}

      <AnimatePresence>
        {activePopover && (
          <NotePopover 
            rect={activePopover.rect}
            content={activePopover.content}
            onClose={() => setActivePopover(null)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {activeNoteSelection && (
          <InlineNoteEditor 
            selection={activeNoteSelection}
            onSave={(note) => {
              console.log('Saving note:', note, 'for text:', activeNoteSelection.text);
              
              // Convert temporary mark to a clickable KsHighlight Note
              const mark = activeNoteSelection.tempMark;
              if (mark) {
                mark.className = 'ks-highlight-note';
                mark.setAttribute('data-note', note);
              }

              setActiveNoteSelection(null);
            }}
            onCancel={() => {
              // Remove temporary mark
              const mark = activeNoteSelection.tempMark;
              if (mark && mark.parentNode) {
                const p = mark.parentNode;
                while (mark.firstChild) p.insertBefore(mark.firstChild, mark);
                p.removeChild(mark);
              }

              setActiveNoteSelection(null);
            }}
          />
        )}
      </AnimatePresence>

      <div className="flex relative" data-focus-grid>
        {/* Floating TOC for Chapter Content (Left Side). On xl the panel is static and w-full,
            so it needs a fixed-width column or it takes the whole row and squeezes the reader to 0. */}
        {/* xl: the TOC column grows from the left edge and hugs the reader; a matching spacer on the
            right keeps the reader centred. The panel itself is w-60 and sticks level with the content top. */}
        <aside className="xl:flex xl:flex-1 xl:justify-end">
          <div className="xl:sticky xl:top-28 xl:mt-16 xl:h-fit xl:w-[18.5rem] xl:pr-14 2xl:w-[22rem] 2xl:pr-24">
            <FloatingTOC
              headings={headings}
              side="left"
              externalOpen={tocOpen}
              onOpen={() => setTocOpen(true)}
              onClose={() => setTocOpen(false)}
            />
          </div>
        </aside>

        {/* Main Reader Content */}
        <main className="flex-1 min-w-0 xl:w-[48rem] xl:flex-none" data-focus-main>
          <ChapterReader
            bookSlug={book.slug}
            bookTitle={book.title}
            audience={book.audience}
            chapter={currentChapter}
            design={design}
            index={index}
            total={book.chapters.length}
            prevChapter={prevChapter}
            nextChapter={nextChapter}
            hasAccess={hasAccess}
            signedIn={signedIn}
            done={done}
            bookModeHref={canPage ? `/read/${book.slug}/${currentChapter.slug}` : undefined}
          />
        </main>

        <div aria-hidden className="hidden xl:block xl:flex-1" />

        {/* Sidebar - Desktop auto-hide + Mobile drawer (Right Side) */}
        <ChapterSidebar
          bookTitle={book.title}
          bookSlug={book.slug}
          chapters={book.chapters.map(c => (c.id === currentChapter.id && done ? { ...c, isCompleted: true } : c))}
          activeChapterSlug={currentChapter.slug}
          canAccessBook={canAccessBook}
          side="right"
          externalOpen={syllabusOpen}
          onOpen={() => setSyllabusOpen(true)}
          onClose={() => setSyllabusOpen(false)}
        />
      </div>

      {/* Mobile Navigation Hub (Floating Bottom Bar) */}
      <MobileNavHub 
        bookSlug={book.slug}
        progress={book.chapters.length ? Math.round(((index + 1) / book.chapters.length) * 100) : 0}
        onToggleSyllabus={() => {
          setTocOpen(false); // Only one open at a time for mobile
          setSyllabusOpen(!syllabusOpen);
        }}
        onToggleTOC={() => {
          setSyllabusOpen(false);
          setTocOpen(!tocOpen);
        }}
      />
    </div>
  );
}
