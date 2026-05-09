import { useState } from 'react';

import { ACCENTS, formatRelativeTime } from '@shared/index';

import type { Project } from '../types';

interface Props {
  project: Project;
  dark: boolean;
  surface: string;
  rule: string;
  muted: string;
  onClick?: (p: Project) => void;
  onDelete?: (p: Project) => void | Promise<void>;
}

export function ProjectCard({
  project: p,
  dark,
  surface,
  rule,
  muted,
  onClick,
  onDelete,
}: Props): JSX.Element {
  const acc = ACCENTS[p.accent].color;
  const [hover, setHover] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const handleDelete = async (e: React.MouseEvent): Promise<void> => {
    e.stopPropagation();
    if (!onDelete || deleting) return;
    const ok = window.confirm(`Delete project "${p.name}"? This cannot be undone.`);
    if (!ok) return;
    setDeleting(true);
    try {
      await onDelete(p);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      onClick={() => !deleting && onClick?.(p)}
      onMouseEnter={(e) => {
        setHover(true);
        e.currentTarget.style.boxShadow = `0 8px 24px ${
          dark ? 'rgba(0,0,0,.35)' : 'rgba(40,60,120,.08)'
        }`;
        e.currentTarget.style.borderColor = acc;
        e.currentTarget.style.transform = 'translateY(-2px)';
      }}
      onMouseLeave={(e) => {
        setHover(false);
        e.currentTarget.style.boxShadow = 'none';
        e.currentTarget.style.borderColor = rule;
        e.currentTarget.style.transform = 'translateY(0)';
      }}
      style={{
        background: surface,
        border: `1px solid ${rule}`,
        borderRadius: 12,
        overflow: 'hidden',
        cursor: deleting ? 'wait' : 'pointer',
        transition: 'all .2s',
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        opacity: deleting ? 0.5 : 1,
      }}
    >
      <div style={{ height: 3, background: acc, opacity: 0.85 }} />

      {onDelete && (
        <button
          type="button"
          aria-label={`Delete project ${p.name}`}
          title="Delete project"
          onClick={handleDelete}
          disabled={deleting}
          style={{
            position: 'absolute',
            top: 10,
            right: 10,
            zIndex: 2,
            width: 24,
            height: 24,
            border: `1px solid ${rule}`,
            background: dark ? 'rgba(20,24,36,.7)' : 'rgba(255,255,255,.92)',
            color: muted,
            borderRadius: 999,
            padding: 0,
            cursor: deleting ? 'wait' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: hover ? 1 : 0,
            transition: 'opacity .15s, color .15s, border-color .15s',
            backdropFilter: 'blur(6px)',
            WebkitBackdropFilter: 'blur(6px)',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.color = 'oklch(0.55 0.18 25)';
            e.currentTarget.style.borderColor = 'oklch(0.55 0.18 25)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.color = muted;
            e.currentTarget.style.borderColor = rule;
          }}
        >
          <svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M2.5 4h9" />
            <path d="M5.5 4V2.8a1 1 0 0 1 1-1h1a1 1 0 0 1 1 1V4" />
            <path d="M3.5 4l.6 7.2a1 1 0 0 0 1 .9h3.8a1 1 0 0 0 1-.9L10.5 4" />
            <path d="M6 6.5v3.5M8 6.5v3.5" />
          </svg>
        </button>
      )}

      <div
        style={{
          padding: '18px 18px 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          flex: 1,
        }}
      >
        <div>
          <div
            style={{
              fontFamily: "'Lora', serif",
              fontSize: 18,
              fontWeight: 500,
              lineHeight: 1.2,
              letterSpacing: '-0.01em',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              paddingRight: onDelete ? 28 : 0,
            }}
          >
            {p.name}
          </div>
          <div
            style={{
              marginTop: 4,
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: 10,
              color: muted,
              letterSpacing: '.04em',
            }}
          >
            {p.files} files
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 10,
            color: muted,
            fontFamily: "'JetBrains Mono', monospace",
            paddingTop: 10,
            borderTop: `1px solid ${rule}`,
          }}
        >
          <span
            style={{
              textTransform: 'uppercase',
              letterSpacing: '.08em',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: acc,
                display: 'inline-block',
              }}
            />
            {p.tag}
          </span>
          <span>{formatRelativeTime(p.openedAt)}</span>
        </div>

        <div
          style={{
            height: 2,
            borderRadius: 2,
            background: rule,
            overflow: 'hidden',
            marginTop: -4,
          }}
        >
          <div
            style={{
              width: `${p.progress}%`,
              height: '100%',
              background: acc,
              transition: 'width .4s',
            }}
          />
        </div>
      </div>
    </div>
  );
}
