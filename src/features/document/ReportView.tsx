import { useMemo } from 'react';
import type { Block, ReportModel } from '../../report/model';
import { DrawingView } from '../../ui/DrawingView';

function MapPicture({ block }: { block: Extract<Block, { t: 'map' }> }) {
  const src = useMemo(
    () => URL.createObjectURL(new Blob([block.image.png as BlobPart], { type: 'image/png' })),
    [block],
  );
  return (
    <figure>
      <img src={src} alt={block.caption} style={{ width: '100%', maxWidth: 800 }} />
      <figcaption>{block.caption}</figcaption>
    </figure>
  );
}

function BlockView({ block: b }: { block: Block }) {
  switch (b.t) {
    case 'heading': {
      const H = (['h2', 'h3', 'h4'] as const)[b.level]!;
      return <H style={{ textAlign: b.align ?? 'left' }}>{b.text}</H>;
    }
    case 'text':
      return (
        <p
          style={{
            textAlign: b.align ?? 'left',
            textIndent: b.indent ? 24 : 0,
            whiteSpace: 'pre-line',
          }}
        >
          {b.bold ? <strong>{b.bold} </strong> : null}
          {b.text}
        </p>
      );
    case 'table':
      return (
        <div className="wide">
          <table>
            {b.caption ? <caption>{b.caption}</caption> : null}
            {/* Cells have no identity of their own and are never reordered. */}
            {/* oxlint-disable react/no-array-index-key */}
            <thead>
              <tr>
                {b.head.map((h, i) => (
                  <th key={i}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {b.rows.map((r, i) => (
                <tr key={i}>
                  {r.map((c, k) => (
                    <td key={k}>{c}</td>
                  ))}
                </tr>
              ))}
            </tbody>
            {/* oxlint-enable react/no-array-index-key */}
          </table>
        </div>
      );
    case 'figure':
      return (
        <figure>
          <DrawingView drawing={b.drawing} label={b.caption} maxWidth={b.drawing.width} />
          <figcaption>{b.caption}</figcaption>
        </figure>
      );
    case 'map':
      return <MapPicture block={b} />;
    case 'break':
      return <hr />;
  }
}

export function ReportView({ model }: { model: ReportModel }) {
  return (
    <article className="report" lang={model.language} aria-label={model.title}>
      {/* oxlint-disable-next-line react/no-array-index-key */}
      {model.blocks.map((b, i) => (
        <BlockView key={i} block={b} />
      ))}
    </article>
  );
}
