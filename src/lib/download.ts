/** How a document link saves the file to the visitor's device. */
export interface DownloadLink {
  href: string;
  /** File name for the `download` attribute (honoured for files on this site). */
  download?: string;
  /** A file elsewhere on the web: it can only be opened, in a new tab. */
  external: boolean;
}

/** "GIMUN 26: DISEC / Study Guide" -> "GIMUN 26 DISEC Study Guide". */
function safeName(title: string): string {
  return title
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)
    .trim();
}

function extensionOf(pathname: string): string {
  const match = /\.([a-z0-9]{1,5})$/i.exec(pathname);
  return match ? match[1].toLowerCase() : '';
}

/**
 * Builds a link that downloads the document instead of opening it.
 *
 * - Files on this site (/documents/...): the `download` attribute.
 * - Files in this project's Supabase media bucket: browsers ignore the
 *   attribute across origins, so `?download=<name>` asks Supabase to send the
 *   file as an attachment, which every browser saves.
 * - Anything else (another website) cannot be forced to download; it opens
 *   in a new tab, as before.
 */
export function downloadLink(url: string, title: string, supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL): DownloadLink {
  // Same-site path (never "//host", which would leave the site).
  if (/^\/(?![/\\])/.test(url)) {
    const pathname = url.split(/[?#]/)[0];
    return { href: url, download: fileName(title, pathname), external: false };
  }
  try {
    const link = new URL(url);
    const bucket = supabaseUrl ? new URL(supabaseUrl).origin : null;
    if (bucket && link.origin === bucket && link.pathname.startsWith('/storage/v1/object/public/media/')) {
      const name = fileName(title, link.pathname);
      link.searchParams.set('download', name);
      return { href: link.toString(), download: name, external: false };
    }
  } catch {
    // Not a valid absolute URL: fall through and leave it as it is.
  }
  return { href: url, external: true };
}

function fileName(title: string, pathname: string): string {
  const extension = extensionOf(pathname);
  const fromUrl = decodeURIComponent(pathname.split('/').pop() || '');
  const base = safeName(title) || safeName(fromUrl.replace(/\.[^.]+$/, '')) || 'document';
  return extension && !base.toLowerCase().endsWith(`.${extension}`) ? `${base}.${extension}` : base;
}
