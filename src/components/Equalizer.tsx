interface EqualizerProps {
  active: boolean;
  size?: 'sm' | 'md' | 'lg';
  tone?: 'emerald' | 'gold';
}

export function Equalizer({
  active,
  size = 'md',
  tone = 'emerald',
}: EqualizerProps) {
  const heightClass =
    size === 'sm' ? 'h-4 gap-0.5' : size === 'lg' ? 'h-8 gap-1.5' : 'h-6 gap-1';
  const barWidth = size === 'sm' ? 'w-[3px]' : size === 'lg' ? 'w-1.5' : 'w-1';
  const barColor =
    tone === 'gold'
      ? active
        ? 'bg-amber-400'
        : 'bg-amber-400/35'
      : active
        ? 'bg-emerald-400'
        : 'bg-zinc-600';

  const bars = ['eq-bar-1', 'eq-bar-2', 'eq-bar-3', 'eq-bar-4', 'eq-bar-2'];

  return (
    <div
      className={`inline-flex items-end ${heightClass}`}
      aria-hidden="true"
      data-playing={active ? 'true' : 'false'}
    >
      {bars.map((animClass, idx) => (
        <span
          key={idx}
          className={`${barWidth} h-full rounded-full transition-colors duration-200 ${barColor} ${
            active ? animClass : 'scale-y-[0.25]'
          }`}
          style={!active ? { transformOrigin: 'bottom' } : undefined}
        />
      ))}
    </div>
  );
}
