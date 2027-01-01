// OSM tags shown in the map popups. The build keeps only these tags (see
// vite.config.ts), so a tag must be listed here to be available in production.
export const WATER_PROPERTIES_TO_SHOW = [
  "operator",
  "wheelchair",
  "fee",
  "bottle",
  "fountain",
  "access",
  "indoor",
  "covered",
  "cold_water",
  "hot_water",
  "check_date",
  "description",
];

export const TOILET_PROPERTIES_TO_SHOW = [
  "operator",
  "wheelchair",
  "fee",
  "access",
  "indoor",
  "changing_table",
  "unisex",
  "male",
  "female",
  "check_date",
  "description",
];

export const COMMON_PROPERTIES = ["amenity", "name", "name:ja", "name:en"];

// Values of the access tag for places that the public can't use
export const RESTRICTED_ACCESS = ["private", "no"];
