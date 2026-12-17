import type { RiskBand } from '@/lib/types';
import { bandColorClasses, formatScore } from '@/lib/format';
import { cx } from '@/lib/cn';

export function RiskBadge({
  band,
  score,
  size = 'md',
  className,
}: {
  band: RiskBand;
  score?: number;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const colors = bandColorClasses(band);
  const sizeClass =
    size === 'sm'
      ? 'px-2 py-0.5 text-[11px] gap-1'
      : size === 'lg'
        ? 'px-3.5 py-1.5 text-sm gap-2'
        : 'px-2.5 py-1 text-xs gap-1.5';
  return (
    <span
      className={cx(
        'inline-flex items-center whitespace-nowrap rounded-full border font-bold',
        colors.badge,
        sizeClass,
        className,
      )}
    >
      <span className={cx('h-1.5 w-1.5 rounded-full', colors.dot)} aria-hidden />
      {band}
      {score !== undefined ? (
        <span className="font-semibold opacity-80">· {formatScore(score)}</span>
      ) : null}
    </span>
  );
}
