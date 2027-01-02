export interface CleanedVisitSource {
  source: string | null;
  hadFrom: boolean;
  nextUrl: string;
}

const SOURCE_RE = /^[a-z0-9-]{1,24}$/;

export function cleanVisitSourceUrl(pathname: string, search: string, hash: string): CleanedVisitSource {
  const params = new URLSearchParams(search || '');
  const hadFrom = params.has('from');
  let source: string | null = null;
  if (hadFrom) {
    const raw = (params.get('from') || '').trim().toLowerCase();
    if (SOURCE_RE.test(raw)) source = raw;
    params.delete('from');
  }
  const nextSearch = params.toString();
  return {
    source,
    hadFrom,
    nextUrl: `${pathname || '/'}${nextSearch ? `?${nextSearch}` : ''}${hash || ''}`,
  };
}

let captured = false;
let capturedSource: string | null = null;
let sent = false;

export function captureVisitSourceOnce(): string | null {
  if (typeof window === 'undefined') return null;
  if (captured) return capturedSource;
  captured = true;
  try {
    const cleaned = cleanVisitSourceUrl(
      window.location.pathname,
      window.location.search,
      window.location.hash
    );
    if (cleaned.hadFrom) {
      window.history.replaceState(window.history.state, '', cleaned.nextUrl);
    }
    capturedSource = cleaned.source;
    return capturedSource;
  } catch {
    return null;
  }
}

export async function sendVisitSource(source: string): Promise<void> {
  if (sent || !source || !SOURCE_RE.test(source)) return;
  sent = true;
  try {
    await fetch('/api/visit-source', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source }),
    });
  } catch {
    // Best-effort only
  }
}
