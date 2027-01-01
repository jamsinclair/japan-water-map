import { execFile } from "child_process";
import { createReadStream } from "fs";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { createInterface } from "readline";
import { parseArgs, promisify } from "util";

const run = promisify(execFile);

// Daily OpenStreetMap extract of Japan, about 2.6 GB
const EXTRACT_URL =
  "https://download.geofabrik.de/asia/japan/japan-latest.osm.pbf";

// All 47 Japanese prefectures using Japanese names (as found in OSM)
const PREFECTURE_MAP = {
  北海道: "hokkaido",
  青森県: "aomori",
  岩手県: "iwate",
  宮城県: "miyagi",
  秋田県: "akita",
  山形県: "yamagata",
  福島県: "fukushima",
  茨城県: "ibaraki",
  栃木県: "tochigi",
  群馬県: "gunma",
  埼玉県: "saitama",
  千葉県: "chiba",
  東京都: "tokyo",
  神奈川県: "kanagawa",
  新潟県: "niigata",
  富山県: "toyama",
  石川県: "ishikawa",
  福井県: "fukui",
  山梨県: "yamanashi",
  長野県: "nagano",
  岐阜県: "gifu",
  静岡県: "shizuoka",
  愛知県: "aichi",
  三重県: "mie",
  滋賀県: "shiga",
  京都府: "kyoto",
  大阪府: "osaka",
  兵庫県: "hyogo",
  奈良県: "nara",
  和歌山県: "wakayama",
  鳥取県: "tottori",
  島根県: "shimane",
  岡山県: "okayama",
  広島県: "hiroshima",
  山口県: "yamaguchi",
  徳島県: "tokushima",
  香川県: "kagawa",
  愛媛県: "ehime",
  高知県: "kochi",
  福岡県: "fukuoka",
  佐賀県: "saga",
  長崎県: "nagasaki",
  熊本県: "kumamoto",
  大分県: "oita",
  宮崎県: "miyazaki",
  鹿児島県: "kagoshima",
  沖縄県: "okinawa",
};

const DATA_DIR = path.join(process.cwd(), "public/data");

async function downloadExtract(filepath) {
  console.log(`Downloading ${EXTRACT_URL}...`);
  await run("curl", [
    "--fail",
    "--silent",
    "--show-error",
    "--location",
    "--retry",
    "3",
    "--output",
    filepath,
    EXTRACT_URL,
  ]);
}

// Reduces the extract to the amenities and prefecture boundaries, and converts
// those to GeoJSON with one feature per line
async function filterExtract(extractPath, workDir) {
  const filteredPath = path.join(workDir, "filtered.osm.pbf");
  const geoJsonPath = path.join(workDir, "filtered.geojsonseq");

  console.log("Filtering the extract...");
  await run("osmium", [
    "tags-filter",
    "--no-progress",
    "--overwrite",
    `--output=${filteredPath}`,
    extractPath,
    "n/amenity=drinking_water",
    "nw/amenity=toilets",
    "r/admin_level=4",
  ]);
  await run("osmium", [
    "export",
    "--no-progress",
    "--overwrite",
    "--attributes=type,id",
    "--format-option=print_record_separator=false",
    `--output=${geoJsonPath}`,
    filteredPath,
  ]);

  return geoJsonPath;
}

// Average of the nodes of a way
function getCenter(nodes) {
  const sum = (index) => nodes.reduce((total, node) => total + node[index], 0);
  return [sum(0) / nodes.length, sum(1) / nodes.length];
}

function getPointCoordinates({ type, coordinates }) {
  switch (type) {
    case "Point":
      return coordinates;
    case "LineString":
      return getCenter(coordinates);
    case "Polygon":
      return getCenter(coordinates[0]);
    case "MultiPolygon":
      return getCenter(coordinates[0][0]);
  }
}

