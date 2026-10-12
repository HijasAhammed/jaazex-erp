import React from 'react';

export const TableSkeleton: React.FC<{ rows?: number; cols?: number }> = ({
  rows = 5,
  cols = 5,
}) => {
  return (
    <div className="w-full bg-slate-900 border border-slate-800 rounded-xl overflow-hidden animate-pulse">
      <div className="h-11 bg-slate-800/80 border-b border-slate-700/60 flex items-center px-4 space-x-4">
        {Array.from({ length: cols }).map((_, i) => (
          <div key={i} className="h-3 bg-slate-700 rounded w-24" />
        ))}
      </div>
      <div className="divide-y divide-slate-800">
        {Array.from({ length: rows }).map((_, r) => (
          <div key={r} className="h-14 px-4 flex items-center space-x-4">
            {Array.from({ length: cols }).map((_, c) => (
              <div
                key={c}
                className="h-3 bg-slate-800 rounded"
                style={{ width: `${Math.max(40, (c + 1) * 20)}px` }}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
};

export const CardSkeleton: React.FC<{ count?: number }> = ({ count = 4 }) => {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
          <div className="flex justify-between items-center">
            <div className="h-3 bg-slate-800 rounded w-24" />
            <div className="w-8 h-8 rounded-lg bg-slate-800" />
          </div>
          <div className="h-7 bg-slate-800 rounded w-32" />
          <div className="h-2.5 bg-slate-800/80 rounded w-20" />
        </div>
      ))}
    </div>
  );
};

