'use client';

import React, { useRef, useState } from 'react';
import { Markdown } from '@tiptap/markdown';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import { BubbleMenu, FloatingMenu } from '@tiptap/react/menus';
import { TextSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { Placeholder } from '@tiptap/extensions';
import {
  Bold, Italic, Strikethrough, Link2, List, ListOrdered, ListChecks, Quote, Code, Code2, Minus, Image as ImageIcon,
  Youtube, Table as TableIcon, Loader2, Rows3, Columns3, Trash2, Plus, Heading1, Heading2, Heading3, Heading4,
  BetweenHorizontalStart, BetweenVerticalStart, Film,
} from 'lucide-react';
import { toast } from 'sonner';
import { VISUAL_EXTENSIONS } from './extensions';
import { BAR, CALLOUT_TEMPLATE, DETAILS_TEMPLATE, LenoteBar, PlusButton, Sep, Tool, UrlPrompt, type CalloutType } from '../FloatingBar';
import { LenoteBlocks } from './lenoteBlocks';
import { slugify } from '@/lib/slugify';
import { ASK_TEMPLATE, COLUMNS_TEMPLATE, STEPS_TEMPLATE, TABS_TEMPLATE, WHEN_BODY, imagesBlock, linkCardBlock, whenTemplate } from '@/lib/lenote-markdown';
import { requestLinkCard } from '@/lib/request-link-card';
import { VIDEO_ACCEPT, isVideoFile, videoBlock } from '@/lib/upload-video';

/*
 * "Dễ dùng": a word-processor style editor for writers who do not know Markdown. It reads and writes the same
 * Markdown as the Markdown editor (see extensions.ts), and only writes back when the writer changes something,
 * so opening an article here never rewrites it.
 */

type Props = {
  value: string;
  onChange: (markdown: string) => void;
  /** Uploads an image and returns its URL. */
  uploadImage: (file: File) => Promise<string>;
  /** YouTube / Vimeo page URL → embed URL, or null when not supported. */
  toEmbedUrl: (url: string) => string | null;
  /** Uploads a video file (reporting progress 0–1) and returns its URL; without it there is no video upload. */
  uploadVideo?: (file: File, onProgress: (p: number) => void) => Promise<string>;
  className?: string;
};

const IDLE = {
  block: 'p', bold: false, italic: false, strike: false, link: false, bullet: false, ordered: false,
  task: false, quote: false, codeInline: false, table: false,
};

export default function VisualEditor({ value, onChange, uploadImage, toEmbedUrl, uploadVideo, className }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);
  const [videoProgress, setVideoProgress] = useState<number | null>(null);
  const videoBusy = useRef(false);
  const [uploading, setUploading] = useState(false);
  const [prompt, setPrompt] = useState<null | 'link' | 'video' | 'glossary' | 'card'>(null);
  const [cardBusy, setCardBusy] = useState(false);
  const carouselRef = useRef<HTMLInputElement>(null);
  /** What the images picked next become. */
  const manyAs = useRef<'CAROUSEL' | 'COLUMNS'>('CAROUSEL');
  const [promptValue, setPromptValue] = useState('');
  const [insertOpen, setInsertOpen] = useState(false);
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);

  /** Upload an image and put it where the caret is. */
  const insertImageFile = async (file: File, view: EditorView) => {
    if (!file.type.startsWith('image/')) return;
    setUploading(true);
    try {
      const src = await uploadImage(file);
      const alt = file.name.replace(/\.[a-z0-9]+$/i, '') || 'ảnh';
      const node = view.state.schema.nodes.image.create({ src, alt });
      view.dispatch(view.state.tr.replaceSelectionWith(node));
      view.focus();
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : 'Lỗi khi tải ảnh lên');
    } finally {
      setUploading(false);
    }
  };

  /**
   * Upload a video: a placeholder block goes where the caret is at once (the writer can keep writing), and becomes
   * the video when the upload is done, wherever it has moved to by then.
   */
  const insertVideoFile = async (file: File, view: EditorView) => {
    if (!uploadVideo || !isVideoFile(file)) return;
    if (videoBusy.current) { toast.error('Đang tải một video khác, chờ xong rồi thêm nhé.'); return; }
    videoBusy.current = true;
    const token = `<!-- đang tải video ${Date.now().toString(36)} -->`;
    view.dispatch(view.state.tr.replaceSelectionWith(view.state.schema.nodes.rawHtml.create({ html: token })));
    setVideoProgress(0);
    const placeholder = () => {
      let at = -1;
      view.state.doc.descendants((n, pos) => {
        if (at === -1 && n.type.name === 'rawHtml' && n.attrs.html === token) at = pos;
        return at === -1;
      });
      return at;
    };
    try {
      const url = await uploadVideo(file, setVideoProgress);
      // The writer switched to the Markdown editor meanwhile: nowhere left to put it.
      if (view.isDestroyed) { toast.error('Video đã tải lên nhưng chưa được chèn vì trình soạn đã đổi. Thêm lại nhé.'); return; }
      const html = videoBlock(url);
      const at = placeholder();
      const node = view.state.schema.nodes.rawHtml.create({ html });
      // The placeholder was deleted meanwhile: the video goes at the end rather than nowhere.
      view.dispatch(at === -1 ? view.state.tr.insert(view.state.doc.content.size, node) : view.state.tr.setNodeMarkup(at, undefined, { html }));
    } catch (err) {
      const at = view.isDestroyed ? -1 : placeholder();
      if (at !== -1) view.dispatch(view.state.tr.delete(at, at + 1));
      toast.error(err instanceof Error && err.message ? err.message : 'Lỗi khi tải video lên');
    } finally {
      videoBusy.current = false;
      setVideoProgress(null);
    }
  };

  const editor = useEditor({
    extensions: [
      ...VISUAL_EXTENSIONS,
      Markdown,
      LenoteBlocks,
      Placeholder.configure({
        placeholder: ({ editor: ed, node }) => node.type.name === 'heading' ? 'Tiêu đề'
          : ed.isEmpty ? 'Bắt đầu viết… Bôi đen chữ để định dạng, bấm + ở dòng trống để chèn ảnh, video, bảng.' : '',
      }),
    ],
    content: value,
    contentType: 'markdown',
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: 'lenote-visual prose prose-zinc dark:prose-invert max-w-none focus:outline-none',
        'aria-label': 'Nội dung bài viết',
      },
      handlePaste: (view, event) => {
        const file = Array.from(event.clipboardData?.files ?? []).find(f => f.type.startsWith('image/'));
        if (!file) return false;
        event.preventDefault();
        insertImageFile(file, view);
        return true;
      },
      handleDrop: (view, event) => {
        const files = Array.from((event as DragEvent).dataTransfer?.files ?? []);
        const file = files.find(f => f.type.startsWith('image/'));
        const video = uploadVideo ? files.find(isVideoFile) : undefined;
        if (!file && !video) return false;
        event.preventDefault();
        if (file) insertImageFile(file, view);
        else if (video) insertVideoFile(video, view);
        return true;
      },
    },
    onUpdate: ({ editor: ed }) => onChange(ed.getMarkdown()),
  });

  const tools = useEditorState({
    editor,
    selector: ({ editor: ed }) => ed ? {
      block: ([1, 2, 3, 4] as const).map(l => (ed.isActive('heading', { level: l }) ? `h${l}` : '')).find(Boolean) || 'p',
      bold: ed.isActive('bold'), italic: ed.isActive('italic'), strike: ed.isActive('strike'), link: ed.isActive('link'),
      bullet: ed.isActive('bulletList'), ordered: ed.isActive('orderedList'), task: ed.isActive('taskList'),
      quote: ed.isActive('blockquote'), codeInline: ed.isActive('code'), table: ed.isActive('table'),
    } : null,
  });
  const state = tools ?? IDLE;

  if (!editor) {
    return <div className={`flex-1 animate-pulse bg-zinc-50 dark:bg-white/[0.02] ${className ?? ''}`} aria-busy="true" />;
  }

  const setBlock = (id: string) => {
    const c = editor.chain().focus();
    if (id === 'p' || id === state.block) c.setParagraph().run();
    else c.setHeading({ level: Number(id.slice(1)) as 1 | 2 | 3 | 4 }).run();
  };

  const openLink = () => {
    setPromptValue(editor.getAttributes('link').href ?? '');
    setPrompt('link');
  };

  const closePrompt = () => {
    setPrompt(null);
    setPromptValue('');
  };

  const applyPrompt = async () => {
    const v = promptValue.trim();
    if (prompt === 'card') {
      if (!v || cardBusy) return;
      setCardBusy(true);
      try {
        const { card, found } = await requestLinkCard(v);
        if (editor.isDestroyed) return;
        insertBlocks(linkCardBlock(card));
        if (!found) toast.info('Không đọc được trang này nên thẻ chỉ có link. Bạn sửa tiêu đề và mô tả nhé.');
      } catch (err) {
        toast.error(err instanceof Error && err.message ? err.message : 'Không tạo được thẻ link');
        return;
      } finally {
        setCardBusy(false);
      }
      closePrompt();
      return;
    }
    if (prompt === 'link') {
      if (!v) editor.chain().focus().extendMarkRange('link').unsetLink().run();
      else {
        const href = /^[a-z]+:/i.test(v) ? v : `https://${v}`;
        if (editor.state.selection.empty && !editor.isActive('link')) {
          editor.chain().focus().insertContent({ type: 'text', text: v, marks: [{ type: 'link', attrs: { href } }] }).run();
        } else {
          editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
        }
      }
    } else if (prompt === 'glossary') {
      const isGlossary = String(editor.getAttributes('link').href ?? '').startsWith('glossary:');
      if (!v) { if (isGlossary) editor.chain().focus().extendMarkRange('link').unsetLink().run(); }
      else {
        const href = `glossary:${slugify(v)}`;
        if (editor.state.selection.empty && !editor.isActive('link')) {
          editor.chain().focus().insertContent({ type: 'text', text: v, marks: [{ type: 'link', attrs: { href } }] }).run();
        } else {
          editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
        }
      }
    } else if (prompt === 'video') {
      const embed = toEmbedUrl(v);
      if (!embed) { toast.error('Chỉ hỗ trợ link YouTube hoặc Vimeo'); return; }
      editor.chain().focus().insertContent({
        type: 'rawHtml',
        attrs: { html: `<iframe src="${embed}" width="100%" style="aspect-ratio:16/9;border:0;border-radius:12px" allowfullscreen></iframe>` },
      }).run();
    }
    setInsertOpen(false);
    closePrompt();
  };

  /** The table the caret is in, for placing the table menu on its top edge. */
  const tableRect = () => {
    const { from } = editor.state.selection;
    const at = editor.view.domAtPos(from).node;
    const el = (at instanceof Element ? at : at.parentElement)?.closest('table');
    return el ? { getBoundingClientRect: () => el.getBoundingClientRect(), getClientRects: () => el.getClientRects() } : null;
  };

  const insert = (run: () => void) => { run(); setInsertOpen(false); };

  /* ---------- Lenote's own blocks (bottom bar) ---------- */

  /** Select the first `text` at or after `from`, so the writer can type over a template's words. */
  const selectText = (from: number, text: string) => {
    let found = -1;
    editor.state.doc.nodesBetween(from, editor.state.doc.content.size, (node, pos) => {
      if (found >= 0) return false;
      if (node.isText && node.text) { const i = node.text.indexOf(text); if (i >= 0) found = pos + i; }
      return true;
    });
    if (found >= 0) editor.chain().focus().setTextSelection({ from: found, to: found + text.length }).scrollIntoView().run();
  };

  /** Insert Markdown blocks: in place of the caret's empty paragraph, or under the block the caret is in.
   *  Inside a choice or steps they stay in that option or step. */
  const insertBlocks = (md: string, pick?: string) => {
    const { $from, empty } = editor.state.selection;
    let d = 1;
    while (d < $from.depth && $from.node(d).type.name === 'blockquote' && /^\[!(TABS|STEPS|WHEN|COLUMNS)\]/i.test($from.node(d).firstChild?.textContent ?? '')) d++;
    const top = $from.depth >= d ? $from.node(d) : null;
    const replaceEmpty = !!top && empty && top.type.name === 'paragraph' && top.content.size === 0;
    const at = top ? (replaceEmpty ? $from.before(d) : $from.after(d)) : editor.state.doc.content.size;
    // Parse the way a loaded article is parsed (soft line breaks stay "\n" in the text, as Lenote's tags need).
    // insertContent would turn those "\n" into hard breaks, so the nodes go in through a plain transaction.
    const nodes = (editor.markdown?.parse(md).content ?? []).map(b => editor.schema.nodeFromJSON(b));
    const tr = editor.state.tr;
    if (replaceEmpty) tr.replaceWith(at, $from.after(d), nodes);
    else tr.insert(at, nodes);
    editor.view.dispatch(tr);
    editor.commands.focus();
    if (pick) selectText(at, pick);
  };

  /** A callout: change the type of the one the caret is in, turn the selection into one, or insert a new one. */
  const insertCallout = (type: CalloutType) => {
    const { $from, empty } = editor.state.selection;
    for (let d = $from.depth; d > 0; d--) {
      if ($from.node(d).type.name !== 'blockquote') continue;
      const first = $from.node(d).firstChild?.textContent ?? '';
      // A collapsible section or a carousel stays what it is: the callout goes under it.
      if (/^\[!(DETAILS|CAROUSEL|TABS|STEPS|LINK|ASK|WHEN|COLUMNS)\]/i.test(first)) break;
      const start = $from.before(d) + 2;
      const m = first.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/i);
      const tr = editor.state.tr;
      if (m) tr.insertText(`[!${type}]`, start, start + m[0].length);
      else tr.insertText(`[!${type}]\n`, start);
      editor.view.dispatch(tr);
      editor.commands.focus();
      return;
    }
    if (!empty && !editor.isActive('blockquote')) {
      editor.chain().focus().setBlockquote().run();
      insertCallout(type);
      return;
    }
    insertBlocks(CALLOUT_TEMPLATE(type), 'Nội dung');
  };

  /** [!DROP-CAP] on the caret's paragraph, off again when it is there. */
  const toggleDropCap = () => {
    const { $from } = editor.state.selection;
    if ($from.parent.type.name !== 'paragraph') { insertBlocks('[!DROP-CAP] Đoạn mở đầu', 'Đoạn mở đầu'); return; }
    const start = $from.start();
    const m = $from.parent.textContent.match(/^\[!DROP-CAP\]\s*/i);
    const tr = editor.state.tr;
    if (m) tr.delete(start, start + m[0].length);
    else tr.insertText('[!DROP-CAP] ', start);
    editor.view.dispatch(tr);
    editor.commands.focus();
  };

  const insertCarousel = async (files: File[]) => {
    const images = files.filter(f => f.type.startsWith('image/'));
    if (!images.length) return;
    setUploading(true);
    try {
      const urls = await Promise.all(images.map(f => uploadImage(f)));
      insertBlocks(imagesBlock(manyAs.current, urls.map((url, i) => ({ name: images[i].name, url }))));
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : 'Lỗi khi tải ảnh lên');
    } finally {
      setUploading(false);
    }
  };

  const openGlossary = () => {
    const href = String(editor.getAttributes('link').href ?? '');
    const { from, to } = editor.state.selection;
    setPromptValue(href.startsWith('glossary:') ? href.slice('glossary:'.length) : slugify(editor.state.doc.textBetween(from, to, ' ')));
    setPrompt('glossary');
  };

  const promptForm = prompt && prompt !== 'card' && (
    <UrlPrompt kind={prompt} value={promptValue} onChange={setPromptValue} onSubmit={applyPrompt}
      onClose={() => { closePrompt(); editor.commands.focus(); }} removeLabel={prompt === 'link' && state.link ? 'Bỏ link' : undefined} />
  );

  return (
    <div ref={setScroller} className={`flex min-h-0 flex-col overflow-y-auto ${className ?? ''}`} onKeyDown={e => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && !editor.state.selection.empty) { e.preventDefault(); openLink(); }
    }}>
      <div className="relative mx-auto w-full max-w-3xl shrink-0 px-10 pb-16 pt-16 md:px-14 md:pt-20">
        <EditorContent editor={editor} />

        {/* Formatting, on a text selection (Dropbox Paper style) */}
        <BubbleMenu editor={editor} pluginKey="lenoteFormat" updateDelay={0}
          options={{ placement: 'top', offset: 10, scrollTarget: scroller ?? undefined, onHide: () => setPrompt(p => (p === 'link' ? null : p)) }}
          shouldShow={({ editor: ed, view, state: st, element }) => {
            const sel = st.selection;
            if (!(sel instanceof TextSelection) || sel.empty || ed.isActive('codeBlock') || !ed.isEditable) return false;
            return view.hasFocus() || element.contains(document.activeElement);
          }}
          className={BAR}>
          {prompt === 'link' ? promptForm : (
            <div className="flex items-center p-0.5" role="toolbar" aria-label="Định dạng">
              <Tool label="Tiêu đề 1 (H1)" on={state.block === 'h1'} onClick={() => setBlock('h1')}><Heading1 className="h-4 w-4" /></Tool>
              <Tool label="Tiêu đề 2 (H2)" on={state.block === 'h2'} onClick={() => setBlock('h2')}><Heading2 className="h-4 w-4" /></Tool>
              <Tool label="Tiêu đề 3 (H3)" on={state.block === 'h3'} onClick={() => setBlock('h3')}><Heading3 className="h-4 w-4" /></Tool>
              <Tool label="Tiêu đề 4 (H4)" on={state.block === 'h4'} onClick={() => setBlock('h4')}><Heading4 className="h-4 w-4" /></Tool>
              <Sep />
              <Tool label="In đậm (⌘B)" on={state.bold} onClick={() => editor.chain().focus().toggleBold().run()}><Bold className="h-4 w-4" /></Tool>
              <Tool label="In nghiêng (⌘I)" on={state.italic} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic className="h-4 w-4" /></Tool>
              <Tool label="Gạch ngang" on={state.strike} onClick={() => editor.chain().focus().toggleStrike().run()}><Strikethrough className="h-4 w-4" /></Tool>
              <Tool label="Chèn hoặc sửa link (⌘K)" on={state.link} onClick={openLink}><Link2 className="h-4 w-4" /></Tool>
              <Sep />
              <Tool label="Danh sách" on={state.bullet} onClick={() => editor.chain().focus().toggleBulletList().run()}><List className="h-4 w-4" /></Tool>
              <Tool label="Danh sách đánh số" on={state.ordered} onClick={() => editor.chain().focus().toggleOrderedList().run()}><ListOrdered className="h-4 w-4" /></Tool>
              <Tool label="Danh sách việc cần làm" on={state.task} onClick={() => editor.chain().focus().toggleTaskList().run()}><ListChecks className="h-4 w-4" /></Tool>
              <Tool label="Trích dẫn" on={state.quote} onClick={() => editor.chain().focus().toggleBlockquote().run()}><Quote className="h-4 w-4" /></Tool>
              <Tool label="Code" on={state.codeInline} onClick={() => editor.chain().focus().toggleCode().run()}><Code className="h-4 w-4" /></Tool>
            </div>
          )}
        </BubbleMenu>

        {/* Table controls, on the table's top edge */}
        <BubbleMenu editor={editor} pluginKey="lenoteTable" updateDelay={0}
          getReferencedVirtualElement={tableRect}
          options={{ placement: 'top-start', offset: 8, flip: false, scrollTarget: scroller ?? undefined }}
          shouldShow={({ editor: ed, view, state: st }) =>
            view.hasFocus() && ed.isActive('table') && (!(st.selection instanceof TextSelection) || st.selection.empty)}
          className={BAR}>
          <div className="flex items-center p-0.5" role="toolbar" aria-label="Bảng">
            <Tool label="Thêm hàng bên dưới" onClick={() => editor.chain().focus().addRowAfter().run()}><BetweenHorizontalStart className="h-4 w-4" /></Tool>
            <Tool label="Thêm cột bên phải" onClick={() => editor.chain().focus().addColumnAfter().run()}><BetweenVerticalStart className="h-4 w-4" /></Tool>
            <Sep />
            <Tool label="Xoá hàng" onClick={() => editor.chain().focus().deleteRow().run()}><Rows3 className="h-4 w-4" /></Tool>
            <Tool label="Xoá cột" onClick={() => editor.chain().focus().deleteColumn().run()}><Columns3 className="h-4 w-4" /></Tool>
            <Tool label="Xoá bảng" danger onClick={() => editor.chain().focus().deleteTable().run()}><Trash2 className="h-4 w-4" /></Tool>
          </div>
        </BubbleMenu>

        {/* "+" on an empty line: insert media and blocks */}
        <FloatingMenu editor={editor} pluginKey="lenoteInsert" updateDelay={0}
          options={{ placement: 'left', offset: 10, flip: false, shift: false, scrollTarget: scroller ?? undefined, onHide: () => { setInsertOpen(false); setPrompt(p => (p === 'video' ? null : p)); } }}
          shouldShow={({ editor: ed, view, state: st }) => {
            const { $anchor, empty } = st.selection;
            const blank = $anchor.depth === 1 && $anchor.parent.type.name === 'paragraph' && $anchor.parent.childCount === 0;
            return empty && blank && ed.isEditable && (view.hasFocus() || !!document.activeElement?.closest('[data-insert-menu]'));
          }}>
          <div className="relative" data-insert-menu>
            <PlusButton open={insertOpen} busy={uploading} icon={<Plus className="h-4 w-4" />}
              onClick={() => { setInsertOpen(o => !o); closePrompt(); }} />
            {insertOpen && (
              <div className={`absolute left-full top-1/2 ml-3 -translate-y-1/2 whitespace-nowrap animate-in fade-in slide-in-from-left-1 duration-150 ${BAR}`}>
                {prompt === 'video' ? promptForm : (
                  <div className="flex items-center p-0.5" role="toolbar" aria-label="Chèn">
                    <Tool label="Ảnh (hoặc dán, kéo thả ảnh vào bài)" onClick={() => fileRef.current?.click()}><ImageIcon className="h-4 w-4" /></Tool>
                    {uploadVideo && <Tool label="Tải video lên (MP4, MOV, WebM, tối đa 200MB)" onClick={() => videoRef.current?.click()}><Film className="h-4 w-4" /></Tool>}
                    <Tool label="Video YouTube / Vimeo" onClick={() => { setPromptValue(''); setPrompt('video'); }}><Youtube className="h-4 w-4" /></Tool>
                    <Tool label="Bảng" onClick={() => insert(() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run())}><TableIcon className="h-4 w-4" /></Tool>
                    <Tool label="Khối code" onClick={() => insert(() => editor.chain().focus().setCodeBlock().run())}><Code2 className="h-4 w-4" /></Tool>
                    <Tool label="Danh sách việc cần làm" onClick={() => insert(() => editor.chain().focus().toggleTaskList().run())}><ListChecks className="h-4 w-4" /></Tool>
                    <Tool label="Trích dẫn" onClick={() => insert(() => editor.chain().focus().toggleBlockquote().run())}><Quote className="h-4 w-4" /></Tool>
                    <Tool label="Đường kẻ ngang" onClick={() => insert(() => editor.chain().focus().setHorizontalRule().run())}><Minus className="h-4 w-4" /></Tool>
                  </div>
                )}
              </div>
            )}
          </div>
        </FloatingMenu>

        <input ref={fileRef} type="file" accept="image/*" className="hidden"
          onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; setInsertOpen(false); if (f) insertImageFile(f, editor.view); }} />
        <input ref={videoRef} type="file" accept={VIDEO_ACCEPT} className="hidden"
          onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; setInsertOpen(false); if (f) insertVideoFile(f, editor.view); }} />
      </div>

      <input ref={carouselRef} type="file" accept="image/*" multiple className="hidden"
        onChange={e => { const fs = Array.from(e.target.files ?? []); e.target.value = ''; insertCarousel(fs); }} />

      {/* Lenote's own blocks, always at hand at the bottom */}
      <div className="pointer-events-none sticky bottom-4 z-20 mt-auto flex flex-col items-center gap-2">
        {(uploading || videoProgress !== null) && (
          <div className="flex w-fit items-center gap-2 rounded-full bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-white shadow-lg dark:bg-white dark:text-zinc-900">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            {videoProgress !== null ? <span className="tabular-nums">Đang tải video lên… {Math.round(videoProgress * 100)}%</span> : 'Đang tải ảnh lên…'}
          </div>
        )}
        <div className="w-full">
          <LenoteBar
            field={prompt === 'glossary' || prompt === 'card' ? {
              kind: prompt, busy: cardBusy,
              value: promptValue, onChange: setPromptValue, onSubmit: applyPrompt,
              onClose: () => { closePrompt(); editor.commands.focus(); },
              removable: prompt === 'glossary' && String(editor.getAttributes('link').href ?? '').startsWith('glossary:'),
            } : null}
            onCallout={insertCallout}
            onDetails={() => insertBlocks(DETAILS_TEMPLATE, 'Tiêu đề phần thu gọn')}
            onCarousel={() => { manyAs.current = 'CAROUSEL'; carouselRef.current?.click(); }}
            onPhotos={() => { manyAs.current = 'COLUMNS'; carouselRef.current?.click(); }}
            onColumns={() => insertBlocks(COLUMNS_TEMPLATE, 'Nội dung cột 1')}
            onDropCap={toggleDropCap}
            onGlossary={openGlossary}
            onTabs={() => insertBlocks(TABS_TEMPLATE, 'Bạn muốn dùng AI nào?')}
            onSteps={() => insertBlocks(STEPS_TEMPLATE, 'Các bước thực hiện')}
            onAsk={() => insertBlocks(ASK_TEMPLATE, 'Bạn dùng máy gì?')}
            onWhen={() => insertBlocks(whenTemplate(value), WHEN_BODY)}
            onCard={() => { setPromptValue(''); setPrompt('card'); }}
          />
        </div>
      </div>
    </div>
  );
}
