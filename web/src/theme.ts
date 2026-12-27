export type Theme = 'light' | 'dark';

declare global {
  interface Window {
    /** Provided by the Android shell to tint the system bars. */
    AndroidShell?: {
      setDark(dark: boolean): void;
      ready?(): void;
      version?(): string;
      /** Downloads, checks and installs an update; progress arrives as `ff-update` events. */
      update?(url: string, sha256: string): void;
    };
  }
}

const KEY = 'ff.theme';

/** The saved choice, otherwise the device preference. */
export function currentTheme(): Theme {
  const saved = localStorage.getItem(KEY);
  if (saved === 'light' || saved === 'dark') return saved;
  // The Android WebView reports the app theme, not the phone's, so the APK starts light.
  return !window.AndroidShell && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function paint(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#2a0d10' : '#ea3424');
  window.AndroidShell?.setDark(theme === 'dark');
}

export function applyTheme(theme: Theme) {
  localStorage.setItem(KEY, theme);
  paint(theme);
}

export function initTheme() {
  paint(currentTheme());
}
