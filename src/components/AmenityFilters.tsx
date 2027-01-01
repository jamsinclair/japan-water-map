interface AmenityFiltersProps {
  locale: "en" | "ja";
  showDrinkingWater: boolean;
  showToilets: boolean;
  onToggleDrinkingWater: (show: boolean) => void;
  onToggleToilets: (show: boolean) => void;
}

const LABELS = {
  en: { group: "Show on map", drinkingWater: "Water", toilets: "Toilets" },
  ja: { group: "地図に表示", drinkingWater: "飲用水", toilets: "トイレ" },
};

export function AmenityFilters({
  locale,
  showDrinkingWater,
  showToilets,
  onToggleDrinkingWater,
  onToggleToilets,
}: AmenityFiltersProps) {
  const labels = LABELS[locale];
  const filters = [
    {
      icon: "/droplet.png",
      label: labels.drinkingWater,
      isOn: showDrinkingWater,
      onToggle: onToggleDrinkingWater,
    },
    {
      icon: "/toilet.png",
      label: labels.toilets,
      isOn: showToilets,
      onToggle: onToggleToilets,
    },
  ];

  return (
    <div
      role="group"
      aria-label={labels.group}
      class="absolute top-14 sm:top-4 left-4 sm:left-18 z-10 flex gap-2"
    >
      {filters.map(({ icon, label, isOn, onToggle }) => (
        <button
          key={icon}
          aria-pressed={isOn}
          onClick={() => onToggle(!isOn)}
          class={`h-11 px-3 flex items-center gap-1.5 rounded-full border-2 shadow-md text-sm font-medium transition-colors cursor-pointer ${
            isOn
              ? "bg-white border-blue-600 text-gray-900"
              : "bg-gray-100 border-gray-300 text-gray-500 line-through"
          }`}
        >
          <img
            src={icon}
            alt=""
            class={`w-5 h-5 ${isOn ? "" : "grayscale opacity-50"}`}
          />
          {label}
        </button>
      ))}
    </div>
  );
}
