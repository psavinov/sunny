# Parity with the Delphi program

Every function, document part and known defect of the Delphi program, and what became of it. Differences in results are explained in [deviations](deviations.md).

## Functions

| Delphi                                    | Here                                                                                    | Status                              |
| ----------------------------------------- | --------------------------------------------------------------------------------------- | ----------------------------------- |
| Main menu, F1-F3, F10                     | Page header, tabs, keyboard shortcuts on the Settings page                              | Changed                             |
| Project data                              | Facility tab                                                                            | Kept                                |
| Antenna list, installed antenna, channels | Antennas tab                                                                            | Kept                                |
| Project files `.kmp`                      | Opened, not written. Own format `.sunny.json`                                           | Changed                             |
| Antenna files `.ant`                      | Opened, not written. MSI/Planet files are new                                           | Changed                             |
| Site plan bitmap and centre flag          | OpenStreetMap with a movable centre                                                     | Replaced                            |
| Antenna database, pattern drawing         | Antennas page                                                                           | Kept                                |
| Copy, mirror, rotate and scale a pattern  | Pattern editor                                                                          | Kept                                |
| Reference lists                           | Reference lists page                                                                    | Kept, without test and joke records |
| Angle settings                            | One fixed convention. The settings are asked for only when a Delphi project is imported | Replaced                            |
| Horizontal and vertical sections          | Calculation tab                                                                         | Kept                                |
| Five charts of intensity against distance | One chart per band that is in use                                                       | Kept                                |
| СЗЗ, ЗОЗ and БОЗ                          | Zones, also on the map and in 3D                                                        | Kept                                |
| Table by distance and height              | Table, CSV export                                                                       | Kept                                |
| Control points                            | Table, map, suggestions, measurements                                                   | Kept                                |
| Automatic range                           | Bounds that are proved, not searched                                                    | Replaced                            |
| Export of pictures and tables             | SVG and CSV                                                                             | Kept                                |
| Sanitary passport through Word            | DOCX and PDF without Word                                                               | Kept                                |
| Help                                      | Help page                                                                               | Rewritten                           |
| Hardware key, registry, splash screen     | -                                                                                       | Removed                             |

## Document

| Part of the Delphi document                                              | Here                                                                                                            |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| Title page                                                               | Kept                                                                                                            |
| Items 1-9                                                                | Kept                                                                                                            |
| Item 10, transmitters; item 11, antennas                                 | Kept                                                                                                            |
| Item 12, limits                                                          | Kept, printed from the limits used in the calculation                                                           |
| Item 13, results                                                         | Kept, the printed maximum is the calculated one                                                                 |
| Protection measures, appendix list, signatures                           | Kept, with the accepted corrections                                                                             |
| Appendix 1, patterns, linear scale                                       | Kept                                                                                                            |
| Appendix 2: norms, source data, sections, charts, tables, control points | Kept                                                                                                            |
| Appendix 3, plan with the zones                                          | Kept, on a map with a standard scale                                                                            |
| -                                                                        | New, each can be switched off: buildings, comparison of variants                                                |
| -                                                                        | New, only when the data is there: measurements, dishes, power reductions, terrain, note on unconfirmed antennas |
| -                                                                        | One document added to the list of norms: МУК 4.3.3830-22                                                        |

The approved Russian wording is stored in `tests/fixtures/approved-text.ru.json`, and a test fails when it changes.

## Defects

| Defect                                                                   | Now                                                         |
| ------------------------------------------------------------------------ | ----------------------------------------------------------- |
| H01 Disabling a channel switches off the wrong one                       | Fixed, tested against the compiled original                 |
| H02, H03 Control points and the table use another direction              | Fixed, one convention                                       |
| H04, H05 Tilt                                                            | Fixed, a true rotation                                      |
| H06 The 2 m level may be skipped                                         | Fixed                                                       |
| H07, H08 Automatic range hangs or restores wrong values                  | Gone, the range is calculated                               |
| H09 Two field formulas                                                   | One formula                                                 |
| H10 Wrong maximum at 2 m in the passport                                 | Fixed                                                       |
| H11 Printed and calculated limits differ                                 | One source for both                                         |
| H12 One limit for all bands at control points                            | Fixed                                                       |
| H13 Losses counted twice in the report                                   | Fixed                                                       |
| H14 Radians printed as degrees                                           | Fixed                                                       |
| H15 Errors are swallowed                                                 | Every error is shown                                        |
| H16 Unknown frequencies are ignored                                      | An error with the name of the antenna                       |
| H17 TV is marked with "#"                                                | Signal type of the channel                                  |
| H18 Impossible VSWR                                                      | Replaced on import, with a message                          |
| H19 Placeholder antenna data                                             | Gains from manufacturer files; still marked unconfirmed     |
| H20 Accuracy depends on the range                                        | Accuracy is a setting in metres                             |
| H21 The report reads the screen                                          | The report has its own calculation                          |
| H22 Sums start from garbage                                              | Fixed                                                       |
| H23-H25 Grid cells, global state and forms as the data model             | Typed project data, one store                               |
| H26 Zones are read back from pixels                                      | Outlines are calculated                                     |
| H27 Word and clipboard automation                                        | Files are written directly                                  |
| H28 Calculation blocks the interface                                     | Background worker, can be cancelled                         |
| H29 Saved plans cannot be reopened                                       | Everything is in the project file                           |
| H30 Debug file on drive C                                                | Gone                                                        |
| H31 Number format depends on Windows                                     | Depends on the language; files always use a point           |
| H32 Angle meaning is a local setting                                     | Fixed convention                                            |
| H33 Antennas are linked by file name                                     | The project holds a copy of each antenna                    |
| H34, H35 Hardware key, registry                                          | Gone                                                        |
| H36 Colours built from text                                              | Colour field                                                |
| H37 Fixed limits                                                         | Profiles in `src/domain/profiles`                           |
| H38 Plan is a bitmap with a typed size                                   | Map with coordinates                                        |
| H39 Old norms in the code                                                | Data with a version and an end date                         |
| H40 Unfinished document text                                             | Corrected text, accepted by the owner                       |
| H41 No tests or reference results                                        | Tests, results of the compiled original, published examples |
| H42 Test and joke records                                                | Left out                                                    |
| H43 TV limit is wrong                                                    | 3 V/m; the TV exception no longer exists                    |
| New: power instead of field and lost vertical patterns in three antennas | Repaired; own files get a warning                           |
