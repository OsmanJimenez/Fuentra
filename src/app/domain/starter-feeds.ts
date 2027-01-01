import { estimateReadingMinutes } from './feed-parser.ts';
import type { Article, Feed, FeedRule, ReadingNote } from './models.ts';

export interface StarterBundle {
  feeds: Feed[];
  articles: Article[];
  rules: FeedRule[];
  notes: ReadingNote[];
}

function escapeSvg(v: string): string {
  return v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Generates a crisp, 100% offline editorial cover illustration (SVG data URI)
 * so both starter articles and image-less RSS items have magazine-grade covers.
 */
export function buildCoverDataUri(label: string, accent: string, motif: number): string {
  const safeAccent = /^#[0-9a-fA-F]{6}$/.test(accent) ? accent : '#b83a24';
  const safeLabel = escapeSvg(label.slice(0, 26).toUpperCase());
  const variant = Math.abs(motif) % 4;
  let shapes = '';
  if (variant === 0) {
    shapes = `<circle cx="520" cy="70" r="140" fill="${safeAccent}" opacity="0.28"/>
      <circle cx="490" cy="260" r="110" fill="${safeAccent}" opacity="0.18"/>
      <rect x="44" y="180" width="180" height="10" rx="5" fill="${safeAccent}" opacity="0.65"/>
      <rect x="44" y="204" width="120" height="8" rx="4" fill="#ffffff" opacity="0.35"/>`;
  } else if (variant === 1) {
    shapes = `<path d="M0 240 Q180 140 360 220 T640 160 L640 360 L0 360 Z" fill="${safeAccent}" opacity="0.26"/>
      <path d="M0 290 Q200 200 420 270 T640 230 L640 360 L0 360 Z" fill="${safeAccent}" opacity="0.42"/>
      <circle cx="520" cy="92" r="46" fill="#ffffff" opacity="0.16"/>`;
  } else if (variant === 2) {
    shapes = `<rect x="370" y="34" width="220" height="220" rx="28" fill="${safeAccent}" opacity="0.22" transform="rotate(12 480 144)"/>
      <rect x="410" y="74" width="150" height="150" rx="22" fill="${safeAccent}" opacity="0.35" transform="rotate(-8 485 149)"/>
      <circle cx="96" cy="260" r="64" fill="#ffffff" opacity="0.09"/>`;
  } else {
    shapes = `<path d="M360 320 A220 220 0 0 1 580 100" fill="none" stroke="${safeAccent}" stroke-width="26" stroke-linecap="round" opacity="0.32"/>
      <path d="M420 320 A160 160 0 0 1 580 160" fill="none" stroke="${safeAccent}" stroke-width="20" stroke-linecap="round" opacity="0.5"/>
      <circle cx="566" cy="296" r="18" fill="${safeAccent}"/>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" width="640" height="360">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#19202a"/>
        <stop offset="100%" stop-color="#28313e"/>
      </linearGradient>
    </defs>
    <rect width="640" height="360" fill="url(#bg)"/>
    ${shapes}
    <rect x="44" y="42" width="16" height="16" rx="4" fill="${safeAccent}"/>
    <text x="72" y="55" fill="#f3f4f6" font-family="system-ui,sans-serif" font-size="16" font-weight="700" letter-spacing="2">${safeLabel}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function buildStarterBundle(now = new Date()): StarterBundle {
  const iso = (hoursAgo: number) => new Date(now.getTime() - hoursAgo * 3600_000).toISOString();

  const feeds: Feed[] = [
    {
      id: 'feed-ing-web',
      url: 'https://feeds.fuentra.local/ingenieria-web.xml',
      siteUrl: 'https://fuentra.local/ingenieria-web',
      title: 'Cuaderno de Ingeniería Web',
      description: 'Arquitectura frontend, rendimiento 60fps y aplicaciones local-first sin servidores pesados.',
      folder: 'Tecnología',
      color: '#b83a24',
      format: 'local',
      autoFullText: false,
      notificationsEnabled: false,
      syncEnabled: false,
      maxItems: 150,
      lastSyncedAt: iso(1),
      lastError: null,
      createdAt: iso(72)
    },
    {
      id: 'feed-diseno',
      url: 'https://feeds.fuentra.local/diseno-editorial.xml',
      siteUrl: 'https://fuentra.local/diseno-editorial',
      title: 'Tipografía y Oficio',
      description: 'Diseño de interfaces legibles, sistemas de color y lectura pausada en pantallas móviles.',
      folder: 'Diseño',
      color: '#2d6a4f',
      format: 'local',
      autoFullText: false,
      notificationsEnabled: false,
      syncEnabled: false,
      maxItems: 150,
      lastSyncedAt: iso(2),
      lastError: null,
      createdAt: iso(72)
    },
    {
      id: 'feed-ciencia',
      url: 'https://feeds.fuentra.local/ciencia-abierta.xml',
      siteUrl: 'https://fuentra.local/ciencia-abierta',
      title: 'Observatorio Abierto',
      description: 'Divulgación de astronomía, energía limpia y métodos científicos reproducibles.',
      folder: 'Ciencia',
      color: '#1d4e89',
      format: 'local',
      autoFullText: false,
      notificationsEnabled: false,
      syncEnabled: false,
      maxItems: 150,
      lastSyncedAt: iso(3),
      lastError: null,
      createdAt: iso(72)
    },
    {
      id: 'feed-oss',
      url: 'https://feeds.fuentra.local/codigo-libre.json',
      siteUrl: 'https://fuentra.local/codigo-libre',
      title: 'Crónica Open Source',
      description: 'Protocolos abiertos, estándares web, RSS/Atom y privacidad práctica.',
      folder: 'Tecnología',
      color: '#7f4f24',
      format: 'local',
      autoFullText: false,
      notificationsEnabled: false,
      syncEnabled: false,
      maxItems: 150,
      lastSyncedAt: iso(4),
      lastError: null,
      createdAt: iso(72)
    }
  ];

  const feedColors = new Map(feeds.map((f) => [f.id, f.color]));
  const feedTitles = new Map(feeds.map((f) => [f.id, f.title]));
  let artIndex = 0;

  const makeArticle = (
    id: string,
    feedId: string,
    title: string,
    author: string,
    hoursAgo: number,
    categories: string[],
    contentHtml: string,
    extra: Partial<Article> = {}
  ): Article => {
    const pub = iso(hoursAgo);
    const motif = artIndex++;
    const cover = buildCoverDataUri(categories[0] || feedTitles.get(feedId) || 'Fuentra', feedColors.get(feedId) || '#b83a24', motif);
    return {
      id,
      feedId,
      guid: id,
      title,
      link: `https://fuentra.local/articulos/${id}`,
      author,
      summary: contentHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 210),
      contentHtml,
      imageUrl: cover,
      categories,
      publishedAt: pub,
      fetchedAt: pub,
      readingMinutes: estimateReadingMinutes(contentHtml),
      read: false,
      bookmarked: false,
      queued: false,
      priority: false,
      muted: false,
      autoTags: [],
      ...extra
    };
  };

  const articles: Article[] = [
    makeArticle(
      'art-local-first',
      'feed-ing-web',
      'Por qué las apps local-first se sienten instantáneas incluso en redes lentas',
      'Clara Mendoza',
      2,
      ['Local-First', 'IndexedDB', 'Rendimiento'],
      `<p>Cuando el estado principal vive en IndexedDB dentro del dispositivo, cada pulsación responde en milisegundos sin esperar ida y vuelta a un servidor remoto.</p>
      <h2>Menos fricción, más control</h2>
      <p>En lectores de noticias y herramientas de conocimiento personal, la latencia percibida importa más que la sincronización en tiempo real. Guardar artículos limpios en local permite leer en el metro, en un vuelo o en zonas rurales sin cortes.</p>
      <blockquote>La mejor arquitectura de red para leer con calma es aquella que no necesita red para abrir un artículo.</blockquote>
      <p>Además, los respaldos portables en OPML 2.0 y JSON garantizan que tu lista de fuentes nunca quede atrapada en un servicio cerrado.</p>`,
      { priority: true, queued: true }
    ),
    makeArticle(
      'art-rss-atom-json',
      'feed-oss',
      'Guía práctica de formatos abiertos: RSS 2.0, Atom 1.0 y JSON Feed 1.1',
      'Mateo Salcedo',
      5,
      ['RSS', 'Atom', 'Estándares'],
      `<p>Aunque muchos sitios esconden el ícono naranja clásico, miles de blogs técnicos, revistas independientes, podcasts y repositorios publican fuentes estructuradas cada día.</p>
      <h3>Diferencias clave al construir un parser resiliente</h3>
      <ul>
        <li><strong>RSS 2.0:</strong> fechas RFC-822, contenido extendido en <code>content:encoded</code> y adjuntos multimedia en <code>&lt;enclosure&gt;</code>.</li>
        <li><strong>Atom 1.0:</strong> identificadores estables, enlaces tipados por <code>rel="alternate"</code> y fechas ISO-8601.</li>
        <li><strong>JSON Feed 1.1:</strong> estructura moderna con <code>content_html</code>, autores múltiples y adjuntos declarados.</li>
      </ul>
      <p>Sanitizar el HTML antes de renderizar y eliminar píxeles de seguimiento de 1×1 protege la privacidad del lector sin perder formato editorial.</p>`,
      { bookmarked: true }
    ),
    makeArticle(
      'art-tipografia-lectura',
      'feed-diseno',
      'Ritmo tipográfico: interlineado, ancho de medida y papel sepia en móvil',
      'Sofía Roldán',
      8,
      ['Tipografía', 'UX', 'Accesibilidad'],
      `<p>Leer un ensayo largo en pantalla no tiene por qué fatigar la vista. Tres variables explican casi toda la comodidad lectora: longitud de línea entre 55 y 72 caracteres, interlineado cercano a 1.7 y contraste suave sin blanco deslumbrante.</p>
      <h2>Cuatro superficies para cuatro momentos del día</h2>
      <p>El modo claro de papel crema funciona bien con luz natural; el tema sepia reduce el brillo azul por la tarde; el modo oscuro pizarra cuida la jerarquía en interiores; y el negro OLED apaga píxeles por completo en lectura nocturna.</p>
      <blockquote>El buen diseño editorial desaparece cuando el lector entra en el tercer párrafo.</blockquote>`,
      { queued: true }
    ),
    makeArticle(
      'art-observatorio-solar',
      'feed-ciencia',
      'Cómo los mapas de irradiancia abierta aceleran microrredes comunitarias',
      'Dr. Andrés Cárdenas',
      14,
      ['Energía', 'Datos abiertos'],
      `<p>Equipos universitarios y municipios pequeños están combinando series históricas abiertas de nubosidad con modelos locales para dimensionar paneles y baterías sin software propietario costoso.</p>
      <p>Publicar los conjuntos de datos y bitácoras mediante fuentes abiertas permite que ingenieros en otras latitudes auditen supuestos, repliquen cálculos y mejoren la precisión en zonas de montaña.</p>`
    ),
    makeArticle(
      'art-reglas-ruido',
      'feed-ing-web',
      'Higiene informativa: reglas locales para silenciar ruido y priorizar ensayos',
      'Clara Mendoza',
      20,
      ['Productividad', 'Filtros'],
      `<p>Suscribirse a treinta fuentes es fácil; mantener una bandeja legible durante meses exige herramientas de filtrado del lado del lector.</p>
      <p>Con reglas locales puedes silenciar palabras repetitivas, destacar automáticamente temas críticos de tu trabajo y enviar artículos largos directamente a tu cola de lectura del fin de semana.</p>`
    ),
    makeArticle(
      'art-opml-portabilidad',
      'feed-oss',
      'OPML 2.0: el pequeño archivo XML que mantiene libre tu dieta informativa',
      'Mateo Salcedo',
      29,
      ['OPML', 'Privacidad'],
      `<p>Si alguna vez cambiaste de lector RSS, sabes el valor de exportar un archivo OPML con todas tus carpetas intactas. En menos de 10 kilobytes viajan años de curaduría personal.</p>
      <p>En Fuentra puedes importar cualquier archivo OPML desde Feeder, NetNewsWire, Feedly o Inoreader y volver a exportarlo en cualquier momento.</p>`,
      { read: true, readAt: iso(6) }
    ),
    makeArticle(
      'art-marginalia-notas',
      'feed-diseno',
      'El regreso de la marginalia: guardar citas mientras lees sin romper el hilo',
      'Sofía Roldán',
      38,
      ['Lectura', 'Notas'],
      `<p>Subrayar una frase y anotar por qué te resonó transforma el consumo pasivo de noticias en aprendizaje duradero. Exportar esas notas a Markdown limpio permite llevarlas a tu libreta personal cuando quieras.</p>`
    ),
    makeArticle(
      'art-astronomia-aficionada',
      'feed-ciencia',
      'Fotometría de cielo oscuro desde terrazas urbanas con sensores accesibles',
      'Dr. Andrés Cárdenas',
      46,
      ['Astronomía', 'Instrumentación'],
      `<p>Incluso bajo cielos con contaminación lumínica moderada, filtros de banda estrecha y apilado reproducible permiten medir curvas de brillo de estrellas variables con precisión notable.</p>`
    )
  ];

  const rules: FeedRule[] = [
    {
      id: 'rule-priority-local',
      name: 'Destacar Local-First y RSS',
      pattern: 'local-first, rss, opml',
      field: 'title',
      action: 'priority',
      enabled: true,
      createdAt: iso(48)
    },
    {
      id: 'rule-mute-promo',
      name: 'Silenciar anuncios patrocinados',
      pattern: 'patrocinado, sponsored, sorteo',
      field: 'title',
      action: 'mute',
      enabled: true,
      createdAt: iso(48)
    }
  ];

  const notes: ReadingNote[] = [
    {
      id: 'note-starter-1',
      articleId: 'art-local-first',
      articleTitle: 'Por qué las apps local-first se sienten instantáneas incluso en redes lentas',
      feedTitle: 'Cuaderno de Ingeniería Web',
      quote: 'La mejor arquitectura de red para leer con calma es aquella que no necesita red para abrir un artículo.',
      comment: 'Buena síntesis para recordar por qué guardar el texto completo en IndexedDB marca la diferencia.',
      createdAt: iso(1),
      updatedAt: iso(1)
    }
  ];

  return { feeds, articles, rules, notes };
}
