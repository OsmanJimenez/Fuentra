import { Injectable, inject } from '@angular/core';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { buildTopicMonitorUrl, discoverFeedLinksFromHtml, resolveSmartFeedInput } from '../domain/discovery';
import { FeedFetcherService } from './fetcher';
import { safeFeedUrl } from '../domain/privacy-policy';

export type DiscoveryCategory = 'all' | 'topics' | 'podcasts' | 'github' | 'social' | 'site';

export interface LiveSearchResult {
  title: string;
  url: string;
  siteUrl: string;
  description: string;
  folder: string;
  badge: string;
  artwork?: string;
}

@Injectable({ providedIn: 'root' })
export class FeedDiscoveryService {
  private readonly fetcher = inject(FeedFetcherService);
  lastUnavailable=0;
  private async publicFetch(url:string,headers:Record<string,string>={}){
    return fetch(url,{headers,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(10000)});
  }
  private cleanResults(items:LiveSearchResult[]):LiveSearchResult[]{
    return items.flatMap(item=>{
      try{
        const source=safeFeedUrl(item.url);
        let artwork:string|undefined;
        if(item.artwork)try{const a=safeFeedUrl(item.artwork);if(a.protocol==='https:')artwork=a.href;}catch{}
        return [{...item,url:source.href,artwork}];
      }catch{return [];}
    });
  }

  /**
   * Unified LIVE search across multiple 100% free, zero-API-key public directories in parallel:
   * - Apple iTunes Podcasts API (CORS *)
   * - GitHub Public Repositories API (CORS *)
   * - Bluesky Public Actor Directory (CORS *)
   * - Mastodon Public Account Search (CORS *)
   * - Feedly Public Search API (on native Android via CapacitorHttp)
   * - Live Topic Monitors (Google News RSS + Hacker News RSS + DEV.to Tag RSS)
   * - Website HTML Auto-Discovery when query looks like a domain/URL/shorthand
   */
  async searchUniversal(
    rawQuery: string,
    category: DiscoveryCategory = 'all',
    corsRelayUrl = ''
  ): Promise<LiveSearchResult[]> {
    const q = rawQuery.trim();
    this.lastUnavailable=0;
    if (!q) return [];
    if(q.length>300)throw Error("La consulta es demasiado larga (máximo 300 caracteres).");

    // Direct URL / domain / shorthand detection
    const looksLikeSite =
      category === 'site' ||
      /^https?:\/\//i.test(q) ||
      /^r\/[a-z0-9_]+$/i.test(q) ||
      /^[a-z0-9_.-]+\/[a-z0-9_.-]+$/i.test(q) ||
      /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(q);

    if (looksLikeSite) {
      return this.cleanResults(await this.discoverFromInput(q, corsRelayUrl));
    }

    const tasks: Promise<LiveSearchResult[]>[] = [];

    if (category === 'all' || category === 'topics') {
      tasks.push(Promise.resolve(this.buildLiveTopicFeeds(q)));
      if (Capacitor.isNativePlatform()) {
        tasks.push(this.searchFeedlyNative(q));
      }
    }
    if (category === 'all' || category === 'podcasts') {
      tasks.push(this.searchPodcasts(q));
    }
    if (category === 'all' || category === 'github') {
      tasks.push(this.searchGitHubReleases(q));
    }
    if (category === 'all' || category === 'social') {
      tasks.push(this.searchBluesky(q));
      tasks.push(this.searchMastodon(q));
    }

    const settled = await Promise.allSettled(tasks);
    const merged: LiveSearchResult[] = [];
    const seen = new Set<string>();

    for (const res of settled) {
      if (res.status !== 'fulfilled') {this.lastUnavailable++;continue;}
      for (const item of res.value) {
        const key = item.url.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push(item);
      }
    }

    return this.cleanResults(merged);
  }

