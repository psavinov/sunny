import bold from 'dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf?url';
import regular from 'dejavu-fonts-ttf/ttf/DejaVuSans.ttf?url';
import type { ReportModel } from '../../report/model';
import { rasterize } from '../../report/raster';

/** The writers are large, so they are loaded only when a document is saved. */
export async function writeDocument(model: ReportModel, format: 'docx' | 'pdf'): Promise<Blob> {
  if (format === 'docx') return (await import('../../report/docx')).toDocx(model, rasterize);
  return (await import('../../report/pdf')).toPdf(model, rasterize, { regular, bold });
}
