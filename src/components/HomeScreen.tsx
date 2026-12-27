import { useEffect } from 'react';
import { Lock, Play, Disc3, Trophy, Headphones, Smartphone } from 'lucide-react';
import { QUIZ_PARTS } from '../game/artists';
import { PartStats, QuizPartConfig } from '../game/types';

interface HomeScreenProps {
  statsByPart: Record<string, PartStats>;
  onSelectPart: (part: QuizPartConfig) => void;
  onJoinSalon: () => void;
}

export function HomeScreen({
  statsByPart,
  onSelectPart,
  onJoinSalon,
}: HomeScreenProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter') return;
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'BUTTON' || activeTag === 'A' || activeTag === 'INPUT') {
        return;
      }
      const firstUnlocked = QUIZ_PARTS.find((p) => !p.locked);
      if (firstUnlocked) {
        e.preventDefault();
        onSelectPart(firstUnlocked);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onSelectPart]);

  return (
    <main className="min-h-screen w-full bg-[#090A0D] text-[#F4F5F7]">
      <div className="mx-auto flex w-full max-w-5xl flex-col px-5 py-8 sm:px-8 sm:py-12 lg:py-16">
        {/* Studio Brand Header */}
        <header className="mb-10 flex flex-col justify-between gap-4 sm:mb-12 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 ring-1 ring-emerald-500/30">
              <svg
                viewBox="0 0 24 24"
                className="h-6 w-6 text-emerald-400"
                fill="none"
                aria-hidden="true"
              >
                <circle
                  cx="12"
                  cy="12"
                  r="9"
                  stroke="currentColor"
                  strokeWidth="1.75"
                />
                <circle
                  cx="12"
                  cy="12"
                  r="4.5"
                  stroke="#D4AF37"
                  strokeWidth="1.5"
                  strokeDasharray="6 4"
                />
                <circle cx="12" cy="12" r="1.5" fill="currentColor" />
              </svg>
            </div>
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
                Quiz Game
              </h1>
              <p className="text-sm text-zinc-400">
                Blind Test musical par parties · Extraits audio 30 secondes
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="home-join-salon"
            onClick={onJoinSalon}
            className="inline-flex min-h-[48px] shrink-0 cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-amber-400/45 bg-amber-400/12 px-5 py-2.5 text-sm font-semibold text-amber-200 transition-colors hover:border-amber-400 hover:bg-amber-400/20 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 whitespace-nowrap"
          >
            <Smartphone className="h-4 w-4 text-amber-300" aria-hidden="true" />
            <span>Rejoindre un salon</span>
          </button>
        </header>

        {/* Parts List */}
        <section aria-label="Liste des parties" className="flex flex-col gap-6">
          {QUIZ_PARTS.map((part) => {
            const stats = statsByPart[part.id] ?? {
              bestScore: 0,
              gamesPlayed: 0,
            };

            if (!part.locked) {
              return (
                <article
                  key={part.id}
                  className="group relative overflow-hidden rounded-2xl border border-white/10 bg-[#14161B] transition-colors duration-200 hover:border-emerald-500/35"
                >
                  {/* Full-bleed studio backdrop on right with measured contrast scrim */}
                  {part.heroImage && (
                    <div className="pointer-events-none absolute inset-0">
                      <img
                        src={part.heroImage}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover object-right opacity-55 transition-transform duration-500 group-hover:scale-[1.02] sm:opacity-75"
                      />
                      <div className="absolute inset-0 bg-gradient-to-r from-[#0E1014] via-[#0E1014]/90 to-[#0E1014]/35 sm:via-[#0E1014]/82 sm:to-transparent" />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#0E1014]/90 via-transparent to-transparent sm:hidden" />
                    </div>
                  )}

                  <div className="relative z-10 flex flex-col justify-between gap-8 p-6 sm:p-9 lg:min-h-[340px] lg:max-w-[62%]">
                    <div className="space-y-3.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-medium tracking-wide text-emerald-400">
                        <span>{part.numberLabel}</span>
                        <span className="text-zinc-600" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-zinc-300">Active</span>
                        {part.catalogCountLabel && (
                          <>
                            <span className="text-zinc-600" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-amber-300/90">
                              {part.catalogCountLabel}
                            </span>
                          </>
                        )}
                      </div>

                      <h2 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
                        {part.numberLabel} — {part.title}
                      </h2>

                      <p className="max-w-xl text-sm leading-relaxed text-zinc-300 sm:text-base">
                        {part.description}
                      </p>
                    </div>

                    <div className="flex flex-col gap-6 pt-2">
                      {/* LocalStorage Stats Strip (Unboxed tabular numerals) */}
                      <div className="flex flex-wrap items-center gap-x-8 gap-y-3 border-t border-white/10 pt-5">
                        <div className="flex items-center gap-2.5">
                          <Trophy
                            className="h-4 w-4 text-amber-400"
                            aria-hidden="true"
                          />
                          <div>
                            <div className="text-xs text-zinc-400">
                              Meilleur score
                            </div>
                            <div className="font-mono text-lg font-semibold tabular-nums text-white">
                              {stats.bestScore > 0
                                ? `${stats.bestScore} pts`
                                : '—'}
                            </div>
                          </div>
                        </div>

                        <div
                          className="hidden h-7 w-px bg-white/10 sm:block"
                          aria-hidden="true"
                        />

                        <div className="flex items-center gap-2.5">
                          <Headphones
                            className="h-4 w-4 text-emerald-400"
                            aria-hidden="true"
                          />
                          <div>
                            <div className="text-xs text-zinc-400">
                              Parties jouées
                            </div>
                            <div className="font-mono text-lg font-semibold tabular-nums text-white">
                              {stats.gamesPlayed}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Primary Action */}
                      <div className="flex flex-wrap items-center gap-4">
                        <button
                          type="button"
                          data-start="true"
                          onClick={() => onSelectPart(part)}
                          className="inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2.5 rounded-xl bg-emerald-500 px-6 py-3 text-sm font-semibold text-zinc-950 transition-all duration-150 hover:bg-emerald-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 active:scale-[0.99] whitespace-nowrap"
                        >
                          <Play
                            className="h-4 w-4 fill-current"
                            aria-hidden="true"
                          />
                          <span>Jouer à la {part.numberLabel}</span>
                        </button>
                        <span className="text-xs text-zinc-400">
                          Solo · Duel 2J · Mode Salon (TV + Téléphones)
                        </span>
                      </div>
                    </div>
                  </div>
                </article>
              );
            }

            // Locked Part Card
            return (
              <article
                key={part.id}
                aria-disabled="true"
                className="relative flex flex-col justify-between gap-4 rounded-2xl border border-white/[0.06] bg-[#111318]/80 p-6 opacity-65 sm:flex-row sm:items-center sm:p-7"
              >
                <div className="flex items-start gap-4">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/[0.04] text-zinc-500 ring-1 ring-white/[0.06]">
                    <Lock className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs text-zinc-500">
                      <span>{part.numberLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>Verrouillée</span>
                    </div>
                    <h2 className="text-xl font-semibold text-zinc-300">
                      {part.numberLabel} — {part.title}
                    </h2>
                    <p className="max-w-xl text-sm text-zinc-500">
                      {part.description}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2 text-xs font-medium text-zinc-500 sm:pl-4">
                  <Disc3 className="h-4 w-4" aria-hidden="true" />
                  <span className="whitespace-nowrap">Prochainement</span>
                </div>
              </article>
            );
          })}
        </section>

        {/* Quiet Footer Hint */}
        <footer className="mt-12 border-t border-white/[0.06] pt-6 text-xs text-zinc-500">
          Extraits audio 30 secondes fournis en direct via le catalogue iTunes FR.
        </footer>
      </div>
    </main>
  );
}
