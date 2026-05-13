import { useEffect, useRef, useState } from 'react';

import { getToken } from '@shared/lib/api';

interface Props {
  url: string;
  name: string;
  /** Fired after the image element is mounted (and the blob URL is set), so
   *  consumers can gate programmatic scrolling on the viewer being in the
   *  DOM. */
  onReady?: () => void;
}

/**
 * Fetches the image with the bearer token, then renders via blob URL — `<img>`
 * elements can't carry an `Authorization` header on the wire.
 */
export function ImageViewer({ url, name, onReady }: Props): JSX.Element {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Avoid re-firing the loader effect when the parent passes a new onReady
  // callback identity.
  const onReadyRef = useRef(onReady);
  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);

  useEffect(() => {
    const ctrl = new AbortController();
    let createdUrl: string | null = null;
    setBlobUrl(null);
    setError(null);

    const token = getToken();
    fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal: ctrl.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
        return res.blob();
      })
      .then((blob) => {
        if (ctrl.signal.aborted) return;
        createdUrl = URL.createObjectURL(blob);
        setBlobUrl(createdUrl);
        onReadyRef.current?.();
      })
      .catch((err: unknown) => {
        if (ctrl.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Image load failed');
      });

    return () => {
      ctrl.abort();
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [url]);

  return (
    <div
      style={{
        // Fill the frame; cap at the 612 design width so the image stays
        // centered when the frame is wider (e.g. notes-column mode).
        width: '100%',
        maxWidth: 612,
        padding: 24,
        background: 'white',
        display: 'flex',
        justifyContent: 'center',
        minHeight: 200,
        boxSizing: 'border-box',
      }}
    >
      {blobUrl && (
        <img
          src={blobUrl}
          alt={name}
          style={{ maxWidth: '100%', height: 'auto', maxHeight: 720, display: 'block', objectFit: 'contain' }}
        />
      )}
      {!blobUrl && !error && (
        <div
          style={{
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: 11,
            letterSpacing: '.12em',
            color: '#888',
            textTransform: 'uppercase',
            alignSelf: 'center',
          }}
        >
          Loading image…
        </div>
      )}
      {error && (
        <div
          style={{
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: 11,
            color: 'oklch(0.55 0.18 25)',
            alignSelf: 'center',
          }}
        >
          {error}
        </div>
      )}
    </div>
  );
}
