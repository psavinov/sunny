# Differences from the Delphi program

Checked against the original routines `LoadAntData` and `Calculation`, compiled unchanged with Free Pascal (`tools/legacy-oracle`). Their results for 13 cases and 78 points are in `tests/fixtures/legacy-results.json`. Without tilt the new engine agrees to 6 digits in every band for all 8 azimuth settings.

To make the results again: `npm run oracle -- <folder with the Delphi sources>`. Docker is needed.

| Delphi defect                                                                                        | Now                                                                                                                   |
| ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| H01 Disabling a channel switched off the previous one, and the chosen channel kept its earlier state | Only the chosen channel is disabled                                                                                   |
| H02, H03 Control points and the table used another azimuth direction                                 | One azimuth convention everywhere                                                                                     |
| H04, H05 Tilt used the horizontal direction setting and was not a true rotation                      | True rotation; results differ for tilted antennas                                                                     |
| H06, H22 The 2 m level could be skipped, sums could start from garbage                               | Always evaluated from zero                                                                                            |
| H10 The passport printed an unrelated maximum at 2 m                                                 | The calculated maximum is printed                                                                                     |
| H12 Control points used one limit for all bands                                                      | Each channel uses the limit of its band                                                                               |
| H13 Losses were counted twice in the document                                                        | Counted once                                                                                                          |
| H14 Tilt was printed in radians                                                                      | Degrees                                                                                                               |
| H16 Unknown frequencies were ignored                                                                 | Reported as an error                                                                                                  |
| H18 VSWR below 1 was accepted                                                                        | Replaced by 1 on import, with a message                                                                               |
| H43 The TV limit was about 900 times too lenient                                                     | 3 V/m for 30-300 MHz without exceptions. The formula `21·f^-0.37` was abolished in 2007 by SanPiN 2.1.8/2.2.4.2302-07 |

Changes in the data:

- Three built-in panel antennas (Kathrein 742150, DB854HV90, RFS PD10270) were damaged in the Delphi program. Compared with the pattern files they came from, the horizontal values are power ratios, although the formula squares them again as field ratios, and the vertical pattern is 0.001 everywhere except at 0° or 0° and 1°. Levels beside the beam were far too low. The horizontal values are now field ratios (equal to the originals to 0.0001), the gain is 15.5, 13.65 and 12.45 dBi instead of 47, and the vertical pattern is an envelope that is never below the original.
- The omnidirectional A6 UHF has the gain, height and beamwidth from the manufacturer page (9.65 dBi instead of 7.5, which was dBd).
- The dish 24HP 71B-1-P could not be identified and is unchanged.
- Own `.ant` files with the same damage get a warning.
- 1122 dishes were added from the register of ISED Canada (Open Government Licence - Canada, `tools/antennas/convert.py`). Each value is the least loss of both sides, both polarizations and half a degree around. Models are left out when size, gain, beamwidth and band do not fit together. Panels and omnidirectional antennas are left out: the register has no vertical patterns, and an estimate from the gain was more than 1 dB too low somewhere for 25 % of 365 panels and 58 % of 88 omnidirectional antennas in manufacturer files.

Changes in the method:

- Antennas with a known length get the near zone correction of MUK 4.3.3830-22 (formula 14, Fig. 3), closer than `D² / (0.32 λ)`. It only raises the level. The graph has no data below α = 0.9, so its largest value is used there and control points get a warning. An online copy of the older guideline prints 1.32 instead of 0.32; the scan of the printed edition and the worked examples need 0.32.
- Dishes at control points are also calculated by MUK 4.3.1167-02, in the two regions in front of the dish where its examples can be repeated. The zones still use the general formula. Rectangular apertures, horns and the rear side are left out: several printed formulas (2.10, 2.33, 3.13, 4.3) contradict the examples in the same document.
- Ground can be uneven. Without terrain the results are the same as before.
- MUK 4.3.3830-22 replaced MUK 4.3.1677-03 in 2022 and is added to the list of documents in the passport.

Changes in presentation:

- Zones are found as outlines and not read back from screen pixels.
- Zone heights are widened by the outline accuracy.
- The site plan is a map at a standard scale instead of a bitmap.
- On linear charts the axis ends at 5 times the limit when values near an antenna are higher.
- The document has a note when antenna data is unconfirmed.
