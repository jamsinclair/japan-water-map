import { useState, useEffect } from "preact/hooks";

interface MapDescriptionCardProps {
  locale: "en" | "ja";
  onCitySelect?: (lat: number, lng: number, cityName: string) => void;
}

// The open card covers most of the map on phones, in either orientation
const isSmallScreen = () =>
  !window.matchMedia("(min-width: 640px) and (min-height: 600px)").matches;

export function MapDescriptionCard({
  locale,
  onCitySelect,
}: MapDescriptionCardProps) {
  const currentLocale = locale || "en";
  const [isCollapsed, setIsCollapsed] = useState(isSmallScreen);

  useEffect(() => {
    // Apply locale to document for global access
    document.documentElement.lang = currentLocale;
  }, [currentLocale]);

  // Keep the map position, which is in the query, when changing language
  const keepMapPosition = (event: { currentTarget: HTMLAnchorElement }) => {
    event.currentTarget.search = window.location.search;
  };

  // Top 10 Japanese cities with coordinates
  const topCities = [
    { en: "Tokyo", ja: "東京", lat: 35.6852, lng: 139.753 },
    { en: "Osaka", ja: "大阪", lat: 34.6937, lng: 135.5023 },
    { en: "Nagoya", ja: "名古屋", lat: 35.1815, lng: 136.9066 },
    { en: "Sapporo", ja: "札幌", lat: 43.0642, lng: 141.3469 },
    { en: "Fukuoka", ja: "福岡", lat: 33.5904, lng: 130.4017 },
    { en: "Kobe", ja: "神戸", lat: 34.6901, lng: 135.1956 },
    { en: "Kyoto", ja: "京都", lat: 35.0116, lng: 135.7681 },
    { en: "Yokohama", ja: "横浜", lat: 35.4437, lng: 139.638 },
    { en: "Hiroshima", ja: "広島", lat: 34.3853, lng: 132.4553 },
    { en: "Sendai", ja: "仙台", lat: 38.2682, lng: 140.8694 },
  ];

  const handleCityClick = (city: (typeof topCities)[0]) => {
    const cityName = currentLocale === "ja" ? city.ja : city.en;
    onCitySelect?.(city.lat, city.lng, cityName);
    if (isSmallScreen()) setIsCollapsed(true);
  };

  const content = {
    en: {
      title: "Japan Toilet & Water Map",
      description:
        "Find public toilets and drinking water fountains near you, anywhere in Japan. Handy for sightseeing, running, cycling and hiking. Data sourced from OpenStreetMap contributors.",
      disclaimer:
        "Note: Data reliability may vary and some fountains or toilets may be inaccessible.",
      localeLabel: "Language:",
      collapse: "Minimize",
      expand: "Show Details",
      quickCities: "Quick Jump to Cities:",
      madeBy: "Made by Jamie Sinclair",
      sourceLink: "Source on GitHub",
    },
    ja: {
      title: "公衆トイレ・水飲み場マップ",
      description:
        "日本全国の公衆トイレと水飲み場を地図で検索できます。観光やお出かけ、ランニング、サイクリング、ハイキングにご利用ください。データはOpenStreetMapの協力者によるものです。",
      disclaimer:
        "注意：データの信頼性は様々で、一部の水飲み場やトイレはアクセスできない場合があります。",
      localeLabel: "言語：",
      collapse: "最小化",
      expand: "詳細を表示",
      quickCities: "都市への素早いジャンプ：",
      madeBy: "制作者：ジェイミー・シンクレア",
      sourceLink: "GitHubでソースコード",
    },
  };

  const currentContent = content[currentLocale];

  return (
    <div class="absolute top-0 inset-x-0 sm:top-4 sm:right-4 sm:left-auto z-[1000]">
      <div
        class={`bg-white shadow-lg sm:rounded-lg ${
          isCollapsed
            ? ""
            : "rounded-b-lg sm:max-w-sm max-h-[calc(100dvh-2rem)] overflow-y-auto"
        }`}
      >
        {/* Always visible header */}
        <div
          class={`flex items-center justify-between ${
            isCollapsed ? "pl-4" : "pl-4 sm:pr-1 sm:py-1"
          }`}
        >
          <h1
            class={`font-bold text-blue-900 ${
              isCollapsed ? "text-base sm:text-sm" : "text-base sm:text-lg"
            }`}
          >
            {currentContent.title} 🌏💦
          </h1>
          <button
            onClick={() => setIsCollapsed(!isCollapsed)}
            class="w-11 h-11 flex shrink-0 items-center justify-center text-gray-600 hover:text-gray-900 transition-colors cursor-pointer"
            aria-expanded={!isCollapsed}
            aria-label={
              isCollapsed ? currentContent.expand : currentContent.collapse
            }
            title={
              isCollapsed ? currentContent.expand : currentContent.collapse
            }
          >
            <svg
              class="w-5 h-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d={
                  isCollapsed
                    ? "M12 11v5m0-8h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0"
                    : "M5 15l7-7 7 7"
                }
              />
            </svg>
          </button>
        </div>

        {/* Collapsible content. Search engines see the small screen layout, so
            this is hidden instead of removed when collapsed. */}
        <div class="p-4 pt-0 space-y-3" hidden={isCollapsed}>
          {/* Description */}
          <p class="text-xs sm:text-sm text-gray-700 leading-relaxed">
            {currentContent.description}
          </p>

          {/* Disclaimer */}
          <p class="text-xs text-amber-700 bg-amber-50 p-2 rounded border border-amber-200">
            {currentContent.disclaimer}
          </p>

          {/* Quick Cities */}
          <div class="border-t border-gray-200 pt-3">
            <div class="text-xs text-gray-600 mb-2">
              {currentContent.quickCities}
            </div>
            <div class="grid grid-cols-2 gap-1">
              {topCities.map((city, index) => (
                <button
                  key={index}
                  onClick={() => handleCityClick(city)}
                  class="text-sm sm:text-xs px-3 sm:px-2 min-h-11 sm:min-h-8 bg-gray-50 hover:bg-blue-50 hover:text-blue-600 rounded transition-colors text-left cursor-pointer"
                >
                  {currentLocale === "ja" ? city.ja : city.en}
                </button>
              ))}
            </div>
          </div>

          {/* Language Selector */}
          <div class="border-t border-gray-200 pt-2">
            <div class="flex items-center justify-between">
              <span class="text-xs text-gray-600">
                {currentContent.localeLabel}
              </span>
              <div class="flex space-x-1">
                <a
                  href="/"
                  hreflang="en"
                  lang="en"
                  aria-current={currentLocale === "en" ? "page" : undefined}
                  onClick={keepMapPosition}
                  class={`flex items-center justify-center min-w-11 min-h-11 sm:min-h-8 px-2 text-sm sm:text-xs rounded transition-colors cursor-pointer ${
                    currentLocale === "en"
                      ? "bg-blue-100 text-blue-800 font-medium"
                      : "text-gray-500 hover:text-blue-600"
                  }`}
                >
                  EN
                </a>
                <a
                  href="/ja/"
                  hreflang="ja"
                  lang="ja"
                  aria-current={currentLocale === "ja" ? "page" : undefined}
                  onClick={keepMapPosition}
                  class={`flex items-center justify-center min-w-11 min-h-11 sm:min-h-8 px-2 text-sm sm:text-xs rounded transition-colors cursor-pointer ${
                    currentLocale === "ja"
                      ? "bg-blue-100 text-blue-800 font-medium"
                      : "text-gray-500 hover:text-blue-600"
                  }`}
                >
                  日本語
                </a>
              </div>
            </div>
          </div>
          <footer class="text-xs text-gray-400 text-center p-2 border-t border-gray-200">
            {currentContent.madeBy} •{" "}
            <a
              href="https://github.com/jamsinclair/japan-water-map"
              target="_blank"
              rel="noopener noreferrer"
              class="text-blue-500 hover:text-blue-700"
            >
              {currentContent.sourceLink}
            </a>
          </footer>
        </div>
      </div>
    </div>
  );
}
