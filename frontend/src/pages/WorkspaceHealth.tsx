import React from 'react';
import { HealthDashboard } from '../components/HealthDashboard';

export const WorkspaceHealth: React.FC = () => {
  return (
    <div className="space-y-4">
      <HealthDashboard onStatusChange={() => {}} />
    </div>
  );
};

