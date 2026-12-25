import { useMemo } from 'react';
import { toSvg, type Drawing } from '../report/drawing';

/** The drawing is an image, so nothing in it can run as code. */
export function DrawingView({
  drawing,
  label,
  maxWidth,
}: {
  drawing: Drawing;
  label: string;
  maxWidth?: number | string;
}) {
  const src = useMemo(
    () => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(toSvg(drawing))}`,
    [drawing],
  );
  return (
    <img
      src={src}
      alt={label}
      style={{
        width: '100%',
        maxWidth: maxWidth ?? drawing.width * 1.4,
        height: 'auto',
        display: 'block',
      }}
    />
  );
}
