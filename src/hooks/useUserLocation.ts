import { useEffect, useRef, useState } from "preact/hooks";
import type { RefObject } from "preact";
import maplibregl from "maplibre-gl";
import { watchHeading } from "../utils/heading";
import { GeolocationError, isInJapan } from "../utils/geolocation";
import type { Position } from "../utils/nearest";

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
  const [position, setPositionState] = useState<Position | null>(null);
  const positionRef = useRef<Position | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  // Set when the browser only allows the compass after a tap
  const [needsCompassTap, setNeedsCompassTap] = useState(false);
  const retryCompassRef = useRef<(() => void) | null>(null);
  // Set while the user hasn't asked for their location. Errors aren't shown then,
  // and the map stays where it is if they have moved it or aren't in Japan.
  const isAutomaticRef = useRef(false);
  // Whether the user has left the map alone since the start
  const shouldFollowRef = useRef(true);

  const setStatus = (value: LocationStatus) => {
    statusRef.current = value;
    setStatusState(value);
  };

  const setPosition = (value: Position | null) => {
    positionRef.current = value;
    setPositionState(value);
  };

  const setRetryCompass = (retry: (() => void) | null) => {
    retryCompassRef.current = retry;
    setNeedsCompassTap(retry !== null);
  };

  const stop = () => {
    stopRef.current?.();
    stopRef.current = null;
    setRetryCompass(null);
    setPosition(null);
    setStatus("off");
  };

  const stopFollowing = () => {
    shouldFollowRef.current = false;
    if (statusRef.current === "following") setStatus("tracking");
  };

  const startFollowing = (map: maplibregl.Map, position: Position) => {
    setStatus("following");
    map.flyTo({
      center: position,
      zoom: Math.max(map.getZoom(), MIN_ZOOM_ON_LOCATE),
    });
  };

  const start = (map: maplibregl.Map, isAutomatic = false) => {
    if (!navigator.geolocation) {
      onError({ code: -1, message: "Geolocation is not supported" });
      return;
    }
    setStatus("locating");
    shouldFollowRef.current = true;
    isAutomaticRef.current = isAutomatic;

    const element = createMarkerElement();
    const marker = new maplibregl.Marker({ element, rotationAlignment: "map" });
    let hasCompass = false;

    const showHeading = (degrees: number | null) => {
      element.classList.toggle("has-heading", degrees !== null);
      if (degrees !== null) marker.setRotation(degrees);
    };

    let stopHeading = () => {};
    const startHeading = () => {
      stopHeading();
      setRetryCompass(null);
      stopHeading = watchHeading(
        (degrees) => {
          hasCompass = true;
          showHeading(degrees);
        },
        () => setRetryCompass(startHeading),
      );
    };
    startHeading();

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
        if (
          isAutomaticRef.current &&
          statusRef.current === "locating" &&
          !isInJapan(coords.latitude, coords.longitude)
        ) {
          stop();
          return;
        }

        const position: Position = [coords.longitude, coords.latitude];
        setPosition(position);
        marker.setLngLat(position);

        // Direction of travel, which is only known while moving
        if (!hasCompass) {
          const course = coords.heading;
          showHeading(course === null || Number.isNaN(course) ? null : course);
        }

        if (statusRef.current === "locating") {
          marker.addTo(map);
          if (!isAutomaticRef.current) {
            startFollowing(map, position);
          } else if (shouldFollowRef.current) {
            setStatus("following");
            map.jumpTo({ center: position, zoom: MIN_ZOOM_ON_LOCATE });
          } else {
            setStatus("tracking");
          }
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
        if (!isAutomaticRef.current) onError(error);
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

  // Start without being asked, but only if that doesn't show a prompt
  const startIfAllowed = async () => {
    try {
      const { state } = await navigator.permissions.query({
        name: "geolocation",
      });
      const map = mapRef.current;
      if (state === "granted" && map && statusRef.current === "off") {
        start(map, true);
      }
    } catch (error) {
      console.warn("Unable to check the location permission:", error);
    }
  };

  // Make sure that the position is known or on its way. Must be called from a
  // tap.
  const locate = () => {
    const map = mapRef.current;
    if (!map) return;
    isAutomaticRef.current = false;
    if (statusRef.current === "off") start(map);
    else retryCompassRef.current?.();
  };

  // For the location button: start, return to the user's position, or stop
  const toggle = () => {
    const map = mapRef.current;
    if (!map) return;

    if (statusRef.current === "off") {
      start(map);
    } else if (statusRef.current === "tracking" && positionRef.current) {
      retryCompassRef.current?.();
      startFollowing(map, positionRef.current);
    } else if (retryCompassRef.current) {
      retryCompassRef.current();
    } else {
      stop();
    }
  };

  useEffect(() => () => stopRef.current?.(), []);

  return {
    status,
    position,
    needsCompassTap,
    toggle,
    locate,
    startIfAllowed,
    stopFollowing,
  };
}
