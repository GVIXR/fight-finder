import { describe, expect, it } from 'vitest';
import { PLATFORMS, toLink } from './links';
import { newerReleases } from './updates';

const link = (key: string, input: string) => toLink(PLATFORMS.find((p) => p.key === key)!, input);

describe('toLink', () => {
  it('accepts usernames, short and full addresses', () => {
    expect(link('instagram', '@fight.crew')).toBe('https://www.instagram.com/fight.crew');
    expect(link('tiktok', 'crew')).toBe('https://www.tiktok.com/@crew');
    expect(link('facebook', 'web.facebook.com/crew')).toBe('https://web.facebook.com/crew');
    expect(link('website', 'http://crew.example.com')).toBe('https://crew.example.com/');
    expect(link('youtube', '  ')).toBe('');
  });

  it('rejects links to another site', () => {
    for (const bad of ['https://instagram.com.evil.com/x', 'https://evil.com/instagram.com', 'https://a@instagram.com/x', 'javascript:alert(1)']) {
      expect(() => link('instagram', bad)).toThrow();
    }
    expect(() => link('whatsapp', 'crew')).toThrow();
  });
});

describe('newerReleases', () => {
  const release = (tag: string, extra = {}) => ({
    tag_name: tag, body: tag, draft: false, prerelease: false,
    assets: [{ name: `fight-finder-${tag.slice(1)}.apk`, browser_download_url: 'https://x', digest: 'sha256:ab', size: 1 }], ...extra,
  });

  it('compares numbers, not text, and lists the newest first', () => {
    const found = newerReleases([release('v1.9.0'), release('v1.10.0'), release('v1.8.0')], '1.8.0');
    expect(found.map((r) => r.version)).toEqual(['1.10.0', '1.9.0']);
  });

  it('ignores test builds and releases without an app file', () => {
    expect(newerReleases([release('v2.0.0', { prerelease: true }), release('android-debug-3.0.0'), release('v2.1.0', { assets: [] })], '1.0.0')).toEqual([]);
  });
});
