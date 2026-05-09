/**
 * Compute union bounding rect of a Range across all client rects so multi-line
 * selections produce a complete highlight band.
 */
export function unionSelectionRect(range: Range): DOMRect {
  const rects = range.getClientRects();
  if (!rects || rects.length === 0) return range.getBoundingClientRect();
  let top = Infinity;
  let left = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (!r || (r.width === 0 && r.height === 0)) continue;
    if (r.top < top) top = r.top;
    if (r.left < left) left = r.left;
    if (r.right > right) right = r.right;
    if (r.bottom > bottom) bottom = r.bottom;
  }
  if (!isFinite(top)) return range.getBoundingClientRect();
  return new DOMRect(left, top, right - left, bottom - top);
}

export function detectFileKind(name: string): 'pdf' | 'image' | 'docx' | 'file' {
  const m = (name || '').match(/\.([a-z0-9]+)$/i);
  const ext = m ? m[1]!.toLowerCase() : '';
  if (ext === 'pdf') return 'pdf';
  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'tiff', 'bmp', 'svg'].includes(ext)) {
    return 'image';
  }
  if (['docx', 'doc'].includes(ext)) return 'docx';
  return 'file';
}
