// Cookie parsers used by the cookie chains (C7–C10). Each models a real-world
// parser; the chains exploit the differences between them and the browser or edge.

// RFC 6265-style: split on `;`, first `=` separates name and value. Every
// occurrence is kept, in header order.
export function parseSimple(header = '') {
  const out = [];
  for (const part of header.split(';')) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    out.push([trimmed.slice(0, eq).trim(), trimmed.slice(eq + 1).trim()]);
  }
  return out;
}

// PHP-style: names have `.`, space and `[` rewritten to `_` (as `$_COOKIE` does).
export function parsePhp(header = '') {
  return parseSimple(header).map(([name, value]) => [name.replace(/[.\s[]/g, '_'), value]);
}

// Legacy servlet-style: when the header starts with `$Version` (any case), RFC 2109
// quoted values are honored and may contain `;`.
export function parseLegacy(header = '') {
  const first = parseSimple(header)[0];
  if (!first || first[0].toLowerCase() !== '$version') return parseSimple(header);
  const out = [];
  let i = 0;
  while (i < header.length) {
    while (i < header.length && /[\s;,]/.test(header[i])) i += 1;
    const eq = header.indexOf('=', i);
    const semi = header.indexOf(';', i);
    if (eq === -1 || (semi !== -1 && semi < eq)) {
      i = semi === -1 ? header.length : semi + 1;
      continue;
    }
    const name = header.slice(i, eq).trim();
    i = eq + 1;
    let value;
    if (header[i] === '"') {
      const close = header.indexOf('"', i + 1);
      value = header.slice(i + 1, close === -1 ? undefined : close);
      const next = close === -1 ? -1 : header.indexOf(';', close);
      i = next === -1 ? header.length : next + 1;
    } else {
      const next = header.indexOf(';', i);
      value = header.slice(i, next === -1 ? undefined : next).trim();
      i = next === -1 ? header.length : next + 1;
    }
    out.push([name, value]);
  }
  return out;
}

export const firstOf = (cookies, name) => cookies.find(([n]) => n === name)?.[1] ?? null;
export const lastOf = (cookies, name) => cookies.findLast(([n]) => n === name)?.[1] ?? null;
export const countOf = (cookies, name, { caseInsensitive = false } = {}) => cookies
  .filter(([n]) => (caseInsensitive ? n.toLowerCase() === name.toLowerCase() : n === name)).length;

// Raw-header occurrences of `name=` as a WAF regex would count them.
export function rawCount(header = '', name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return (header.match(new RegExp(`(^|;)\\s*${escaped}=`, 'g')) ?? []).length;
}
