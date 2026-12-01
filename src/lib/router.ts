import { useEffect, useState } from 'react';
import { jumpTo, scrollToTarget } from './scroll';

/** Hash routes (`#/about`), so the static build works from any folder without server rewrites. */
export type Route = 'home' | 'about' | 'boutique' | 'checkout' | 'notfound';

const ROUTES: Record<string, Route> = {
  '/': 'home',
  '/collection': 'home',
  // the collection used to be its own page; old links land on the home page section
  '/shop': 'home',
  '/about': 'about',
  '/boutique': 'boutique',
  '/checkout': 'checkout',
};

/** Paths that open a section of a page rather than the top of it. */
const SECTIONS: Record<string, string> = {
  '/collection': 'collection',
  '/shop': 'collection',
};

let last: Route = 'home';

const clean = (hash: string) => hash.replace(/^#/, '').replace(/\/+$/, '') || '/';

function parse(): Route {
  const hash = window.location.hash.replace(/^#/, '');
  if (hash === '') return (last = 'home');
  // a plain in-page anchor (#main) keeps the current page
  if (!hash.startsWith('/')) return last;
  return (last = ROUTES[clean(hash)] ?? 'notfound');
}

/** The section id the current address points at, if any (`#/collection` → `collection`). */
export const sectionOf = (hash = window.location.hash) => SECTIONS[clean(hash)] ?? null;

/** Jump (without animation) to the section the address points at, once the page has laid out. */
export function revealSection() {
  const id = sectionOf();
  const el = id && document.getElementById(id);
  if (el) jumpTo(el);
}

export function navigate(path: string) {
  // same page: scroll instead of remounting it, and keep the address in step
  if (ROUTES[clean(path)] === last) {
    history.replaceState(null, '', `#${path}`);
    // a beat later, so an open menu has released its scroll lock;
    // a section is reached in one jump, the top of the page with a glide
    setTimeout(() => {
      const el = SECTIONS[clean(path)] && document.getElementById(SECTIONS[clean(path)]);
      if (el) jumpTo(el);
      else scrollToTarget(0);
    }, 60);
    return;
  }
  window.location.hash = path;
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(parse);
  useEffect(() => {
    const on = () => setRoute(parse());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export const pathOf = (route: Route) => Object.keys(ROUTES).find((k) => ROUTES[k] === route) ?? '/';
