import { toSvg, type Drawing } from './drawing';

export type Rasterize = (d: Drawing) => Promise<Uint8Array>;

/** 300 dpi for a picture that is 160 mm wide. */
const TARGET_WIDTH = 1890;

export const rasterize: Rasterize = async (d) => {
  const url = URL.createObjectURL(new Blob([toSvg(d)], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = TARGET_WIDTH;
    canvas.height = Math.round((TARGET_WIDTH * d.height) / d.width);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is not available');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('The picture could not be created');
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
};
