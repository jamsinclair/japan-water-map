import type {
  ExpressionSpecification,
  Map as MapLibreMap,
  SymbolLayerSpecification,
} from "maplibre-gl";

const BACKGROUND_IMAGE = "cluster-background";
const CENTER = { "vertical-align": "center" };

const countOf = (amenity: string): ExpressionSpecification => [
  "+",
  ["case", ["==", ["get", "amenity"], amenity], 1, 0],
];

// Counts that each cluster keeps of its points
export const CLUSTER_PROPERTIES = {
  water: countOf("drinking_water"),
  toilets: countOf("toilets"),
};

function countLabel(
  property: keyof typeof CLUSTER_PROPERTIES,
  locale: "en" | "ja",
): ExpressionSpecification {
  const count: ExpressionSpecification = ["get", property];
  const [unit, suffix] = locale === "ja" ? [10000, "万"] : [1000, "k"];
  return [
    "case",
    [">=", count, unit],
    ["concat", ["to-string", ["round", ["/", count, unit]]], suffix],
    ["to-string", count],
  ];
}

// An icon and a count for each amenity in the cluster, in a white box
export function getClusterLayout(
  locale: "en" | "ja",
): SymbolLayerSpecification["layout"] {
  const water = [["image", "droplet-icon"], CENTER, " ", {}] as const;
  const toilets = [["image", "toilet-icon"], CENTER, " ", {}] as const;
  const waterCount = countLabel("water", locale);
  const toiletCount = countLabel("toilets", locale);

  return {
    "text-field": [
      "case",
      ["==", ["get", "toilets"], 0],
      ["format", ...water, waterCount, CENTER],
      ["==", ["get", "water"], 0],
      ["format", ...toilets, toiletCount, CENTER],
      [
        "format",
        ...water,
        waterCount,
        CENTER,
        "\n",
        {},
        ...toilets,
        toiletCount,
        CENTER,
      ],
    ] as unknown as ExpressionSpecification,
    "text-font": ["Open Sans Semibold", "Arial Unicode MS Bold"],
    "text-size": 13,
    "text-justify": "left",
    "text-allow-overlap": true,
    "icon-image": BACKGROUND_IMAGE,
    "icon-text-fit": "both",
    "icon-text-fit-padding": [3, 7, 3, 5],
    "icon-allow-overlap": true,
    // Without a sort key, all numbers are drawn on top of all boxes
    "symbol-sort-key": ["get", "point_count"],
  };
}

// Rounded box that stretches to fit the text
export function addClusterBackground(map: MapLibreMap) {
  const size = 48;
  const radius = 16;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d")!;
  context.beginPath();
  context.roundRect(2, 2, size - 4, size - 4, radius);
  context.fillStyle = "#ffffff";
  context.fill();
  context.lineWidth = 3;
  context.strokeStyle = "#2563eb";
  context.stroke();

  const stretch: [number, number][] = [[radius + 4, size - radius - 4]];
  map.addImage(BACKGROUND_IMAGE, context.getImageData(0, 0, size, size), {
    pixelRatio: 2,
    stretchX: stretch,
    stretchY: stretch,
  });
}
