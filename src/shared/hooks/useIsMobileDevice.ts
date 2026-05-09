import { useMemo } from 'react';

const MOBILE_RE = /Mobi|Android|iPhone|iPod|BlackBerry|IEMobile|Opera Mini/i;

export function useIsMobileDevice(): boolean {
  return useMemo(
    () => typeof navigator !== 'undefined' && MOBILE_RE.test(navigator.userAgent),
    [],
  );
}
