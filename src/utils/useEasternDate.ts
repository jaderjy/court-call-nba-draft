import { useEffect, useState } from 'react';
import { getTodayDateKey } from '../../shared/dailyCalendar.js';

export function useEasternDate() {
  const [date, setDate] = useState(() => getTodayDateKey());
  useEffect(() => {
    const refresh = () => setDate(getTodayDateKey());
    const interval = window.setInterval(refresh, 1000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return date;
}
