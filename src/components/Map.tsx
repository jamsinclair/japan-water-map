import { useEffect, useRef, useState } from "preact/hooks";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  loadAmenityPoints,
  mergePoints,
  AmenityPoint,
  AmenitySource,
} from "../utils/dataLoader";
import { addAmenityIcons, ICON_IMAGE } from "../utils/amenityIcons";
import { getPrefecturesInViewport } from "../utils/prefectureBounds";
import { updateURLWithLocationDebounced } from "../utils/urlParams";
import {
  addClusterBackground,
  CLUSTER_PROPERTIES,
  getClusterLayout,
} from "../utils/clusterStyle";
import { getLocationErrorMessage } from "../utils/geolocation";
import { LocationStatus, useUserLocation } from "../hooks/useUserLocation";
import { useNearestPlaces } from "../hooks/useNearestPlaces";
import { PlaceSheet } from "./PlaceSheet";

const AMENITIES: AmenitySource[] = ["drinking-water", "toilets"];

// Points are only clustered up to this zoom level
const CLUSTER_MAX_ZOOM = 12;

const LOCATION_BUTTON_STYLES: Record<LocationStatus, string> = {
  off: "bg-white border-gray-200 text-gray-700 hover:bg-gray-50",
  locating: "bg-white border-gray-200 text-blue-600 animate-pulse",
  following: "bg-blue-600 border-blue-600 text-white",
  tracking: "bg-white border-gray-200 text-blue-600 hover:bg-gray-50",
};

// Extra pixels around a tap that still count as hitting an icon
const TAP_TOLERANCE = 12;

// Space to keep around places that the map moves to show. The filters are at the
// top.
const VIEW_MARGIN = { top: 90, side: 60 };

// The description card starts open on wide screens, and covers the right side
const WIDE_SCREEN = 1024;
const CARD_WIDTH = 400;

// How long the map credits stay open on small screens
const ATTRIBUTION_DURATION = 6000;

interface MapProps {
  center: [number, number];
  zoom: number;
  onMapReady?: (map: maplibregl.Map) => void;
  locale?: "en" | "ja";
  showDrinkingWater?: boolean;
  showToilets?: boolean;
  // Go to the user's location when the map opens, if that needs no permission
  startAtUser?: boolean;
}

