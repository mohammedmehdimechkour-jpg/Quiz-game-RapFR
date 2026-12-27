import { JAMAL_RANK_LABEL } from '../game/easterEgg';
import { JamalTridentCanvas } from './JamalTridentCanvas';

interface JamalEasterEggBannerProps {
  compact?: boolean;
  unlockedBy?: string[];
  accuracyPercent?: number;
}

/**
 * Tiny crisp sober bronze trident icon (zero wings, zero laurels).
 */
function MiniTridentEmblem({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 28"
      className={className}
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M12 1.5L14.2 6.8L13 6.2V14.2C15.6 13.7 17.6 11.7 18.1 8.4L16.7 9.1L18.9 4.2L20.4 9.5L19.3 8.8C18.9 13.1 16.5 15.8 13.1 16.4V26.5H10.9V16.4C7.5 15.8 5.1 13.1 4.7 8.8L3.6 9.5L5.1 4.2L7.3 9.1L5.9 8.4C6.4 11.7 8.4 13.7 11 14.2V6.2L9.8 6.8L12 1.5Z"
        fill="currentColor"
      />
    </svg>
  );
}

/**
 * Corner metallic rivet dot for forged-iron plaques.
 */
function IronRivet({ className }: { className: string }) {
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute h-1.5 w-1.5 rounded-full bg-gradient-to-br from-zinc-400 via-zinc-600 to-zinc-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_1px_1px_rgba(0,0,0,0.9)] ${className}`}
    />
  );
}

/**
 * Dark forged-steel riveted plaque displaying "NIVEAU JAMAL" in aged bronze
 * with a small sober trident centered on the top edge. Strictly zero wings, zero laurels.
 */
export function JamalPlaque({ size = 'lg' }: { size?: 'md' | 'lg' }) {
  const isLarge = size === 'lg';
  return (
    <div
      data-testid="jamal-rank-plaque"
      className="relative inline-flex flex-col items-center pt-3"
    >
      {/* Small crisp bronze trident seated centered on the top edge */}
      <div
        aria-hidden="true"
        className={`relative z-20 -mb-2.5 flex items-center justify-center rounded-sm text-[#D1AB66] drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)] ${
          isLarge ? 'h-7 w-7' : 'h-5 w-5'
        }`}
      >
        <MiniTridentEmblem className={isLarge ? 'h-7 w-6' : 'h-5 w-4'} />
      </div>

      {/* Riveted forged-iron rectangular plate */}
      <div
        className={`jamal-iron-plaque relative flex items-center justify-center rounded-[5px] ${
          isLarge
            ? 'min-w-[270px] px-8 py-3 sm:min-w-[320px] sm:px-10 sm:py-3.5'
            : 'min-w-[210px] px-6 py-2'
        }`}
      >
        {/* Inner forged bevel frame */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-[4px] rounded-[3px] border border-white/[0.07]"
        />
        <IronRivet className="top-1.5 left-1.5" />
        <IronRivet className="top-1.5 right-1.5" />
        <IronRivet className="bottom-1.5 left-1.5" />
        <IronRivet className="bottom-1.5 right-1.5" />

        <span
          data-testid="jamal-rank-badge"
          className={`jamal-bronze-text relative z-10 font-black tracking-[0.14em] uppercase ${
            isLarge ? 'text-xl sm:text-2xl' : 'text-sm sm:text-base'
          }`}
        >
          {JAMAL_RANK_LABEL}
        </span>
      </div>
    </div>
  );
}

/**
 * Compact dark wrought-iron badge used in Duel cards, Salon podiums, and Phone results.
 * Strictly zero wings, zero laurels, zero flashy glow.
 */
export function JamalBadge({ size = 'md' }: { size?: 'sm' | 'md' }) {
  return (
    <span
      data-testid="jamal-rank-badge"
      className={`jamal-iron-strip relative inline-flex items-center gap-1.5 rounded-[4px] font-bold tracking-[0.1em] uppercase ${
        size === 'sm' ? 'px-2.5 py-0.5 text-[10px]' : 'px-3.5 py-1 text-xs'
      }`}
    >
      <MiniTridentEmblem
        className={
          size === 'sm'
            ? 'h-3 w-2.5 shrink-0 text-[#C9A25B]'
            : 'h-3.5 w-3 shrink-0 text-[#C9A25B]'
        }
      />
      <span className="jamal-bronze-text">{JAMAL_RANK_LABEL}</span>
    </span>
  );
}

/**
 * Slow dark charcoal atmospheric smoke backdrop + subtle dim central halo.
 * Strictly zero sparkles, zero glitter, zero confetti.
 */
export function JamalAtmosphereBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
    >
      {/* Deep charcoal base radial vignette */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 75% 65% at 50% 42%, rgba(36, 38, 43, 0.55) 0%, rgba(14, 15, 18, 0.92) 55%, #07080A 100%)',
        }}
      />

      {/* Very slow drifting dark smoke cloud layer A */}
      <div
        className="jamal-smoke-a absolute -inset-[12%]"
        style={{
          background:
            'radial-gradient(ellipse 46% 36% at 24% 26%, rgba(92, 100, 112, 0.28) 0%, rgba(18, 20, 24, 0) 70%), radial-gradient(ellipse 52% 40% at 74% 22%, rgba(90, 98, 110, 0.3) 0%, rgba(16, 18, 22, 0) 68%), radial-gradient(ellipse 58% 42% at 52% 84%, rgba(112, 78, 38, 0.24) 0%, rgba(10, 11, 14, 0) 72%)',
        }}
      />

      {/* Very slow drifting dark smoke cloud layer B */}
      <div
        className="jamal-smoke-b absolute -inset-[12%]"
        style={{
          background:
            'radial-gradient(ellipse 44% 36% at 68% 66%, rgba(108, 76, 40, 0.22) 0%, rgba(12, 13, 16, 0) 70%), radial-gradient(ellipse 48% 38% at 28% 72%, rgba(84, 90, 102, 0.24) 0%, rgba(12, 13, 16, 0) 70%)',
        }}
      />

      {/* Subtle dim bronze-dark halo directly behind the central 3D trident */}
      <div
        className="absolute top-[44%] left-1/2 h-[560px] w-[560px] -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(176, 128, 56, 0.2) 0%, rgba(98, 68, 28, 0.1) 38%, rgba(7, 8, 10, 0) 70%)',
        }}
      />
    </div>
  );
}

/**
 * Riveted dark metal sub-banner displayed directly beneath "VRAI JAMAL".
 */
export function JamalUnlockedStrip({
  accuracyPercent,
  unlockedBy,
  compact = false,
}: {
  accuracyPercent?: number;
  unlockedBy?: string[];
  compact?: boolean;
}) {
  const label =
    typeof accuracyPercent === 'number'
      ? `EASTER EGG DÉBLOQUÉ — ${accuracyPercent}% DE RÉPONSES JUSTES SUR WERENOI`
      : unlockedBy && unlockedBy.length > 0
        ? `EASTER EGG DÉBLOQUÉ — ${unlockedBy.join(', ').toUpperCase()} SUR WERENOI`
        : 'EASTER EGG DÉBLOQUÉ — MAÎTRISE TOTALE SUR WERENOI';

  return (
    <div
      className={`jamal-iron-strip relative inline-flex items-center justify-center rounded-[4px] text-center ${
        compact ? 'px-4 py-1.5' : 'px-5 py-2 sm:px-7'
      }`}
    >
      <IronRivet className="top-1/2 left-1.5 -translate-y-1/2" />
      <IronRivet className="top-1/2 right-1.5 -translate-y-1/2" />
      <span
        className={`font-sans font-semibold tracking-[0.1em] text-zinc-200 uppercase ${
          compact ? 'text-[10px]' : 'text-[11px] sm:text-xs'
        }`}
      >
        {label}
      </span>
    </div>
  );
}

/**
 * Compact/Standalone Dark Werenoi Easter Egg Showcase for Duel local,
 * Mode Salon Host podium, and Mode Salon Phone game over.
 */
export function JamalEasterEggBanner({
  compact = false,
  unlockedBy,
  accuracyPercent,
}: JamalEasterEggBannerProps) {
  return (
    <div
      data-testid="jamal-easter-egg"
      className={`relative overflow-hidden rounded-2xl border border-[#C6A15B]/25 bg-[#090A0D] text-center shadow-[0_18px_48px_rgba(0,0,0,0.75)] ${
        compact ? 'px-4 py-5' : 'mb-7 px-6 py-7 sm:py-8'
      }`}
    >
      <JamalAtmosphereBackdrop />

      <div className="relative z-10 flex flex-col items-center justify-center">
        {/* Forged riveted "NIVEAU JAMAL" plaque */}
        <JamalPlaque size={compact ? 'md' : 'lg'} />

        {/* Real-time 3D rotating forged trident (pointer-events-none) */}
        <div
          data-testid="jamal-trident"
          className={`pointer-events-none relative w-full ${
            compact ? 'h-48 sm:h-56' : 'h-60 sm:h-72'
          }`}
        >
          <JamalTridentCanvas
            variant="compact"
            className="h-full w-full"
          />
        </div>

        {/* Massive engraved bronze "VRAI JAMAL" */}
        <h2
          data-testid="jamal-headline"
          className={`jamal-bronze-text jamal-title-reveal -mt-6 font-black tracking-[0.12em] uppercase ${
            compact
              ? 'text-3xl sm:text-4xl'
              : 'text-4xl sm:text-5xl md:text-6xl'
          }`}
        >
          VRAI JAMAL
        </h2>

        <div className="mt-2.5">
          <JamalUnlockedStrip
            accuracyPercent={accuracyPercent}
            unlockedBy={unlockedBy}
            compact={compact}
          />
        </div>
      </div>
    </div>
  );
}
