/**
 * Mammoth (docx → html) wrapper.
 * Lazy-imported so the docx codepath only loads when used.
 */

export interface MammothResult {
  value: string;
}

export async function convertDocxToHtml(buffer: ArrayBuffer): Promise<MammothResult> {
  const mod = await import('mammoth');
  const m = (mod as unknown as { default?: typeof mod }).default ?? mod;
  return m.convertToHtml({ arrayBuffer: buffer });
}
