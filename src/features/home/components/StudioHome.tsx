import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { formatToday, useIsMobileDevice, useViewport, type Theme } from '@shared/index';
import { useAuth } from '@app/auth/AuthProvider';

import { touchProject } from '../api';
import { useProjectFilter, type Filter } from '../hooks/useProjectFilter';
import { useProjects } from '../hooks/useProjects';
import { useUpload } from '../hooks/useUpload';
import type { Project } from '../types';

import { ConstellationGraph } from './ConstellationGraph';
import { ProjectCard } from './ProjectCard';
import { SearchIcon } from './SearchIcon';
import { UploadModal } from './UploadModal';

interface Props {
  theme?: Theme;
}

const FILTERS: ReadonlyArray<Filter> = ['all', 'active', 'review', 'completed'];

/**
 * Studio Home — landing page. Greeting, hero (new project + constellation),
 * filterable project gallery. Upload finalizes via useUpload then navigates
 * to /review.
 */
export function StudioHome({ theme = 'light' }: Props): JSX.Element {
  const navigate = useNavigate();
  const { isMobile, isTablet } = useViewport();
  const isMobileDevice = useIsMobileDevice();
  const { signOut, user } = useAuth();

  const [hoverHero, setHoverHero] = useState<'new' | 'graph' | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [hoverNode, setHoverNode] = useState<string | null>(null);
  const [comingSoon, setComingSoon] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountBtnRef = useRef<HTMLButtonElement | null>(null);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

  const upload = useUpload();
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const projectsApi = useProjects();
  const filterApi = useProjectFilter(projectsApi.data);

  const openProject = (p: Project): void => {
    void touchProject(p.id).catch(() => {
      /* fire-and-forget bump */
    });
    navigate(`/review/${p.id}`);
  };

  useEffect(() => {
    if (!isMobileDevice) setMenuOpen(false);
  }, [isMobileDevice]);

  // Account dropdown: dismiss on outside click or Esc.
  useEffect(() => {
    if (!accountOpen) return;
    const onDown = (e: MouseEvent): void => {
      const t = e.target as Node | null;
      if (!t) return;
      if (accountMenuRef.current?.contains(t)) return;
      if (accountBtnRef.current?.contains(t)) return;
      setAccountOpen(false);
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setAccountOpen(false);
    };
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [accountOpen]);

  useEffect(() => {
    if (!comingSoon) return;
    const t = setTimeout(() => setComingSoon(null), 1800);
    return () => clearTimeout(t);
  }, [comingSoon]);

  useEffect(() => {
    if (!upload.uploadOpen) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') upload.closeUpload();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [upload]);

  const handleCreate = async (): Promise<void> => {
    // eslint-disable-next-line no-console
    console.log('[upload] handleCreate fired');
    const id = await upload.create();
    // eslint-disable-next-line no-console
    console.log('[upload] handleCreate got id:', id);
    if (!id) return;
    void projectsApi.refresh();
    // eslint-disable-next-line no-console
    console.log(`[upload] navigating to /review/${id} in 700ms`);
    setTimeout(() => {
      // eslint-disable-next-line no-console
      console.log(`[upload] navigate now`);
      navigate(`/review/${id}`);
    }, 700);
  };

  const dark = theme === 'dark';
  const bg = dark ? 'oklch(0.14 0.005 250)' : 'oklch(0.97 0.005 80)';
  const surface = dark ? 'oklch(0.18 0.005 250)' : 'oklch(1 0 0)';
  const ink = dark ? 'oklch(0.96 0.005 80)' : 'oklch(0.18 0.01 250)';
  const muted = dark ? 'oklch(0.62 0.005 250)' : 'oklch(0.45 0.01 250)';
  const rule = dark ? 'oklch(0.26 0.005 250)' : 'oklch(0.90 0.005 250)';
  const accent = 'oklch(0.55 0.16 255)';

  // Identity derived from the Supabase session: prefer the name set at sign-up,
  // fall back to the email's local part, then a neutral greeting.
  const displayName =
    ((user?.user_metadata?.name as string | undefined) ?? '').trim() ||
    (user?.email ? user.email.split('@')[0] : '') ||
    'there';
  const greetName = displayName.charAt(0).toUpperCase() + displayName.slice(1);
  const accountEmail = user?.email ?? '';
  const avatarInitial = (greetName || accountEmail || '?').charAt(0).toUpperCase();

  const accountMenuItemStyle = {
    display: 'block',
    width: '100%',
    textAlign: 'left' as const,
    border: 0,
    background: 'transparent',
    padding: '10px 14px',
    fontFamily: "'Montserrat', sans-serif",
    fontSize: 13,
    color: ink,
    cursor: 'pointer' as const,
  };

  return (
    <div
      style={{
        background: bg,
        color: ink,
        minHeight: '100vh',
        fontFamily: "'Lora', Georgia, serif",
      }}
    >
      <div
        style={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          padding: isMobile ? '14px 18px' : isTablet ? '16px 32px' : '20px 56px',
          borderBottom: `1px solid ${rule}`,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 18 : 36 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              userSelect: 'none',
              WebkitUserSelect: 'none',
            }}
          >
            <div
              style={{
                width: 26,
                height: 26,
                borderRadius: 7,
                background: ink,
                color: bg,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontFamily: "'Montserrat', sans-serif",
                fontWeight: 600,
                fontSize: 14,
                letterSpacing: '.02em',
              }}
            >
              D
            </div>
            <div
              style={{
                fontFamily: "'Montserrat', sans-serif",
                fontWeight: 600,
                fontSize: 15,
                letterSpacing: '.06em',
                textTransform: 'uppercase',
              }}
            >
              der
            </div>
          </div>
          {!isMobileDevice && (
            <div
              style={{
                display: 'flex',
                gap: isMobile ? 14 : 26,
                fontSize: 13,
                color: muted,
                fontFamily: "'Montserrat', sans-serif",
                letterSpacing: '.02em',
              }}
            >
              <span style={{ color: ink, fontWeight: 500 }}>Home</span>
              <span style={{ cursor: 'pointer' }} onClick={() => setComingSoon('Library')}>
                Library
              </span>
              <span style={{ cursor: 'pointer' }} onClick={() => setComingSoon('Templates')}>
                Templates
              </span>
              <span style={{ cursor: 'pointer' }} onClick={() => setComingSoon('Activity')}>
                Activity
              </span>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div
            style={{
              display: isMobile ? 'none' : 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '8px 12px',
              border: `1px solid ${rule}`,
              borderRadius: 8,
              width: isTablet ? 220 : 320,
              background: dark ? 'oklch(0.16 0.005 250)' : bg,
            }}
          >
            <SearchIcon size={14} color={muted} />
            <input
              value={filterApi.query}
              onChange={(e) => filterApi.setQuery(e.target.value)}
              placeholder="Search projects, files, tags…"
              style={{
                border: 0,
                outline: 'none',
                background: 'transparent',
                color: ink,
                fontSize: 13,
                width: '100%',
              }}
            />
            <span
              style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: 10,
                color: muted,
                padding: '2px 6px',
                border: `1px solid ${rule}`,
                borderRadius: 4,
              }}
            >
              ⌘K
            </span>
          </div>
          <div style={{ position: 'relative' }}>
            <button
              ref={accountBtnRef}
              type="button"
              onClick={() => setAccountOpen((o) => !o)}
              aria-label="Account menu"
              aria-haspopup="menu"
              aria-expanded={accountOpen}
              title={accountEmail || 'Account'}
              style={{
                width: 32,
                height: 32,
                borderRadius: '50%',
                border: accountOpen ? `2px solid ${ink}` : 0,
                padding: 0,
                background: 'linear-gradient(135deg, oklch(0.7 0.14 70), oklch(0.55 0.16 25))',
                color: 'white',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 600,
                fontSize: 13,
                cursor: 'pointer',
                userSelect: 'none',
                WebkitUserSelect: 'none',
              }}
            >
              {avatarInitial}
            </button>
            {accountOpen && (
              <div
                ref={accountMenuRef}
                role="menu"
                style={{
                  position: 'absolute',
                  top: 'calc(100% + 8px)',
                  right: 0,
                  minWidth: 220,
                  background: surface,
                  border: `1px solid ${rule}`,
                  borderRadius: 10,
                  boxShadow: dark
                    ? '0 12px 32px rgba(0,0,0,.5)'
                    : '0 12px 32px rgba(40,60,120,.14)',
                  zIndex: 200,
                  overflow: 'hidden',
                }}
              >
                <div style={{ padding: '12px 14px', borderBottom: `1px solid ${rule}` }}>
                  <div
                    style={{
                      fontFamily: "'Montserrat', sans-serif",
                      fontSize: 13,
                      fontWeight: 600,
                      color: ink,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {greetName}
                  </div>
                  {accountEmail && (
                    <div
                      style={{
                        marginTop: 2,
                        fontFamily: "'JetBrains Mono', monospace",
                        fontSize: 11,
                        color: muted,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {accountEmail}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setAccountOpen(false);
                    setComingSoon('Account settings');
                  }}
                  style={accountMenuItemStyle}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = dark
                      ? 'oklch(0.22 0.005 250)'
                      : 'oklch(0.96 0.005 250)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'transparent';
                  }}
                >
                  Account settings
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setAccountOpen(false);
                    void signOut();
                  }}
                  style={{ ...accountMenuItemStyle, color: 'oklch(0.55 0.18 25)' }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = dark
                      ? 'oklch(0.24 0.04 25)'
                      : 'oklch(0.96 0.03 25)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'transparent';
                  }}
                >
                  Sign out
                </button>
              </div>
            )}
          </div>
          {isMobileDevice && (
            <button
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
              style={{
                width: 36,
                height: 36,
                borderRadius: 8,
                border: `1px solid ${rule}`,
                background: surface,
                color: ink,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                padding: 0,
              }}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              >
                {menuOpen ? (
                  <>
                    <line x1="3" y1="3" x2="13" y2="13" />
                    <line x1="13" y1="3" x2="3" y2="13" />
                  </>
                ) : (
                  <>
                    <line x1="2.5" y1="4" x2="13.5" y2="4" />
                    <line x1="2.5" y1="8" x2="13.5" y2="8" />
                    <line x1="2.5" y1="12" x2="13.5" y2="12" />
                  </>
                )}
              </svg>
            </button>
          )}
        </div>

        {isMobileDevice && menuOpen && (
          <div
            style={{
              position: 'absolute',
              top: '100%',
              left: 0,
              right: 0,
              zIndex: 150,
              background: surface,
              borderBottom: `1px solid ${rule}`,
              boxShadow: dark ? '0 12px 32px rgba(0,0,0,.5)' : '0 12px 32px rgba(40,60,120,.10)',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {[
              { label: 'Home', current: true, onClick: (): void => setMenuOpen(false) },
              {
                label: 'Library',
                onClick: (): void => {
                  setMenuOpen(false);
                  setComingSoon('Library');
                },
              },
              {
                label: 'Templates',
                onClick: (): void => {
                  setMenuOpen(false);
                  setComingSoon('Templates');
                },
              },
              {
                label: 'Activity',
                onClick: (): void => {
                  setMenuOpen(false);
                  setComingSoon('Activity');
                },
              },
            ].map((item) => (
              <button
                key={item.label}
                onClick={item.onClick}
                style={{
                  border: 0,
                  background: 'transparent',
                  textAlign: 'left',
                  padding: '14px 18px',
                  fontFamily: "'Montserrat', sans-serif",
                  fontSize: 14,
                  letterSpacing: '.02em',
                  color: item.current ? ink : muted,
                  fontWeight: item.current ? 500 : 400,
                  cursor: 'pointer',
                  borderTop: `1px solid ${rule}`,
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {comingSoon && (
        <div
          style={{
            position: 'fixed',
            top: 24,
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '10px 18px',
            borderRadius: 999,
            background: ink,
            color: bg,
            fontFamily: "'Montserrat', sans-serif",
            fontSize: 13,
            letterSpacing: '.03em',
            boxShadow: dark
              ? '0 12px 32px rgba(0,0,0,.5)'
              : '0 12px 32px rgba(40,60,120,.18)',
            zIndex: 200,
          }}
        >
          {comingSoon} — coming soon
        </div>
      )}

      <div
        style={{
          padding: isMobile ? '24px 16px 32px' : isTablet ? '28px 32px 36px' : '36px 56px 48px',
          maxWidth: 1600,
          margin: '0 auto',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-end',
            marginBottom: 26,
          }}
        >
          <div>
            <div
              style={{
                fontSize: 12,
                color: muted,
                fontFamily: "'JetBrains Mono', monospace",
                letterSpacing: '.08em',
                textTransform: 'uppercase',
              }}
            >
              {formatToday()}
            </div>
            <div
              style={{
                fontSize: isMobile ? 28 : 36,
                fontWeight: 500,
                letterSpacing: '-0.02em',
                marginTop: 8,
                fontFamily: 'Lora',
              }}
            >
              Welcome back,{' '}
              <span
                style={{
                  fontFamily: "'Lora', serif",
                  fontStyle: 'italic',
                  fontWeight: 500,
                }}
              >
                {greetName}
              </span>
              .
            </div>
          </div>
          <div />
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr',
            gap: isMobile ? 14 : 18,
            marginBottom: 44,
          }}
        >
          <div
            onMouseEnter={() => setHoverHero('new')}
            onMouseLeave={() => setHoverHero(null)}
            onClick={upload.openUpload}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const files = e.dataTransfer?.files;
              if (files && files.length) {
                upload.ingestFiles(files);
              }
              upload.openUpload();
            }}
            style={{
              position: 'relative',
              height: isMobile ? 240 : 320,
              borderRadius: 14,
              overflow: 'hidden',
              background: dragOver
                ? `linear-gradient(135deg, ${accent}, oklch(0.6 0.18 280))`
                : surface,
              border: dragOver ? `1px solid ${accent}` : `1px solid ${rule}`,
              cursor: 'pointer',
              transition: 'all .25s',
              boxShadow:
                hoverHero === 'new'
                  ? `0 14px 44px ${dark ? 'rgba(0,0,0,.45)' : 'rgba(40,60,120,.10)'}`
                  : 'none',
              transform: hoverHero === 'new' ? 'translateY(-2px)' : 'translateY(0)',
            }}
          >
            <svg
              width="100%"
              height="100%"
              style={{ position: 'absolute', inset: 0, opacity: dragOver ? 0.18 : 0.5 }}
            >
              <defs>
                <pattern
                  id="studio-grid"
                  width="28"
                  height="28"
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d="M 28 0 L 0 0 0 28"
                    fill="none"
                    stroke={dragOver ? 'white' : rule}
                    strokeWidth="1"
                  />
                </pattern>
              </defs>
              <rect width="100%" height="100%" fill="url(#studio-grid)" />
            </svg>
            <div
              style={{
                position: 'absolute',
                inset: 0,
                padding: 36,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                }}
              >
                <div
                  style={{
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: 11,
                    letterSpacing: '.18em',
                    color: dragOver ? 'rgba(255,255,255,.85)' : muted,
                    textTransform: 'uppercase',
                  }}
                >
                  01 · NEW
                </div>
              </div>
              <div>
                <div
                  style={{
                    fontSize: 46,
                    fontWeight: 500,
                    lineHeight: 1.05,
                    letterSpacing: '-0.025em',
                    color: dragOver ? 'white' : ink,
                    fontFamily: 'Lora',
                  }}
                >
                  {dragOver ? (
                    'Release to upload'
                  ) : (
                    <>
                      <span
                        style={{
                          fontFamily: "'Lora', serif",
                          fontStyle: 'italic',
                          fontWeight: 500,
                        }}
                      >
                        New
                      </span>{' '}
                      Project
                    </>
                  )}
                </div>
                <div style={{ marginTop: 26, display: 'flex', alignItems: 'center', gap: 12 }}>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      upload.openUpload();
                    }}
                    style={{
                      border: 0,
                      background: dragOver ? 'white' : ink,
                      color: dragOver ? accent : bg,
                      padding: '13px 24px',
                      borderRadius: 999,
                      fontFamily: "'Montserrat', sans-serif",
                      fontSize: 13,
                      fontWeight: 500,
                      cursor: 'pointer',
                      letterSpacing: '.04em',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 10,
                      transition: 'all .2s',
                    }}
                  >
                    Upload folder{' '}
                    <span style={{ display: 'inline-block', transform: 'translateY(-1px)' }}>
                      ↗
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div
            onMouseEnter={() => setHoverHero('graph')}
            onMouseLeave={() => setHoverHero(null)}
            style={{
              position: 'relative',
              height: isMobile ? 240 : 320,
              borderRadius: 14,
              overflow: 'hidden',
              background: surface,
              border: `1px solid ${rule}`,
              cursor: 'pointer',
              transition: 'all .25s',
              boxShadow:
                hoverHero === 'graph'
                  ? `0 14px 44px ${dark ? 'rgba(0,0,0,.45)' : 'rgba(40,60,120,.10)'}`
                  : 'none',
              transform: hoverHero === 'graph' ? 'translateY(-2px)' : 'translateY(0)',
            }}
          >
            <ConstellationGraph
              projects={projectsApi.data}
              dark={dark}
              ink={ink}
              muted={muted}
              rule={rule}
              surface={surface}
              hoverNode={hoverNode}
              setHoverNode={setHoverNode}
            />
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: isMobile ? 'column' : 'row',
            justifyContent: 'space-between',
            alignItems: isMobile ? 'flex-start' : 'center',
            gap: isMobile ? 12 : 0,
            marginBottom: 18,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 16 }}>
            <div
              style={{
                fontFamily: "'Lora', serif",
                fontSize: 26,
                fontWeight: 500,
                fontStyle: 'italic',
              }}
            >
              The Library
            </div>
            <div
              style={{
                fontSize: 12,
                color: muted,
                fontFamily: "'JetBrains Mono', monospace",
              }}
            >
              {filterApi.filtered.length} projects
            </div>
          </div>
          <div
            style={{
              display: 'flex',
              gap: 4,
              padding: 4,
              background: dark ? 'oklch(0.18 0.005 250)' : 'oklch(0.94 0.005 250)',
              borderRadius: 8,
            }}
          >
            {FILTERS.map((t) => (
              <button
                key={t}
                onClick={() => filterApi.setFilter(t)}
                style={{
                  border: 0,
                  padding: '7px 14px',
                  borderRadius: 5,
                  cursor: 'pointer',
                  fontFamily: "'Montserrat', sans-serif",
                  background: filterApi.filter === t ? surface : 'transparent',
                  color: filterApi.filter === t ? ink : muted,
                  fontSize: 12,
                  fontWeight: filterApi.filter === t ? 500 : 400,
                  boxShadow: filterApi.filter === t ? '0 1px 2px rgba(0,0,0,.06)' : 'none',
                  textTransform: 'capitalize',
                }}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: isMobile
              ? '1fr'
              : isTablet
                ? 'repeat(2, 1fr)'
                : 'repeat(4, 1fr)',
            gap: 16,
          }}
        >
          {filterApi.filtered.map((p) => (
            <ProjectCard
              key={p.id}
              project={p}
              dark={dark}
              surface={surface}
              rule={rule}
              muted={muted}
              onClick={openProject}
              onDelete={(target) =>
                projectsApi.remove(target.id).catch((err) => {
                  // eslint-disable-next-line no-console
                  console.error('[home] delete failed', err);
                  window.alert(`Could not delete: ${err instanceof Error ? err.message : err}`);
                })
              }
            />
          ))}
        </div>
        {projectsApi.loading && projectsApi.data.length === 0 && (
          <div
            style={{
              padding: '60px 0',
              textAlign: 'center',
              color: muted,
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: 11,
              letterSpacing: '.18em',
              textTransform: 'uppercase',
            }}
          >
            Loading projects…
          </div>
        )}
        {!projectsApi.loading && projectsApi.error && (
          <div
            style={{
              padding: '60px 0',
              textAlign: 'center',
              color: 'oklch(0.55 0.18 25)',
              fontFamily: "'Lora', serif",
              fontStyle: 'italic',
              fontSize: 16,
            }}
          >
            Could not load projects — {projectsApi.error.message}.{' '}
            <button
              onClick={() => void projectsApi.refresh()}
              style={{
                marginLeft: 8,
                border: `1px solid ${rule}`,
                background: 'transparent',
                color: ink,
                padding: '4px 12px',
                borderRadius: 999,
                fontFamily: "'Montserrat', sans-serif",
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              Retry
            </button>
          </div>
        )}
        {!projectsApi.loading && !projectsApi.error && filterApi.filtered.length === 0 && (
          <div
            style={{
              padding: '60px 0',
              textAlign: 'center',
              color: muted,
              fontFamily: "'Lora', serif",
              fontStyle: 'italic',
              fontSize: 18,
            }}
          >
            {projectsApi.data.length === 0
              ? 'No projects yet — drop a folder above to start.'
              : `No projects match "${filterApi.query}".`}
          </div>
        )}
      </div>

      <input
        ref={(el) => {
          folderInputRef.current = el;
          if (el) {
            el.setAttribute('webkitdirectory', '');
            el.setAttribute('directory', '');
            el.setAttribute('mozdirectory', '');
          }
        }}
        type="file"
        multiple
        style={{ display: 'none' }}
        onChange={(e) => {
          upload.ingestFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {upload.uploadOpen && (
        <UploadModal
          dark={dark}
          bg={bg}
          surface={surface}
          ink={ink}
          muted={muted}
          rule={rule}
          accent={accent}
          files={upload.uploadFiles}
          projectName={upload.projectName}
          setProjectName={upload.setProjectName}
          onPickFolder={() => folderInputRef.current?.click()}
          onClear={upload.clear}
          onClose={upload.closeUpload}
          onCreate={handleCreate}
          creating={upload.creating}
          created={upload.created}
          modalDrag={upload.modalDrag}
          setModalDrag={upload.setModalDrag}
          ingestFiles={upload.ingestFiles}
          error={upload.error}
        />
      )}
    </div>
  );
}
