import { useEffect, useState } from 'react';

/** Current time in ms, refreshed every `intervalMs`. Keeps render functions pure. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

/** Moment (ms) that is `sec` seconds from now. Call it from event handlers only. */
export function secondsFromNow(sec: number): number {
  return Date.now() + sec * 1000;
}
