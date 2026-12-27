import { LoadProgress } from '../game/itunesClient';
import { Equalizer } from './Equalizer';

interface LoadingScreenProps {
  progress: LoadProgress | null;
  onCancel: () => void;
}

export function LoadingScreen({ progress, onCancel }: LoadingScreenProps) {
  const pct =
    progress && progress.totalArtists > 0
      ? Math.min(
          100,
          Math.round((progress.loadedArtists / progress.totalArtists) * 100)
        )
      : 12;

  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-[#090A0D] px-5 py-10 text-[#F4F5F7]">
      <div className="flex w-full max-w-md flex-col items-center rounded-2xl border border-white/10 bg-[#14161B] p-8 text-center">
        <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/12 ring-1 ring-emerald-500/30">
          <Equalizer active={true} size="lg" tone="emerald" />
        </div>

        <h1 className="text-xl font-bold text-white">
          Préparation de la playlist...
        </h1>
        <p className="mt-2 text-sm text-zinc-400">
          {progress?.currentArtistName
            ? `Récupération des extraits de ${progress.currentArtistName}`
            : 'Connexion au catalogue iTunes FR'}
        </p>

        {/* Progress Bar */}
        <div className="mt-6 w-full">
          <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.08]">
            <div
              className="h-full rounded-full bg-emerald-500 transition-transform duration-300"
              style={{
                width: '100%',
                transform: `scaleX(${Math.max(0.08, pct / 100)})`,
                transformOrigin: 'left',
              }}
            />
          </div>
          <div className="mt-2.5 flex items-center justify-between font-mono text-xs tabular-nums text-zinc-400">
            <span>
              {progress
                ? `${progress.loadedArtists} / ${progress.totalArtists} artistes`
                : 'Initialisation'}
            </span>
            <span>
              {progress ? `${progress.tracksFound} extraits` : `${pct}%`}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onCancel}
          className="mt-7 inline-flex min-h-[42px] cursor-pointer items-center justify-center rounded-xl border border-white/10 px-5 py-2 text-sm font-medium text-zinc-300 transition-colors hover:border-white/25 hover:text-white focus-visible:outline-2 focus-visible:outline-emerald-400"
        >
          Annuler
        </button>
      </div>
    </main>
  );
}
