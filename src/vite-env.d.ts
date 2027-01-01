/// <reference types="vite/client" />

// Generated from public/data/ by the plugin in vite.config.ts
declare module "virtual:prefecture-coverage" {
  export const CELLS_PER_DEGREE: number;
  // The grid cells that contain each prefecture's points, as strips of
  // neighbouring cells: [row (latitude), first column, last column (longitude)]
  export const COVERAGE: Record<string, [number, number, number][]>;
}
