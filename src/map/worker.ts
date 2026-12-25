import { setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

/** A bundled MapLibre cannot find its worker file by itself. */
setWorkerUrl(workerUrl);
