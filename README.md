# Japan Water & Toilet Map

An interactive map displaying drinking water fountains and public toilets across all 47 Japanese prefectures.

## Development

1. Install dependencies:

   ```bash
   npm install
   ```

2. Start the development server:

   ```bash
   npm run dev
   ```

3. Open your browser to view the map

## Data Collection

Water fountain and toilet location data is sourced from OpenStreetMap, using [Geofabrik's daily extract of Japan](https://download.geofabrik.de/asia/japan.html). Updating it needs [osmium](https://osmcode.org/osmium-tool/) (`brew install osmium-tool` or `apt install osmium-tool`) and downloads about 2.6 GB:

```bash
npm run fetch-water-data
```

To use an extract that you already downloaded, add `-- --file path/to/japan-latest.osm.pbf`.

This script looks for:

- `amenity=drinking_water` (water fountains)
- `amenity=toilets` (public toilets)

Data is saved as GeoJSON files in `public/data/` for each prefecture. The production build removes the OSM tags that the app doesn't show (see `src/utils/amenityProperties.ts`).

## Tech Stack

- **Frontend**: Preact
- **Mapping**: MapLibre GL JS
- **Map Tiles**: [Stadia Maps](https://stadiamaps.com/products/maps/) (works on localhost; requires account and domain allowlisting for deployment)
- **Data**: OpenStreetMap via Geofabrik extracts
- **Styling**: Tailwind CSS

## License

MIT
