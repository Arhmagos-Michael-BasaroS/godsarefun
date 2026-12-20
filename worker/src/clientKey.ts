// One key per client network, for the candle ceiling and the rate limits.
// An IPv4 address is one key. An IPv6 address is keyed by its /64: a home or a phone is usually given a whole /64,
// so a script could rotate through countless addresses inside it and pass any per-address limit
// (Seshat's review of the candles, C1, 20 Dec 2026). An IPv4 client seen through IPv6 (::ffff:a.b.c.d) is keyed
// as its IPv4 address. Anything that doesn't parse keeps its own text, so a strange header never crashes a request.

export function clientKey(ip: string | null | undefined): string {
  const raw = (ip ?? '').trim().toLowerCase();
  if (raw === '') return 'unknown';
  if (!raw.includes(':')) return raw;
  const g = expandIPv6(raw);
  if (!g) return raw;
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) {
    return [g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255].join('.');
  }
  return `${g.slice(0, 4).map((x) => x.toString(16)).join(':')}::/64`;
}

/** The eight 16-bit groups of an IPv6 address, or null if it isn't one. Handles "::", a zone id and a dotted IPv4 tail. */
function expandIPv6(address: string): number[] | null {
  const halves = address.split('%')[0].split('::');
  if (halves.length > 2) return null;
  const left = groupsOf(halves[0], halves.length === 1);
  const right = halves.length === 2 ? groupsOf(halves[1], true) : [];
  if (!left || !right) return null;
  if (halves.length === 1) return left.length === 8 ? left : null;
  const missing = 8 - left.length - right.length;
  if (missing < 1) return null;
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function groupsOf(part: string, mayEndInIPv4: boolean): number[] | null {
  if (part === '') return [];
  const pieces = part.split(':');
  const out: number[] = [];
  for (let i = 0; i < pieces.length; i += 1) {
    const p = pieces[i];
    const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(p);
    if (v4 && mayEndInIPv4 && i === pieces.length - 1) {
      const b = v4.slice(1).map(Number);
      if (b.some((n) => n > 255)) return null;
      out.push((b[0] << 8) | b[1], (b[2] << 8) | b[3]);
    } else if (/^[0-9a-f]{1,4}$/.test(p)) {
      out.push(parseInt(p, 16));
    } else {
      return null;
    }
  }
  return out;
}
