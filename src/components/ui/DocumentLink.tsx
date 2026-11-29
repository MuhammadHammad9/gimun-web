import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { downloadLink } from '@/lib/download';

/**
 * A link that downloads a document to the visitor's device (see downloadLink):
 * files on this site and in the media bucket save with a readable name; a
 * file on another website opens in a new tab. Works in server and client
 * components alike.
 */
export function DocumentLink({
  document,
  children,
  ...rest
}: { document: { fileUrl: string; title: string }; children: ReactNode } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href' | 'download' | 'target' | 'rel'>) {
  const link = downloadLink(document.fileUrl, document.title);
  return (
    <a
      {...rest}
      href={link.href}
      download={link.download}
      target={link.external ? '_blank' : undefined}
      rel={link.external ? 'noopener noreferrer' : undefined}
      data-no-transition=""
    >
      {children}
    </a>
  );
}
