import type { AmenityPoint } from "./dataLoader";

export type Locale = "en" | "ja";

const DEFAULT_NAMES = {
  en: { drinking_water: "Drinking Water", toilets: "Toilet" },
  ja: { drinking_water: "飲用水", toilets: "トイレ" },
};

const PROPERTY_LABELS: Record<Locale, Record<string, string>> = {
  en: {
    operator: "Operator",
    wheelchair: "Wheelchair Access",
    fee: "Fee",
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
  ja: {
    operator: "運営者",
    wheelchair: "車椅子対応",
    fee: "料金",
    bottle: "ボトル給水",
    fountain: "水飲み場の種類",
    access: "利用",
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
};

// Values that mean something specific for one property
const PROPERTY_VALUES: Record<
  Locale,
  Record<string, Record<string, string>>
> = {
  en: {
    fee: { no: "Free", yes: "Paid", donation: "Donation" },
    access: {
      yes: "Public",
      permissive: "Public",
      customers: "Customers only",
      private: "Not open to the public",
      no: "Not open to the public",
    },
    fountain: {
      bubbler: "Bubbler",
      drinking: "Drinking fountain",
      bottle_refill: "Bottle refill",
    },
  },
  ja: {
    fee: { no: "無料", yes: "有料", donation: "寄付制" },
    access: {
      yes: "誰でも利用可",
      permissive: "誰でも利用可",
      customers: "お客様のみ",
      private: "一般利用不可",
      no: "一般利用不可",
    },
    fountain: {
      bubbler: "噴き上げ式",
      drinking: "水飲み器",
      bottle_refill: "ボトル給水",
    },
  },
};

const COMMON_VALUES: Record<Locale, Record<string, string>> = {
  en: { yes: "Yes", no: "No", limited: "Limited", designated: "Designated" },
  ja: { yes: "あり", no: "なし", limited: "一部対応", designated: "専用" },
};

export function getPlaceName(
  { properties }: AmenityPoint,
  locale: Locale,
): string {
  const names =
    locale === "ja"
      ? [properties["name:ja"], properties.name]
      : [properties["name:en"], properties.name, properties["name:ja"]];
  return names.find(Boolean) ?? DEFAULT_NAMES[locale][properties.amenity];
}

export function getPropertyLabel(property: string, locale: Locale): string {
  return PROPERTY_LABELS[locale][property] ?? property;
}

export function formatPropertyValue(
  property: string,
  value: string,
  locale: Locale,
): string {
  if (property === "check_date") {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? value
      : date.toLocaleDateString(locale, { timeZone: "UTC" });
  }
  return (
    PROPERTY_VALUES[locale][property]?.[value] ??
    COMMON_VALUES[locale][value] ??
    value
  );
}

export function formatDistance(metres: number): string {
  // GPS isn't accurate enough for single metres
  if (metres < 995) return `${Math.max(10, Math.round(metres / 10) * 10)} m`;
  return `${(metres / 1000).toFixed(metres < 9950 ? 1 : 0)} km`;
}
