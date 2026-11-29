/** Universal "directions" link for a point — opens the Maps app on phones,
 *  Google Maps in a desktop browser. */
export function mapsLink(p: { lat: number; lng: number }): string {
  return `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;
}
