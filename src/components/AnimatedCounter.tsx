import { useEffect, useState } from 'react';

interface AnimatedCounterProps {
  value: number;
  formatter?: (val: number) => string;
  durationMs?: number;
}

export function AnimatedCounter({
  value,
  formatter = (v) => String(Math.round(v)),
  durationMs = 450,
}: AnimatedCounterProps) {
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || durationMs <= 0) {
      setDisplay(value);
      return;
    }

    let rafId = 0;
    const start = performance.now();
    const initial = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const progress = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(initial + (value - initial) * eased);
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setDisplay(value);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value, durationMs]);

  return <span className="font-mono tabular-nums">{formatter(display)}</span>;
}
