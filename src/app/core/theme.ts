import { Injectable } from '@angular/core';
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { safeCustomCss } from '../domain/privacy-policy';
import type { AccentPalette, ThemeMode } from '../domain/models';

const META_COLORS: Record<'light' | 'sepia' | 'dark' | 'oled', string> = {
  light: '#faf8f4',
  sepia: '#f4ecd8',
  dark: '#12151a',
  oled: '#000000'
};

const ACCENTS: Record<AccentPalette, { light: string; dark: string }> = {
  vermilion: { light: '#b83a24', dark: '#f07152' },
  cobalt: { light: '#1d4ed8', dark: '#60a5fa' },
  emerald: { light: '#047857', dark: '#34d399' },
  amber: { light: '#b45309', dark: '#fbbf24' },
  plum: { light: '#7e22ce', dark: '#c084fc' },
  slate: { light: '#334155', dark: '#94a3b8' }
};

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private media = typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null;
  private current: ThemeMode = 'system';
  private currentAccent: AccentPalette = 'vermilion';

  constructor() {
    this.media?.addEventListener?.('change', () => {
      if (this.current === 'system') this.apply(this.current, this.currentAccent);
    });
  }

  apply(mode: ThemeMode, accent: AccentPalette = this.currentAccent): void {
    this.current = mode;
    this.currentAccent = accent;
    if (typeof document === 'undefined') return;
    const resolved: 'light' | 'sepia' | 'dark' | 'oled' =
      mode === 'system' ? (this.media?.matches ? 'dark' : 'light') : mode;
    const isDark = resolved === 'dark' || resolved === 'oled';
    const root = document.documentElement;
    root.setAttribute('data-theme', resolved);
    root.setAttribute('data-accent', accent);
    root.setAttribute('data-atr-theme', isDark ? 'dark' : 'light');
    root.setAttribute('tuiTheme', isDark ? 'dark' : 'light');
    root.style.colorScheme = isDark ? 'dark' : 'light';

    const pal = ACCENTS[accent] ?? ACCENTS.vermilion;
    const primary = isDark ? pal.dark : pal.light;
    root.style.setProperty('--fn-primary', primary);
    root.style.setProperty('--fn-primary-soft', `color-mix(in srgb, ${primary} 15%, transparent)`);
    root.style.setProperty('--atr-sys-color-primary', primary);

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', META_COLORS[resolved]);

    if (Capacitor.isNativePlatform()) {
      void SystemBars.setStyle({
        style: isDark ? SystemBarsStyle.Dark : SystemBarsStyle.Light
      }).catch(() => {});
    }
  }

  applyCustomCss(rawCss: string): void {
    if (typeof document === 'undefined') return;
    const id = 'fuentra-user-custom-css';
    let styleEl = document.getElementById(id) as HTMLStyleElement | null;
    const safe = safeCustomCss(rawCss);
    if (!safe) {
      styleEl?.remove();
      return;
    }
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = id;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = safe;
  }
}
