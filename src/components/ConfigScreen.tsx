import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Clock,
  Flame,
  Gauge,
  Keyboard,
  ListChecks,
  Music2,
  Play,
  Search,
  Shield,
  Sparkles,
  Swords,
  Tv,
  User,
  Users,
  Zap,
} from 'lucide-react';
import {
  ARTISTS_CATALOG,
  CLASSICS_ARTIST_NAMES,
  NEW_WAVE_ARTIST_NAMES,
} from '../game/artists';
import { DIFFICULTY_OPTIONS, getDifficultyMeta } from '../game/difficulty';
import { normalizeText } from '../game/itunesParser';
import {
  AnswerMode,
  ArtistFilterMode,
  GameConfig,
  PlayMode,
  TimerOption,
  TrackCountOption,
} from '../game/types';

interface ConfigScreenProps {
  config: GameConfig;
  errorMessage: string | null;
  onChangeConfig: (next: GameConfig) => void;
  onBack: () => void;
  onStart: () => void;
}

const FILTER_OPTIONS: Array<{
  id: ArtistFilterMode;
  title: string;
  detail: string;
}> = [
  {
    id: 'all',
    title: 'Tous les 34 artistes',
    detail: 'Catalogue complet Rap FR (Groupes A & B)',
  },
  {
    id: 'trending',
    title: 'Tendances & TikTok FR',
    detail: 'Sons Rap FR viraux sur TikTok et sorties récentes (100 % Rap FR)',
  },
  {
    id: 'feats',
    title: 'Mode Feats uniquement',
    detail: 'Uniquement les sons avec au moins 1 featuring détecté',
  },
  {
    id: 'new_wave',
    title: 'Nouvelle Vague & Rue',
    detail: `${NEW_WAVE_ARTIST_NAMES.length} artistes · La Mano 1.9, Bouss, L2B, Ven1, Favé, Kerchak, Himra...`,
  },
  {
    id: 'classics',
    title: "Classiques & Têtes d'affiche",
    detail: `${CLASSICS_ARTIST_NAMES.length} artistes · Ninho, Jul, Werenoi, Gazo, Tiakola, Booba, PNL, Damso...`,
  },
  {
    id: 'manual',
    title: 'Sélection manuelle',
    detail: 'Choisis librement tes artistes dans la liste',
  },
];

const TRACK_COUNTS: TrackCountOption[] = [5, 10, 15];
const TIMER_OPTIONS: TimerOption[] = [15, 20, 30, 40];