async function readFeatures(geoJsonPath) {
  const boundaries = new Map();
  const drinkingWater = new Map();
  const toilets = new Map();

  const lines = createInterface({ input: createReadStream(geoJsonPath) });
  for await (const line of lines) {
    if (!line) continue;

    const { geometry, properties } = JSON.parse(line);
    const { "@type": type, "@id": id, ...tags } = properties;

    if (type === "relation") {
      if (tags.admin_level === "4" && tags.name in PREFECTURE_MAP) {
        boundaries.set(tags.name, toPolygons(geometry));
      }
      continue;
    }

    // Osmium outputs closed ways as both a line and a polygon. Keep the line,
    // which has the nodes in their original order.
    const key = `${type}/${id}`;

    if (type === "node" && tags.amenity === "drinking_water") {
      drinkingWater.set(key, {
        type,
        id,
        geometry,
        properties: { id, ...tags },
      });
    } else if (tags.amenity === "toilets") {
      if (toilets.has(key) && geometry.type !== "LineString") continue;
      toilets.set(key, {
        type,
        id,
        geometry,
        properties: { id, element_type: type, ...tags },
      });
    }
  }

  return {
    boundaries,
    drinkingWater: toPoints(drinkingWater),
    toilets: toPoints(toilets),
  };
}

// Nodes first, then ways, both by id. A stable order keeps the diffs small.
function toPoints(elements) {
  return [...elements.values()]
    .sort((a, b) => a.type.localeCompare(b.type) || a.id - b.id)
    .map(({ geometry, properties }) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: getPointCoordinates(geometry) },
      properties,
    }));
}

function toPolygons({ type, coordinates }) {
  const polygons = type === "Polygon" ? [coordinates] : coordinates;
  return polygons.map((rings) => {
    let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [lon, lat] of rings[0]) {
      west = Math.min(west, lon);
      south = Math.min(south, lat);
      east = Math.max(east, lon);
      north = Math.max(north, lat);
    }
    return { rings, west, south, east, north };
  });
}

// Ray casting. Counting the crossings of all rings also handles holes.
function isInPolygon([lon, lat], { rings, west, south, east, north }) {
  if (lon < west || lon > east || lat < south || lat > north) return false;

  let inside = false;
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      const [lonA, latA] = ring[i - 1];
      const [lonB, latB] = ring[i];
      if (
        latA > lat !== latB > lat &&
        lon < ((lonB - lonA) * (lat - latA)) / (latB - latA) + lonA
      ) {
        inside = !inside;
      }
    }
  }
  return inside;
}

// Returns the points of each prefecture, by its Japanese name
function groupByPrefecture(points, boundaries) {
  const groups = new Map([...boundaries.keys()].map((name) => [name, []]));
  let outsideCount = 0;

  for (const point of points) {
    const { coordinates } = point.geometry;
    const match = [...boundaries].find(([, polygons]) =>
      polygons.some((polygon) => isInPolygon(coordinates, polygon)),
    );
    if (match) {
      groups.get(match[0]).push(point);
    } else {
      outsideCount++;
    }
  }

  if (outsideCount > 0) {
    console.log(`Ignored ${outsideCount} points outside of all prefectures`);
  }
  return groups;
}

async function main() {
  // --file uses an extract that is already downloaded
  const { values: options } = parseArgs({
    options: { file: { type: "string" } },
  });

  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), "water-map-"));

  try {
    const extractPath = options.file ?? path.join(workDir, "japan.osm.pbf");
    if (!options.file) await downloadExtract(extractPath);

    const geoJsonPath = await filterExtract(extractPath, workDir);
    const { boundaries, drinkingWater, toilets } =
      await readFeatures(geoJsonPath);

    const missing = Object.keys(PREFECTURE_MAP).filter(
      (name) => !boundaries.has(name),
    );
    if (missing.length > 0) {
      throw new Error(`No boundary found for: ${missing.join(", ")}`);
    }

    const files = [];
    for (const [suffix, points] of [
      ["drinking-water", drinkingWater],
      ["toilets", toilets],
    ]) {
      for (const [name, features] of groupByPrefecture(points, boundaries)) {
        const filename = `${PREFECTURE_MAP[name]}-${suffix}.json`;
        if (features.length === 0) {
          throw new Error(`No points found for ${filename}`);
        }
        files.push({ filename, features });
      }
    }

    // Only write once everything is known to be complete
    await fs.mkdir(DATA_DIR, { recursive: true });
    for (const { filename, features } of files) {
      await fs.writeFile(
        path.join(DATA_DIR, filename),
        JSON.stringify({ type: "FeatureCollection", features }, null, 2) + "\n",
      );
      console.log(`Saved ${filename} (${features.length} points)`);
    }
    console.log("All data updated successfully!");
  } finally {
    await fs.rm(workDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
