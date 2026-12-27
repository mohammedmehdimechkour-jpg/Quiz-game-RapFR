import { ArtistCatalogEntry, ArtistFilterMode, QuizPartConfig } from './types';

export const HERO_RAP_FR_IMAGE =
  '/src/assets/images/rap_fr_studio_hero_1798327203891.jpg';
export const FALLBACK_VINYL_IMAGE =
  '/src/assets/images/vinyl_sleeve_fallback_1798327203727.jpg';

export const QUIZ_PARTS: QuizPartConfig[] = [
  {
    id: 'partie-1-rap-fr',
    numberLabel: 'Partie 1',
    title: 'Blind Test : Rap FR',
    subtitle: 'Musique · 34 artistes · Extraits audio 30s',
    description:
      'Écoute un extrait de 30 secondes, repère les feats cachés et devine l’artiste ainsi que le titre exact avant la fin du chrono.',
    locked: false,
    heroImage: HERO_RAP_FR_IMAGE,
    catalogCountLabel: '34 artistes',
  },
  {
    id: 'partie-2-coming-soon',
    numberLabel: 'Partie 2',
    title: 'Bientôt disponible',
    subtitle: 'Nouvelle thématique en préparation',
    description:
      'Une prochaine partie musicale sera débloquée prochainement avec de nouveaux défis et classements.',
    locked: true,
  },
];

export const NEW_WAVE_ARTIST_NAMES: readonly string[] = [
  'La Mano 1.9',
  'Bouss',
  'L2B',
  'Ven1',
  'Lagui',
  'Mous-K',
  'Saïf',
  'Le Crime',
  'Bello & Dallas',
  'Triangle des Bermudes',
  'Favé',
  'Kerchak',
  'Himra',
  'Timal',
];

export const CLASSICS_ARTIST_NAMES: readonly string[] = [
  'Ninho',
  'Jul',
  'Werenoi',
  'Gazo',
  'Tiakola',
  'Maes',
  'Niska',
  'Gims',
  'Booba',
  'PNL',
  'Damso',
  'MHD',
  'SDM',
  'PLK',
  'SCH',
  'Hamza',
  'Guy2Bezbar',
  'Leto',
  'Zola',
  'Koba LaD',
];

const newWaveSet = new Set(NEW_WAVE_ARTIST_NAMES);

function categoryFor(name: string): 'new_wave' | 'classics' {
  return newWaveSet.has(name) ? 'new_wave' : 'classics';
}

