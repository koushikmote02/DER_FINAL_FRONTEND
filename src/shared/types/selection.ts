export interface SelectionRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SelectionInfo {
  text: string;
  rect: DOMRect;
  rects: DOMRect[];
  page: number | null;
  container: HTMLElement;
}
