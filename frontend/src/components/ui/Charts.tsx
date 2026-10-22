import React, { useState } from 'react';
import { formatCurrency } from '../../data/demoData';

interface MonthlyDataPoint {
  month: string;
  current: number;
  previous: number;
}

interface MonthlySalesChartProps {
  data: MonthlyDataPoint[];
  currency?: string;
}

export const MonthlySalesChart: React.FC<MonthlySalesChartProps> = ({
  data,
  currency = 'INR',
}) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const maxValue = Math.max(...data.flatMap((d) => [d.current, d.previous]), 1);

  return (
    <div className="space-y-4">
      {/* Legend & Summary */}
      <div className="flex items-center justify-between text-xs">
        <div className="flex items-center space-x-4">
          <div className="flex items-center space-x-1.5">
            <span className="w-3 h-3 rounded-sm bg-blue-500 inline-block" />
            <span className="text-slate-300 font-medium">Current Period</span>
          </div>
          <div className="flex items-center space-x-1.5">
            <span className="w-3 h-3 rounded-sm bg-slate-700 inline-block" />
            <span className="text-slate-400">Previous Period</span>
          </div>
        </div>

        {hoveredIndex !== null && (
          <div className="text-xs font-mono font-semibold text-white bg-slate-800 px-2 py-0.5 rounded border border-slate-700">
            {data[hoveredIndex].month}:{' '}
            <span className="text-blue-400">
              {formatCurrency(data[hoveredIndex].current, currency)}
            </span>
          </div>
        )}
      </div>

      {/* SVG / CSS Responsive Bar Visualizer */}
      <div className="h-48 flex items-end justify-between gap-2 pt-6 pb-2 border-b border-slate-800">
        {data.map((item, index) => {
          const currentHeight = Math.round((item.current / maxValue) * 100);
          const previousHeight = Math.round((item.previous / maxValue) * 100);
          const isHovered = hoveredIndex === index;

          return (
            <div
              key={item.month}
              className="flex-1 flex flex-col items-center h-full justify-end cursor-pointer group"
              onMouseEnter={() => setHoveredIndex(index)}
              onMouseLeave={() => setHoveredIndex(null)}
            >
              <div className="w-full flex items-end justify-center gap-1 h-full">
                {/* Previous period bar */}
                <div
                  className="w-1/2 max-w-[14px] bg-slate-800 rounded-t transition-all group-hover:bg-slate-700"
                  style={{ height: `${previousHeight}%` }}
                  title={`Previous: ${formatCurrency(item.previous, currency)}`}
                />
                {/* Current period bar */}
                <div
                  className={`w-1/2 max-w-[14px] rounded-t transition-all ${
                    isHovered
                      ? 'bg-blue-400 shadow-lg shadow-blue-500/30'
                      : 'bg-blue-500 group-hover:bg-blue-400'
                  }`}
                  style={{ height: `${currentHeight}%` }}
                  title={`Current: ${formatCurrency(item.current, currency)}`}
                />
              </div>
              <span
                className={`text-[11px] mt-2 transition-colors ${
                  isHovered ? 'text-white font-bold' : 'text-slate-400'
                }`}
              >
                {item.month}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface InvoiceStatusItem {
  status: string;
  count: number;
  percentage: number;
  color: string;
}

export const InvoiceStatusDonut: React.FC<{ items: InvoiceStatusItem[] }> = ({ items }) => {
  const totalCount = items.reduce((acc, curr) => acc + curr.count, 0);

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-6 py-2">
      {/* Visual Progress Arc / Distribution Ring */}
      <div className="relative w-32 h-32 flex items-center justify-center flex-shrink-0">
        <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
          {/* Background Ring */}
          <circle
            cx="18"
            cy="18"
            r="15.9155"
            fill="transparent"
            stroke="#1e293b"
            strokeWidth="3.8"
          />
          {/* Segments */}
          {(() => {
            let accumulatedPercent = 0;
            return items.map((item) => {
              const strokeDasharray = `${item.percentage} ${100 - item.percentage}`;
              const strokeDashoffset = -accumulatedPercent;
              accumulatedPercent += item.percentage;

              return (
                <circle
                  key={item.status}
                  cx="18"
                  cy="18"
                  r="15.9155"
                  fill="transparent"
                  stroke={item.color}
                  strokeWidth="3.8"
                  strokeDasharray={strokeDasharray}
                  strokeDashoffset={strokeDashoffset}
                  className="transition-all duration-500 hover:opacity-80"
                />
              );
            });
          })()}
        </svg>

        <div className="absolute flex flex-col items-center justify-center text-center">
          <span className="text-xl font-bold text-white select-all">{totalCount}</span>
          <span className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">
            Invoices
          </span>
        </div>
      </div>

      {/* Legend Grid */}
      <div className="flex-1 grid grid-cols-2 gap-3 w-full">
        {items.map((item) => (
          <div
            key={item.status}
            className="bg-slate-800/60 border border-slate-700/60 rounded-lg p-2.5 flex flex-col justify-between"
          >
            <div className="flex items-center space-x-1.5 text-xs">
              <span
                className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                style={{ backgroundColor: item.color }}
              />
              <span className="text-slate-300 font-medium">{item.status}</span>
            </div>
            <div className="mt-1 flex items-baseline justify-between text-xs">
              <span className="text-white font-bold">{item.count}</span>
              <span className="text-slate-400 font-mono text-[11px]">{item.percentage}%</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

