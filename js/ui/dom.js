// DRIFTLINE UI: small DOM helpers and formatters.

/**
 * Create an element.
 * @param {string} tag tag name with optional classes, e.g. 'div.card.wide'
 * @param {Record<string, any>|null} [attrs] attributes; `on` is a map of event listeners,
 *   false and null are skipped
 * @param {...(Node|string|null|Array)} children
 */
export function h(tag, attrs, ...children) {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name);
  if (classes.length) el.className = classes.join(' ');
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value == null || value === false) continue;
    if (key === 'on') for (const [type, fn] of Object.entries(value)) el.addEventListener(type, fn);
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  el.append(...children.flat().filter((c) => c != null && c !== false));
  return el;
}

const SVG = 'http://www.w3.org/2000/svg';
/** Create an SVG element with its attributes. */
export function svg(tag, attrs, ...children) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...children);
  return el;
}

/** Wrap a setter so that it only runs when its value changes. */
export function onChange(apply) {
  let last;
  return (value) => {
    if (value === last) return;
    last = value;
    apply(value);
  };
}

/** Setter for an element's text. */
export const textSetter = (el) => onChange((v) => { el.textContent = v; });

/** Setter for a class that is on or off. */
export const classSetter = (el, name) => onChange((on) => el.classList.toggle(name, on));

const two = (n) => String(n).padStart(2, '0');

/** Hundredths of a second as m:ss.cc, null as dashes. */
export function formatCentis(cs) {
  if (cs == null || !Number.isFinite(cs)) return '-:--.--';
  return `${Math.floor(cs / 6000)}:${two(Math.floor((cs % 6000) / 100))}.${two(cs % 100)}`;
}

/** Seconds to whole hundredths (what the display can show), null stays null. */
export const toCentis = (s) => (s == null || !Number.isFinite(s) ? null : Math.floor(Math.max(0, s) * 100 + 1e-6));

/** Whole number with thousands separators. */
const numberFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
export const formatInt = (n) => numberFormat.format(n);
