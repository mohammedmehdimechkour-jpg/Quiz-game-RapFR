import { JAMAL_RANK_LABEL } from '../game/easterEgg';

interface JamalEasterEggBannerProps {
  compact?: boolean;
  unlockedBy?: string[];
}

export function JamalBadge({ size = 'md' }: { size?: 'sm' | 'md' }) {
  return (
    <span
      data-testid="jamal-rank-badge"
      className={`inline-flex items-center gap-1.5 rounded-lg border border-amber-300/60 bg-gradient-to-r from-amber-500/25 via-yellow-300/25 to-amber-500/25 font-bold tracking-wide text-amber-200 shadow-[0_0_18px_rgba(245,197,66,0.32)] ${
        size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-3 py-1 text-xs'
      }`}
    >
      <svg
        viewBox="0 0 24 24"
        className={size === 'sm' ? 'h-3 w-3 shrink-0' : 'h-3.5 w-3.5 shrink-0'}
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M12 2L14 6.5H12.9V12.5C15.1 12.2 16.8 10.6 17.2 8.4L16 7.5L19 4.8L19.6 8.9L18.4 8.3C17.8 11.4 15.6 13.7 12.9 14.1V22H11.1V14.1C8.4 13.7 6.2 11.4 5.6 8.3L4.4 8.9L5 4.8L8 7.5L6.8 8.4C7.2 10.6 8.9 12.2 11.1 12.5V6.5H10L12 2Z"
          fill="currentColor"
        />
      </svg>
      <span>{JAMAL_RANK_LABEL}</span>
    </span>
  );
}

/**
 * Hidden Easter Egg showcase rendered in normal document flow on end screens.
 * Never blocks or overlaps action buttons ("Rejouer", "Retour à l'accueil") or track recaps.
 */
