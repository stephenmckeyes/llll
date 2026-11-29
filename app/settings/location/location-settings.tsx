"use client";

import { LocationMapLazy } from "@/app/_components/location-map-lazy";
import { Segmented } from "@/app/_components/segmented";
import {
  clearSavedLocation,
  setRememberLocationPref,
  useRememberLocationPref,
  useSavedLocation,
} from "@/lib/ui/saved-location-client";

const OPTIONS = [
  ["on", "Remember it"],
  ["off", "Don't remember"],
] as const;

export function LocationSettings() {
  const pref = useRememberLocationPref();
  const saved = useSavedLocation();
  const on = pref === "yes";

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-medium">Remember my location</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Keep using the last location you shared to find nearby invitations,
          until you change it. Saved on this device only.
        </p>
        <Segmented
          options={OPTIONS}
          value={on ? "on" : "off"}
          onChange={(v) => setRememberLocationPref(v === "on" ? "yes" : "no")}
        />
      </section>

      {on && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-medium">Saved location</h2>
          {saved ? (
            <>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                {saved.label ??
                  (saved.source === "device" ? "Your location when you shared it" : "A spot you picked")}{" "}
                <span className="text-zinc-400">
                  ({saved.lat.toFixed(3)}, {saved.lng.toFixed(3)})
                </span>
              </p>
              <LocationMapLazy point={saved} height={160} />
              <div>
                <button
                  type="button"
                  onClick={clearSavedLocation}
                  className="rounded-md border border-zinc-300 px-2.5 py-1 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                >
                  Forget this location
                </button>
              </div>
            </>
          ) : (
            <p className="text-sm text-zinc-500">
              None yet. Share one from Invitations (&ldquo;Use my location&rdquo; or
              &ldquo;Choose on map&rdquo;) and it&rsquo;ll be kept here.
            </p>
          )}
        </section>
      )}
    </div>
  );
}
