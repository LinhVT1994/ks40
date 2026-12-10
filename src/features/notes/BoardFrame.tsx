/**
 * A free board: all of the page's width, its own surface (data-note-board: the notes, their threads and the drawing
 * are laid on it, `x` a fraction of its width, `y` from its top).
 */
export default function BoardFrame({ tall = false, children }: { tall?: boolean; children: React.ReactNode }) {
  return (
    <div data-note-board className={`note-board relative w-full flex-1 ${tall ? 'min-h-[2400px]' : 'min-h-[1800px]'}`}>
      {children}
    </div>
  );
}
