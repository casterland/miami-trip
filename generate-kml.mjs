#!/usr/bin/env node
/**
 * Generates miami-trip.kml from trip-data.js for one-click import into Google My Maps.
 * Run: node generate-kml.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const { TRIP_DATA } = require("./trip-data.js");

function escapeXml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

// Convert #RRGGBB to KML AABBGGRR
function hexToKmlColor(hex, alpha = "ff") {
  const clean = hex.replace("#", "");
  const r = clean.slice(0, 2);
  const g = clean.slice(2, 4);
  const b = clean.slice(4, 6);
  return `${alpha}${b}${g}${r}`.toLowerCase();
}

const styles = [
  { id: "pin-day1", color: "#0284c7", icon: "http://maps.google.com/mapfiles/kml/paddle/blu-circle.png" },
  { id: "pin-day2", color: "#ea580c", icon: "http://maps.google.com/mapfiles/kml/paddle/orange-circle.png" },
  { id: "pin-day3", color: "#059669", icon: "http://maps.google.com/mapfiles/kml/paddle/grn-circle.png" },
  { id: "pin-day4", color: "#dc2626", icon: "http://maps.google.com/mapfiles/kml/paddle/red-stars.png" },
  { id: "pin-anchor", color: "#dc2626", icon: "http://maps.google.com/mapfiles/kml/paddle/red-stars.png" },
  { id: "pin-hotel", color: "#4f46e5", icon: "http://maps.google.com/mapfiles/kml/paddle/purple-square.png" },
];

const routeStyles = TRIP_DATA.routes.map((r) => ({
  id: `line-${r.id}`,
  kmlColor: hexToKmlColor(r.color, r.dashed ? "b8" : "ee"),
  width: r.dashed ? 3.5 : 5,
}));

function renderStyles() {
  const pinXml = styles
    .map(
      (s) => `    <Style id="${s.id}">
      <IconStyle>
        <scale>1.1</scale>
        <Icon><href>${s.icon}</href></Icon>
      </IconStyle>
      <LabelStyle><scale>0.85</scale></LabelStyle>
    </Style>`
    )
    .join("\n");

  const lineXml = routeStyles
    .map(
      (rs) => `    <Style id="${rs.id}">
      <LineStyle>
        <color>${rs.kmlColor}</color>
        <width>${rs.width}</width>
      </LineStyle>
    </Style>`
    )
    .join("\n");

  return `${pinXml}\n${lineXml}`;
}

function renderPlacemark(stop) {
  const styleId = stop.priority === "anchor" ? "pin-anchor" : `pin-${stop.day}`;
  const descLines = [
    `<b>${stop.time}</b> · ${stop.category}`,
    stop.address ? `Address: ${stop.address}` : "",
    "",
    stop.summary,
    stop.tips ? `Tip: ${stop.tips}` : "",
    stop.website ? `Website: ${stop.website}` : "",
    stop.mapsUrl ? `Google Maps: ${stop.mapsUrl}` : "",
  ].filter((l) => l !== "");

  return `      <Placemark>
        <name>${escapeXml(stop.name)}</name>
        <description><![CDATA[${descLines.join("<br/>")}]]></description>
        <styleUrl>#${styleId}</styleUrl>
        <Point>
          <coordinates>${stop.lng},${stop.lat},0</coordinates>
        </Point>
      </Placemark>`;
}

function renderRoute(route) {
  const coords = route.coordinates.map(([lat, lng]) => `${lng},${lat},0`).join(" ");
  const desc = `${route.distance} · ${route.duration}`;
  return `      <Placemark>
        <name>${escapeXml(route.name)}</name>
        <description><![CDATA[${desc}]]></description>
        <styleUrl>#line-${route.id}</styleUrl>
        <LineString>
          <tessellate>1</tessellate>
          <coordinates>${coords}</coordinates>
        </LineString>
      </Placemark>`;
}

function renderHotel(hotel) {
  const descLines = [
    `<b>${hotel.city}</b> · ${hotel.tier}`,
    `Suggested: ${hotel.nightHint}`,
    `Address: ${hotel.address}`,
    "",
    hotel.summary,
    hotel.website ? `Website: ${hotel.website}` : "",
    `Google Maps: ${hotel.mapsUrl}`,
  ];
  return `      <Placemark>
        <name>${escapeXml(`${hotel.name} (${hotel.city})`)}</name>
        <description><![CDATA[${descLines.join("<br/>")}]]></description>
        <styleUrl>#pin-hotel</styleUrl>
        <Point>
          <coordinates>${hotel.lng},${hotel.lat},0</coordinates>
        </Point>
      </Placemark>`;
}

const dayFolders = TRIP_DATA.days
  .map((day) => {
    const dayStops = TRIP_DATA.stops.filter((s) => s.day === day.id);
    const dayRoutes = TRIP_DATA.routes.filter((r) => r.day === day.id);
    return `    <Folder>
      <name>${escapeXml(`${day.label} · ${day.date} — ${day.title}`)}</name>
      <description><![CDATA[${day.summary}<br/><br/>Turn-by-turn route: ${day.googleMapsUrl}]]></description>
${dayStops.map(renderPlacemark).join("\n")}
${dayRoutes.map(renderRoute).join("\n")}
    </Folder>`;
  })
  .join("\n");

const hotelFolder = `    <Folder>
      <name>Hotel Shortlist (FLL · Miami · Key Largo · Naples)</name>
      <description><![CDATA[Curated hotel picks for your South Florida + Key Largo + Naples loop.]]></description>
${TRIP_DATA.hotels.map(renderHotel).join("\n")}
    </Folder>`;

const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${escapeXml(`${TRIP_DATA.meta.title} (${TRIP_DATA.meta.dates})`)}</name>
    <description><![CDATA[${TRIP_DATA.meta.subtitle}<br/>${TRIP_DATA.meta.anchorNote}]]></description>
${renderStyles()}
${dayFolders}
${hotelFolder}
  </Document>
</kml>
`;

const outPath = path.join(__dirname, "miami-trip.kml");
fs.writeFileSync(outPath, kml, "utf8");
console.log(`Wrote ${outPath} (${TRIP_DATA.stops.length} stops, ${TRIP_DATA.hotels.length} hotels, ${TRIP_DATA.routes.length} routes).`);
