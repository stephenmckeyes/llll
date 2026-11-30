"use client";

// ---------------------------------------------------------------------------
// MultiPinMap — an OpenStreetMap (Leaflet) map with many pins (the
// Adventures map view). Each pin is a circle marker (no image assets); tapping
// one calls onSelect(id). An optional "you" point (the viewer's chosen stamp)
// is drawn as a hollow ring. Fits all pins on first render and whenever the
// pin set changes. Import via MultiPinMapLazy (Leaflet needs `window`).
// ---------------------------------------------------------------------------

import "leaflet/dist/leaflet.css";

import { useEffect, useRef } from "react";
import type * as L from "leaflet";

export type MapPin = { id: string; lat: number; lng: number; label: string; done?: boolean };

const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export default function MultiPinMap({
  pins,
  you,
  onSelect,
  height = 420,
}: {
  pins: MapPin[];
  you?: { lat: number; lng: number } | null;
  onSelect: (id: string) => void;
  height?: number;
}) {
  const el = useRef<HTMLDivElement | null>(null);
  const map = useRef<L.Map | null>(null);
  const lib = useRef<typeof L | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const selectRef = useRef(onSelect);
  useEffect(() => {
    selectRef.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    let cancelled = false;
    void import("leaflet").then((leaflet) => {
      if (cancelled || !el.current || map.current) return;
      lib.current = leaflet;
      const m = leaflet.map(el.current, { center: [20, 0], zoom: 2, scrollWheelZoom: true });
      leaflet.tileLayer(TILE_URL, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(m);
      layer.current = leaflet.layerGroup().addTo(m);
      map.current = m;
      setTimeout(() => m.invalidateSize(), 50);
      draw();
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      layer.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function draw() {
    const leaflet = lib.current;
    const m = map.current;
    const g = layer.current;
    if (!leaflet || !m || !g) return;
    g.clearLayers();
    const pts: L.LatLngExpression[] = [];
    for (const p of pins) {
      const ll: L.LatLngExpression = [p.lat, p.lng];
      pts.push(ll);
      leaflet
        .circleMarker(ll, {
          radius: 9,
          color: "#ffffff",
          weight: 2,
          fillColor: p.done ? "#059669" : "#2563eb",
          fillOpacity: 1,
        })
        .bindTooltip(p.label, { direction: "top", offset: [0, -8] })
        .on("click", () => selectRef.current(p.id))
        .addTo(g);
    }
    if (you) {
      const ll: L.LatLngExpression = [you.lat, you.lng];
      pts.push(ll);
      leaflet
        .circleMarker(ll, { radius: 7, color: "#e11d48", weight: 3, fillOpacity: 0 })
        .bindTooltip("You chose here", { direction: "top", offset: [0, -6] })
        .addTo(g);
    }
    if (pts.length === 1) m.setView(pts[0], 12);
    else if (pts.length > 1) m.fitBounds(leaflet.latLngBounds(pts), { padding: [24, 24], maxZoom: 13 });
  }

  const key = pins.map((p) => `${p.id}${p.done ? "+" : ""}`).join(",") + `|${you?.lat},${you?.lng}`;
  useEffect(draw, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      ref={el}
      style={{ height }}
      className="isolate w-full shrink-0 overflow-hidden rounded-md border border-zinc-200 dark:border-zinc-800"
      aria-label="Map of adventures — tap a pin for details"
    />
  );
}
