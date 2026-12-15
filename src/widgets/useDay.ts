import { useEffect, useState } from 'react';
import { todayKey } from './dates';

// Refresh an open room across local midnight and after a sleeping tab returns.
export function useDay() {
  const [day, setDay] = useState(todayKey);
  useEffect(() => {
    const refresh = () => setDay(todayKey());
    const timer = setInterval(refresh, 60000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return day;
}
