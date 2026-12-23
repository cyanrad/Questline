import { carveNormals } from './relief.js';

self.onmessage = ({ data }: MessageEvent<{ outline: string; faceted: boolean; size: number }>) => {
  const normals = carveNormals(data.outline, data.faceted, data.size);
  self.postMessage(normals, { transfer: [normals.buffer] });
};
