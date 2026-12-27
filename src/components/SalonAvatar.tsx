import { Crown, Disc3, Flame, Headphones, Mic, Zap } from 'lucide-react';
import { getSalonColor, SalonAvatarIconId } from '../game/salonProtocol';

interface SalonAvatarProps {
  colorId: string;
  avatarId: SalonAvatarIconId;
  size?: 'sm' | 'md' | 'lg';
}

export function SalonAvatar({
  colorId,
  avatarId,
  size = 'md',
}: SalonAvatarProps) {
  const theme = getSalonColor(colorId);
  const boxClass =
    size === 'sm'
      ? 'h-8 w-8 rounded-lg'
      : size === 'lg'
        ? 'h-12 w-12 rounded-xl'
        : 'h-10 w-10 rounded-xl';
  const iconClass =
    size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-6 w-6' : 'h-5 w-5';

  const Icon =
    avatarId === 'mic'
      ? Mic
      : avatarId === 'crown'
        ? Crown
        : avatarId === 'headphones'
          ? Headphones
          : avatarId === 'flame'
            ? Flame
            : avatarId === 'zap'
              ? Zap
              : Disc3;

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center border ${boxClass} ${theme.badgeBgClass} ${theme.borderClass} ${theme.textClass}`}
      aria-hidden="true"
    >
      <Icon className={iconClass} />
    </span>
  );
}
