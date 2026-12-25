# Differences from the Delphi program

Checked against the original routines `LoadAntData` and `Calculation`, compiled unchanged with Free Pascal (`tools/legacy-oracle`). Their results for 13 cases and 78 points are in `tests/fixtures/legacy-results.json`. Without tilt the new engine agrees to 6 digits in every band for all 8 azimuth settings.

To make the results again: `npm run oracle -- <folder with the Delphi sources>`. Docker is needed.

| Delphi defect | Now |
|---|---|
| H01 Disabling a channel switched off the previous one, and the chosen channel kept its earlier state | Only the chosen channel is disabled |
| H02, H03 Control points and the table used another azimuth direction | One azimuth convention everywhere |
| H04, H05 Tilt used the horizontal direction setting and was not a true rotation | True rotation; results differ for tilted antennas |
| H06, H22 The 2 m level could be skipped, sums could start from garbage | Always evaluated from zero |
| H10 The passport printed an unrelated maximum at 2 m | The calculated maximum is printed |
| H12 Control points used one limit for all bands | Each channel uses the limit of its band |
| H13 Losses were counted twice in the document | Counted once |
| H14 Tilt was printed in radians | Degrees |
| H16 Unknown frequencies were ignored | Reported as an error |
| H18 VSWR below 1 was accepted | Replaced by 1 on import, with a message |
| H43 The TV limit was about 900 times too lenient | `21·f^-0.37` V/m is applied as written |

Changes in presentation:

- Zones are found as outlines and not read back from screen pixels.
- Zone heights are widened by the outline accuracy.
- The site plan is a map at a standard scale instead of a bitmap.
- On linear charts the axis ends at 5 times the limit when values near an antenna are higher.
- The document has a note when antenna data is unconfirmed.
