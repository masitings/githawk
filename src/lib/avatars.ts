const NOREPLY = /^(?:(\d+)\+)?([^@]+)@users\.noreply\.github\.com$/;

/** Photo URL for a commit email, using the map from the GitHub remote; undefined when unknown. */
export function avatarUrl(email: string, known: Record<string, string>): string | undefined {
  const e = email.toLowerCase();
  if (known[e]) return `${known[e]}${known[e].includes("?") ? "&" : "?"}s=64`;
  const m = NOREPLY.exec(e);
  if (!m) return undefined;
  return m[1] ? `https://avatars.githubusercontent.com/u/${m[1]}?s=64` : `https://github.com/${m[2]}.png?size=64`;
}

const images = new Map<string, HTMLImageElement | null>();
const waiters = new Map<string, Set<() => void>>();

/** The loaded image, or null while it loads or after it failed; `onLoad` fires once it is ready. */
export function avatarImage(url: string, onLoad: () => void): HTMLImageElement | null {
  const cached = images.get(url);
  if (cached !== undefined) {
    if (!cached) return null;
    if (cached.complete) return cached;
    let set = waiters.get(url);
    if (!set) waiters.set(url, (set = new Set()));
    set.add(onLoad);
    return null;
  }
  const set = new Set<() => void>([onLoad]);
  waiters.set(url, set);
  const img = new Image();
  img.decoding = "async";
  img.onload = () => {
    const cbs = waiters.get(url);
    waiters.delete(url);
    if (cbs) for (const cb of cbs) cb();
  };
  img.onerror = () => {
    images.set(url, null);
    waiters.delete(url);
  };
  img.src = url;
  images.set(url, img);
  return null;
}

/** Gravatar photo for an email; `d=404` makes a missing photo fail so callers can fall back. */
export async function gravatarUrl(email: string, size = 64): Promise<string | undefined> {
  const e = email.trim().toLowerCase();
  if (!e.includes("@")) return undefined;
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(e));
  const hex = [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `https://gravatar.com/avatar/${hex}?s=${size}&d=404`;
}
