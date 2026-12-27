/** Social links of a crew. The database checks the same hosts (app.clean_links). */
export const PLATFORMS = [
  { key: 'instagram', label: 'Instagram', hosts: ['instagram.com'], handle: 'https://www.instagram.com/' },
  { key: 'tiktok', label: 'TikTok', hosts: ['tiktok.com'], handle: 'https://www.tiktok.com/@' },
  { key: 'facebook', label: 'Facebook', hosts: ['facebook.com', 'fb.com'], handle: 'https://www.facebook.com/' },
  { key: 'youtube', label: 'YouTube', hosts: ['youtube.com', 'youtu.be'], handle: 'https://www.youtube.com/@' },
  { key: 'whatsapp', label: 'WhatsApp group', hosts: ['whatsapp.com', 'wa.me'] },
  { key: 'telegram', label: 'Telegram', hosts: ['t.me'], handle: 'https://t.me/' },
  { key: 'x', label: 'X', hosts: ['x.com', 'twitter.com'], handle: 'https://x.com/' },
  { key: 'website', label: 'Website' },
] as const satisfies readonly { key: string; label: string; hosts?: readonly string[]; handle?: string }[];

export type Links = Partial<Record<(typeof PLATFORMS)[number]['key'], string>>;

/** Turns "@name", "instagram.com/name" or a full address into an https link. Throws when it does not fit. */
export function toLink(platform: { label: string; hosts?: readonly string[]; handle?: string }, input: string): string {
  const text = input.trim();
  if (!text) return '';
  if (platform.handle && /^@?[\w.-]+$/.test(text) && !platform.hosts?.includes(text.toLowerCase())) {
    return platform.handle + text.replace(/^@/, '');
  }
  const wrong = new Error(`${platform.label}: enter ${platform.handle ? 'a username or ' : ''}a valid link.`);
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
  } catch {
    throw wrong;
  }
  const known = platform.hosts?.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`)) ?? url.hostname.includes('.');
  if (!/^https?:$/.test(url.protocol) || !known || url.username || url.port) throw wrong;
  url.protocol = 'https:';
  return url.href;
}
