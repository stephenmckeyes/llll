import type { MetadataRoute } from "next";

// Makes "Add to Home Screen" install Mission as an app — required for push
// notifications on iPhone (iOS 16.4+).
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Mission",
    short_name: "Mission",
    description: "Pick an adventure. Do the weeks that get you there. Bring your friends.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#09090b",
    theme_color: "#09090b",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
