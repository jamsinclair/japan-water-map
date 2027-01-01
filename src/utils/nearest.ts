import { LngLat, LngLatBounds } from "maplibre-gl";
import { RESTRICTED_ACCESS } from "./amenityProperties";
import {
  AmenityPoint,
  AmenitySource,
  loadAmenityPoints,
  mergePoints,
} from "./dataLoader";
import { getPrefecturesInViewport } from "./prefectureBounds";

export type Position = [lng: number, lat: number];

export interface NearestPlaces {
  // Nearest first
  places: Partial<Record<AmenitySource, AmenityPoint[]>>;
  // Whether some data didn't load, so that closer places may be missing
  isIncomplete: boolean;
}

const PLACES_PER_AMENITY = 3;

// In degrees. The last one is about 150 km.
const SEARCH_RADII = [0.05, 0.1, 0.2, 0.4, 0.8, 1.6];

// In metres, in a straight line
export function getDistance(from: Position, to: Position): number {
  return new LngLat(...from).distanceTo(new LngLat(...to));
}

// Find the nearest places that the public can use
export async function findNearestPlaces(
  position: Position,
  amenities: AmenitySource[],
): Promise<NearestPlaces> {
  const result: NearestPlaces = { places: {}, isIncomplete: false };
  const [lng, lat] = position;

  const findNearest = async (amenity: AmenitySource) => {
    let nearest: AmenityPoint[] = [];
    for (const radius of SEARCH_RADII) {
      const prefectures = getPrefecturesInViewport(
        new LngLatBounds(
          [lng - radius, lat - radius],
          [lng + radius, lat + radius],
        ),
      );
      const lists = await Promise.all(
        prefectures.map((prefecture) => loadAmenityPoints(amenity, prefecture)),
      );
      const hasFailed = lists.includes(null);
      result.isIncomplete ||= hasFailed;

      // Further away than this, there may be closer places outside the area.
      // East is the closest edge, because degrees of longitude are shorter.
      const reach = getDistance(position, [lng + radius, lat]);
      nearest = mergePoints(lists.filter((list) => list !== null))
        .filter(
          ({ properties }) =>
            !RESTRICTED_ACCESS.includes(properties.access ?? ""),
        )
        .map((place) => ({
          place,
          distance: getDistance(position, place.geometry.coordinates),
        }))
        .filter(({ distance }) => distance <= reach)
        .sort((a, b) => a.distance - b.distance)
        .slice(0, PLACES_PER_AMENITY)
        .map(({ place }) => place);
      // A wider search would most likely fail too
      if (hasFailed || nearest.length === PLACES_PER_AMENITY) break;
    }
    result.places[amenity] = nearest;
  };

  await Promise.all(amenities.map(findNearest));
  return result;
}
