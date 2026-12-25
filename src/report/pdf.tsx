import { Document, Font, Image, Page, StyleSheet, Text, View, pdf } from '@react-pdf/renderer';
import { Fragment, type ReactElement } from 'react';
import { splitTable } from './docx';
import type { Block, ReportModel } from './model';
import type { Rasterize } from './raster';

export interface PdfFonts {
  regular: string;
  bold: string;
}
const MM = 72 / 25.4;
const s = StyleSheet.create({
  page: {
    fontFamily: 'Report',
    fontSize: 10,
    paddingTop: 42,
    paddingBottom: 48,
    paddingLeft: 56,
    paddingRight: 40,
    lineHeight: 1.35,
  },
  p: { marginBottom: 5 },
  bold: { fontWeight: 700 },
  row: { flexDirection: 'row' },
  cell: {
    flex: 1,
    borderWidth: 0.5,
    borderColor: '#444444',
    padding: 2,
    fontSize: 7,
    textAlign: 'center',
  },
  // Anchored from the top (A4 is 842 pt high): "bottom" with an inherited line height crashes the library.
  footer: { position: 'absolute', top: 806, left: 0, right: 0, textAlign: 'center', fontSize: 9 },
});

/** Splits blocks into pages at explicit breaks. */
export function pagesOf(blocks: Block[]): Block[][] {
  const pages: Block[][] = [[]];
  for (const b of blocks)
    if (b.t === 'break') pages.push([]);
    else pages.at(-1)!.push(b);
  return pages.filter((p) => p.length > 0);
}

const dataUrl = (png: Uint8Array) => {
  let text = '';
  for (let i = 0; i < png.length; i += 8192)
    text += String.fromCharCode(...png.subarray(i, i + 8192));
  return `data:image/png;base64,${btoa(text)}`;
};

function render(b: Block, key: string, images: Map<Block, string>): ReactElement | null {
  switch (b.t) {
    case 'heading':
      return (
        <Text
          key={key}
          minPresenceAhead={60}
          style={{
            fontWeight: 700,
            fontSize: [24, 13, 11][b.level]!,
            marginTop: b.level === 0 ? 220 : 10,
            marginBottom: 8,
            textAlign: b.align ?? 'left',
          }}
        >
          {b.text}
        </Text>
      );
    case 'text':
      return (
        <Text
          key={key}
          style={[s.p, { textAlign: b.align ?? 'left', marginLeft: b.indent ? 14 : 0 }]}
        >
          {b.bold ? <Text style={s.bold}>{b.bold} </Text> : null}
          {b.text}
        </Text>
      );
    // Rows are placed directly on the page: the library miscalculates page breaks inside nested boxes.
    case 'table':
      return (
        <Fragment key={key}>
          {splitTable(b).map((part) => (
            <Fragment key={part.head.join('|')}>
              {b.caption ? (
                <Text minPresenceAhead={60} style={[s.bold, { marginTop: 8, marginBottom: 4 }]}>
                  {b.caption}
                </Text>
              ) : null}
              {[part.head, ...part.rows].map((r, i) => (
                // Rows have no identity of their own and are never reordered.
                // oxlint-disable-next-line react/no-array-index-key
                <View key={i} style={s.row} wrap={false}>
                  {r.map((c, j) => (
                    // oxlint-disable-next-line react/no-array-index-key
                    <Text key={j} style={i === 0 ? [s.cell, s.bold] : s.cell}>
                      {c}
                    </Text>
                  ))}
                </View>
              ))}
              <View style={{ height: 6 }} />
            </Fragment>
          ))}
        </Fragment>
      );
    case 'figure':
    case 'map': {
      const [w, h] =
        b.t === 'map'
          ? [b.image.widthMm, b.image.heightMm]
          : b.drawing.width < 400
            ? [95, (95 * b.drawing.height) / b.drawing.width]
            : [160, (160 * b.drawing.height) / b.drawing.width];
      return (
        <View key={key} wrap={false} style={{ alignItems: 'center', marginBottom: 10 }}>
          <Image src={images.get(b)!} style={{ width: w * MM, height: h * MM }} />
          <Text style={{ fontSize: 9, textAlign: 'center' }}>{b.caption}</Text>
        </View>
      );
    }
    case 'break':
      return null;
  }
}

export async function pdfDocument(model: ReportModel, rasterize: Rasterize, fonts: PdfFonts) {
  Font.register({
    family: 'Report',
    fonts: [{ src: fonts.regular }, { src: fonts.bold, fontWeight: 700 }],
  });
  Font.registerHyphenationCallback((w) => [w]);
  const images = new Map<Block, string>();
  for (const b of model.blocks) {
    if (b.t === 'figure') images.set(b, dataUrl(await rasterize(b.drawing)));
    if (b.t === 'map') images.set(b, dataUrl(b.image.png));
  }
  return (
    <Document title={model.title} language={model.language} creator="Sunny">
      {pagesOf(model.blocks).map((blocks, i) => (
        // oxlint-disable-next-line react/no-array-index-key
        <Page key={i} size="A4" style={s.page}>
          {blocks.map((b, k) => render(b, String(k), images))}
          <Text
            fixed
            style={s.footer}
            render={({ pageNumber }) => (pageNumber > 1 ? String(pageNumber) : '')}
          />
        </Page>
      ))}
    </Document>
  );
}

export async function toPdf(
  model: ReportModel,
  rasterize: Rasterize,
  fonts: PdfFonts,
): Promise<Blob> {
  return pdf(await pdfDocument(model, rasterize, fonts)).toBlob();
}