export const ARTISTS_CATALOG: ArtistCatalogEntry[] = [
  // Groupe A — Lookup par ID iTunes exact (12 artistes)
  { id: 'ninho', name: 'Ninho', group: 'A', itunesId: 320366644, category: categoryFor('Ninho') },
  { id: 'werenoi', name: 'Werenoi', group: 'A', itunesId: 1551258720, category: categoryFor('Werenoi') },
  { id: 'lagui', name: 'Lagui', group: 'A', itunesId: 1850450570, category: categoryFor('Lagui') },
  { id: 'maes', name: 'Maes', group: 'A', itunesId: 1363899746, category: categoryFor('Maes') },
  { id: 'mous-k', name: 'Mous-K', group: 'A', itunesId: 1367223441, category: categoryFor('Mous-K') },
  { id: 'tiakola', name: 'Tiakola', group: 'A', itunesId: 1334731593, category: categoryFor('Tiakola') },
  { id: 'jul', name: 'Jul', group: 'A', itunesId: 250647018, category: categoryFor('Jul') },
  { id: 'timal', name: 'Timal', group: 'A', itunesId: 263153342, category: categoryFor('Timal') },
  { id: 'bouss', name: 'Bouss', group: 'A', itunesId: 347191506, category: categoryFor('Bouss') },
  { id: 'saif', name: 'Saïf', group: 'A', itunesId: 1714465351, category: categoryFor('Saïf') },
  { id: 'l2b', name: 'L2B', group: 'A', itunesId: 1326906077, category: categoryFor('L2B') },
  {
    id: 'triangle-des-bermudes',
    name: 'Triangle des Bermudes',
    group: 'A',
    itunesId: 1699016233,
    category: categoryFor('Triangle des Bermudes'),
  },

  // Groupe B — Recherche dynamique (22 artistes)
  { id: 'gazo', name: 'Gazo', group: 'B', category: categoryFor('Gazo') },
  { id: 'la-mano-1-9', name: 'La Mano 1.9', group: 'B', category: categoryFor('La Mano 1.9') },
  { id: 'le-crime', name: 'Le Crime', group: 'B', category: categoryFor('Le Crime') },
  { id: 'bello-et-dallas', name: 'Bello & Dallas', group: 'B', category: categoryFor('Bello & Dallas') },
  { id: 'niska', name: 'Niska', group: 'B', category: categoryFor('Niska') },
  { id: 'gims', name: 'Gims', group: 'B', category: categoryFor('Gims') },
  { id: 'ven1', name: 'Ven1', group: 'B', category: categoryFor('Ven1') },
  { id: 'booba', name: 'Booba', group: 'B', category: categoryFor('Booba') },
  { id: 'pnl', name: 'PNL', group: 'B', category: categoryFor('PNL') },
  { id: 'damso', name: 'Damso', group: 'B', category: categoryFor('Damso') },
  { id: 'mhd', name: 'MHD', group: 'B', category: categoryFor('MHD') },
  { id: 'sdm', name: 'SDM', group: 'B', category: categoryFor('SDM') },
  { id: 'plk', name: 'PLK', group: 'B', category: categoryFor('PLK') },
  { id: 'sch', name: 'SCH', group: 'B', category: categoryFor('SCH') },
  { id: 'hamza', name: 'Hamza', group: 'B', category: categoryFor('Hamza') },
  { id: 'fave', name: 'Favé', group: 'B', category: categoryFor('Favé') },
  { id: 'guy2bezbar', name: 'Guy2Bezbar', group: 'B', category: categoryFor('Guy2Bezbar') },
  { id: 'leto', name: 'Leto', group: 'B', category: categoryFor('Leto') },
  { id: 'kerchak', name: 'Kerchak', group: 'B', category: categoryFor('Kerchak') },
  { id: 'zola', name: 'Zola', group: 'B', category: categoryFor('Zola') },
  { id: 'koba-lad', name: 'Koba LaD', group: 'B', category: categoryFor('Koba LaD') },
  { id: 'himra', name: 'Himra', group: 'B', category: categoryFor('Himra') },
];

export const TRENDING_TIKTOK_FR_ARTIST_NAMES: readonly string[] = [
  'La Mano 1.9',
  'Bouss',
  'L2B',
  'Nono La Grinta',
  'Himra',
  'Ven1',
  'Saïf',
  'Lagui',
  'Mous-K',
  'Le Crime',
  'Bello & Dallas',
  'Triangle des Bermudes',
  'Genezio',
  'Favé',
  'Kerchak',
  'Timar',
  'Jolagreen23',
  'Tiakola',
  'Werenoi',
  'Gazo',
  'SDM',
  'Ninho',
  'Jul',
  'PLK',
  'Guy2Bezbar',
  'Hamza',
  'SCH',
  'Zola',
  'Leto',
  'Koba LaD',
];

function slugifyArtistId(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const TRENDING_TIKTOK_FR_CATALOG: ArtistCatalogEntry[] =
  TRENDING_TIKTOK_FR_ARTIST_NAMES.map((name) => {
    const existing = ARTISTS_CATALOG.find((a) => a.name === name);
    if (existing) {
      // Reuse exact Group A iTunes ID lookup (or Group B entry) from main catalog
      return { ...existing };
    }
    return {
      id: `trending-${slugifyArtistId(name)}`,
      name,
      group: 'B',
      category: 'new_wave',
    };
  });

export function getEligibleArtists(
  filterMode: ArtistFilterMode,
  selectedArtists: string[]
): ArtistCatalogEntry[] {
  switch (filterMode) {
    case 'trending':
      return [...TRENDING_TIKTOK_FR_CATALOG];
    case 'new_wave':
      return ARTISTS_CATALOG.filter((a) => a.category === 'new_wave');
    case 'classics':
      return ARTISTS_CATALOG.filter((a) => a.category === 'classics');
    case 'manual': {
      const selected = new Set(selectedArtists);
      return ARTISTS_CATALOG.filter((a) => selected.has(a.name));
    }
    case 'feats':
    case 'all':
    default:
      return [...ARTISTS_CATALOG];
  }
}
