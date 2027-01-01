import { useState, useEffect, useRef } from "preact/hooks";
import { Map } from "./components/Map";
import { AmenityFilters } from "./components/AmenityFilters";
import { MapDescriptionCard } from "./components/MapDescriptionCard";
import {
  parseLocationFromURL,
  updateURLWithLocation,
  getDefaultLocation,
} from "./utils/urlParams";
import { registerServiceWorker } from "./utils/serviceWorker";

export function App() {
  const [locale] = useState<"en" | "ja">(() => {
    return window.location.pathname.startsWith("/ja") ? "ja" : "en";
  });
  // Read the URL before the first render, so that the map doesn't load data for
  // the default location first
  const [sharedLocation] = useState(parseLocationFromURL);
  const [initialLocation] = useState(
    () => sharedLocation ?? getDefaultLocation(),
  );
  const [mapCenter, setMapCenter] = useState<[number, number]>([
    initialLocation.lat,
    initialLocation.lng,
  ]);
  const [mapZoom, setMapZoom] = useState(initialLocation.zoom || 14);
  const [showDrinkingWater, setShowDrinkingWater] = useState(true);
  const [showToilets, setShowToilets] = useState(true);
  const mapInstanceRef = useRef<any>(null);

  // Register service worker
  useEffect(() => {
    registerServiceWorker();
  }, []);

  const handleLocaleChange = (value: "en" | "ja") => {
    // For this simple app, we just reload to the appropriate path. The query
    // has the map position.
    const newPath = value === "ja" ? "/ja/" : "/";
    window.location.href = newPath + window.location.search;
  };

  const handleMapReady = (map: any) => {
    mapInstanceRef.current = map;
  };

  const handleCitySelect = (lat: number, lng: number, _cityName: string) => {
    const newCenter: [number, number] = [lat, lng];
    const newZoom = 13; // Good zoom level for city viewing

    setMapCenter(newCenter);
    setMapZoom(newZoom);

    // Update URL with new location
    updateURLWithLocation(lat, lng, newZoom);

    // If map instance is available, fly to the new location
    if (mapInstanceRef.current && mapInstanceRef.current.flyTo) {
      mapInstanceRef.current.flyTo(newCenter, newZoom, {
        animate: true,
        duration: 1.5,
      });
    }
  };

  return (
    <div class="h-dvh w-screen relative">
      <Map
        locale={locale}
        center={mapCenter}
        zoom={mapZoom}
        onMapReady={handleMapReady}
        startAtUser={!sharedLocation}
        showDrinkingWater={showDrinkingWater}
        showToilets={showToilets}
      />
      <AmenityFilters
        locale={locale}
        showDrinkingWater={showDrinkingWater}
        showToilets={showToilets}
        onToggleDrinkingWater={setShowDrinkingWater}
        onToggleToilets={setShowToilets}
      />
      <MapDescriptionCard
        locale={locale}
        onLocaleChange={handleLocaleChange}
        onCitySelect={handleCitySelect}
      />
    </div>
  );
}
