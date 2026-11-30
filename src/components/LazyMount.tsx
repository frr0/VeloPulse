import React, { useEffect, useRef, useState } from 'react';

/**
 * Renders its children only when they come near the screen, then keeps them.
 * Fitness has more than a dozen charts: drawing them all at once froze the phone
 * for seconds when the page opened, though only the first is visible.
 */
export const LazyMount: React.FC<{
  /** Height kept free until the content is drawn, so the page does not jump. */
  minHeight: number;
  children: React.ReactNode;
}> = ({ minHeight, children }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined');

  useEffect(() => {
    if (visible || !ref.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      // About a screen ahead, so a chart is ready before it scrolls in.
      { rootMargin: '800px 0px' }
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [visible]);

  if (visible) return <>{children}</>;
  return <div ref={ref} style={{ minHeight }} aria-hidden="true" />;
};
