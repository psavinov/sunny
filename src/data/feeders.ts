/** Attenuation as a * sqrt(f) + b * f, dB/100 m with f in MHz, fitted by least squares. */
export interface AttenuationPoint {
  frequencyMHz: number;
  dbPer100M: number;
}

export function fitAttenuation(points: readonly AttenuationPoint[]): { a: number; b: number } {
  let [pp, pq, qq, py, qy] = [0, 0, 0, 0, 0];
  for (const { frequencyMHz: f, dbPer100M: y } of points) {
    // Relative weights, so that low frequencies are fitted as well as high ones.
    const p = Math.sqrt(f) / y;
    const q = f / y;
    pp += p * p;
    pq += p * q;
    qq += q * q;
    py += p;
    qy += q;
  }
  const det = pp * qq - pq * pq;
  if (points.length < 2 || Math.abs(det) < 1e-12 * pp * qq) return { a: pp ? py / pp : 0, b: 0 };
  return { a: (py * qq - qy * pq) / det, b: (qy * pp - py * pq) / det };
}

export function feederLossDbPerM(
  points: readonly AttenuationPoint[],
  frequencyMHz: number,
): number | null {
  if (points.length === 0) return null;
  const { a, b } = fitAttenuation(points);
  return (a * Math.sqrt(frequencyMHz) + b * frequencyMHz) / 100;
}
