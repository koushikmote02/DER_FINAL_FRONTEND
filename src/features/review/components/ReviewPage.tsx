import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';

import { reviewTokens, type Theme } from '@shared/index';

import { useActiveProject } from '../hooks/useActiveProject';
import { ReviewLogProvider } from '../state/ReviewLog';

import { ExportPreview } from './ExportPreview';
import { Marginalia } from './Marginalia';

const THEME: Theme = 'light';

const MIN_W = 1440;
const MIN_H = 900;

function ReviewPageInner({ projectId }: { projectId: string | undefined }): JSX.Element {
  const T = reviewTokens(THEME);
  // Hydration lives here so it survives any remount of the Marginalia tree
  // below us — the previous setup re-instantiated the hook inside Marginalia,
  // which meant transient remounts (e.g. the `fits` ternary swap or layout
  // churn from zoom) wiped the active-file selection back to the first file.
  const {
    files,
    projectName,
    activeFileId: hydratedActive,
    loading: projectLoading,
    error: projectError,
  } = useActiveProject(projectId);
  const [showExport, setShowExport] = useState(false);

  // Own the active-file selection here (above Marginalia) so it survives any
  // remount of the workspace tree. Adopt the hydrated value once on hydrate;
  // user clicks/tracker jumps override it via setter.
  const [activeFileId, setActiveFileId] = useState<string>('');
  useEffect(() => {
    if (hydratedActive) {
      setActiveFileId((cur) => cur || hydratedActive);
    }
  }, [hydratedActive]);
  // Reset selection when the project changes — covers route navigation.
  useEffect(() => {
    setActiveFileId('');
  }, [projectId]);

  const containerRef = useRef<HTMLDivElement | null>(null);
  // Live size of the outer container. Take max of getBoundingClientRect and
  // window.innerWidth/innerHeight so a brief scrollbar (before overflow:hidden
  // takes effect) doesn't lock us at a smaller width.
  const [size, setSize] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : MIN_W,
    h: typeof window !== 'undefined' ? window.innerHeight : MIN_H,
  }));

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = (): void => {
      const r = el.getBoundingClientRect();
      setSize({
        w: Math.max(Math.round(r.width), window.innerWidth || 0),
        h: Math.max(Math.round(r.height), window.innerHeight || 0),
      });
    };
    measure();
    // Re-measure once paint settles in case a scrollbar disappeared after
    // overflow:hidden was applied.
    const raf1 = requestAnimationFrame(() => {
      const raf2 = requestAnimationFrame(measure);
      // store inner raf so it can be cancelled
      (containerRef as unknown as { _raf?: number })._raf = raf2;
    });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(raf1);
      const inner = (containerRef as unknown as { _raf?: number })._raf;
      if (inner !== undefined) cancelAnimationFrame(inner);
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  useEffect(() => {
    const prevHtml = document.documentElement.style.overflow;
    const prevBody = document.body.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.overflow = prevHtml;
      document.body.style.overflow = prevBody;
    };
  }, []);

  // Workspace fills the container when at least the design minimum (1440×900).
  // On smaller viewports, render at the design minimum and scale down; never
  // scale up.
  const fits = size.w >= MIN_W && size.h >= MIN_H;
  const workspaceW = fits ? size.w : MIN_W;
  const workspaceH = fits ? size.h : MIN_H;
  const scale = fits ? 1 : Math.min(size.w / MIN_W, size.h / MIN_H);

  return (
    <>
      <div
        ref={containerRef}
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100vw',
          height: '100vh',
          margin: 0,
          padding: 0,
          background: T.bg,
          overflow: 'hidden',
        }}
      >
        {fits ? (
          // Workspace fills the entire container — no wrapper needed, so the
          // rails inside Marginalia sit flush at the viewport edges.
          <Marginalia
            theme={THEME}
            onExport={() => setShowExport(true)}
            workspaceWidth={workspaceW}
            workspaceHeight={workspaceH}
            projectId={projectId}
            files={files}
            projectName={projectName}
            activeFileId={activeFileId}
            onActiveFileChange={setActiveFileId}
            projectLoading={projectLoading}
            projectError={projectError}
          />
        ) : (
          // Smaller viewports: render the design minimum and scale down so the
          // layout stays usable; centered with flex.
          <div
            style={{
              width: '100%',
              height: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <div
              style={{
                width: MIN_W,
                height: MIN_H,
                transform: `scale(${scale})`,
                transformOrigin: 'center center',
                flexShrink: 0,
              }}
            >
              <Marginalia
                theme={THEME}
                onExport={() => setShowExport(true)}
                workspaceWidth={MIN_W}
                workspaceHeight={MIN_H}
                projectId={projectId}
                files={files}
                projectName={projectName}
                activeFileId={activeFileId}
                onActiveFileChange={setActiveFileId}
                projectLoading={projectLoading}
                projectError={projectError}
              />
            </div>
          </div>
        )}
      </div>

      <ExportPreview
        T={T}
        open={showExport}
        onClose={() => setShowExport(false)}
        projectName={projectName}
      />
    </>
  );
}

/**
 * Review route entry. Workspace fills the viewport when ≥1440×900; on smaller
 * viewports it scales the design minimum down to fit. Wraps the workspace +
 * export modal in `ReviewLogProvider` so they share the citation + note state.
 */
export function ReviewPage(): JSX.Element {
  const { projectId } = useParams<{ projectId: string }>();
  return (
    <ReviewLogProvider projectId={projectId}>
      <ReviewPageInner projectId={projectId} />
    </ReviewLogProvider>
  );
}
