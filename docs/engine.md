# Calculation engine

- Coordinates: x east, y north, z up, in metres. Azimuth is clockwise from north, elevation is positive up.
- Horizontal pattern: index is degrees clockwise from boresight. Vertical pattern: index is degrees above boresight.
- Efficiency: `η = 10^(-ΣL/10) · (1 - ((VSWR-1)/(VSWR+1))²)`, every loss counted once.
- Field of a channel: `E = K · √(30·P·G·η) · Fh · Fv / r`, `K = 1.3`. Power density: `S = E² / 3.77`, µW/cm².
- Criterion: the sum of `(E/Elimit)²` or `S/Slimit` over all channels. The boundary of a zone is where it equals 1.
- Tilt is a rotation of the antenna about its horizontal axis.
- SPZ (СЗЗ): the criterion at 2 m. RDZ (ЗОЗ): its maximum over heights above 2 m. BHZ (БОЗ): the whole volume.
- Zone heights are widened by one accuracy step, so that they err on the safe side.
- Frequencies outside 30 kHz - 300 GHz are an error, not zero.

## Limits

Each file in `src/domain/profiles` is one set of limits, with its names in both languages, bands, reflection factors, allowed power reductions and cited documents. A new file is enough to add a set. The calculation, the screen and the document read the same data.

| Limit in the file  | Meaning, f in MHz                                                          |
| ------------------ | -------------------------------------------------------------------------- |
| `E`, `H`, `S`      | Fixed value in V/m, A/m or µW/cm²                                          |
| `EPower`, `SPower` | `a · f^b` in V/m or µW/cm²                                                 |
| `Sum`              | Shares of an electric and a magnetic limit are added (ICNIRP below 30 MHz) |

The duty cycle and the power reduction of a channel count only when the set allows them (`averaging`) and a basis is written. The document lists them with the zones at full power.

## Near zone and dishes

Closer than `D² / (0.32 λ)` the field of an antenna with known length D is multiplied by the correction of MUK 4.3.3830-22, Fig. 3 (`nearZone.ts`). It is used for the Russian limits. FCC OET 65 says that the far-field formula already over-predicts there.

`dish.ts` calculates round dishes by MUK 4.3.1167-02 in front of the dish: `beam` (farther than two diameters, within a quarter of the distance from the axis) and `column` (closer, within the radius). The opening angle is not known, so the feeder gets the highest directivity of the guideline. The result is shown next to the general one and does not change the zones.

## Terrain

`Prepared.ground(x, y)` is the height of the ground above the base of the site. Antennas and horizontal sections are measured from the base, everything else from the ground at its place. The heights come from Mapterhorn tiles, zoom 12, and include roofs and trees, so the ground at the centre can be corrected by hand.

## 3D

The task `volume` cuts the space above the limit into about 24 horizontal slabs. Each slab is the horizontal section in its middle.

Not modelled: rear side and edge of dishes, rectangular apertures and horns, shadowing by buildings or hills, reflection beyond `K`.

## Buildings

Outlines and heights come from OpenStreetMap through the public Overpass server, only when the user asks. A missing height is estimated as 3 m per storey, or stays unknown. Courtyards count as part of the building.

For each building under the restriction zone the engine finds the highest criterion from the ground to the roof, the highest one up to 2 m above the roof, and the lowest height where the limit is exceeded, less one accuracy step. Attenuation by walls is ignored, which errs on the safe side. Buildings of unknown height are listed separately.

The project stores where buildings were searched. If the zone later grows or the centre moves beyond that area, the screen and the document say that the check is incomplete.
