import { useMemo } from 'react';

import { formatBytes } from '@shared/index';

interface Props {
  dark: boolean;
  bg: string;
  surface: string;
  ink: string;
  muted: string;
  rule: string;
  accent: string;
  files: File[];
  projectName: string;
  setProjectName: (v: string) => void;
  onPickFolder: () => void;
  onClear: () => void;
  onClose: () => void;
  onCreate: () => void;
  creating: boolean;
  created: boolean;
  modalDrag: boolean;
  setModalDrag: (v: boolean) => void;
  ingestFiles: (list: FileList | File[]) => void;
  error?: string | null;
}

export function UploadModal({
  dark,
  bg,
  surface,
  ink,
  muted,
  rule,
  accent,
  files,
  projectName,
  setProjectName,
  onPickFolder,
  onClear,
  onClose,
  onCreate,
  creating,
  created,
  modalDrag,
  setModalDrag,
  ingestFiles,
  error,
}: Props): JSX.Element {
  const hasFiles = files.length > 0;

  const folderName = useMemo(() => {
    const f = files.find(
      (x) => (x as File & { webkitRelativePath?: string }).webkitRelativePath,
    ) as (File & { webkitRelativePath?: string }) | undefined;
    return f?.webkitRelativePath
      ? (f.webkitRelativePath.split('/')[0] ?? '')
      : (files[0]?.name ?? '');
  }, [files]);

  const totalBytes = useMemo(
    () => files.reduce((a, b) => a + (b.size || 0), 0),
    [files],
  );

  const fileTypes = useMemo(() => {
    const exts: Record<string, number> = {};
    files.forEach((f) => {
      const m = (f.name || '').match(/\.([a-z0-9]+)$/i);
      const ext = m ? m[1]!.toLowerCase() : 'other';
      exts[ext] = (exts[ext] ?? 0) + 1;
    });
    return Object.entries(exts).sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [files]);

  const canCreate = hasFiles && projectName.trim().length > 0 && !creating;

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100,
        background: dark ? 'rgba(8,10,16,.62)' : 'rgba(28,32,52,.32)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        animation: 'derFade .22s ease-out',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(620px, 100%)',
          background: surface,
          borderRadius: 18,
          border: `1px solid ${rule}`,
          boxShadow: dark
            ? '0 30px 80px rgba(0,0,0,.6), 0 2px 0 rgba(255,255,255,.04) inset'
            : '0 30px 80px rgba(40,60,120,.18)',
          overflow: 'hidden',
          animation: 'derRise .28s cubic-bezier(.2,.8,.2,1)',
          position: 'relative',
        }}
      >
        <div
          style={{
            padding: '22px 28px 18px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            borderBottom: `1px solid ${rule}`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 14 }}>
            <span
              style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: 10,
                letterSpacing: '.22em',
                color: muted,
                textTransform: 'uppercase',
              }}
            >
              01 · NEW
            </span>
            <span
              style={{
                fontFamily: "'Lora', serif",
                fontSize: 22,
                fontWeight: 500,
                letterSpacing: '-0.01em',
                color: ink,
              }}
            >
              <span style={{ fontStyle: 'italic' }}>New</span> Project
            </span>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            style={{
              border: 0,
              background: 'transparent',
              color: muted,
              cursor: 'pointer',
              fontSize: 18,
              lineHeight: 1,
              padding: 6,
              borderRadius: 6,
            }}
          >
            ×
          </button>
        </div>

        <div style={{ padding: 28 }}>
          {!hasFiles ? (
            <div
              onClick={onPickFolder}
              onDragOver={(e) => {
                e.preventDefault();
                setModalDrag(true);
              }}
              onDragLeave={() => setModalDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setModalDrag(false);
                const fl = e.dataTransfer?.files;
                if (fl && fl.length) ingestFiles(fl);
              }}
              style={{
                border: `1.5px dashed ${modalDrag ? accent : rule}`,
                borderRadius: 12,
                padding: '38px 24px',
                textAlign: 'center',
                cursor: 'pointer',
                background: modalDrag
                  ? dark
                    ? 'oklch(0.22 0.04 255)'
                    : 'oklch(0.97 0.03 255)'
                  : 'transparent',
                transition: 'all .2s',
              }}
            >
              <div
                style={{
                  width: 44,
                  height: 44,
                  margin: '0 auto 14px',
                  borderRadius: 10,
                  border: `1px solid ${rule}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: muted,
                }}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
                  <path d="M12 11v6M9 14l3-3 3 3" />
                </svg>
              </div>
              <div
                style={{
                  fontFamily: "'Lora', serif",
                  fontSize: 19,
                  color: ink,
                  letterSpacing: '-0.01em',
                }}
              >
                {modalDrag ? (
                  'Release to add folder'
                ) : (
                  <>
                    Drop a <span style={{ fontStyle: 'italic' }}>folder</span> here
                  </>
                )}
              </div>
              <div style={{ marginTop: 6, fontSize: 12.5, color: muted }}>
                or{' '}
                <span style={{ color: accent, textDecoration: 'underline', textUnderlineOffset: 3 }}>
                  browse from your computer
                </span>
              </div>
            </div>
          ) : (
            <div
              style={{
                border: `1px solid ${rule}`,
                borderRadius: 12,
                padding: 18,
                display: 'flex',
                alignItems: 'center',
                gap: 16,
              }}
            >
              <div
                style={{
                  width: 46,
                  height: 46,
                  borderRadius: 10,
                  background: dark ? 'oklch(0.22 0.04 255)' : 'oklch(0.96 0.04 255)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: accent,
                  flexShrink: 0,
                }}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
                </svg>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    fontFamily: "'Lora', serif",
                    fontSize: 17,
                    color: ink,
                    letterSpacing: '-0.005em',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {folderName || 'Selected files'}
                </div>
                <div
                  style={{
                    marginTop: 3,
                    fontSize: 12,
                    color: muted,
                    fontFamily: "'JetBrains Mono', monospace",
                    letterSpacing: '.02em',
                    display: 'flex',
                    gap: 10,
                    flexWrap: 'wrap',
                  }}
                >
                  <span>{files.length} files</span>
                  <span style={{ opacity: 0.5 }}>·</span>
                  <span>{formatBytes(totalBytes)}</span>
                  {fileTypes.length > 0 && (
                    <>
                      <span style={{ opacity: 0.5 }}>·</span>
                      <span>
                        {fileTypes.map(([e]) => `.${e}`).slice(0, 3).join(' ')}
                      </span>
                    </>
                  )}
                </div>
              </div>
              <button
                onClick={onClear}
                style={{
                  border: `1px solid ${rule}`,
                  background: 'transparent',
                  color: muted,
                  padding: '7px 12px',
                  borderRadius: 999,
                  fontSize: 11.5,
                  fontFamily: "'Montserrat', sans-serif",
                  letterSpacing: '.04em',
                  cursor: 'pointer',
                }}
              >
                Change
              </button>
            </div>
          )}

          <div style={{ marginTop: 22 }}>
            <label
              style={{
                display: 'block',
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: 10,
                letterSpacing: '.18em',
                color: muted,
                textTransform: 'uppercase',
                marginBottom: 8,
              }}
            >
              Project name
            </label>
            <input
              type="text"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder={hasFiles ? 'Name this project' : 'Add a folder first'}
              disabled={!hasFiles}
              autoFocus={hasFiles}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && canCreate) onCreate();
              }}
              style={{
                width: '100%',
                boxSizing: 'border-box',
                fontFamily: "'Lora', serif",
                fontSize: 22,
                fontWeight: 500,
                letterSpacing: '-0.01em',
                color: ink,
                background: 'transparent',
                border: 0,
                borderBottom: `1px solid ${rule}`,
                padding: '10px 2px',
                outline: 'none',
                opacity: hasFiles ? 1 : 0.5,
                transition: 'border-color .15s',
              }}
              onFocus={(e) => (e.target.style.borderBottomColor = accent)}
              onBlur={(e) => (e.target.style.borderBottomColor = rule)}
            />
          </div>
        </div>

        <div
          style={{
            padding: '16px 28px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            background: dark ? 'oklch(0.16 0.005 250)' : 'oklch(0.985 0.003 80)',
            borderTop: `1px solid ${rule}`,
          }}
        >
          <div
            style={{
              fontSize: 11.5,
              color: muted,
              fontFamily: "'JetBrains Mono', monospace",
              letterSpacing: '.04em',
            }}
          >
            {error ? (
              <span style={{ color: 'oklch(0.55 0.18 25)' }}>✕ {error}</span>
            ) : created ? (
              <span style={{ color: 'oklch(0.6 0.16 145)' }}>✓ Project created</span>
            ) : creating ? (
              'Uploading…'
            ) : !hasFiles ? (
              'Step 1 of 2'
            ) : (
              'Step 2 of 2'
            )}
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              onClick={onClose}
              style={{
                border: 0,
                background: 'transparent',
                color: muted,
                padding: '10px 16px',
                borderRadius: 999,
                fontSize: 13,
                fontFamily: "'Montserrat', sans-serif",
                letterSpacing: '.03em',
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>
            <button
              onClick={onCreate}
              disabled={!canCreate}
              style={{
                border: 0,
                cursor: canCreate ? 'pointer' : 'not-allowed',
                background: created
                  ? 'oklch(0.6 0.16 145)'
                  : canCreate
                    ? ink
                    : dark
                      ? 'oklch(0.28 0.005 250)'
                      : 'oklch(0.85 0.005 250)',
                color: created ? 'white' : canCreate ? bg : muted,
                padding: '10px 20px',
                borderRadius: 999,
                fontFamily: "'Montserrat', sans-serif",
                fontSize: 13,
                fontWeight: 500,
                letterSpacing: '.04em',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 10,
                transition: 'all .2s',
              }}
            >
              {creating && (
                <span
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: '50%',
                    border: '1.5px solid currentColor',
                    borderTopColor: 'transparent',
                    animation: 'derSpin .8s linear infinite',
                  }}
                />
              )}
              {created ? 'Created' : creating ? 'Creating' : 'Create project'}
              {!creating && !created && (
                <span style={{ display: 'inline-block', transform: 'translateY(-1px)' }}>↗</span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
