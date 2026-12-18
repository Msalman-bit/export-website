'use client';
import { useRef, useState, type ReactNode } from 'react';

/* The chart cards of Inquiries, Orders and production and Customers. From 640px they stand side by side (the graph on
   the left, the other cards on the right) and the buttons here stay hidden. On a phone one card shows at a time, at its
   own height, chosen with a row of named buttons over it (as the dashboard's period switch), so every chart shows its
   name and none hides off the screen; a sideways swipe on the card moves to the next or the one before. Each card
   carries its place (ChartCard's `tab`), the row the one chosen (data-active); public/site/admin.css hides the others. */
export function ChartTabs({ names, className, children }: { names: string[]; className: string; children: ReactNode }) {
  const [active, setActive] = useState(0);
  const start = useRef<{ x: number; y: number } | null>(null);

  const onTouchStart = (e: React.TouchEvent) => {
    // a swipe that starts in a table (it may scroll sideways itself) is the table's
    const inTable = (e.target as HTMLElement).closest('.ch-table');
    start.current = inTable || e.touches.length > 1 ? null : { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const s = start.current;
    start.current = null;
    if (!s) return;
    const dx = e.changedTouches[0].clientX - s.x, dy = e.changedTouches[0].clientY - s.y;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    setActive((a) => Math.min(names.length - 1, Math.max(0, a + (dx < 0 ? 1 : -1))));
  };

  return (
    <div className="ch-block">
      <div className="ch-tabs" role="group" aria-label="Show chart">
        {names.map((name, i) => (
          <button key={name} type="button" aria-pressed={active === i} onClick={() => setActive(i)}>{name}</button>
        ))}
      </div>
      <div className={className} data-active={active} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>{children}</div>
    </div>
  );
}
