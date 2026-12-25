import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  HeadingLevel,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
  type FileChild,
} from 'docx';
import type { Block, ReportModel } from './model';
import type { Rasterize } from './raster';

const PX_PER_MM = 96 / 25.4;
const COLUMNS_PER_TABLE = 11;

/** Splits a wide table and repeats its first column. */
export function splitTable(
  b: Extract<Block, { t: 'table' }>,
  max = COLUMNS_PER_TABLE,
): { head: string[]; rows: string[][] }[] {
  if (b.head.length <= max) return [{ head: b.head, rows: b.rows }];
  const parts: { head: string[]; rows: string[][] }[] = [];
  for (let i = 1; i < b.head.length; i += max - 1) {
    const pick = (r: string[]) => [r[0]!, ...r.slice(i, i + max - 1)];
    parts.push({ head: pick(b.head), rows: b.rows.map(pick) });
  }
  return parts;
}

function tableOf(head: string[], rows: string[][]): Table {
  const row = (cells: string[], header: boolean) =>
    new TableRow({
      tableHeader: header,
      cantSplit: true,
      children: cells.map(
        (c, i) =>
          new TableCell({
            width: {
              size: head[0] !== '№' ? 100 / head.length : i === 0 ? 5 : 95 / (head.length - 1),
              type: WidthType.PERCENTAGE,
            },
            verticalAlign: VerticalAlign.CENTER,
            margins: { left: 50, right: 50, top: 30, bottom: 30 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new TextRun({ text: c, bold: header, size: 16 })],
              }),
            ],
          }),
      ),
    });
  const line = { style: BorderStyle.SINGLE, size: 4, color: '444444' };
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: line,
      bottom: line,
      left: line,
      right: line,
      insideHorizontal: line,
      insideVertical: line,
    },
    rows: [row(head, true), ...rows.map((r) => row(r, false))],
  });
}

const caption = (text: string) =>
  new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { after: 200 },
    children: [new TextRun({ text, size: 20 })],
  });

const picture = (data: Uint8Array, widthMm: number, heightMm: number, alt: string) =>
  new Paragraph({
    alignment: AlignmentType.CENTER,
    keepNext: true,
    children: [
      new ImageRun({
        type: 'png',
        data,
        transformation: { width: widthMm * PX_PER_MM, height: heightMm * PX_PER_MM },
        altText: { name: alt, description: alt, title: alt },
      }),
    ],
  });

export async function toDocx(model: ReportModel, rasterize: Rasterize): Promise<Blob> {
  const children: FileChild[] = [];
  let breakNext = false;
  const align = (a?: 'center' | 'right') =>
    a === 'center'
      ? AlignmentType.CENTER
      : a === 'right'
        ? AlignmentType.RIGHT
        : AlignmentType.LEFT;
  for (const b of model.blocks) {
    const pageBreakBefore = breakNext;
    breakNext = false;
    switch (b.t) {
      case 'break':
        breakNext = true;
        break;
      case 'heading':
        children.push(
          new Paragraph({
            pageBreakBefore,
            alignment: align(b.align),
            spacing: { before: b.level === 0 ? 4000 : 240, after: 200 },
            heading:
              b.level === 0
                ? HeadingLevel.TITLE
                : b.level === 1
                  ? HeadingLevel.HEADING_1
                  : HeadingLevel.HEADING_2,
            children: [new TextRun({ text: b.text })],
          }),
        );
        break;
      case 'text': {
        const lines = b.text.split('\n');
        children.push(
          new Paragraph({
            pageBreakBefore,
            spacing: { after: 100 },
            alignment: b.align ? AlignmentType.CENTER : AlignmentType.JUSTIFIED,
            ...(b.indent ? { indent: { firstLine: 500 } } : {}),
            children: [
              ...(b.bold ? [new TextRun({ text: `${b.bold} `, bold: true })] : []),
              ...lines.map((text, i) => new TextRun(i ? { text, break: 1 } : { text })),
            ],
          }),
        );
        break;
      }
      case 'table':
        for (const part of splitTable(b)) {
          if (b.caption)
            children.push(
              new Paragraph({
                keepNext: true,
                spacing: { before: 200, after: 80 },
                children: [new TextRun({ text: b.caption, bold: true })],
              }),
            );
          children.push(
            tableOf(part.head, part.rows),
            new Paragraph({ spacing: { after: 60 }, children: [] }),
          );
        }
        break;
      case 'figure': {
        const widthMm = b.drawing.width < 400 ? 95 : 160;
        children.push(
          picture(
            await rasterize(b.drawing),
            widthMm,
            (widthMm * b.drawing.height) / b.drawing.width,
            b.caption || model.title,
          ),
        );
        children.push(caption(b.caption));
        break;
      }
      case 'map':
        children.push(
          picture(b.image.png, b.image.widthMm, b.image.heightMm, model.title),
          caption(b.caption),
        );
    }
  }
  const doc = new Document({
    title: model.title,
    creator: 'Sunny',
    styles: {
      default: {
        document: {
          run: {
            font: 'Times New Roman',
            size: 24,
            language: { value: model.language === 'ru' ? 'ru-RU' : 'en-US' },
          },
        },
        title: { run: { size: 52, bold: true, font: 'Times New Roman', color: '000000' } },
        heading1: { run: { size: 28, bold: true, font: 'Times New Roman', color: '000000' } },
        heading2: { run: { size: 26, bold: true, font: 'Times New Roman', color: '000000' } },
      },
    },
    sections: [
      {
        properties: {
          titlePage: true,
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: 1000, bottom: 1000, left: 1200, right: 850 },
          },
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new TextRun({ children: [PageNumber.CURRENT] })],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });
  return Packer.toBlob(doc);
}
