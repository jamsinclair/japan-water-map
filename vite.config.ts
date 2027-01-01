import { resolve } from "node:path";
import { defineConfig } from "vite";
import preact from "@preact/preset-vite";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import path from "node:path";
import {
  COMMON_PROPERTIES,
  TOILET_PROPERTIES_TO_SHOW,
  WATER_PROPERTIES_TO_SHOW,
} from "./src/utils/amenityProperties";

const __dirname = fileURLToPath(new URL(".", import.meta.url));

const KEPT_PROPERTIES = new Set([
  ...COMMON_PROPERTIES,
  ...WATER_PROPERTIES_TO_SHOW,
  ...TOILET_PROPERTIES_TO_SHOW,
]);

// About 1 metre
const COORDINATE_DECIMALS = 5;

// Plugin to shrink the GeoJSON files from public/data/: removes the tags that
// the app doesn't use, rounds coordinates and minifies
const trimDataPlugin = () => ({
  name: "trim-data",
  writeBundle() {
    const dataDir = path.join(__dirname, "dist", "data");
    if (!fs.existsSync(dataDir)) return;

    const files = fs
      .readdirSync(dataDir)
      .filter((file) => file.endsWith(".json"))
      .map((file) => {
        const filePath = path.join(dataDir, file);
        return {
          filePath,
          data: JSON.parse(fs.readFileSync(filePath, "utf8")),
        };
      });

    // Points on a prefecture border are in several files. Only those keep their
    // id, which the app uses to remove the duplicates.
    const idCounts = new Map<number, number>();
    for (const { data } of files) {
      for (const { properties } of data.features) {
        idCounts.set(properties.id, (idCounts.get(properties.id) ?? 0) + 1);
      }
    }

    for (const { filePath, data } of files) {
      for (const feature of data.features) {
        feature.geometry.coordinates = feature.geometry.coordinates.map(
          (value: number) => Number(value.toFixed(COORDINATE_DECIMALS)),
        );
        feature.properties = Object.fromEntries(
          Object.entries(feature.properties).filter(
            ([key, value]) =>
              KEPT_PROPERTIES.has(key) ||
              (key === "id" && idCounts.get(value as number)! > 1),
          ),
        );
      }
      fs.writeFileSync(filePath, JSON.stringify(data));
    }
    console.log(`Trimmed ${files.length} data files`);
  },
});

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [preact(), tailwindcss(), trimDataPlugin()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        ja: resolve(__dirname, "ja/index.html"),
      },
    },
  },
});
