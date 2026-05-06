// Shared mock data for the DER review workspace concepts.

const DER_REVIEW_FILES = [
  { id: 'f1', name: '737MAX_RevA.pdf', url: 'review/pdfs/737MAX_RevA.pdf', kind: 'pdf', flagged: 4 },
  { id: 'f2', name: 'FAA-2018-0688-0002.pdf', url: 'review/pdfs/FAA_2018_0688.pdf', kind: 'pdf', flagged: 1 },
  { id: 'f3', name: 'airframe-audit-findings-2026-04-24.pdf', url: 'review/pdfs/airframe_audit_findings.pdf', kind: 'pdf', flagged: 2 },
];

const DER_REVIEW_FORMS = [
  { id: 'AC150', code: 'AC 150/5335-5D', title: 'Standardized Method of Reporting Airport Pavement Strength', loaded: true,
    clauses: [
      { ref: '§ 4.2',  text: 'Pavement Classification Number (PCN) shall be reported with five elements: PCN value, pavement type, subgrade strength, allowable tire pressure, evaluation method.' },
      { ref: '§ 4.3.1', text: 'Subgrade strength categories shall use letter codes A through D, with A indicating the highest strength.' },
      { ref: '§ 4.4',  text: 'Allowable tire pressure shall be classified as W (no limit), X (≤1.50 MPa), Y (≤1.00 MPa), or Z (≤0.50 MPa).' },
      { ref: '§ 4.5',  text: 'Cross-references to drainage and overlay schedules required where rigid pavements adjoin flexible sections.' },
    ] },
  { id: 'AC139', code: 'AC 150/5300-13B', title: 'Airport Design', loaded: false, clauses: [] },
  { id: 'AC548', code: 'AC 150/5340-30J', title: 'Design and Installation Details for Airport Visual Aids', loaded: false, clauses: [] },
];

// Sample annotations (Mira's review work so far)
const DER_REVIEW_ANNOTATIONS = [
  { id: 'a1', fileId: 'f1', page: 3, status: 'approved', note: 'PCN values match.', clause: '§ 4.2', y: 18, h: 8, time: '14:22' },
  { id: 'a2', fileId: 'f1', page: 3, status: 'rejected', note: 'Subgrade strength category mislabeled.', clause: '§ 4.3.1', y: 38, h: 6, time: '14:31' },
  { id: 'a3', fileId: 'f1', page: 3, status: 'hold', note: 'Pending geotech confirmation.', clause: '§ 4.4', y: 58, h: 10, time: '15:02' },
  { id: 'a4', fileId: 'f1', page: 3, status: 'note', note: 'Cross-reference Drainage_Schematic p.2.', clause: '§ 4.5', y: 76, h: 5, time: '15:14' },
];

const DER_REVIEW_VERSIONS = [
  { v: 'v3', label: 'Current', author: 'Mira', when: 'Just now', changes: 4, current: true },
  { v: 'v2', label: 'Compliance pass', author: 'Mira', when: '2h ago', changes: 11 },
  { v: 'v1', label: 'Initial review', author: 'Mira', when: 'Yesterday', changes: 7 },
];

window.DER_REVIEW_FILES = DER_REVIEW_FILES;
window.DER_REVIEW_FORMS = DER_REVIEW_FORMS;
window.DER_REVIEW_ANNOTATIONS = DER_REVIEW_ANNOTATIONS;
window.DER_REVIEW_VERSIONS = DER_REVIEW_VERSIONS;
