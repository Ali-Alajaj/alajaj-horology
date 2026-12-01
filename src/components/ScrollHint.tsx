import { useEffect, useState } from 'react';

/** "Scroll down" cue pinned to the bottom of the screen; leaves once the reader starts scrolling. */
export default function ScrollHint() {
  const [gone, setGone] = useState(false);
  useEffect(() => {
    const on = () => setGone(window.scrollY > 60);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return (
    <div className={`xp__hint scroll-hint${gone ? ' is-gone' : ''}`} aria-hidden="true">
      <span className="xp__hint-line" />
      <span>مرّر للأسفل</span>
    </div>
  );
}