export function JamalEasterEggBanner({
  compact = false,
  unlockedBy,
}: JamalEasterEggBannerProps) {
  return (
    <div
      data-testid="jamal-easter-egg"
      className={`relative overflow-hidden rounded-2xl border border-amber-400/45 bg-gradient-to-b from-amber-500/[0.14] via-[#171410] to-[#121318] text-center shadow-[0_0_40px_rgba(245,197,66,0.14)] ${
        compact ? 'px-4 py-5' : 'mb-7 px-6 py-7 sm:py-9'
      }`}
    >
      {/* Soft ambient golden halo behind the trident (non-interactive) */}
      <div
        aria-hidden="true"
        className="jamal-halo-pulse pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{
          width: compact ? '210px' : '320px',
          height: compact ? '210px' : '320px',
          background:
            'radial-gradient(circle, rgba(250, 204, 21, 0.28) 0%, rgba(217, 119, 6, 0.12) 45%, rgba(9, 10, 13, 0) 72%)',
        }}
      />

      <div className="relative z-10 flex flex-col items-center justify-center">
        {/* Stylized Metallic Gold SVG Trident: rises from bottom to center, then gently pivots in 3D */}
        <div
          data-testid="jamal-trident"
          className="jamal-trident-rise pointer-events-none mb-3 flex items-center justify-center"
        >
          <div className="jamal-trident-spin">
            <svg
              viewBox="0 0 120 156"
              className={
                compact
                  ? 'h-24 w-20 drop-shadow-[0_0_18px_rgba(250,204,21,0.55)]'
                  : 'h-32 w-28 sm:h-36 sm:w-32 drop-shadow-[0_0_24px_rgba(250,204,21,0.62)]'
              }
              fill="none"
              role="img"
              aria-label="Trident doré"
            >
              <defs>
                <linearGradient
                  id="jamalGoldMain"
                  x1="18"
                  y1="10"
                  x2="104"
                  y2="148"
                  gradientUnits="userSpaceOnUse"
                >
                  <stop offset="0%" stopColor="#FFF7CC" />
                  <stop offset="28%" stopColor="#F8D258" />
                  <stop offset="62%" stopColor="#D9941E" />
                  <stop offset="85%" stopColor="#FDE68A" />
                  <stop offset="100%" stopColor="#8C5409" />
                </linearGradient>
                <linearGradient
                  id="jamalGoldEdge"
                  x1="60"
                  y1="4"
                  x2="60"
                  y2="152"
                  gradientUnits="userSpaceOnUse"
                >
                  <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.92" />
                  <stop offset="45%" stopColor="#FDE047" stopOpacity="0.65" />
                  <stop offset="100%" stopColor="#B45309" stopOpacity="0.85" />
                </linearGradient>
              </defs>

              {/* Central Spearhead & Main Shaft */}
              <path
                d="M60 6L70 30L64.5 27.5V82.5H55.5V27.5L50 30L60 6Z"
                fill="url(#jamalGoldMain)"
                stroke="url(#jamalGoldEdge)"
                strokeWidth="1.2"
                strokeLinejoin="round"
              />
              {/* Specular ridge on central blade */}
              <path
                d="M60 11V80"
                stroke="#FFFBEB"
                strokeOpacity="0.7"
                strokeWidth="1.4"
                strokeLinecap="round"
              />

              {/* Left Curved Barbed Prong */}
              <path
                d="M25 22L36 42L29.5 40.5C30.2 58.5 40.2 69.5 55.5 72V80.5C35.8 77.6 22.8 63.4 21.8 40.8L16 43L25 22Z"
                fill="url(#jamalGoldMain)"
                stroke="url(#jamalGoldEdge)"
                strokeWidth="1.2"
                strokeLinejoin="round"
              />

              {/* Right Curved Barbed Prong */}
              <path
                d="M95 22L104 43L98.2 40.8C97.2 63.4 84.2 77.6 64.5 80.5V72C79.8 69.5 89.8 58.5 90.5 40.5L84 42L95 22Z"
                fill="url(#jamalGoldMain)"
                stroke="url(#jamalGoldEdge)"
                strokeWidth="1.2"
                strokeLinejoin="round"
              />

              {/* Ornate Diamond Collar / Crossguard */}
              <path
                d="M44 79L60 72L76 79L60 88L44 79Z"
                fill="url(#jamalGoldMain)"
                stroke="#FFFBEB"
                strokeOpacity="0.85"
                strokeWidth="1.2"
              />
              <circle cx="60" cy="79.5" r="3.2" fill="#FFFBEB" fillOpacity="0.9" />

              {/* Decorative Rings below Crossguard */}
              <rect
                x="51"
                y="88"
                width="18"
                height="4.5"
                rx="2.2"
                fill="url(#jamalGoldMain)"
                stroke="#FEF3C7"
                strokeOpacity="0.6"
                strokeWidth="0.8"
              />

              {/* Tapered Lower Metallic Shaft & Pommel Tip */}
              <path
                d="M55.5 92.5H64.5L62.8 142L60 151L57.2 142L55.5 92.5Z"
                fill="url(#jamalGoldMain)"
                stroke="url(#jamalGoldEdge)"
                strokeWidth="1.1"
                strokeLinejoin="round"
              />
              <path
                d="M60 95V145"
                stroke="#FFFBEB"
                strokeOpacity="0.5"
                strokeWidth="1.1"
                strokeLinecap="round"
              />
            </svg>
          </div>
        </div>

        {/* Special Golden Rank Badge */}
        <div className="mb-2">
          <JamalBadge size={compact ? 'sm' : 'md'} />
        </div>

        {/* Giant Glowing "VRAI JAMAL" Headline */}
        <h2
          data-testid="jamal-headline"
          className={`jamal-gold-text font-display font-black tracking-[0.14em] uppercase ${
            compact
              ? 'text-3xl sm:text-4xl'
              : 'text-4xl sm:text-5xl md:text-6xl'
          }`}
        >
          VRAI JAMAL
        </h2>

        {unlockedBy && unlockedBy.length > 0 && (
          <p className="mt-2 text-xs font-medium text-amber-200/85 sm:text-sm">
            Débloqué par {unlockedBy.join(', ')}
          </p>
        )}
      </div>
    </div>
  );
}
