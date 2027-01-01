import { useEffect, useRef, useState } from "preact/hooks";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  loadPrefectureData,
  loadToiletData,
  mergePoints,
  AmenityPoint,
} from "../utils/dataLoader";
import {
  TOILET_PROPERTIES_TO_SHOW,
  WATER_PROPERTIES_TO_SHOW,
} from "../utils/amenityProperties";
import { getPrefecturesInViewport } from "../utils/prefectureBounds";
import { updateURLWithLocationDebounced } from "../utils/urlParams";
import {
  addClusterBackground,
  CLUSTER_PROPERTIES,
  getClusterLayout,
} from "../utils/clusterStyle";
import { getLocationErrorMessage } from "../utils/geolocation";
import { LocationStatus, useUserLocation } from "../hooks/useUserLocation";

type AmenitySource = "drinking-water" | "toilets";

const AMENITY_LOADERS: Record<
  AmenitySource,
  (prefecture: string) => Promise<{ features: AmenityPoint[] } | null>
> = {
  "drinking-water": loadPrefectureData,
  toilets: loadToiletData,
};

const LOCATION_BUTTON_STYLES: Record<LocationStatus, string> = {
  off: "bg-white border-gray-200 text-gray-700 hover:bg-gray-50",
  locating: "bg-white border-gray-200 text-blue-600 animate-pulse",
  following: "bg-blue-600 border-blue-600 text-white",
  tracking: "bg-white border-gray-200 text-blue-600 hover:bg-gray-50",
};

// Extra pixels around a tap that still count as hitting an icon
const TAP_TOLERANCE = 12;

// Space to keep around an open popup. The filters are at the top.
const POPUP_MARGIN = { top: 72, side: 12 };

// How long the map credits stay open on small screens
const ATTRIBUTION_DURATION = 6000;

// Anyone can edit OpenStreetMap, so its text can't be used as HTML
const escapeHtml = (text: unknown): string =>
  String(text).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

// iPads identify as Macs
const isIOS = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);

interface MapProps {
  center: [number, number];
  zoom: number;
  onMapReady?: (map: maplibregl.Map) => void;
  locale?: "en" | "ja";
  showDrinkingWater?: boolean;
  showToilets?: boolean;
}

