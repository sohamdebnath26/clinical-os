import React, { useState, useEffect, useCallback } from 'react';
import { PracticeRevenueAnalytics } from '../types';
import { api, fastCache } from '../lib/api';
import { PracticeRevenueWidget } from './PracticeRevenueWidget';

interface RevenueViewProps {
  onSelectPatient: (patientId: string) => void;
}

const EMPTY_REVENUE: PracticeRevenueAnalytics = {
  dailyTotalRevenue: 0,
  yesterdayRevenue: 0,
  dailyChangePercent: 0,
  monthlyRecurringRevenue: 0,
  lastMonthRevenue: 0,
  mrrGrowthPercent: 0,
  currentMonthRevenue: 0,
  allTimeRevenue: 0,
  totalConsultationsRevenue: 0,
  totalProceduresRevenue: 0,
  totalProceduresCount: 0,
  activeBillingPatientsCount: 0,
  avgRevenuePerPatient: 0,
  dailyTrend: [],
  monthlyTrend: [],
  patientBreakdown: []
};

export const RevenueView: React.FC<RevenueViewProps> = ({ onSelectPatient }) => {
  const [revenue, setRevenue] = useState<PracticeRevenueAnalytics | null>(null);

  const fetchRevenue = useCallback((bustCache = false) => {
    if (bustCache) {
      fastCache.invalidate('api_/api/dashboard');
    }
    api.dashboard
      .getStats()
      .then(res => {
        const nextRevenue =
          res.revenue ||
          (res.stats as unknown as { revenue?: PracticeRevenueAnalytics })?.revenue ||
          EMPTY_REVENUE;
        setRevenue(nextRevenue);
      })
      .catch(err => {
        console.warn('Revenue data error:', err);
        setRevenue(prev => prev ?? EMPTY_REVENUE);
      });
  }, []);

  useEffect(() => {
    fetchRevenue(false);
    const handleUpdated = () => fetchRevenue(true);
    window.addEventListener('clinical_os_patients_updated', handleUpdated);
    return () => window.removeEventListener('clinical_os_patients_updated', handleUpdated);
  }, [fetchRevenue]);

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Detailed Revenue Analytics & Itemized Patient Breakdown */}
      <PracticeRevenueWidget
        revenue={revenue}
        onSelectPatient={onSelectPatient}
        onRefresh={() => fetchRevenue(true)}
      />
    </div>
  );
};
