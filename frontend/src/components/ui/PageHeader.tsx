import React from 'react';
import { Breadcrumbs, BreadcrumbItem } from './Breadcrumbs';

interface PageHeaderProps {
  title: string;
  description?: string;
  breadcrumbs?: BreadcrumbItem[];
  actions?: React.ReactNode;
  badge?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  description,
  breadcrumbs,
  actions,
  badge,
}) => {
  return (
    <div className="mb-6 space-y-2">
      <div className="flex items-center justify-between pb-1">
        <Breadcrumbs items={breadcrumbs} />
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-3">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">{title}</h1>
            {badge && <div>{badge}</div>}
          </div>
          {description && <p className="text-xs sm:text-sm text-slate-400 mt-1">{description}</p>}
        </div>

        {actions && <div className="flex items-center space-x-2.5 flex-shrink-0">{actions}</div>}
      </div>
    </div>
  );
};

