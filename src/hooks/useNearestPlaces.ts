import { useEffect, useRef, useState } from "preact/hooks";
import type { AmenitySource } from "../utils/dataLoader";
import {
  findNearestPlaces,
  getDistance,
  NearestPlaces,
  Position,
} from "../utils/nearest";

// Metres that the user has to move before searching again
const MIN_MOVEMENT = 10;

// Nearest places to the user while isActive, updated as they move. Null until
// the first search is done.
export function useNearestPlaces(
  isActive: boolean,
  position: Position | null,
  amenities: AmenitySource[],
): NearestPlaces | null {
  const [nearest, setNearest] = useState<NearestPlaces | null>(null);
  const lastSearch = useRef<{ position: Position; key: string } | null>(null);
  const searchId = useRef(0);
  const shownId = useRef(0);
  const key = amenities.join();

  useEffect(() => {
    if (!isActive) {
      lastSearch.current = null;
      shownId.current = ++searchId.current; // Ignore searches still running
      setNearest(null);
      return;
    }
    if (!position) return;

    const last = lastSearch.current;
    if (
      last?.key === key &&
      getDistance(last.position, position) < MIN_MOVEMENT
    ) {
      return;
    }
    lastSearch.current = { position, key };

    const id = ++searchId.current;
    findNearestPlaces(position, amenities).then((result) => {
      if (id < shownId.current || !lastSearch.current) return;
      shownId.current = id;
      setNearest(result);
    });
  }, [isActive, position, key]);

  return nearest;
}
