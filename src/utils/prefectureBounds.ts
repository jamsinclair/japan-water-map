import type { LngLatBounds } from "maplibre-gl";
import { CELLS_PER_DEGREE, COVERAGE } from "virtual:prefecture-coverage";

// Get the prefectures that have data in or right next to the viewport
export function getPrefecturesInViewport(bounds: LngLatBounds): string[] {
  const toCell = (degrees: number) => Math.floor(degrees * CELLS_PER_DEGREE);
  const south = toCell(bounds.getSouth());
  const west = toCell(bounds.getWest());
  const north = toCell(bounds.getNorth());
  const east = toCell(bounds.getEast());

  return Object.keys(COVERAGE).filter((prefecture) =>
    COVERAGE[prefecture].some(
      ([row, firstColumn, lastColumn]) =>
        row >= south &&
        row <= north &&
        lastColumn >= west &&
        firstColumn <= east,
    ),
  );
}
