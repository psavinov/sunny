/// <reference lib="webworker" />
import { handleRequest } from './handle';
import type { Request } from './protocol';

self.addEventListener('message', (e: MessageEvent<Request>) =>
  handleRequest(e.data, (r) => self.postMessage(r)),
);
