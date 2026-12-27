/** In-app updates for the Android app, from the signed releases on GitHub. */
const API = 'https://api.github.com/repos/GVIXR/fight-finder/releases?per_page=20';

interface GithubRelease {
  tag_name: string;
  body: string | null;
  draft: boolean;
  prerelease: boolean;
  assets: { name: string; browser_download_url: string; digest?: string | null; size: number }[];
}

export interface Release {
  version: string;
  notes: string;
  url: string;
  sha256: string;
  size: number;
}

export type UpdateState = { state: 'downloading' | 'installing' | 'failed'; percent?: number; message?: string };

/** Negative when a is older than b. */
export function compareVersions(a: string, b: string): number {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
}

/** Final releases after `current` that carry the app, newest first. */
export function newerReleases(list: GithubRelease[], current: string): Release[] {
  return list
    .flatMap((r) => {
      const version = /^v(\d+\.\d+\.\d+)$/.exec(r.tag_name)?.[1];
      const file = r.assets.find((a) => a.name === `fight-finder-${version}.apk`);
      const sha256 = file?.digest?.replace('sha256:', '');
      if (!version || !file || !sha256 || r.draft || r.prerelease || compareVersions(version, current) <= 0) return [];
      return [{ version, notes: r.body ?? '', url: file.browser_download_url, sha256, size: file.size }];
    })
    .sort((a, b) => compareVersions(b.version, a.version));
}

export function appVersion(): string | null {
  return window.AndroidShell?.version?.() ?? null;
}

/** Releases newer than the installed app, or than `since`. */
export async function fetchReleases(since = appVersion() ?? '0.0.0'): Promise<Release[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(API, { signal: controller.signal });
    if (!res.ok) throw new Error(String(res.status));
    return newerReleases((await res.json()) as GithubRelease[], since);
  } catch {
    throw new Error('Could not check for updates. Please try again later.');
  } finally {
    clearTimeout(timer);
  }
}
