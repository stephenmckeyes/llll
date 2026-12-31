/** Back to the top of the page. The page scrolls inside the box in app/layout.tsx, not the
 *  window, so window.scrollTo does nothing here. */
export function scrollToTop(behavior: ScrollBehavior = "auto") {
  document.querySelector("[data-app-scroll]")?.scrollTo({ top: 0, behavior });
}
