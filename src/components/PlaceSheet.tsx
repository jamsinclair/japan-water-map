import type { Ref } from "preact";
import {
  TOILET_PROPERTIES_TO_SHOW,
  WATER_PROPERTIES_TO_SHOW,
  RESTRICTED_ACCESS,
} from "../utils/amenityProperties";
import type { AmenityPoint, AmenitySource } from "../utils/dataLoader";
import {
  formatDistance,
  formatPropertyValue,
  getPlaceName,
  getPropertyLabel,
  Locale,
} from "../utils/localization";
import { getDistance, NearestPlaces, Position } from "../utils/nearest";

interface PlaceSheetProps {
  locale: Locale;
  sheetRef: Ref<HTMLElement>;
  // Places that the user tapped. Shown instead of the nearest places.
  selected: AmenityPoint[] | null;
  isNearestOpen: boolean;
  nearest: NearestPlaces | null;
  position: Position | null;
  onSelect: (place: AmenityPoint) => void;
  onClose: () => void;
}

const TEXT = {
  en: {
    nearest: "Nearest to you",
    places: "Place details",
    back: "Nearest",
    close: "Close",
    directions: "Directions",
    away: (distance: string) => `${distance} away`,
    locating: "Finding your location…",
    searching: "Searching…",
    none: "None found near you",
    incomplete:
      "Some data didn't load, so places may be missing. Check your connection and try again.",
    "drinking-water": "Drinking water",
    toilets: "Toilets",
  },
  ja: {
    nearest: "現在地の近く",
    places: "場所の詳細",
    back: "近くの一覧",
    close: "閉じる",
    directions: "経路を見る",
    away: (distance: string) => `約${distance}先`,
    locating: "現在地を取得しています…",
    searching: "検索しています…",
    none: "近くに見つかりませんでした",
    incomplete:
      "一部のデータを読み込めなかったため、表示されていない場所がある可能性があります。接続を確認して、もう一度お試しください。",
    "drinking-water": "飲用水",
    toilets: "トイレ",
  },
};

// iPads identify as Macs
const isIOS = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);

// Both open the maps app on phones that have it
function getDirectionsUrl([lng, lat]: Position): string {
  const destination = `${lat.toFixed(6)},${lng.toFixed(6)}`;
  return isIOS()
    ? `https://maps.apple.com/?daddr=${destination}`
    : `https://www.google.com/maps/dir/?api=1&destination=${destination}`;
}

const isToilet = ({ properties }: AmenityPoint) =>
  properties.amenity === "toilets";

// Whether not everyone can use the place
const hasLimitedAccess = ({ properties: { access } }: AmenityPoint) =>
  access === "customers" || RESTRICTED_ACCESS.includes(access ?? "");

function PlaceIcon({ place }: { place: AmenityPoint }) {
  return (
    <img
      src={isToilet(place) ? "/toilet.png" : "/droplet.png"}
      alt=""
      class="w-6 h-6 shrink-0"
    />
  );
}

function AccessBadge({
  place,
  locale,
}: {
  place: AmenityPoint;
  locale: Locale;
}) {
  if (!hasLimitedAccess(place)) return null;
  return (
    <span class="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-xs text-amber-800">
      {formatPropertyValue("access", place.properties.access!, locale)}
    </span>
  );
}

function PlaceDetails({
  place,
  locale,
  position,
}: {
  place: AmenityPoint;
  locale: Locale;
  position: Position | null;
}) {
  const text = TEXT[locale];
  const properties = place.properties as Record<string, unknown>;
  const details = (
    isToilet(place) ? TOILET_PROPERTIES_TO_SHOW : WATER_PROPERTIES_TO_SHOW
  ).filter(
    (property) =>
      properties[property] &&
      properties[property] !== "unknown" &&
      // Already in the badge
      !(property === "access" && hasLimitedAccess(place)),
  );

  return (
    <div class="py-3 first:pt-0">
      <div class="flex items-start gap-2 pr-10">
        <PlaceIcon place={place} />
        <h3 class="text-lg leading-6 font-semibold text-gray-900 break-words min-w-0">
          {getPlaceName(place, locale)}
        </h3>
      </div>
      <div class="mt-1 flex flex-wrap items-center gap-2 text-sm text-gray-600 empty:hidden">
        {position && (
          <span>
            {text.away(
              formatDistance(getDistance(position, place.geometry.coordinates)),
            )}
          </span>
        )}
        <AccessBadge place={place} locale={locale} />
      </div>
      <a
        href={getDirectionsUrl(place.geometry.coordinates)}
        target="_blank"
        rel="noopener noreferrer"
        class="mt-3 h-12 flex items-center justify-center rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium"
      >
        {text.directions}
      </a>
      {details.length > 0 && (
        <dl class="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          {details.map((property) => (
            <>
              <dt class="text-gray-500">
                {getPropertyLabel(property, locale)}
              </dt>
              <dd class="text-gray-900 break-words min-w-0">
                {formatPropertyValue(
                  property,
                  String(properties[property]),
                  locale,
                )}
              </dd>
            </>
          ))}
        </dl>
      )}
    </div>
  );
}