  private buildLiveTopicFeeds(term: string): LiveSearchResult[] {
    const clean = term.trim();
    const slug = clean
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '');
    const results: LiveSearchResult[] = [
      {
        title: `Noticias · ${clean} (Español)`,
        url: buildTopicMonitorUrl(clean, 'es-419'),
        siteUrl: 'https://news.google.com',
        description: `Monitor en vivo de Google News RSS en español para "${clean}".`,
        folder: 'Monitores',
        badge: 'Monitor Google News RSS'
      },
      {
        title: `Hacker News · ${clean}`,
        url: `https://hnrss.org/newest?q=${encodeURIComponent(clean)}`,
        siteUrl: 'https://news.ycombinator.com',
        description: `Debates y artículos recientes sobre "${clean}" en Hacker News.`,
        folder: 'Tecnología',
        badge: 'Monitor HN RSS'
      }
    ];
    if (slug.length >= 2 && slug.length <= 24) {
      results.push({
        title: `DEV.to · #${slug}`,
        url: `https://dev.to/feed/tag/${encodeURIComponent(slug)}`,
        siteUrl: `https://dev.to/t/${encodeURIComponent(slug)}`,
        description: `Artículos técnicos publicados bajo la etiqueta #${slug} en DEV Community.`,
        folder: 'Programación',
        badge: 'Monitor DEV.to RSS'
      });
    }
    return results;
  }

  private async searchFeedlyNative(term: string): Promise<LiveSearchResult[]> {
    const url = `https://cloud.feedly.com/v3/search/feeds?query=${encodeURIComponent(term)}&count=8`;
    const res = await CapacitorHttp.get({ url, connectTimeout: 8000, readTimeout: 10000,disableRedirects:true,headers:{Accept:"application/json"} });
    if (res.status < 200 || res.status >= 300) throw Error("Directorio Feedly no disponible");
    const data = (typeof res.data === 'string' ? JSON.parse(res.data) : res.data) as {
      results?: Record<string, unknown>[];
    };
    return (Array.isArray(data.results)?data.results:[])
      .filter((r) => typeof r['feedId'] === 'string' && String(r['feedId']).startsWith('feed/http'))
      .map((r) => ({
        title: String(r['title'] || 'Fuente'),
        url: String(r['feedId']).replace(/^feed\//, ''),
        siteUrl: String(r['website'] || ''),
        description: String(r['description'] || '').slice(0, 140),
        folder: 'Web',
        badge: 'Directorio RSS',
        artwork: typeof r['iconUrl'] === 'string' ? r['iconUrl'] : undefined
      }));
  }

  async searchPodcasts(term: string): Promise<LiveSearchResult[]> {
    const q = term.trim();
    if (!q) return [];
    const url = `https://itunes.apple.com/search?media=podcast&limit=8&term=${encodeURIComponent(q)}`;
    const res = await this.publicFetch(url);
    if (!res.ok) throw Error("Directorio público no disponible");
    const json = (await res.json()) as { results?: Record<string, unknown>[] };
    return (Array.isArray(json.results)?json.results:[])
      .filter((r) => typeof r['feedUrl'] === 'string' && String(r['feedUrl']).startsWith('http'))
      .map((r) => ({
        title: String(r['collectionName'] || r['trackName'] || 'Podcast'),
        url: String(r['feedUrl']),
        siteUrl: String(r['collectionViewUrl'] || ''),
        description: `${String(r['artistName'] || '')} · ${String(r['primaryGenreName'] || 'Podcast')}`.replace(/^ · /, ''),
        folder: 'Podcasts',
        badge: 'Podcast RSS',
        artwork: typeof r['artworkUrl100'] === 'string' ? r['artworkUrl100'] : undefined
      }));
  }

  async searchGitHubReleases(term: string): Promise<LiveSearchResult[]> {
    const q = term.trim();
    if (!q) return [];
    const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&per_page=6`;
    const res = await this.publicFetch(url,{Accept:'application/vnd.github+json'});
    if (!res.ok) throw Error("Directorio público no disponible");
    const json = (await res.json()) as { items?: Record<string, unknown>[] };
    return (Array.isArray(json.items)?json.items:[])
      .filter((r) => typeof r['full_name'] === 'string')
      .map((r) => {
        const fullName = String(r['full_name']);
        const stars = typeof r['stargazers_count'] === 'number' ? `★ ${r['stargazers_count'].toLocaleString('es')}` : '';
        const desc = typeof r['description'] === 'string' ? r['description'] : '';
        const owner = r['owner'] as Record<string, unknown> | undefined;
        return {
          title: `${fullName} · Releases`,
          url: `https://github.com/${fullName}/releases.atom`,
          siteUrl: `https://github.com/${fullName}`,
          description: [stars, desc].filter(Boolean).join(' · ').slice(0, 140),
          folder: 'Código',
          badge: 'GitHub Atom',
          artwork: typeof owner?.['avatar_url'] === 'string' ? owner['avatar_url'] : undefined
        };
      });
  }

  async searchBluesky(term: string): Promise<LiveSearchResult[]> {
    const q = term.trim();
    if (!q) return [];
    const url = `https://public.api.bsky.app/xrpc/app.bsky.actor.searchActors?q=${encodeURIComponent(q)}&limit=6`;
    const res = await this.publicFetch(url);
    if (!res.ok) throw Error("Directorio público no disponible");
    const json = (await res.json()) as { actors?: Record<string, unknown>[] };
    return (Array.isArray(json.actors)?json.actors:[])
      .filter((a) => typeof a['handle'] === 'string')
      .map((a) => {
        const handle = String(a['handle']);
        return {
          title: String(a['displayName'] || `@${handle}`),
          url: `https://bsky.app/profile/${handle}/rss`,
          siteUrl: `https://bsky.app/profile/${handle}`,
          description: (typeof a['description'] === 'string' && a['description'].trim() ? a['description'] : `@${handle} en Bluesky`).slice(0, 140),
          folder: 'Social',
          badge: 'Bluesky RSS',
          artwork: typeof a['avatar'] === 'string' ? a['avatar'] : undefined
        };
      });
  }

  async searchMastodon(term: string): Promise<LiveSearchResult[]> {
    const q = term.trim();
    if (!q) return [];
    const url = `https://mastodon.social/api/v2/search?q=${encodeURIComponent(q)}&type=accounts&limit=5`;
    const res = await this.publicFetch(url);
    if (!res.ok) throw Error("Directorio público no disponible");
    const json = (await res.json()) as { accounts?: Record<string, unknown>[] };
    return (Array.isArray(json.accounts)?json.accounts:[])
      .filter((a) => typeof a['url'] === 'string' && String(a['url']).startsWith('https://'))
      .map((a) => {
        const profileUrl = String(a['url']).replace(/\/$/, '');
        const acct = String(a['acct'] || '');
        const rawNote = typeof a['note'] === 'string' ? a['note'].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '';
        return {
          title: String(a['display_name'] || `@${acct}`),
          url: `${profileUrl}.rss`,
          siteUrl: profileUrl,
          description: (rawNote || `@${acct} en Mastodon`).slice(0, 140),
          folder: 'Social',
          badge: 'Mastodon RSS',
          artwork: typeof a['avatar_static'] === 'string' ? a['avatar_static'] : undefined
        };
      });
  }

  async discoverFromInput(rawInput: string, corsRelayUrl = ''): Promise<LiveSearchResult[]> {
    const resolved = resolveSmartFeedInput(rawInput);
    if (!resolved) throw new Error('Ingresa un dominio, URL, r/comunidad o usuario/repositorio.');

    if (resolved.suggestedTitle) {
      return [
        {
          title: resolved.suggestedTitle,
          url: resolved.url,
          siteUrl: resolved.url,
          description: 'Fuente detectada automáticamente por plataforma.',
          folder: resolved.folder || 'General',
          badge: 'Autodetectado'
        }
      ];
    }

    const text = await this.fetcher.fetchText(resolved.url, corsRelayUrl);
    if (/^\s*<(?:\?xml|rss|feed|rdf:RDF)/i.test(text) || /^\s*\{[\s\S]*"items"\s*:/i.test(text)) {
      return [
        {
          title: new URL(resolved.url).hostname.replace(/^www\./, ''),
          url: resolved.url,
          siteUrl: resolved.url,
          description: 'URL directa de feed válida.',
          folder: 'General',
          badge: 'Feed directo'
        }
      ];
    }

    const discovered = discoverFeedLinksFromHtml(text, resolved.url);
    if (discovered.length > 0) {
      return discovered.map((d) => ({
        title: d.title,
        url: d.url,
        siteUrl: resolved.url,
        description: `Fuente ${d.type.toUpperCase()} encontrada en el sitio.`,
        folder: 'General',
        badge: d.type.toUpperCase()
      }));
    }

    throw new Error('No se encontraron enlaces RSS/Atom en esa página. Prueba ingresando la URL directa del feed.');
  }
}
