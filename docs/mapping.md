# Delphi fields and project fields

| `.kmp` / `.ant` key                                                      | Project field                                                                          | Conversion                                        |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Name, Owner, Ownership, Location, Adress, Year, Reconstruction, WorkTime | `site.*`                                                                               | `<br>` becomes a line break; year 0 becomes empty |
| Ant State, Color, Height, Distance                                       | `enabled`, `color`, `heightM`, `distanceM`                                             | Colour from BGR to RGB                            |
| AntAngle, RadAngle                                                       | `positionAzimuthDeg`, `radiationAzimuthDeg`                                            | From CHU and DHA to clockwise from north          |
| PlaceAngle                                                               | `mechanicalTiltDeg`                                                                    | From CVU and DVA to positive up                   |
| FiderName, FiderLoss, FiderLength                                        | `feederName`, `feederLossDbPerM`, `feederLengthM`                                      |                                                   |
| TransName, CombinerLoss, JumpersCount, JumperLoss, MiscLoss              | `transmitterName`, `combinerLossDb`, `jumperCount`, `jumperLossDb`, `additionalLossDb` |                                                   |
| ChannelPower                                                             | none                                                                                   | The power of each channel is used                 |
| Chan State, Frequency, Power, Modulation                                 | `channels[].*`                                                                         | "#" becomes the analogue TV signal type           |
| Gain, WHDD, WVDD, Polarization, Type                                     | `antenna.*`                                                                            |                                                   |
| Length                                                                   | `antenna.largestDimensionM`                                                            | Dropped above 100 m                               |
| KSV                                                                      | `antenna.vswr`                                                                         | Below 1 becomes 1                                 |
| HDD_n                                                                    | `antenna.horizontalPattern`                                                            | Reversed: Delphi counts counter-clockwise         |
| VDD_n                                                                    | `antenna.verticalPattern`                                                              |                                                   |
| Map, RealWidth, RealHeight, FlagX, FlagY                                 | none                                                                                   | Replaced by the map; the position must be set     |
