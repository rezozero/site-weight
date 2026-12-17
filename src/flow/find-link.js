import { normalizeTrailingSlash } from "../utils/url.js";

// The `href` of the first link to a URL step's target: absolute match first,
// then relative, with a trailing slash tolerance. `match` is "none" without one.
export function findLink(page, { absoluteUrl, relativeUrl }) {
  return page.evaluate(
    ({ absoluteTarget, relativeTarget }) => {
      const normalize = (value) => {
        if (typeof value !== "string") return value;
        if (value === "/") return value;
        return value.endsWith("/") ? value.slice(0, -1) : value;
      };

      const links = Array.from(document.querySelectorAll("a[href]"));
      const absMatch = links.find((link) => normalize(link.href) === absoluteTarget);
      if (absMatch) {
        return { match: "absolute", href: absMatch.getAttribute("href") };
      }

      const relMatch = links.find((link) => normalize(link.getAttribute("href")) === relativeTarget);
      if (relMatch) {
        return { match: "relative", href: relMatch.getAttribute("href") };
      }

      return { match: "none", href: null };
    },
    { absoluteTarget: normalizeTrailingSlash(absoluteUrl), relativeTarget: normalizeTrailingSlash(relativeUrl) }
  );
}

// The locator the journey clicks for a link found by findLink().
export function linkLocator(page, href) {
  return page.locator(`a[href="${href}"]`).first();
}
