export type NormalizedBox = readonly [number, number, number, number];

export interface ContainViewport {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ProjectedBox extends ContainViewport {}

export function computeContainViewport(
  containerWidth: number,
  containerHeight: number,
  imageWidth: number,
  imageHeight: number,
): ContainViewport | null {
  const values = [containerWidth, containerHeight, imageWidth, imageHeight];
  if (values.some((value) => !Number.isFinite(value) || value <= 0)) return null;
  const scale = Math.min(containerWidth / imageWidth, containerHeight / imageHeight);
  const width = imageWidth * scale;
  const height = imageHeight * scale;
  return {
    x: (containerWidth - width) / 2,
    y: (containerHeight - height) / 2,
    width,
    height,
  };
}

export function projectNormalizedBox(
  box: NormalizedBox,
  viewport: ContainViewport,
): ProjectedBox | null {
  if (!Array.isArray(box) || box.length !== 4) return null;
  const [x1, y1, x2, y2] = box;
  if ([x1, y1, x2, y2].some((v) => !Number.isFinite(v)) ||
      x1 < 0 || y1 < 0 || x2 > 1 || y2 > 1 || x1 >= x2 || y1 >= y2) {
    return null;
  }
  return {
    x: viewport.x + x1 * viewport.width,
    y: viewport.y + y1 * viewport.height,
    width: (x2 - x1) * viewport.width,
    height: (y2 - y1) * viewport.height,
  };
}

export function projectNormalizedPolygon(
  points: readonly (readonly [number, number])[],
  viewport: ContainViewport,
): string | null {
  if (!Array.isArray(points) || points.length < 3) return null;
  const projected: string[] = [];
  for (const point of points) {
    if (!Array.isArray(point) || point.length !== 2) return null;
    const [x, y] = point;
    if (![x, y].every(Number.isFinite) || x < 0 || x > 1 || y < 0 || y > 1) return null;
    projected.push(`${viewport.x + x * viewport.width},${viewport.y + y * viewport.height}`);
  }
  return projected.join(' ');
}