export function ConfigScreen({
  config,
  errorMessage,
  onChangeConfig,
  onBack,
  onStart,
}: ConfigScreenProps) {
  const [searchQuery, setSearchQuery] = useState('');

  const filteredManualArtists = useMemo(() => {
    const sorted = [...ARTISTS_CATALOG].sort((a, b) =>
      a.name.localeCompare(b.name, 'fr')
    );
    const q = normalizeText(searchQuery);
    if (!q) return sorted;
    return sorted.filter((artist) => normalizeText(artist.name).includes(q));
  }, [searchQuery]);

  const toggleManualArtist = (artistName: string) => {
    const exists = config.selectedArtists.includes(artistName);
    const nextSelected = exists
      ? config.selectedArtists.filter((name) => name !== artistName)
      : [...config.selectedArtists, artistName];
    onChangeConfig({ ...config, selectedArtists: nextSelected });
  };

  const selectAllManual = () => {
    onChangeConfig({
      ...config,
      selectedArtists: ARTISTS_CATALOG.map((a) => a.name),
    });
  };

  const clearAllManual = () => {
    onChangeConfig({
      ...config,
      selectedArtists: [],
    });
  };

  const isManualInvalid =
    config.filterMode === 'manual' && config.selectedArtists.length === 0;

  return (
    <main className="min-h-screen w-full bg-[#090A0D] text-[#F4F5F7]">
      <div className="mx-auto flex w-full max-w-5xl flex-col px-5 py-7 sm:px-8 sm:py-10">
        {/* Top Bar */}
        <div className="mb-8 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 text-sm font-medium text-zinc-400 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Retour aux parties</span>
          </button>

          <span className="text-xs font-medium text-zinc-500">
            Partie 1 · Rap FR
          </span>
        </div>

        {/* Heading */}
        <header className="mb-8 space-y-2">
          <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Configurer la Partie 1 — Rap FR
          </h1>
          <p className="text-sm text-zinc-400">
            Choisis ton pool d’artistes, ton mode de réponse et la cadence de la
            session.
          </p>
        </header>

        {/* Error Alert if previous iTunes load failed */}
        {errorMessage && (
          <div
            role="alert"
            className="mb-6 flex items-start gap-3 rounded-xl border border-rose-500/30 bg-rose-950/30 px-4 py-3.5 text-sm text-rose-200"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-rose-400"
              aria-hidden="true"
            />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Two-column configuration layout */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Left Column: Artist Filters (7 cols) */}
          <section
            aria-labelledby="filter-heading"
            className="flex flex-col gap-4 lg:col-span-7"
          >
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              <h2
                id="filter-heading"
                className="text-base font-semibold text-white"
              >
                Filtre d’artistes
              </h2>
            </div>

            <div className="flex flex-col gap-2.5" role="radiogroup" aria-label="Filtre d'artistes">
              {FILTER_OPTIONS.map((option) => {
                const active = config.filterMode === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    data-testid={`filter-${option.id}`}
                    onClick={() =>
                      onChangeConfig({ ...config, filterMode: option.id })
                    }
                    className={`flex min-h-[60px] w-full cursor-pointer items-center justify-between gap-4 rounded-xl border px-4 py-3.5 text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 ${
                      active
                        ? 'border-emerald-500/70 bg-emerald-500/[0.09] text-white'
                        : 'border-white/[0.08] bg-[#14161B] text-zinc-200 hover:border-white/20 hover:bg-[#191C22]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                        {option.id === 'trending' && (
                          <Flame
                            className="h-4 w-4 shrink-0 text-amber-400"
                            aria-hidden="true"
                          />
                        )}
                        <span>{option.title}</span>
                        {option.id === 'trending' && (
                          <span className="inline-flex items-center rounded border border-amber-400/35 bg-amber-400/12 px-1.5 py-0.5 text-[11px] font-semibold leading-none text-amber-300">
                            Viral / Du moment
                          </span>
                        )}
                        {option.id === 'feats' && (
                          <Users
                            className="h-3.5 w-3.5 text-amber-400"
                            aria-hidden="true"
                          />
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-zinc-400">
                        {option.detail}
                      </p>
                    </div>

                    <div
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                        active
                          ? 'border-emerald-400 bg-emerald-500 text-zinc-950'
                          : 'border-zinc-600 bg-transparent'
                      }`}
                    >
                      {active && <Check className="h-3.5 w-3.5 stroke-[2.5]" />}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Manual Selection Panel */}
            {config.filterMode === 'manual' && (
              <div className="mt-2 rounded-xl border border-white/10 bg-[#14161B] p-4 sm:p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-zinc-300 tabular-nums">
                    {config.selectedArtists.length} / {ARTISTS_CATALOG.length}{' '}
                    artiste{config.selectedArtists.length > 1 ? 's' : ''}{' '}
                    sélectionné{config.selectedArtists.length > 1 ? 's' : ''}
                  </span>
                  <div className="flex items-center gap-3 text-xs">
                    <button
                      type="button"
                      onClick={selectAllManual}
                      className="cursor-pointer font-medium text-emerald-400 hover:text-emerald-300"
                    >
                      Tout cocher
                    </button>
                    <span className="text-zinc-700" aria-hidden="true">
                      ·
                    </span>
                    <button
                      type="button"
                      onClick={clearAllManual}
                      className="cursor-pointer font-medium text-zinc-400 hover:text-zinc-200"
                    >
                      Tout effacer
                    </button>
                  </div>
                </div>

                {/* Search Input */}
                <div className="relative mb-3.5">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-500"
                    aria-hidden="true"
                  />
                  <label htmlFor="artist-search-input" className="sr-only">
                    Rechercher un artiste
                  </label>
                  <input
                    id="artist-search-input"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Rechercher un artiste (ex: Ninho, La Mano, SCH...)"
                    className="min-h-[44px] w-full rounded-lg border border-white/10 bg-[#0D0F13] py-2 pr-3.5 pl-10 text-sm text-white placeholder:text-zinc-500 focus:border-emerald-500/60 focus:outline-none"
                  />
                </div>

                {/* Checkboxes Grid */}
                <div className="grid max-h-64 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
                  {filteredManualArtists.map((artist) => {
                    const checked = config.selectedArtists.includes(artist.name);
                    return (
                      <label
                        key={artist.id}
                        className={`flex min-h-[42px] cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                          checked
                            ? 'border-emerald-500/50 bg-emerald-500/12 text-white'
                            : 'border-white/[0.06] bg-[#0D0F13] text-zinc-400 hover:border-white/15 hover:text-zinc-200'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleManualArtist(artist.name)}
                          className="h-4 w-4 shrink-0 accent-emerald-500"
                        />
                        <span className="truncate">{artist.name}</span>
                      </label>
                    );
                  })}
                  {filteredManualArtists.length === 0 && (
                    <p className="col-span-full py-4 text-center text-xs text-zinc-500">
                      Aucun artiste ne correspond à « {searchQuery} ».
                    </p>
                  )}
                </div>

                {isManualInvalid && (
                  <p
                    role="alert"
                    className="mt-3 text-xs font-medium text-amber-400"
                  >
                    Sélectionne au moins 1 artiste pour pouvoir lancer la partie.
                  </p>
                )}
              </div>
            )}
          </section>

          {/* Right Column: Format, Mode, Track Count, Timer & Launch (5 cols) */}
          <section
            aria-label="Paramètres de jeu"
            className="flex flex-col gap-6 lg:col-span-5"
          >
            {/* Solo vs Duel Split-Screen Selector */}
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Swords
                  className="h-4 w-4 text-amber-400"
                  aria-hidden="true"
                />
                <h2 className="text-base font-semibold text-white">
                  Format de partie
                </h2>
              </div>

              <div
                className="grid grid-cols-3 gap-1.5 rounded-xl border border-white/[0.08] bg-[#14161B] p-1.5"
                role="radiogroup"
                aria-label="Format de partie"
              >
                {(
                  [
                    { id: 'solo' as PlayMode, label: 'Solo', icon: User },
                    {
                      id: 'duel' as PlayMode,
                      label: 'Duel 2J',
                      icon: Swords,
                    },
                    {
                      id: 'salon' as PlayMode,
                      label: 'Mode Salon',
                      icon: Tv,
                    },
                  ] as const
                ).map((item) => {
                  const active = config.playMode === item.id;
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      data-testid={`format-${item.id}`}
                      onClick={() =>
                        onChangeConfig({ ...config, playMode: item.id })
                      }
                      className={`flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-emerald-400 sm:text-sm whitespace-nowrap ${
                        active
                          ? item.id === 'duel'
                            ? 'bg-amber-400 text-zinc-950'
                            : item.id === 'salon'
                              ? 'bg-sky-400 text-zinc-950'
                              : 'bg-emerald-500 text-zinc-950'
                          : 'text-zinc-300 hover:bg-white/[0.06] hover:text-white'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              {config.playMode === 'salon' && (
                <div className="rounded-xl border border-sky-400/30 bg-sky-500/[0.07] p-3.5 text-xs leading-relaxed text-zinc-200">
                  <div className="mb-1 flex items-center gap-2 font-semibold text-sky-300">
                    <Tv className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Écran Principal (PC / TV) + Téléphones (2 à 6 joueurs)</span>
                  </div>
                  <p className="text-zinc-300">
                    Cet appareil diffuse les extraits audio de 30s et affiche un QR
                    code. Tes amis rejoignent depuis leur téléphone sans son et
                    répondent en temps réel.
                  </p>
                </div>
              )}

              {config.playMode === 'duel' && (
                <div className="grid grid-cols-1 gap-3 rounded-xl border border-amber-400/25 bg-[#14161B] p-3.5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="player1-name-input"
                      className="mb-1 block text-xs font-medium text-emerald-400"
                    >
                      Joueur 1 (Vert)
                    </label>
                    <input
                      id="player1-name-input"
                      type="text"
                      maxLength={18}
                      value={config.player1Name}
                      onChange={(e) =>
                        onChangeConfig({
                          ...config,
                          player1Name: e.target.value,
                        })
                      }
                      placeholder="Joueur 1"
                      className="min-h-[40px] w-full rounded-lg border border-emerald-500/30 bg-[#090A0D] px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-emerald-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="player2-name-input"
                      className="mb-1 block text-xs font-medium text-amber-300"
                    >
                      Joueur 2 (Or)
                    </label>
                    <input
                      id="player2-name-input"
                      type="text"
                      maxLength={18}
                      value={config.player2Name}
                      onChange={(e) =>
                        onChangeConfig({
                          ...config,
                          player2Name: e.target.value,
                        })
                      }
                      placeholder="Joueur 2"
                      className="min-h-[40px] w-full rounded-lg border border-amber-400/30 bg-[#090A0D] px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                  <p className="text-[11px] leading-relaxed text-zinc-400 sm:col-span-2">
                    {config.answerMode === 'free'
                      ? 'Écran partagé Buzzer : touches A (J1) et L (J2) ou boutons tactiles pour prendre la main et voler les points.'
                      : 'Écran partagé simultané : touches 1–4 (J1) et 7–0 (J2) ou clic/tactile en parallèle sur le même extrait.'}
                  </p>
                </div>
              )}
            </div>

            {/* Answer Mode */}
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Keyboard
                  className="h-4 w-4 text-emerald-400"
                  aria-hidden="true"
                />
                <h2 className="text-base font-semibold text-white">
                  Mode de réponse
                </h2>
              </div>

              <div className="grid grid-cols-1 gap-2.5" role="radiogroup" aria-label="Mode de réponse">
                {(
                  [
                    {
                      id: 'free' as AnswerMode,
                      title:
                        config.playMode === 'duel'
                          ? 'Saisie libre (Duel Buzzer)'
                          : config.playMode === 'salon'
                            ? 'Saisie libre (en parallèle sur téléphone)'
                            : 'Saisie libre (Vrai Blind Test)',
                      desc:
                        config.playMode === 'duel'
                          ? 'Buzze le plus vite (A / L) pour taper l’artiste, le feat ou le titre avant ton adversaire.'
                          : config.playMode === 'salon'
                            ? 'Chaque joueur tape librement sur son téléphone pendant l’extrait ; ses badges passent au vert en direct.'
                            : 'Tape l’artiste, le feat éventuel et le titre dans n’importe quel ordre.',
                      icon: Keyboard,
                    },
                    {
                      id: 'qcm' as AnswerMode,
                      title:
                        config.playMode === 'duel'
                          ? 'QCM (Écran partagé simultané)'
                          : config.playMode === 'salon'
                            ? 'QCM (4 gros boutons façon Kahoot)'
                            : 'QCM (4 choix progressifs)',
                      desc:
                        config.playMode === 'duel'
                          ? 'Les 2 joueurs choisissent en même temps : 1. Artiste → 2. Feat → 3. Titre.'
                          : config.playMode === 'salon'
                            ? 'Dès le début du son, chaque téléphone affiche 4 gros choix (Artiste → Feat → Titre) avec bonus de rapidité.'
                            : '1. L’artiste → 2. Le feat si présent → 3. Le titre parmi 4 vrais sons.',
                      icon: ListChecks,
                    },
                  ] as const
                ).map((mode) => {
                  const active = config.answerMode === mode.id;
                  const Icon = mode.icon;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() =>
                        onChangeConfig({ ...config, answerMode: mode.id })
                      }
                      className={`flex min-h-[68px] w-full cursor-pointer items-start gap-3.5 rounded-xl border p-4 text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 ${
                        active
                          ? 'border-emerald-500/70 bg-emerald-500/[0.09] text-white'
                          : 'border-white/[0.08] bg-[#14161B] text-zinc-300 hover:border-white/20'
                      }`}
                    >
                      <Icon
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          active ? 'text-emerald-400' : 'text-zinc-500'
                        }`}
                        aria-hidden="true"
                      />
                      <div>
                        <div className="text-sm font-semibold">{mode.title}</div>
                        <p className="mt-0.5 text-xs leading-relaxed text-zinc-400">
                          {mode.desc}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 4-Level Difficulty Selector */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Gauge
                    className="h-4 w-4 text-amber-400"
                    aria-hidden="true"
                  />
                  <h2 className="text-base font-semibold text-white">
                    Difficulté
                  </h2>
                </div>
                {getDifficultyMeta(config.difficulty).multiplier > 1 && (
                  <span className="font-mono text-xs font-semibold text-amber-300">
                    Points {getDifficultyMeta(config.difficulty).multiplierLabel}
                  </span>
                )}
              </div>

              <div
                className="grid grid-cols-1 gap-2"
                role="radiogroup"
                aria-label="Difficulté"
              >
                {DIFFICULTY_OPTIONS.map((opt) => {
                  const active = config.difficulty === opt.id;
                  const activeCardStyle =
                    opt.id === 'easy'
                      ? 'border-emerald-500/70 bg-emerald-500/[0.10] text-white'
                      : opt.id === 'normal'
                        ? 'border-emerald-500/60 bg-white/[0.06] text-white'
                        : opt.id === 'hard'
                          ? 'border-orange-500/75 bg-orange-500/[0.11] text-white'
                          : 'border-amber-400/80 bg-gradient-to-r from-amber-500/[0.15] via-orange-500/[0.12] to-rose-500/[0.14] text-white shadow-[0_0_20px_rgba(245,158,11,0.12)]';

                  const badgeStyle =
                    opt.id === 'easy'
                      ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                      : opt.id === 'normal'
                        ? 'border-white/15 bg-white/[0.06] text-zinc-200'
                        : opt.id === 'hard'
                          ? 'border-orange-500/50 bg-orange-500/15 text-orange-300'
                          : 'border-amber-400/55 bg-gradient-to-r from-amber-500/25 to-rose-500/25 text-amber-200';

                  const dotActiveStyle =
                    opt.id === 'hard'
                      ? 'border-orange-400 bg-orange-500 text-zinc-950'
                      : opt.id === 'legend'
                        ? 'border-amber-300 bg-amber-400 text-zinc-950'
                        : 'border-emerald-400 bg-emerald-500 text-zinc-950';

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      data-testid={`difficulty-${opt.id}`}
                      onClick={() =>
                        onChangeConfig({ ...config, difficulty: opt.id })
                      }
                      className={`flex min-h-[58px] w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 ${
                        active
                          ? activeCardStyle
                          : 'border-white/[0.08] bg-[#14161B] text-zinc-300 hover:border-white/20 hover:bg-[#191C22]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                          <span
                            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-bold leading-none ${badgeStyle}`}
                          >
                            {opt.id === 'easy' && (
                              <Sparkles className="h-3 w-3" aria-hidden="true" />
                            )}
                            {opt.id === 'normal' && (
                              <Shield className="h-3 w-3" aria-hidden="true" />
                            )}
                            {opt.id === 'hard' && (
                              <Zap className="h-3 w-3" aria-hidden="true" />
                            )}
                            {opt.id === 'legend' && (
                              <Flame className="h-3 w-3" aria-hidden="true" />
                            )}
                            <span>{opt.label}</span>
                          </span>
                          {opt.multiplier > 1 && (
                            <span className="font-mono text-[11px] font-bold text-amber-300">
                              {opt.multiplierLabel}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs leading-snug text-zinc-400">
                          {opt.subtitle}
                        </p>
                      </div>

                      <div
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                          active
                            ? dotActiveStyle
                            : 'border-zinc-600 bg-transparent'
                        }`}
                      >
                        {active && (
                          <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Track Count */}
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Music2
                  className="h-4 w-4 text-emerald-400"
                  aria-hidden="true"
                />
                <h2 className="text-base font-semibold text-white">
                  Nombre de pistes
                </h2>
              </div>
              <div
                className="grid grid-cols-3 gap-2 rounded-xl border border-white/[0.08] bg-[#14161B] p-1.5"
                role="radiogroup"
                aria-label="Nombre de pistes"
              >
                {TRACK_COUNTS.map((count) => {
                  const active = config.trackCount === count;
                  return (
                    <button
                      key={count}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() =>
                        onChangeConfig({ ...config, trackCount: count })
                      }
                      className={`min-h-[44px] cursor-pointer rounded-lg font-mono text-sm font-semibold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-emerald-400 whitespace-nowrap ${
                        active
                          ? 'bg-emerald-500 text-zinc-950'
                          : 'text-zinc-300 hover:bg-white/[0.06] hover:text-white'
                      }`}
                    >
                      {count} pistes
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Timer per Track */}
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Clock
                  className="h-4 w-4 text-amber-400"
                  aria-hidden="true"
                />
                <h2 className="text-base font-semibold text-white">
                  Chrono par piste
                </h2>
              </div>
              <div
                className="grid grid-cols-4 gap-2 rounded-xl border border-white/[0.08] bg-[#14161B] p-1.5"
                role="radiogroup"
                aria-label="Chrono par piste"
              >
                {TIMER_OPTIONS.map((sec) => {
                  const active = config.timerSeconds === sec;
                  return (
                    <button
                      key={sec}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      data-testid={`timer-${sec}`}
                      onClick={() =>
                        onChangeConfig({ ...config, timerSeconds: sec })
                      }
                      className={`min-h-[44px] cursor-pointer rounded-lg font-mono text-sm font-semibold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-emerald-400 whitespace-nowrap ${
                        active
                          ? 'bg-amber-400 text-zinc-950'
                          : 'text-zinc-300 hover:bg-white/[0.06] hover:text-white'
                      }`}
                    >
                      {sec} s
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Launch CTA */}
            <div className="pt-2">
              <button
                type="button"
                disabled={isManualInvalid}
                onClick={onStart}
                className="inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl bg-emerald-500 px-6 py-3.5 text-base font-semibold text-zinc-950 transition-all duration-150 hover:bg-emerald-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
              >
                <Play className="h-5 w-5 fill-current" aria-hidden="true" />
                <span>
                  {config.playMode === 'duel'
                    ? 'Lancer le Duel 2 Joueurs'
                    : config.playMode === 'salon'
                      ? 'Ouvrir le Salon (QR Code)'
                      : 'Lancer le Blind Test'}
                </span>
              </button>
              <p className="mt-2.5 text-center text-xs text-zinc-500">
                +100 pts artiste · +75 pts / feat · +100 pts titre · +50 pts
                combo
                {getDifficultyMeta(config.difficulty).multiplier > 1 && (
                  <span className="font-semibold text-amber-300">
                    {' '}
                    · Multiplicateur{' '}
                    {getDifficultyMeta(config.difficulty).multiplierLabel}
                  </span>
                )}
              </p>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