export function Map({
  center,
  zoom,
  onMapReady,
  locale = "en",
  showDrinkingWater = true,
  showToilets = true,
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
  const popupRef = useRef<maplibregl.Popup | null>(null);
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
      openInMaps: "Open in Maps",
      location: "Location",
      drinkingWater: "Drinking Water",
      toilet: "Toilet",
      fieldLabels: {
        operator: "Operator",
        wheelchair: "Wheelchair Access",
        fee: "Fee Required",
        bottle: "Bottle Filling",
        fountain: "Fountain Type",
        access: "Access",
        indoor: "Indoor",
        covered: "Covered",
        cold_water: "Cold Water",
        hot_water: "Hot Water",
        check_date: "Last Checked",
        description: "Description",
        changing_table: "Baby Changing",
        unisex: "Unisex",
        male: "Male",
        female: "Female",
      },
    },
    ja: {
      zoomIn: "ズームイン",
      zoomOut: "ズームアウト",
      myLocation: "現在位置",
      resetNorth: "北を上にする",
      stopTracking: "現在位置の追跡を停止",
      openInMaps: "マップで開く",
      location: "位置",
      drinkingWater: "飲料水",
      toilet: "トイレ",
      fieldLabels: {
        operator: "運営者",
        wheelchair: "車椅子アクセス",
        fee: "料金",
        bottle: "ボトル補充",
        fountain: "噴水タイプ",
        access: "アクセス",
        indoor: "屋内",
        covered: "屋根付き",
        cold_water: "冷水",
        hot_water: "温水",
        check_date: "最終確認日",
        description: "説明",
        changing_table: "おむつ交換台",
        unisex: "男女共用",
        male: "男性用",
        female: "女性用",
      },
    },
  };

  const t = translations[locale];

  // Put the loaded points of the visible amenities on the map
  const showLoadedPoints = () => {
    const source = mapRef.current?.getSource("amenities") as
      | maplibregl.GeoJSONSource
      | undefined;
    const amenities = Object.keys(AMENITY_LOADERS) as AmenitySource[];
    source?.setData({
      type: "FeatureCollection",
      features: amenities
        .filter((amenity) => visibleAmenities.current[amenity])
        .flatMap((amenity) =>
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

    // Add custom popup styles for mobile accessibility and user location dot animation
    const popupStyleElement = document.createElement("style");
    popupStyleElement.textContent = `
      .custom-popup .maplibregl-popup-content {
        padding: 16px !important;
        border-radius: 8px !important;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15) !important;
        font-size: 14px !important;
        line-height: 1.4 !important;
        max-width: 280px !important;
      }
      
      .popup-scroll {
        max-height: 45dvh;
        overflow-y: auto;
      }

      .custom-popup .maplibregl-popup-close-button {
        font-size: 20px !important;
        width: 44px !important;
        height: 44px !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        background: rgba(0, 0, 0, 0.1) !important;
        border-radius: 4px !important;
        margin: 4px !important;
        color: #666 !important;
        cursor: pointer !important;
        transition: all 0.2s ease !important;
        line-height: 1 !important;
        text-align: center !important;
        font-family: Arial, sans-serif !important;
      }
      
      .custom-popup .maplibregl-popup-close-button:hover {
        background: rgba(0, 0, 0, 0.2) !important;
        color: #333 !important;
      }
      
      .custom-popup .maplibregl-popup-tip {
        border-top-color: white !important;
      }
      
      .custom-popup {
        z-index: 1; /* Above the user location */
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

      @media (max-width: 480px) {
        .custom-popup .maplibregl-popup-content {
          max-width: 90vw !important;
          font-size: 16px !important;
        }
        
        .custom-popup .maplibregl-popup-close-button {
          font-size: 24px !important;
        }
      }
    `;
    document.head.appendChild(popupStyleElement);

    // Add global function for opening maps
    (window as any).openInMaps = (lat: number, lng: number) => {
      const googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;

      // Check if we're on mobile using modern detection methods
      const isMobile =
        "ontouchstart" in window &&
        window.matchMedia("(pointer: coarse)").matches;

      if (isIOS()) {
        // Opens the Maps app. iOS browsers don't reliably support geo links.
        window.location.href = `https://maps.apple.com/?q=${lat},${lng}`;
      } else if (isMobile) {
        // On other mobiles, always use geo deep link
        const geoUrl = `geo:${lat},${lng}?q=${lat},${lng}`;
        window.location.href = geoUrl;
      } else {
        // On desktop, directly open Google Maps
        window.open(googleMapsUrl, "_blank");
      }
    };

    const updateOrientation = () =>
      setOrientation({ bearing: map.getBearing(), pitch: map.getPitch() });
    map.on("rotate", updateOrientation);
    map.on("pitch", updateOrientation);

    // Call onMapReady callback when map is loaded
    map.on("load", () => {
      // Load PNG icons
      map
        .loadImage("/droplet.png")
        .then((response) => {
          if (response.data) {
            map.addImage("droplet-icon", response.data, { pixelRatio: 2 });
          }
        })
        .catch((error) => {
          console.error("Error loading droplet icon:", error);
        });

      map
        .loadImage("/toilet.png")
        .then((response) => {
          if (response.data) {
            map.addImage("toilet-icon", response.data, { pixelRatio: 2 });
          }
        })
        .catch((error) => {
          console.error("Error loading toilet icon:", error);
        });
      addClusterBackground(map);

      // One source for all amenities, so that their clusters don't overlap
      map.addSource("amenities", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: [],
        },
        cluster: true,
        clusterMaxZoom: 12, // Max zoom to cluster points on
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
          "icon-image": [
            "match",
            ["get", "amenity"],
            "toilets",
            "toilet-icon",
            "droplet-icon",
          ],
          "icon-allow-overlap": true,
          // Water is drawn last, because the toilet icon would cover it
          "symbol-sort-key": ["match", ["get", "amenity"], "toilets", 0, 1],
        },
      });

      map.on("click", (e) => {
        popupRef.current?.remove();
        popupRef.current = null;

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

        const nearest = features[0];
        if (!nearest) return;
        if (nearest.properties.cluster) {
          zoomToCluster(nearest);
          return;
        }

        // Water is often right next to a toilet, so show the nearest of each
        const points = features.filter(
          ({ properties }, i) =>
            !properties.cluster &&
            features.findIndex(
              (other) => other.properties.amenity === properties.amenity,
            ) === i,
        );
        const popup = new maplibregl.Popup({
          anchor: "bottom",
          offset: 15,
          className: "custom-popup",
          closeButton: true,
          closeOnClick: false, // The click handler closes it
          maxWidth: "300px",
        })
          .setLngLat(nearest.geometry.coordinates)
          .setHTML(
            `<div class="popup-scroll">${points
              .map(({ properties, geometry }) =>
                createPopupContent(properties, geometry.coordinates),
              )
              .join(
                `<hr style="margin: 16px 0; border: 0; border-top: 2px solid #e5e7eb;">`,
              )}</div>`,
          )
          .addTo(map);
        popupRef.current = popup;
        moveIntoView(popup);
      });

      const moveIntoView = (popup: maplibregl.Popup) => {
        const box = popup.getElement().getBoundingClientRect();
        const view = map.getContainer().getBoundingClientRect();
        const { top, side } = POPUP_MARGIN;
        const x =
          Math.min(0, box.left - view.left - side) ||
          Math.max(0, box.right - view.right + side);
        const y = Math.min(0, box.top - view.top - top);
        if (x === 0 && y === 0) return;
        userLocation.stopFollowing();
        map.panBy([x, y], { duration: 300 });
      };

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
        newPrefectures.map(AMENITY_LOADERS[amenity]),
      );
      newPrefectures.forEach((prefecture) => loading.delete(prefecture));

      // The source doesn't exist until the map style has loaded. The map's load
      // event calls this again, and gets the data from the loader's cache.
      if (!mapRef.current?.getSource("amenities")) return;

      // Failed prefectures are left out so that the next map move retries them
      results.forEach((data, i) => {
        if (data) loaded[newPrefectures[i]] = data.features;
      });
      if (results.some((data) => data !== null)) showLoadedPoints();
    };

    const loadDataForViewport = async () => {
      if (!mapRef.current) return;

      const visiblePrefectures = getPrefecturesInViewport(
        mapRef.current.getBounds(),
      );
      const amenities = Object.keys(AMENITY_LOADERS) as AmenitySource[];
      await Promise.all(
        amenities
          .filter((amenity) => visibleAmenities.current[amenity])
          .map((amenity) => loadAmenity(amenity, visiblePrefectures)),
      );
    };

    // Store the function in ref for access from other useEffects
    loadDataForViewportRef.current = loadDataForViewport;

    // Cleanup on unmount
    return () => {
      if (loadDataTimeoutRef.current) {
        clearTimeout(loadDataTimeoutRef.current);
      }
      if (popupRef.current) {
        popupRef.current.remove();
      }
      // Clean up global function
      delete (window as any).openInMaps;
      // Clean up styles
      if (popupStyleElement.parentNode) {
        popupStyleElement.parentNode.removeChild(popupStyleElement);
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
    // Load what a re-enabled amenity missed while it was hidden
    loadDataForViewportRef.current?.();
  }, [showDrinkingWater, showToilets]);

  // Create popup content from properties
  const createPopupContent = (
    properties: any,
    coordinates: [number, number],
  ): string => {
    const currentTranslations = translations[locale];
    const isToilet = properties.amenity === "toilets";

    const defaultName = isToilet
      ? currentTranslations.toilet
      : currentTranslations.drinkingWater;

    const name =
      properties["name:en"] ||
      properties["name:ja"] ||
      properties.name ||
      defaultName;

    // Format coordinates to 4 decimal places, removing trailing zeros
    const formatCoord = (coord: number): string => {
      return coord.toFixed(4).replace(/\.?0+$/, "");
    };

    const [lng, lat] = coordinates;
    const formattedLocation = `${formatCoord(lat)}, ${formatCoord(lng)}`;

    // Choose appropriate button color based on amenity type
    const buttonColor = isToilet ? "#4b5563" : "#3b82f6"; // Gray-600 for toilet, blue for water
    const buttonHoverColor = isToilet ? "#374151" : "#2563eb"; // Gray-700 on hover for toilet

    let content = `<div class="popup-content">`;
    content += `<h3 style="margin: 0 0 12px 0; font-size: 18px; font-weight: 600; color: #1f2937; padding-right: 32px;">${escapeHtml(name)}</h3>`;
    content += `<div style="margin-bottom: 12px; color: #6b7280; font-size: 14px;">`;
    content += `<strong style="color: #374151;">${currentTranslations.location}:</strong> ${formattedLocation}`;
    content += `<br><button 
      onclick="openInMaps(${lat}, ${lng})" 
      style="
        margin-top: 8px; 
        padding: 8px 12px; 
        background: ${buttonColor}; 
        color: white; 
        border: none; 
        border-radius: 6px; 
        cursor: pointer; 
        font-size: 14px; 
        font-weight: 500;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        transition: all 0.2s ease;
        min-height: 44px;
        touch-action: manipulation;
      "
      onmouseover="this.style.background='${buttonHoverColor}'; this.style.transform='translateY(-1px)'" 
      onmouseout="this.style.background='${buttonColor}'; this.style.transform='translateY(0)'">
      📍 ${currentTranslations.openInMaps}
    </button>`;
    content += `</div>`;

    const fieldLabels = currentTranslations.fieldLabels;

    // Choose appropriate properties to show based on amenity type
    const propertiesToShow = isToilet
      ? TOILET_PROPERTIES_TO_SHOW
      : WATER_PROPERTIES_TO_SHOW;

    for (const property of propertiesToShow) {
      const value = properties[property];
      if (value && value !== "unknown") {
        const label = (fieldLabels as any)[property] || property;
        content += `<div style="
          margin-bottom: 8px; 
          padding: 4px 0;
          border-bottom: 1px solid #f3f4f6;
          font-size: 14px;
          line-height: 1.4;
        ">
          <strong style="color: #374151; display: inline-block; min-width: 80px;">${label}:</strong> 
          <span style="color: #6b7280;">${escapeHtml(value)}</span>
        </div>`;
      }
    }

    content += `</div>`;
    return content;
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

  const locationLabel =
    userLocation.status === "following" || userLocation.status === "locating"
      ? t.stopTracking
      : t.myLocation;

  return (
    <div className="w-full h-full relative">
      <div ref={mapContainer} className="w-full h-full" />

      {/* Map Controls */}
      <div className="absolute bottom-20 right-4 sm:top-4 sm:left-4 sm:bottom-auto sm:right-auto flex flex-col gap-2 z-10">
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
        <div className="bg-white rounded-md shadow-md border border-gray-200 overflow-hidden">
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
    </div>
  );
}
