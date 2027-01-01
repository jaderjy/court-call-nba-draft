import { useEffect, useState } from 'react';

/** Matches Tailwind's max-sm, so CSS and component layout switch together. */
const QUERY = '(max-width: 639.98px)';

export function usePhoneLayout() {
  const [isPhone, setIsPhone] = useState(
    () => typeof window !== 'undefined' && Boolean(window.matchMedia?.(QUERY).matches)
  );
  useEffect(() => {
    const mq = window.matchMedia?.(QUERY);
    if (!mq) return;
    const update = () => setIsPhone(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return isPhone;
}
