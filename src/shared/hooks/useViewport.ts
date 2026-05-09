import { useEffect, useState } from 'react';

export interface Viewport {
  w: number;
  isMobile: boolean;
  isTablet: boolean;
  isDesktop: boolean;
}

const read = (): number => (typeof window !== 'undefined' ? window.innerWidth : 1440);

export function useViewport(): Viewport {
  const [w, setW] = useState<number>(read);
  useEffect(() => {
    const onResize = (): void => setW(read());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return {
    w,
    isMobile: w < 640,
    isTablet: w >= 640 && w < 1024,
    isDesktop: w >= 1024,
  };
}
