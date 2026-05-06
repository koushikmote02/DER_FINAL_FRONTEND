// Shared mock data for all DER home concepts
const DER_PROJECTS = [
  { id: 'p1', name: 'Boeng 737', opened: '2 hours ago', openedAt: Date.now() - 2*3600e3, progress: 82, files: 47, tag: 'active', accent: 'crimson', preview: 'lines', summary: 'Pavement plan revision · 4 open findings' },
  { id: 'p2', name: 'Honda-part 23', opened: 'Yesterday', openedAt: Date.now() - 26*3600e3, progress: 41, files: 312, tag: 'active', accent: 'cobalt', preview: 'graph', summary: 'Engine mount certification · awaiting reviewer' },
  { id: 'p3', name: 'west jet', opened: '3 days ago', openedAt: Date.now() - 3*86400e3, progress: 95, files: 18, tag: 'review', accent: 'forest', preview: 'topo', summary: 'Approach lighting compliance · final pass' },
  { id: 'p4', name: 'Onboarding Rewrite', opened: '4 days ago', openedAt: Date.now() - 4*86400e3, progress: 23, files: 64, tag: 'review', accent: 'amber', preview: 'grid', summary: 'Crew procedure manual · §3 redlined' },
  { id: 'p5', name: 'Monograph · Vol. III', opened: 'Last week', openedAt: Date.now() - 7*86400e3, progress: 67, files: 121, tag: 'completed', accent: 'plum', preview: 'columns', summary: 'Structural addendum · signed and archived' },
  { id: 'p6', name: 'Subsea Cable Routes', opened: '2 weeks ago', openedAt: Date.now() - 14*86400e3, progress: 12, files: 230, tag: 'active', accent: 'cobalt', preview: 'wave', summary: 'Bathymetric survey · ingest in progress' },
  { id: 'p7', name: 'Type Specimen — Reverie', opened: '3 weeks ago', openedAt: Date.now() - 21*86400e3, progress: 100, files: 9, tag: 'completed', accent: 'amber', preview: 'serif', summary: 'Brand foundry filing · approved' },
  { id: 'p8', name: 'Patent Filings · 2025', opened: 'Last month', openedAt: Date.now() - 32*86400e3, progress: 58, files: 89, tag: 'review', accent: 'crimson', preview: 'doc', summary: 'Q2 disclosures · 12 claims pending' },
];

const DER_ACCENTS = {
  crimson: { hue: 18, color: 'oklch(0.58 0.18 25)', soft: 'oklch(0.94 0.04 25)' },
  cobalt:  { hue: 250, color: 'oklch(0.50 0.16 255)', soft: 'oklch(0.94 0.03 255)' },
  forest:  { hue: 145, color: 'oklch(0.48 0.10 150)', soft: 'oklch(0.94 0.03 150)' },
  amber:   { hue: 70,  color: 'oklch(0.68 0.14 75)',  soft: 'oklch(0.94 0.04 80)' },
  plum:    { hue: 320, color: 'oklch(0.45 0.12 330)', soft: 'oklch(0.94 0.03 330)' },
};

window.DER_PROJECTS = DER_PROJECTS;
window.DER_ACCENTS = DER_ACCENTS;
