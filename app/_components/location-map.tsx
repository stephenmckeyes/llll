"use client";

// ---------------------------------------------------------------------------
// LocationMap — a small OpenStreetMap map (Leaflet) showing one pinned point,
// optionally with a radius circle. With `onPick`, tapping the map moves the
// pin (used by the invitation form); without it, it's read-only (cards).
//
// Leaflet touches `window` on import, so it's loaded inside the effect; import
// this file via next/dynamic with { ssr: false } (see LocationMapLazy). The
// pin is a circle marker, so no marker-image assets are needed. The wrapper
// is `isolate` so Leaflet's high z-index panes can't float over app chrome.
// ---------------------------------------------------------------------------

import "leaflet/dist/leaflet.css";

import { useEffect, useRef } from "react";
import type * as L from "leaflet";

export type LatLng = { lat: number; lng: number };

const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export default function LocationMap({
  point,
  near,
  radiusKm,
  onPick,
  height = 180,
}: {
  point: LatLng | null;
  /** Where to start looking while there's no pin (the viewer's city). */
  near?: LatLng | null;
  radiusKm?: number | null;
  onPick?: (p: LatLng) => void;
  height?: number;
}) {
  const el = useRef<HTMLDivElement | null>(null);
  const map = useRef<L.Map | null>(null);
  const lib = useRef<typeof L | null>(null);
  const marker = useRef<L.CircleMarker | null>(null);
  const circle = useRef<L.Circle | null>(null);
  const pickRef = useRef(onPick);
  useEffect(() => {
    pickRef.current = onPick;
  }, [onPick]);

  // Create the map once.
  useEffect(() => {
    let cancelled = false;
    void import("leaflet").then((leaflet) => {
      if (cancelled || !el.current || map.current) return;
      lib.current = leaflet;
      const m = leaflet.map(el.current, {
        center: point ? [point.lat, point.lng] : near ? [near.lat, near.lng] : [20, 0],
        zoom: point ? 14 : near ? 10 : 2,
        scrollWheelZoom: false,
        attributionControl: true,
      });
      leaflet.tileLayer(TILE_URL, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(m);
      m.on("click", (e: L.LeafletMouseEvent) => {
        pickRef.current?.({ lat: e.latlng.lat, lng: e.latlng.lng });
      });
      map.current = m;
      // Modals/expanders lay out after mount — re-measure once settled.
      setTimeout(() => !cancelled && m.invalidateSize(), 50);
      sync();
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      marker.current = null;
      circle.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function sync() {
    const leaflet = lib.current;
    const m = map.current;
    if (!leaflet || !m) return;
    if (!point) {
      marker.current?.remove();
      marker.current = null;
      circle.current?.remove();
      circle.current = null;
      return;
    }
    const ll: L.LatLngExpression = [point.lat, point.lng];
    if (marker.current) marker.current.setLatLng(ll);
    else
      marker.current = leaflet
        .circleMarker(ll, {
          radius: 8,
          color: "#ffffff",
          weight: 2,
          fillColor: "#e11d48",
          fillOpacity: 1,
        })
        .addTo(m);

    const r = radiusKm && radiusKm > 0 ? radiusKm * 1000 : 0;
    if (r) {
      if (circle.current) circle.current.setLatLng(ll).setRadius(r);
      else
        circle.current = leaflet
          .circle(ll, { radius: r, color: "#e11d48", weight: 1, fillOpacity: 0.08 })
          .addTo(m);
      m.fitBounds(circle.current.getBounds(), { padding: [12, 12] });
    } else {
      circle.current?.remove();
      circle.current = null;
      m.setView(ll, Math.max(m.getZoom(), 14));
    }
  }

  // Follow prop changes.
  useEffect(sync, [point?.lat, point?.lng, radiusKm]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      ref={el}
      style={{ height }}
      className="isolate w-full shrink-0 overflow-hidden rounded-md border border-zinc-200 dark:border-zinc-800"
      aria-label={onPick ? "Map — tap to move the pin" : "Map"}
    />
  );
}

