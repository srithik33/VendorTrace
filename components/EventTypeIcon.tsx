import type { EventType } from '@/lib/types';
import {
  CheckCircle2,
  Clock,
  FileWarning,
  MessageCircleOff,
  StickyNote,
  TrendingUp,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import { cx } from '@/lib/cn';

export const EVENT_ICONS: Record<EventType, LucideIcon> = {
  on_time: CheckCircle2,
  late: Clock,
  quality: XCircle,
  price: TrendingUp,
  compliance: FileWarning,
  comms: MessageCircleOff,
  note: StickyNote,
};

export const EVENT_ICON_STYLES: Record<EventType, string> = {
  on_time: 'bg-[#16A34A]/10 text-[#15803D]',
  late: 'bg-[#D97706]/10 text-[#B45309]',
  quality: 'bg-[#DC2626]/10 text-[#B91C1C]',
  price: 'bg-[#D97706]/10 text-[#B45309]',
  compliance: 'bg-[#DC2626]/10 text-[#B91C1C]',
  comms: 'bg-slate-200/70 text-slate-600',
  note: 'bg-brand-soft text-brand',
};

export function EventTypeIcon({
  type,
  className,
  size = 'md',
}: {
  type: EventType;
  className?: string;
  size?: 'sm' | 'md';
}) {
  const Icon = EVENT_ICONS[type];
  return (
    <span
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded-full',
        size === 'sm' ? 'h-7 w-7' : 'h-9 w-9',
        EVENT_ICON_STYLES[type],
        className,
      )}
      aria-hidden
    >
      <Icon className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
    </span>
  );
}
