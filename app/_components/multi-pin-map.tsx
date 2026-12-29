"use client";

// ---------------------------------------------------------------------------
// MultiPinMap — an OpenStreetMap (Leaflet) map with many dots (the Adventures
// map view). One dot is one PLACE: several outings from the same trailhead
// share it, and it shows how many. Tapping a dot calls onSelect(id); tapping
// the empty map calls onSelect(null). The parent shows what's there.
// An optional "you" point (the viewer's chosen stamp) is a hollow ring. Fits
// all dots on first render and whenever they change, never on selection.
// Import via MultiPinMapLazy (Leaflet needs `window`).
// ---------------------------------------------------------------------------

import "leaflet/dist/leaflet.css";

import { useEffect, useRef } from "react";
import type * as L from "leaflet";

export type MapPin = {
  id: string;
  lat: number;
  lng: number;
  label: string;
  count: number;
  /** Everything here is done. */
  done?: boolean;
};

const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export default function MultiPinMap({
  pins,
  selectedId,
  you,
  onSelect,
  height = 420,
}: {
  pins: MapPin[];
  selectedId?: string | null;
  you?: { lat: number; lng: number } | null;
  onSelect: (id: string | null) => void;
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
      m.on("click", () => selectRef.current(null));
      map.current = m;
      setTimeout(() => !cancelled && m.invalidateSize(), 50);
      draw();
      fit();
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
    const g = layer.current;
    if (!leaflet || !g) return;
    g.clearLayers();
    for (const p of pins) {
      const on = p.id === selectedId;
      const size = (p.count > 1 ? 26 : 20) + (on ? 8 : 0);
      const color = on ? "#ea580c" : p.done ? "#059669" : "#2563eb";
      leaflet
        .marker([p.lat, p.lng], {
          icon: leaflet.divIcon({
            className: "",
            iconSize: [size, size],
            html: `<span style="display:grid;place-items:center;width:100%;height:100%;border-radius:9999px;border:2px solid #fff;background:${color};color:#fff;font:600 12px/1 Arial,sans-serif;box-shadow:0 1px 3px rgb(0 0 0/.4)">${
              p.count > 1 ? Number(p.count) : ""
            }</span>`,
          }),
          title: p.label,
          alt: p.label,
          zIndexOffset: on ? 1000 : 0,
        })
        .on("click", () => selectRef.current(p.id))
        .addTo(g);
    }
    if (you) {
      leaflet
        .circleMarker([you.lat, you.lng], { radius: 7, color: "#e11d48", weight: 3, fillOpacity: 0 })
        .bindTooltip("You chose here", { direction: "top", offset: [0, -6] })
        .addTo(g);
    }
  }

  function fit() {
    const leaflet = lib.current;
    const m = map.current;
    if (!leaflet || !m) return;
    const pts: L.LatLngTuple[] = pins.map((p) => [p.lat, p.lng]);
    if (you) pts.push([you.lat, you.lng]);
    if (pts.length === 1) m.setView(pts[0], 12);
    else if (pts.length > 1) m.fitBounds(leaflet.latLngBounds(pts), { padding: [24, 24], maxZoom: 13 });
  }

  const key = pins.map((p) => `${p.id}${p.count}${p.done ? "+" : ""}`).join(",") + `|${you?.lat},${you?.lng}`;
  useEffect(fit, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    draw();
    // Keep the chosen dot clear of the card along the bottom of the map.
    const p = pins.find((x) => x.id === selectedId);
    if (p) map.current?.panInside([p.lat, p.lng], { paddingTopLeft: [50, 30], paddingBottomRight: [30, 275] });
  }, [key, selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      ref={el}
      style={{ height }}
      className="isolate w-full shrink-0 overflow-hidden rounded-md border border-zinc-200 dark:border-zinc-800"
      aria-label="Map of adventures. Tap a dot to see what's there."
    />
  );
}
