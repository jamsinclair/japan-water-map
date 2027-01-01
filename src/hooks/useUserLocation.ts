import { useEffect, useRef, useState } from "preact/hooks";
import type { RefObject } from "preact";
import maplibregl from "maplibre-gl";
import { watchHeading } from "../utils/heading";
import type { GeolocationError } from "../utils/geolocation";

// "following" keeps the map centred on the user. "tracking" only moves the
// marker, after the user has moved the map away.
export type LocationStatus = "off" | "locating" | "following" | "tracking";

const MIN_ZOOM_ON_LOCATE = 16;

function createMarkerElement(): HTMLElement {
  const element = document.createElement("div");
  element.className = "user-location";
  element.innerHTML = `
    <div class="user-location-heading"></div>
    <div class="user-location-dot"></div>
  `;
  return element;
}

export function useUserLocation(
  mapRef: RefObject<maplibregl.Map>,
  onError: (error: GeolocationError) => void,
) {
  const [status, setStatusState] = useState<LocationStatus>("off");
  // Also in a ref, because the event handlers outlive a render
  const statusRef = useRef<LocationStatus>("off");
  const positionRef = useRef<[number, number] | null>(null);
  const stopRef = useRef<(() => void) | null>(null);

  const setStatus = (value: LocationStatus) => {
    statusRef.current = value;
    setStatusState(value);
  };

  const stop = () => {
    stopRef.current?.();
    stopRef.current = null;
    positionRef.current = null;
    setStatus("off");
  };

  const stopFollowing = () => {
    if (statusRef.current === "following") setStatus("tracking");
  };

  const startFollowing = (map: maplibregl.Map, position: [number, number]) => {
    setStatus("following");
    map.flyTo({
      center: position,
      zoom: Math.max(map.getZoom(), MIN_ZOOM_ON_LOCATE),
    });
  };

  const start = (map: maplibregl.Map) => {
    if (!navigator.geolocation) {
      onError({ code: -1, message: "Geolocation is not supported" });
      return;
    }
    setStatus("locating");

    const element = createMarkerElement();
    const marker = new maplibregl.Marker({ element, rotationAlignment: "map" });
    let hasCompass = false;

    const showHeading = (degrees: number | null) => {
      element.classList.toggle("has-heading", degrees !== null);
      if (degrees !== null) marker.setRotation(degrees);
    };

    const stopHeading = watchHeading((degrees) => {
      hasCompass = true;
      showHeading(degrees);
    });

    const recenter = () => {
      const position = positionRef.current;
      // Moving the map now would interrupt a pinch or the first flight.
      // moveend calls this again.
      if (statusRef.current !== "following" || !position || map.isMoving()) {
        return;
      }
      const offset = map.project(position).dist(map.project(map.getCenter()));
      if (offset >= 1) map.easeTo({ center: position, duration: 500 });
    };

    const handleDragStart = (event: { originalEvent?: Event }) => {
      // A pinch also drags the map, but is meant to zoom
      const touches = (event.originalEvent as TouchEvent | undefined)?.touches;
      if (!touches || touches.length < 2) stopFollowing();
    };

    const handleMoveStart = (event: { originalEvent?: Event }) => {
      if (event.originalEvent instanceof KeyboardEvent) stopFollowing();
    };

    map.on("dragstart", handleDragStart);
    map.on("movestart", handleMoveStart);
    map.on("moveend", recenter);

    const watchId = navigator.geolocation.watchPosition(
      ({ coords }) => {
        const position: [number, number] = [coords.longitude, coords.latitude];
        positionRef.current = position;
        marker.setLngLat(position);

        // Direction of travel, which is only known while moving
        if (!hasCompass) {
          const course = coords.heading;
          showHeading(course === null || Number.isNaN(course) ? null : course);
        }

        if (statusRef.current === "locating") {
          marker.addTo(map);
          startFollowing(map, position);
        } else {
          recenter();
        }
      },
      (error) => {
        console.error("Error getting location:", error);
        // Losing the signal for a while is normal once tracking has started
        const isFatal =
          statusRef.current === "locating" ||
          error.code === error.PERMISSION_DENIED;
        if (!isFatal) return;
        stop();
        onError(error);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 10000 },
    );

    stopRef.current = () => {
      navigator.geolocation.clearWatch(watchId);
      stopHeading();
      map.off("dragstart", handleDragStart);
      map.off("movestart", handleMoveStart);
      map.off("moveend", recenter);
      marker.remove();
    };
  };

  // For the location button: start, return to the user's position, or stop
  const toggle = () => {
    const map = mapRef.current;
    if (!map) return;

    if (statusRef.current === "off") {
      start(map);
    } else if (statusRef.current === "tracking" && positionRef.current) {
      startFollowing(map, positionRef.current);
    } else {
      stop();
    }
  };

  useEffect(() => () => stopRef.current?.(), []);

  return { status, toggle, stopFollowing };
}
