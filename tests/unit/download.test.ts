import { describe, expect, it } from 'vitest';
import { downloadLink } from '../../src/lib/download';

const supabase = 'https://project.supabase.co';

describe('document download links', () => {
  it('downloads files on this site with a readable name', () => {
    expect(downloadLink('/documents/gimun/GIMUN_26_Liaison_Package.pdf', 'GIMUN 26 Liaison Package', supabase)).toEqual({
      href: '/documents/gimun/GIMUN_26_Liaison_Package.pdf',
      download: 'GIMUN 26 Liaison Package.pdf',
      external: false,
    });
  });

  it('asks the media bucket to send the file as an attachment', () => {
    const link = downloadLink(`${supabase}/storage/v1/object/public/media/1f2e.pdf`, 'GIMUN 26 DISEC Study Guide', supabase);
    expect(link.external).toBe(false);
    expect(link.download).toBe('GIMUN 26 DISEC Study Guide.pdf');
    const url = new URL(link.href);
    expect(url.origin).toBe(supabase);
    expect(url.pathname).toBe('/storage/v1/object/public/media/1f2e.pdf');
    expect(url.searchParams.get('download')).toBe('GIMUN 26 DISEC Study Guide.pdf');
  });

  it('keeps file names safe for every operating system', () => {
    expect(downloadLink('/documents/a.pdf', 'GIMUN 26: DISEC / "Study" Guide?', supabase).download).toBe('GIMUN 26 DISEC Study Guide.pdf');
    expect(downloadLink('/documents/Rules_Book.pdf', '', supabase).download).toBe('Rules_Book.pdf');
    expect(downloadLink('/documents/a.pdf', 'Guide.pdf', supabase).download).toBe('Guide.pdf');
  });

  it('opens anything else in a new tab, since another website cannot be forced to download', () => {
    expect(downloadLink('https://drive.example/file/123', 'Guide', supabase)).toEqual({ href: 'https://drive.example/file/123', external: true });
    expect(downloadLink('https://evil.example/storage/v1/object/public/media/a.pdf', 'Guide', supabase).external).toBe(true);
    expect(downloadLink('//evil.example/a.pdf', 'Guide', supabase).external).toBe(true);
    expect(downloadLink(`${supabase}/storage/v1/object/public/media/a.pdf`, 'Guide', undefined).external).toBe(true);
  });
});
