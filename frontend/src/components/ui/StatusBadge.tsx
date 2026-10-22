import React from 'react';

export type BadgeVariant =
  | 'success'
  | 'warning'
  | 'error'
  | 'info'
  | 'neutral'
  | 'primary';

interface StatusBadgeProps {
  status: string;
  variant?: BadgeVariant;
  size?: 'sm' | 'md';
  dot?: boolean;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  variant,
  size = 'md',
  dot = true,
}) => {
  // Infer variant from status string if not explicitly passed
  let resolvedVariant: BadgeVariant = variant || 'neutral';
  const norm = status.toUpperCase().replace(/\s+/g, '_');

  if (!variant) {
    if (['ACTIVE', 'PAID', 'OPTIMAL', 'IN_STOCK', 'APPROVED', 'HEALTHY', 'DELIVERED'].includes(norm)) {
      resolvedVariant = 'success';
    } else if (['PENDING', 'LOW', 'LOW_STOCK', 'PROCESSING', 'PARTIALLY_PAID', 'DEGRADED'].includes(norm)) {
      resolvedVariant = 'warning';
    } else if (['OVERDUE', 'OUT_OF_STOCK', 'CRITICAL', 'REJECTED', 'CANCELLED', 'INACTIVE', 'ERROR'].includes(norm)) {
      resolvedVariant = 'error';
    } else if (['SENT', 'CONFIRMED', 'SHIPPED', 'INVITED'].includes(norm)) {
      resolvedVariant = 'info';
    } else if (['DRAFT'].includes(norm)) {
      resolvedVariant = 'neutral';
    }
  }

  const variantStyles = {
    success: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
    warning: 'bg-amber-500/10 text-amber-300 border-amber-500/30',
    error: 'bg-rose-500/10 text-rose-400 border-rose-500/30',
    info: 'bg-blue-500/10 text-blue-300 border-blue-500/30',
    primary: 'bg-indigo-500/10 text-indigo-300 border-indigo-500/30',
    neutral: 'bg-slate-800 text-slate-300 border-slate-700',
  };

  const dotColors = {
    success: 'bg-emerald-400',
    warning: 'bg-amber-400',
    error: 'bg-rose-400',
    info: 'bg-blue-400',
    primary: 'bg-indigo-400',
    neutral: 'bg-slate-400',
  };

  const sizeStyles = size === 'sm' ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-xs';

  return (
    <span
      className={`inline-flex items-center space-x-1.5 font-medium rounded-full border transition-colors ${variantStyles[resolvedVariant]} ${sizeStyles}`}
    >
      {dot && <span className={`w-1.5 h-1.5 rounded-full ${dotColors[resolvedVariant]}`} />}
      <span className="capitalize">{status.replace(/_/g, ' ').toLowerCase()}</span>
    </span>
  );
};