function NearestList({
  locale,
  nearest,
  position,
  onSelect,
}: Pick<PlaceSheetProps, "locale" | "nearest" | "position" | "onSelect">) {
  const text = TEXT[locale];
  if (!position || !nearest) {
    return (
      <p class="py-4 text-sm text-gray-600" role="status">
        {position ? text.searching : text.locating}
      </p>
    );
  }

  return (
    <>
      {nearest.isIncomplete && (
        <p class="mt-2 p-2 rounded bg-amber-50 border border-amber-200 text-xs text-amber-800">
          {text.incomplete}
        </p>
      )}
      {(Object.keys(nearest.places) as AmenitySource[])
        .filter(
          (amenity) =>
            nearest.places[amenity]!.length > 0 || !nearest.isIncomplete,
        )
        .sort()
        .map((amenity) => (
          <section key={amenity} class="mt-2">
            <h3 class="text-xs font-medium text-gray-500">{text[amenity]}</h3>
            {nearest.places[amenity]!.length === 0 && (
              <p class="py-3 text-sm text-gray-600">{text.none}</p>
            )}
            <ul class="divide-y divide-gray-100">
              {nearest.places[amenity]!.map((place) => (
                <li key={place.geometry.coordinates.join()}>
                  <button
                    onClick={() => onSelect(place)}
                    class="w-full min-h-12 py-1 flex items-center gap-3 text-left cursor-pointer hover:bg-gray-50"
                  >
                    <PlaceIcon place={place} />
                    <span class="grow min-w-0 truncate text-gray-900">
                      {getPlaceName(place, locale)}
                    </span>
                    <AccessBadge place={place} locale={locale} />
                    <span class="shrink-0 text-sm font-medium text-gray-700">
                      {formatDistance(
                        getDistance(position, place.geometry.coordinates),
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
    </>
  );
}

export function PlaceSheet({
  locale,
  sheetRef,
  selected,
  isNearestOpen,
  nearest,
  position,
  onSelect,
  onClose,
}: PlaceSheetProps) {
  const text = TEXT[locale];

  return (
    <section
      ref={sheetRef}
      aria-label={selected ? text.places : text.nearest}
      class="pointer-events-auto relative overflow-hidden w-full bg-white rounded-t-2xl shadow-[0_-2px_12px_rgba(0,0,0,0.2)] sm:absolute sm:left-18 sm:bottom-4 sm:w-96 sm:rounded-2xl sm:shadow-lg z-20"
    >
      <button
        onClick={onClose}
        aria-label={selected && isNearestOpen ? text.back : text.close}
        class="absolute top-1 right-1 z-10 w-11 h-11 flex items-center justify-center text-gray-500 hover:text-gray-900 cursor-pointer"
      >
        <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M6 6l12 12M18 6L6 18"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
          />
        </svg>
      </button>
      <div class="max-h-[45dvh] overflow-y-auto overscroll-contain px-4 py-3">
        {selected ? (
          <>
            {isNearestOpen && (
              <button
                onClick={onClose}
                class="-mt-2 mb-1 h-11 pr-3 text-sm font-medium text-blue-600 cursor-pointer"
              >
                ‹ {text.back}
              </button>
            )}
            <div class="divide-y divide-gray-200">
              {selected.map((place) => (
                <PlaceDetails
                  key={place.geometry.coordinates.join()}
                  place={place}
                  locale={locale}
                  position={position}
                />
              ))}
            </div>
          </>
        ) : (
          <>
            <h2 class="text-lg leading-6 font-semibold text-gray-900 pr-10">
              {text.nearest}
            </h2>
            <NearestList
              locale={locale}
              nearest={nearest}
              position={position}
              onSelect={onSelect}
            />
          </>
        )}
      </div>
    </section>
  );
}
