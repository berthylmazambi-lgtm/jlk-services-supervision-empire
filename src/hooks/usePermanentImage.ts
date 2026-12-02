import {useEffect, useState} from 'react';
import {
  JLK_LOGO_ESTHETIQUE_PERMANENT_KEY,
  initPermanentBrandImages,
  loadPermanentImage,
} from '../utils/permanentStorage';

export function usePermanentImage(storageKey: string, fallbackUrl: string): string {
  const [src, setSrc] = useState<string>(fallbackUrl);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await initPermanentBrandImages().catch(() => {});
      const resolved = await loadPermanentImage(storageKey, fallbackUrl);
      if (!cancelled && resolved) {
        setSrc(resolved);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [storageKey, fallbackUrl]);

  return src;
}

export function usePermanentLogoEsthetique(): string {
  return usePermanentImage(
    JLK_LOGO_ESTHETIQUE_PERMANENT_KEY,
    '/logo-jlk-esthetique.png'
  );
}
