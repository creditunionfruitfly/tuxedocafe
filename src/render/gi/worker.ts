import { TriangleBvh, solveGi, type GiGeometry, type GiGrid, type GiLight } from './transport.ts';
interface Request { id: number; geometry?: GiGeometry; grid: GiGrid; light: GiLight }
let bvh: TriangleBvh | undefined;
self.onmessage = (event: MessageEvent<Request>) => {
  const { id, geometry, grid, light } = event.data;
  try {
    const start = performance.now();
    if (geometry) bvh = new TriangleBvh(geometry);
    if (!bvh) throw new Error('Missing café GI geometry');
    const coefficients = solveGi(bvh, grid, light);
    self.postMessage({ id, coefficients, milliseconds: performance.now() - start }, { transfer: [coefficients.buffer] });
  } catch (error) { self.postMessage({ id, error: String(error) }); }
};
