import React from 'react';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { formatCurrency } from '../../data/demoData';

interface KpiCardProps {
  title: string;
  value: number | string;
  isCurrency?: boolean;
  currency?: string;
  trendPercentage?: number;
  trendDirection?: 'up' | 'down' | 'neutral';
  timeframe?: string;
  icon: React.ReactNode;
  iconBgColor?: string;
}

export const KpiCard: React.FC<KpiCardProps> = ({
  title,
  value,
  isCurrency = false,
  currency = 'INR',
  trendPercentage,
  trendDirection = 'neutral',
  timeframe,
  icon,
  iconBgColor = 'bg-blue-600/10 text-blue-400 border-blue-500/20',
}) => {
  const displayValue =
    typeof value === 'number'
      ? isCurrency
        ? formatCurrency(value, currency)
        : value.toLocaleString()
      : value;

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 hover:border-slate-700 transition shadow-sm flex flex-col justify-between">
      <div className="flex items-start justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          {title}
        </span>
        <div className={`p-2.5 rounded-lg border flex items-center justify-center ${iconBgColor}`}>
          {icon}
        </div>
      </div>

      <div className="mt-4">
        <div className="text-2xl font-bold tracking-tight text-white select-all">
          {displayValue}
        </div>

        {(trendPercentage !== undefined || timeframe) && (
          <div className="mt-2.5 flex items-center space-x-2 text-xs">
            {trendPercentage !== undefined && (
              <span
                className={`inline-flex items-center space-x-1 font-semibold px-1.5 py-0.5 rounded text-[11px] ${
                  trendDirection === 'up'
                    ? 'bg-emerald-500/10 text-emerald-400'
                    : trendDirection === 'down'
                    ? 'bg-rose-500/10 text-rose-400'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {trendDirection === 'up' && <TrendingUp className="w-3 h-3" />}
                {trendDirection === 'down' && <TrendingDown className="w-3 h-3" />}
                {trendDirection === 'neutral' && <Minus className="w-3 h-3" />}
                <span>{trendPercentage}%</span>
              </span>
            )}
            {timeframe && <span className="text-slate-400 truncate">{timeframe}</span>}
          </div>
        )}
      </div>
    </div>
  );
};

