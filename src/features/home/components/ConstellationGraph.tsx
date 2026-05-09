import { Fragment } from 'react';

import { ACCENTS, formatRelativeTime, parseDate } from '@shared/index';

import type { Project } from '../types';

interface Props {
  projects: ReadonlyArray<Project>;
  dark: boolean;
  ink: string;
  muted: string;
  rule: string;
  surface: string;
  hoverNode: string | null;
  setHoverNode: (id: string | null) => void;
}

const W = 720;
const H = 320;
const PAD_X = 40;
const PAD_TOP = 70;
const PAD_BOT = 80;

export function ConstellationGraph({
  projects: allProjects,
  dark,
  ink,
  muted,
  rule,
  surface,
  hoverNode,
  setHoverNode,
}: Props): JSX.Element {
  const projects = allProjects.filter((p) => p.tag !== 'completed');
  const activeCount = allProjects.filter((p) => p.tag === 'active').length;
  const now = Date.now();
  const maxAge =
    projects.reduce((m, p) => Math.max(m, now - parseDate(p.openedAt)), 0) || 1;

  const yFor = (id: string, i: number): number => {
    const seed = (id.charCodeAt(1) || 0) * 13 + i * 47;
    const t = (seed % 1000) / 1000;
    return PAD_TOP + t * (H - PAD_TOP - PAD_BOT);
  };
  const xFor = (p: Project): number => {
    const age = (now - parseDate(p.openedAt)) / maxAge;
    return PAD_X + (1 - age) * (W - PAD_X * 2);
  };

  const hoverP = hoverNode ? projects.find((p) => p.id === hoverNode) : null;

  return (
    <Fragment>
      <div
        style={{
          position: 'absolute',
          top: 24,
          left: 28,
          right: 28,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          zIndex: 2,
          pointerEvents: 'none',
        }}
      >
        <div>
          <div
            style={{
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: 11,
              letterSpacing: '.18em',
              color: muted,
              textTransform: 'uppercase',
            }}
          >
            02 · RESUME
          </div>
          <div
            style={{
              marginTop: 8,
              fontFamily: "'Montserrat', sans-serif",
              fontSize: 28,
              fontWeight: 500,
              letterSpacing: '-0.02em',
              lineHeight: 1.1,
            }}
          >
            Pick up where you{' '}
            <span style={{ fontFamily: "'Lora', serif", fontStyle: 'italic', fontWeight: 500 }}>
              left off
            </span>
            .
          </div>
        </div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '4px 10px',
            borderRadius: 999,
            background: dark ? 'oklch(0.22 0.005 250)' : 'oklch(0.96 0.005 250)',
            fontSize: 11,
            color: muted,
            pointerEvents: 'auto',
          }}
        >
          <div
            style={{
              width: 5,
              height: 5,
              borderRadius: '50%',
              background: 'oklch(0.65 0.18 145)',
            }}
          />
          <span style={{ fontFamily: "'JetBrains Mono', monospace", letterSpacing: '.05em' }}>
            {activeCount} active
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        height="100%"
        preserveAspectRatio="xMidYMid meet"
        style={{ display: 'block', position: 'absolute', inset: 0 }}
      >
        <defs>
          <filter id="node-glow">
            <feGaussianBlur stdDeviation="1.5" />
          </filter>
        </defs>

        <line
          x1={PAD_X}
          y1={H - 56}
          x2={W - PAD_X}
          y2={H - 56}
          stroke={rule}
          strokeDasharray="2 4"
        />
        {projects.map((p) => {
          const x = xFor(p);
          const d = new Date(p.openedAt);
          const months = [
            'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
          ];
          const label = `${months[d.getMonth()]} ${d.getDate()}`;
          return (
            <g key={`tick-${p.id}`} transform={`translate(${x} ${H - 56})`}>
              <line y1="-2" y2="3" stroke={rule} strokeWidth="0.8" />
              <text
                y="15"
                textAnchor="middle"
                fontFamily="'JetBrains Mono', monospace"
                fontSize="8"
                fill={muted}
                letterSpacing=".05em"
              >
                {label}
              </text>
            </g>
          );
        })}

        {projects.flatMap((p, i) =>
          projects
            .slice(i + 1)
            .filter((q) => q.tag === p.tag)
            .slice(0, 1)
            .map((q) => {
              const idx = projects.indexOf(q);
              return (
                <line
                  key={`${p.id}-${q.id}`}
                  x1={xFor(p)}
                  y1={yFor(p.id, i)}
                  x2={xFor(q)}
                  y2={yFor(q.id, idx)}
                  stroke={ACCENTS[p.accent].color}
                  strokeWidth="0.6"
                  strokeOpacity="0.35"
                  strokeDasharray="1 4"
                />
              );
            }),
        )}

        {projects.map((p, i) => {
          const x = xFor(p);
          const y = yFor(p.id, i);
          const acc = ACCENTS[p.accent].color;
          const isHover = hoverNode === p.id;
          const r = isHover ? 8 : 5.5;
          return (
            <g
              key={p.id}
              transform={`translate(${x} ${y})`}
              onMouseEnter={() => setHoverNode(p.id)}
              onMouseLeave={() => setHoverNode(null)}
              style={{ cursor: 'pointer' }}
            >
              {isHover && <circle r="18" fill={acc} fillOpacity="0.15" />}
              <circle r={r + 3} fill={surface} />
              <circle
                r={r}
                fill={acc}
                filter={isHover ? 'url(#node-glow)' : undefined}
                style={{ transition: 'r .15s' }}
              />
              <circle r={r - 2} fill={surface} fillOpacity={isHover ? 0 : 0.4} />
              <circle r="11" fill="none" stroke={rule} strokeWidth="0.8" />
              <circle
                r="11"
                fill="none"
                stroke={acc}
                strokeWidth="1.4"
                strokeDasharray={`${(p.progress / 100) * 2 * Math.PI * 11} 999`}
                transform="rotate(-90)"
                strokeLinecap="round"
              />
            </g>
          );
        })}
      </svg>

      {hoverP && (
        <div
          style={{
            position: 'absolute',
            top: 84,
            right: 24,
            width: 220,
            padding: 14,
            borderRadius: 10,
            background: dark ? 'oklch(0.14 0.01 250)' : 'white',
            border: `1px solid ${rule}`,
            boxShadow: dark
              ? '0 12px 40px rgba(0,0,0,.5)'
              : '0 12px 40px rgba(40,60,120,.10)',
            pointerEvents: 'none',
            zIndex: 3,
          }}
        >
          <div
            style={{
              fontSize: 10,
              color: muted,
              fontFamily: "'JetBrains Mono', monospace",
              letterSpacing: '.1em',
              textTransform: 'uppercase',
            }}
          >
            <span style={{ color: ACCENTS[hoverP.accent].color }}>●</span> {hoverP.tag}
          </div>
          <div
            style={{
              marginTop: 6,
              fontFamily: "'Montserrat', sans-serif",
              fontSize: 15,
              fontWeight: 500,
              lineHeight: 1.25,
              letterSpacing: '-0.005em',
              color: ink,
            }}
          >
            {hoverP.name}
          </div>
          <div
            style={{
              marginTop: 10,
              fontSize: 11,
              color: muted,
              display: 'flex',
              justifyContent: 'space-between',
            }}
          >
            <span>{formatRelativeTime(hoverP.openedAt)}</span>
            <span>{hoverP.files} files</span>
          </div>
          <div
            style={{
              marginTop: 8,
              height: 2,
              borderRadius: 2,
              background: rule,
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${hoverP.progress}%`,
                height: '100%',
                background: ACCENTS[hoverP.accent].color,
              }}
            />
          </div>
          <div
            style={{
              marginTop: 4,
              fontSize: 9,
              color: muted,
              fontFamily: "'JetBrains Mono', monospace",
              textAlign: 'right',
            }}
          >
            {hoverP.progress}%
          </div>
        </div>
      )}

      <div
        style={{
          position: 'absolute',
          bottom: 14,
          left: 28,
          right: 28,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontFamily: "'JetBrains Mono', monospace",
          fontSize: 10,
          letterSpacing: '.1em',
          color: muted,
          textTransform: 'uppercase',
          pointerEvents: 'none',
        }}
      >
        <span />
        <span style={{ color: ink }}>hover to inspect →</span>
      </div>
    </Fragment>
  );
}