export function Map({
  center,
  zoom,
  onMapReady,
  locale = "en",
  showDrinkingWater = true,
  showToilets = true,
  startAtUser = false,
}: MapProps) {
  const mapContainer = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const userLocation = useUserLocation(mapRef, (error) =>
    alert(getLocationErrorMessage(error, locale)),
  );

  // Refs rather than state, because the map's event handlers are only created
  // once and would keep seeing the initial state
  const loadedPoints = useRef<
    Record<AmenitySource, Record<string, AmenityPoint[]>>
  >({ "drinking-water": {}, toilets: {} });
  const loadingPrefectures = useRef<Record<AmenitySource, Set<string>>>({
    "drinking-water": new Set(),
    toilets: new Set(),
  });
  const visibleAmenities = useRef<Record<AmenitySource, boolean>>({
    "drinking-water": showDrinkingWater,
    toilets: showToilets,
  });
  visibleAmenities.current = {
    "drinking-water": showDrinkingWater,
    toilets: showToilets,
  };
  const sheetRef = useRef<HTMLElement>(null);
  // Places that the user tapped
  const [selected, setSelected] = useState<AmenityPoint[] | null>(null);
  const [isNearestOpen, setIsNearestOpen] = useState(false);
  const isSheetOpen = selected !== null || isNearestOpen;
  const nearest = useNearestPlaces(
    isNearestOpen,
    userLocation.position,
    AMENITIES.filter((amenity) => visibleAmenities.current[amenity]),
  );
  const loadDataTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const loadDataForViewportRef = useRef<(() => Promise<void>) | null>(null);
  const [orientation, setOrientation] = useState({ bearing: 0, pitch: 0 });

  // Translations for UI elements
  const translations = {
    en: {
      zoomIn: "Zoom In",
      zoomOut: "Zoom Out",
      myLocation: "My Location",
      resetNorth: "Reset to North",
      stopTracking: "Stop Tracking My Location",
      findNearest: "Find Nearest",
      showDirection: "Show My Direction",
    },
    ja: {
      zoomIn: "ズームイン",
      zoomOut: "ズームアウト",
      myLocation: "現在位置",
      resetNorth: "北を上にする",
      stopTracking: "現在位置の追跡を停止",
      findNearest: "近くを探す",
      showDirection: "向きを表示",
    },
  };

  const t = translations[locale];

  // Put the loaded points of the visible amenities on the map
  const showLoadedPoints = () => {
    const source = mapRef.current?.getSource("amenities") as
      | maplibregl.GeoJSONSource
      | undefined;
    source?.setData({
      type: "FeatureCollection",
      features: AMENITIES.filter(
        (amenity) => visibleAmenities.current[amenity],
      ).flatMap((amenity) =>
        mergePoints(Object.values(loadedPoints.current[amenity])),
      ),
    });
  };

  useEffect(() => {
    if (!mapContainer.current) return;

    // Initialize the map
    const map = new maplibregl.Map({
      container: mapContainer.current,
      style: "https://tiles.stadiamaps.com/styles/alidade_smooth.json", // Stadia Maps Alidade Smooth style
      center: [center[1], center[0]], // MapLibre uses [lng, lat] format
      zoom: zoom,
    });

    mapRef.current = map;

    // Add styles for the markers
    const styleElement = document.createElement("style");
    styleElement.textContent = `
      .selected-place {
        width: 36px;
        height: 36px;
        border: 3px solid #2563eb;
        border-radius: 50%;
        background: rgba(37, 99, 235, 0.15) center / 20px no-repeat;
        pointer-events: none;
      }

      .user-location {
        width: 96px;
        height: 96px;
        pointer-events: none;
      }

      .user-location-heading {
        display: none;
        position: absolute;
        inset: 0;
        background: radial-gradient(
          circle,
          rgba(239, 68, 68, 0.7) 10px,
          rgba(239, 68, 68, 0) 48px
        );
        clip-path: polygon(50% 50%, 18% 0, 82% 0);
      }

      .user-location.has-heading .user-location-heading {
        display: block;
      }

      /* Red to distinguish it from the blue water and gray toilet icons */
      .user-location-dot {
        position: absolute;
        inset: 38px;
        border: 2px solid white;
        border-radius: 50%;
        background: #ef4444;
        box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
        animation: user-location-pulse 2s ease-in-out infinite;
      }

      @keyframes user-location-pulse {
        50% {
          transform: scale(1.1);
        }
      }
    `;
    document.head.appendChild(styleElement);

    const updateOrientation = () =>
      setOrientation({ bearing: map.getBearing(), pitch: map.getPitch() });
    map.on("rotate", updateOrientation);
    map.on("pitch", updateOrientation);

    // Call onMapReady callback when map is loaded
    map.on("load", () => {
      addAmenityIcons(map);
      addClusterBackground(map);

      // One source for all amenities, so that their clusters don't overlap
      map.addSource("amenities", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: [],
        },
        cluster: true,
        clusterMaxZoom: CLUSTER_MAX_ZOOM,
        clusterRadius: 75, // Leaves room for the cluster boxes
        clusterProperties: CLUSTER_PROPERTIES,
      });

      map.addLayer({
        id: "clusters",
        type: "symbol",
        source: "amenities",
        filter: ["has", "point_count"],
        layout: getClusterLayout(locale),
        paint: { "text-color": "#1f2937" },
      });

      map.addLayer({
        id: "amenity-points",
        type: "symbol",
        source: "amenities",
        filter: ["!", ["has", "point_count"]],
        layout: {
          "icon-image": ICON_IMAGE,
          "icon-allow-overlap": true,
          // Water is drawn last, because the toilet icon would cover it
          "symbol-sort-key": ["match", ["get", "amenity"], "toilets", 0, 1],
        },
      });

      map.on("click", (e) => {
        const { x, y } = e.point;
        const features = map.queryRenderedFeatures(
          [
            [x - TAP_TOLERANCE, y - TAP_TOLERANCE],
            [x + TAP_TOLERANCE, y + TAP_TOLERANCE],
          ],
          { layers: ["clusters", "amenity-points"] },
        ) as any[];
        const distance = (feature: any) =>
          map.project(feature.geometry.coordinates).dist(e.point);
        features.sort((a, b) => distance(a) - distance(b));

        if (features.length === 0) {
          setSelected(null);
          setIsNearestOpen(false);
          return;
        }
        if (features[0].properties.cluster) {
          setSelected(null);
          zoomToCluster(features[0]);
          return;
        }

        // Water is often right next to a toilet, so show the nearest of each
        setSelected(
          features
            .filter(
              ({ properties }, i) =>
                !properties.cluster &&
                features.findIndex(
                  (other) => other.properties.amenity === properties.amenity,
                ) === i,
            )
            .map(({ geometry, properties }) => ({
              type: "Feature",
              geometry,
              properties,
            })),
        );
      });

      const zoomToCluster = async (cluster: any) => {
        const source = map.getSource("amenities") as maplibregl.GeoJSONSource;
        try {
          const expansionZoom = await source.getClusterExpansionZoom(
            cluster.properties.cluster_id,
          );
          userLocation.stopFollowing();
          map.easeTo({
            center: cluster.geometry.coordinates,
            zoom: expansionZoom + 1,
          });
        } catch (error) {
          console.error("Error getting cluster expansion zoom:", error);
        }
      };

      // Change cursor on hover
      for (const layer of ["clusters", "amenity-points"]) {
        map.on("mouseenter", layer, () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", layer, () => {
          map.getCanvas().style.cursor = "";
        });
      }

      // Only opens by itself on small screens, where it covers the map
      setTimeout(() => {
        mapContainer.current
          ?.querySelector<HTMLElement>(
            ".maplibregl-compact-show .maplibregl-ctrl-attrib-button",
          )
          ?.click();
      }, ATTRIBUTION_DURATION);

      // Load data for current viewport
      loadDataForViewport();

      // Debounced data loading to prevent race conditions on rapid pan/zoom
      const debouncedLoadDataForViewport = () => {
        if (loadDataTimeoutRef.current) {
          clearTimeout(loadDataTimeoutRef.current);
        }
        loadDataTimeoutRef.current = setTimeout(loadDataForViewport, 300); // 300ms debounce
      };

      // Load data when map moves (debounced)
      map.on("moveend", debouncedLoadDataForViewport);

      // Update URL when map moves (debounced)
      map.on("moveend", () => {
        const center = map.getCenter();
        const zoom = map.getZoom();
        updateURLWithLocationDebounced(center.lat, center.lng, zoom, 1000);
      });

      if (onMapReady) {
        onMapReady(map);
      }
    });

    // Load an amenity's points for the prefectures that aren't on the map yet
    const loadAmenity = async (
      amenity: AmenitySource,
      visiblePrefectures: string[],
    ) => {
      const loaded = loadedPoints.current[amenity];
      const loading = loadingPrefectures.current[amenity];
      const newPrefectures = visiblePrefectures.filter(
        (prefecture) => !(prefecture in loaded) && !loading.has(prefecture),
      );
      if (newPrefectures.length === 0) return;

      newPrefectures.forEach((prefecture) => loading.add(prefecture));
      const results = await Promise.all(
        newPrefectures.map((prefecture) =>
          loadAmenityPoints(amenity, prefecture),
        ),
      );
      newPrefectures.forEach((prefecture) => loading.delete(prefecture));

      // The source doesn't exist until the map style has loaded. The map's load
      // event calls this again, and gets the data from the loader's cache.
      if (!mapRef.current?.getSource("amenities")) return;

      // Failed prefectures are left out so that the next map move retries them
      results.forEach((points, i) => {
        if (points) loaded[newPrefectures[i]] = points;
      });
      if (results.some((points) => points !== null)) showLoadedPoints();
    };

    const loadDataForViewport = async () => {
      if (!mapRef.current) return;

      const visiblePrefectures = getPrefecturesInViewport(
        mapRef.current.getBounds(),
      );
      await Promise.all(
        AMENITIES.filter((amenity) => visibleAmenities.current[amenity]).map(
          (amenity) => loadAmenity(amenity, visiblePrefectures),
        ),
      );
    };

    // Store the function in ref for access from other useEffects
    loadDataForViewportRef.current = loadDataForViewport;

    if (startAtUser) userLocation.startIfAllowed();

    // Cleanup on unmount
    return () => {
      if (loadDataTimeoutRef.current) {
        clearTimeout(loadDataTimeoutRef.current);
      }
      // Clean up styles
      if (styleElement.parentNode) {
        styleElement.parentNode.removeChild(styleElement);
      }
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Update map center and zoom when props change
  useEffect(() => {
    if (mapRef.current) {
      userLocation.stopFollowing();
      mapRef.current.setCenter([center[1], center[0]]);
      mapRef.current.setZoom(zoom);
    }
  }, [center, zoom]);

  // Update the points when props change
  useEffect(() => {
    showLoadedPoints();
    // Deselect places that are now hidden
    setSelected((places) => {
      const visible = places?.filter(({ properties }) =>
        properties.amenity === "toilets" ? showToilets : showDrinkingWater,
      );
      if (!places || visible?.length === places.length) return places;
      return visible?.length ? visible : null;
    });
    // Load what a re-enabled amenity missed while it was hidden
    loadDataForViewportRef.current?.();
  }, [showDrinkingWater, showToilets]);

  // The part of the map that the sheet doesn't cover, as distances from its edges
  const getFreeArea = () => {
    const view = mapContainer.current!.getBoundingClientRect();
    const { top, side } = VIEW_MARGIN;
    const area = { top, bottom: side, left: side, right: side };
    if (view.width >= WIDE_SCREEN) area.right += CARD_WIDTH;
    const sheet = sheetRef.current?.getBoundingClientRect();
    if (sheet) {
      // At the bottom on phones, and in the corner on wider screens
      if (sheet.width === view.width) area.bottom += view.bottom - sheet.top;
      else area.left += sheet.right - view.left;
    }
    return area;
  };

  // Mark the selected place, and move the map if the sheet covers it
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selected) return;

    const { coordinates } = selected[0].geometry;
    const element = document.createElement("div");
    element.className = "selected-place";
    const icon =
      selected[0].properties.amenity === "toilets" ? "toilet" : "droplet";
    // The place's own icon may be in a cluster
    const updateIcon = () => {
      const isClustered = map.getZoom() < CLUSTER_MAX_ZOOM + 1;
      element.style.backgroundImage = isClustered ? `url(/${icon}.png)` : "";
    };
    updateIcon();
    map.on("zoom", updateIcon);
    const marker = new maplibregl.Marker({ element })
      .setLngLat(coordinates)
      .addTo(map);

    const { x, y } = map.project(coordinates);
    const area = getFreeArea();
    const { clientWidth, clientHeight } = map.getContainer();
    const clamp = (value: number, min: number, max: number) =>
      Math.max(min, Math.min(max, value));
    const offset: [number, number] = [
      x - clamp(x, area.left, clientWidth - area.right),
      y - clamp(y, area.top, clientHeight - area.bottom),
    ];
    if (offset[0] !== 0 || offset[1] !== 0) {
      userLocation.stopFollowing();
      map.panBy(offset, { duration: 300 });
    }

    return () => {
      map.off("zoom", updateIcon);
      marker.remove();
    };
  }, [selected]);

  // Show the user and the nearest places when they are found, but don't move
  // the map again when they change
  const hasNearest = nearest !== null;
  useEffect(() => {
    const map = mapRef.current;
    const { position } = userLocation;
    if (!map || !nearest || !position) return;

    const bounds = new maplibregl.LngLatBounds(position, position);
    for (const places of Object.values(nearest.places)) {
      if (places.length > 0) bounds.extend(places[0].geometry.coordinates);
    }
    userLocation.stopFollowing();
    map.fitBounds(bounds, { padding: getFreeArea(), maxZoom: 17 });
  }, [hasNearest]);

  // Nearest needs the user's location
  useEffect(() => {
    if (userLocation.status === "off") setIsNearestOpen(false);
  }, [userLocation.status]);

  const handleFindNearest = () => {
    setSelected(null);
    setIsNearestOpen(true);
    userLocation.locate();
  };

  const handleCloseSheet = () => {
    // Closing a place goes back to the nearest places, if it came from there
    if (selected) setSelected(null);
    else setIsNearestOpen(false);
  };

  const handleZoomIn = () => {
    if (mapRef.current) {
      mapRef.current.zoomIn();
    }
  };

  const handleZoomOut = () => {
    if (mapRef.current) {
      mapRef.current.zoomOut();
    }
  };

  const handleResetNorth = () => {
    mapRef.current?.easeTo({ bearing: 0, pitch: 0 });
  };

  const isTracking =
    userLocation.status === "following" || userLocation.status === "locating";
  const locationLabel = !isTracking
    ? t.myLocation
    : userLocation.needsCompassTap
      ? t.showDirection
      : t.stopTracking;

  return (
    <div className="w-full h-full relative">
      <div ref={mapContainer} className="w-full h-full" />

      {/* On phones, the controls are stacked on top of the sheet */}
      <div className="absolute inset-x-0 bottom-0 flex flex-col pointer-events-none sm:contents">
        {/* Map Controls */}
        <div
          className={`self-end mr-4 ${isSheetOpen ? "mb-3" : "mb-20"} sm:m-0 sm:absolute sm:top-4 sm:left-4 flex flex-col gap-2 z-10 pointer-events-auto`}
        >
          {(orientation.bearing !== 0 || orientation.pitch !== 0) && (
            <button
              aria-label={t.resetNorth}
              onClick={handleResetNorth}
              className="w-11 h-11 bg-white rounded-md shadow-md flex items-center justify-center hover:bg-gray-50 transition-colors border border-gray-200 cursor-pointer"
              title={t.resetNorth}
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                style={{ transform: `rotate(${-orientation.bearing}deg)` }}
              >
                <path d="M12 2 L16 12 H8 Z" fill="#ef4444" />
                <path d="M12 22 L8 12 H16 Z" fill="#9ca3af" />
              </svg>
            </button>
          )}
          <div
            className={`bg-white rounded-md shadow-md border border-gray-200 overflow-hidden ${isSheetOpen ? "max-sm:hidden" : ""}`}
          >
            <button
              onClick={handleZoomIn}
              aria-label={t.zoomIn}
              className="w-11 h-11 flex items-center justify-center text-gray-700 hover:bg-gray-50 transition-colors border-b border-gray-200 cursor-pointer"
              title={t.zoomIn}
            >
              +
            </button>
            <button
              aria-label={t.zoomOut}
              onClick={handleZoomOut}
              className="w-11 h-11 flex items-center justify-center text-gray-700 hover:bg-gray-50 transition-colors cursor-pointer"
              title={t.zoomOut}
            >
              −
            </button>
          </div>
          <button
            aria-label={locationLabel}
            onClick={userLocation.toggle}
            className={`w-11 h-11 rounded-md shadow-md flex items-center justify-center transition-colors border cursor-pointer ${LOCATION_BUTTON_STYLES[userLocation.status]}`}
            title={locationLabel}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <circle cx="12" cy="12" r="2" fill="currentColor" />
              <circle
                cx="12"
                cy="12"
                r="8"
                stroke="currentColor"
                strokeWidth="2"
                fill="none"
              />
              <line
                x1="12"
                y1="2"
                x2="12"
                y2="6"
                stroke="currentColor"
                strokeWidth="2"
              />
              <line
                x1="12"
                y1="18"
                x2="12"
                y2="22"
                stroke="currentColor"
                strokeWidth="2"
              />
              <line
                x1="22"
                y1="12"
                x2="18"
                y2="12"
                stroke="currentColor"
                strokeWidth="2"
              />
              <line
                x1="6"
                y1="12"
                x2="2"
                y2="12"
                stroke="currentColor"
                strokeWidth="2"
              />
            </svg>
          </button>
        </div>
        {!isSheetOpen && (showDrinkingWater || showToilets) && (
          <button
            onClick={handleFindNearest}
            className="absolute left-4 bottom-20 sm:left-18 sm:bottom-6 h-12 px-5 flex items-center gap-2 rounded-full bg-blue-600 hover:bg-blue-700 text-white font-medium shadow-lg cursor-pointer z-10 pointer-events-auto"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <circle
                cx="11"
                cy="11"
                r="7"
                stroke="currentColor"
                strokeWidth="2"
              />
              <path
                d="M16 16l5 5"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            {t.findNearest}
          </button>
        )}
        {isSheetOpen && (
          <PlaceSheet
            locale={locale}
            sheetRef={sheetRef}
            selected={selected}
            isNearestOpen={isNearestOpen}
            nearest={nearest}
            position={userLocation.position}
            onSelect={(place) => setSelected([place])}
            onClose={handleCloseSheet}
          />
        )}
      </div>
    </div>
  );
}
