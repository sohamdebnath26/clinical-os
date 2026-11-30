import React, { useState, useEffect } from 'react';
import { PracticeRevenueAnalytics } from '../types';
import { api } from '../lib/api';
import { PracticeRevenueWidget } from './PracticeRevenueWidget';

interface RevenueViewProps {
  onSelectPatient: (patientId: string) => void;
}

export const RevenueView: React.FC<RevenueViewProps> = ({ onSelectPatient }) => {
  const [revenue, setRevenue] = useState<PracticeRevenueAnalytics | null>(null);

  useEffect(() => {
    api.dashboard
      .getStats()
      .then(res => {
        if (res.revenue) {
          setRevenue(res.revenue);
        }
      })
      .catch(err => {
        console.warn('Revenue data error:', err);
      });
  }, []);

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Detailed Revenue Analytics & Itemized Patient Breakdown */}
      <PracticeRevenueWidget revenue={revenue} onSelectPatient={onSelectPatient} />
    </div>
  );
};
