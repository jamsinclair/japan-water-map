import type { ExpressionSpecification, Map as MapLibreMap } from "maplibre-gl";

const ICONS = { "droplet-icon": "/droplet.png", "toilet-icon": "/toilet.png" };

// Which icon a point gets: plain, "-customers" or "-restricted"
export const ICON_IMAGE: ExpressionSpecification = [
  "concat",
  ["match", ["get", "amenity"], "toilets", "toilet-icon", "droplet-icon"],
  [
    "match",
    ["get", "access"],
    "customers",
    "-customers",
    ["private", "no"],
    "-restricted",
    "",
  ],
];

function drawVariant(
  image: HTMLImageElement | ImageBitmap,
  draw: (context: CanvasRenderingContext2D, size: number) => void,
): ImageData {
  const size = image.width;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.drawImage(image, 0, 0);
  draw(context, size);
  return context.getImageData(0, 0, size, size);
}

// Amber dot in the corner
function drawCustomersDot(context: CanvasRenderingContext2D, size: number) {
  context.beginPath();
  context.arc(size - 9, 9, 7, 0, 2 * Math.PI);
  context.fillStyle = "#f59e0b";
  context.fill();
  context.lineWidth = 3;
  context.strokeStyle = "#ffffff";
  context.stroke();
}

// Faded to grey, with a line through it
function drawRestricted(context: CanvasRenderingContext2D, size: number) {
  const image = context.getImageData(0, 0, size, size);
  const { data } = image;
  for (let i = 0; i < data.length; i += 4) {
    const grey = (data[i] + data[i + 1] + data[i + 2]) / 3;
    data[i] = data[i + 1] = data[i + 2] = grey;
    data[i + 3] *= 0.5;
  }
  context.putImageData(image, 0, 0);

  context.lineCap = "round";
  for (const [color, width] of [
    ["#ffffff", 8],
    ["#6b7280", 4],
  ] as const) {
    context.beginPath();
    context.moveTo(6, size - 6);
    context.lineTo(size - 6, 6);
    context.strokeStyle = color;
    context.lineWidth = width;
    context.stroke();
  }
}

export function addAmenityIcons(map: MapLibreMap) {
  for (const [name, url] of Object.entries(ICONS)) {
    map
      .loadImage(url)
      .then(({ data }) => {
        const options = { pixelRatio: 2 };
        map.addImage(name, data, options);
        map.addImage(
          `${name}-customers`,
          drawVariant(data, drawCustomersDot),
          options,
        );
        map.addImage(
          `${name}-restricted`,
          drawVariant(data, drawRestricted),
          options,
        );
      })
      .catch((error) => console.error(`Error loading ${url}:`, error));
  }
}
