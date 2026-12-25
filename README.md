# Sunny

Calculates radio frequency exposure around transmitting antennas and produces the sanitary passport (Russian) or an RF exposure assessment report (English). It runs entirely in the browser: there is no server, database or account.

## Commands

| Command                             | Purpose                                                                                                |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `npm ci`                            | Install (Node 24)                                                                                      |
| `npm run dev`                       | Development server                                                                                     |
| `npm run build`, `npm run preview`  | Build to `dist/` and serve it                                                                          |
| `npm run typecheck`, `npm run lint` | Static checks                                                                                          |
| `npm run test:coverage`             | Unit and interface tests, at least 80% coverage                                                        |
| `npm run e2e`                       | Browser tests; first run `npx playwright install chromium`. All browsers: `ALL_BROWSERS=1 npm run e2e` |

## Structure

| Folder                              | Contents                                        |
| ----------------------------------- | ----------------------------------------------- |
| `src/domain`                        | Data schema, angle convention, sets of limits   |
| `src/engine`                        | Calculation, with no browser or interface code  |
| `src/calc`                          | Background worker                               |
| `src/data`                          | Importers, catalogues, project files, IndexedDB |
| `src/state`                         | Open project, undo, autosave, results           |
| `src/report`                        | Document model, texts, figures, DOCX and PDF    |
| `src/map`                           | Map, coordinates, address search, plan picture  |
| `src/features`, `src/app`, `src/ui` | Interface                                       |

More: [engine](docs/engine.md), [differences from Delphi](docs/deviations.md), [parity list](docs/parity.md), [field mapping](docs/mapping.md), [glossary](docs/glossary.md), [deployment](docs/deployment.md).

## Data sources

Dishes in `src/data/seed/dishes.json`: contains information licensed under the [Open Government Licence - Canada](https://open.canada.ca/en/open-government-licence-canada), from the [Spectrum Management System](https://ised-isde.canada.ca/site/spectrum-management-system/en/download-sms-data).
