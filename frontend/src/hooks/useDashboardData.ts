import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DashboardService } from '../services/dashboard.service';

export function useDashboardData(companyId: string | undefined, userId: string | undefined, enabled: boolean, permissions: string[], currency: string) {
  const queryClient = useQueryClient();
  const scope = ['customer-dashboard', companyId, userId, [...permissions].sort().join(','), enabled, currency];
  useEffect(() => {
    if (!enabled) queryClient.removeQueries({ queryKey: ['customer-dashboard'] });
  }, [enabled, queryClient]);
  useEffect(()=>{if(typeof window==='undefined'||!window.addEventListener)return;const refresh=()=>{void queryClient.invalidateQueries({queryKey:['customer-dashboard',companyId,userId]});};window.addEventListener('jaazex:supplier-finance-changed',refresh);return()=>window.removeEventListener('jaazex:supplier-finance-changed',refresh);},[companyId,userId,queryClient]);
  // No previous-tenant placeholder data; discard data and cancel requests on scope changes/unmount.
  const options = { enabled, staleTime: 0, gcTime: 0, retry: false } as const;
  const customers = useQuery({ ...options, queryKey: [...scope, 'customers'], queryFn: ({ signal }) => DashboardService.activeCustomers(signal) });
  const products = useQuery({ ...options, queryKey: [...scope, 'products'], queryFn: ({ signal }) => DashboardService.activeProducts(signal) });
  const inventory = useQuery({ ...options, queryKey: [...scope, 'inventory'], queryFn: ({ signal }) => DashboardService.inventory(signal) });
  const invoices = useQuery({ ...options, queryKey: [...scope, 'invoices'], queryFn: ({ signal }) => DashboardService.recentInvoices(signal) });
  const financials = useQuery({ ...options, queryKey: [...scope, 'financial-summary'], queryFn: ({ signal }) => DashboardService.financialSummary(signal, currency) });
  return { customers, products, inventory, invoices, financials };
}
