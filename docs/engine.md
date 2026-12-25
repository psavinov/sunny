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

Limits come from the profile in `src/domain/norms.ts`. The document reads the same profile.

Not modelled: near zone, aperture method, terrain, reflection beyond `K`.

## Buildings

Outlines and heights come from OpenStreetMap through the public Overpass server, only when the user asks. A missing height is estimated as 3 m per storey, or stays unknown. Courtyards count as part of the building.

For each building under the restriction zone the engine finds the highest criterion from the ground to the roof, the highest one up to 2 m above the roof, and the lowest height where the limit is exceeded, less one accuracy step. Attenuation by walls is ignored, which errs on the safe side. Buildings of unknown height are listed separately.

The project stores where buildings were searched. If the zone later grows or the centre moves beyond that area, the screen and the document say that the check is incomplete.
