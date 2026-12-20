// The download page and AI workers share the active offline version, including old model pins.
export const STATE = "eolietech-offline";
export const INDEX = "/offline-assets.json";

export interface Asset {
  path: string;
  bytes: number;
  hash: string;
}

export interface Index {
  version: string;
  tools: Asset[];
  models: Asset[];
}

export const marker = () => caches.match(INDEX, { cacheName: STATE });
