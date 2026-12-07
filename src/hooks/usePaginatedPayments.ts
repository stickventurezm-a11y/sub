import { useState, useCallback, useEffect } from 'react';
import { firestoreService } from '../services/firestore';
import { PaymentRecord, SystemUser } from '../types';

interface PaginatedPaymentsOptions {
  pageSize?: number;
  filters?: {
    search?: string;
    yearFilter?: string;
    groupFilter?: string;
    statusFilter?: string;
  };
}

interface PaginatedPaymentsResult {
  payments: PaymentRecord[];
  currentPage: number;
  totalPages: number;
  hasMore: boolean;
  isLoading: boolean;
  loadPage: (page: number) => Promise<void>;
  loadNextPage: () => Promise<void>;
  loadPreviousPage: () => Promise<void>;
  refresh: () => Promise<void>;
}

export function usePaginatedPayments(
  currentUser: SystemUser | null,
  options: PaginatedPaymentsOptions = {}
): PaginatedPaymentsResult {
  const { pageSize = 25, filters } = options;
  
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [lastDoc, setLastDoc] = useState<any>(null);
  const [pageDocs, setPageDocs] = useState<Map<number, any>>(new Map());

  const loadPage = useCallback(async (page: number) => {
    if (!currentUser || isLoading) return;
    
    setIsLoading(true);
    try {
      // For simplicity, we'll use the existing listPayments and do client-side pagination
      // In a real implementation, this would call the paginated Firestore API
      const allPayments = await firestoreService.listPayments();
      
      // Apply client-side filters
      let filtered = allPayments;
      if (filters?.search) {
        const q = filters.search.trim();
        filtered = filtered.filter(p => 
          !q ||
          p.memberName.includes(q) ||
          p.nationalId.includes(q) ||
          p.groupName.includes(q) ||
          p.monthsLabel.includes(q)
        );
      }
      if (filters?.yearFilter && filters.yearFilter !== 'all') {
        filtered = filtered.filter(p => String(p.year) === filters.yearFilter);
      }
      if (filters?.groupFilter && filters.groupFilter !== 'all') {
        filtered = filtered.filter(p => p.groupId === filters.groupFilter);
      }
      if (filters?.statusFilter && filters.statusFilter !== 'all') {
        filtered = filtered.filter(p => p.status === filters.statusFilter);
      }
      
      const total = filtered.length;
      const pages = Math.max(1, Math.ceil(total / 25));
      const start = (page - 1) * 25;
      const pagePayments = filtered.slice(start, start + 25);
      
      setPayments(pagePayments);
      setCurrentPage(page);
      setTotalPages(pages);
      setHasMore(page < pages);
    } catch (error) {
      console.error('Error loading payments:', error);
    } finally {
      setIsLoading(false);
    }
  }, [currentUser, isLoading, filters]);

  const loadNextPage = useCallback(async () => {
    if (currentPage < totalPages && !isLoading) {
      await loadPage(currentPage + 1);
    }
  }, [currentPage, totalPages, isLoading, loadPage]);

  const loadPreviousPage = useCallback(async () => {
    if (currentPage > 1 && !isLoading) {
      await loadPage(currentPage - 1);
    }
  }, [currentPage, isLoading, loadPage]);

  const refresh = useCallback(async () => {
    await loadPage(1);
  }, [loadPage]);

  // Initial load
  useEffect(() => {
    loadPage(1);
  }, [loadPage]);

  return {
    payments,
    currentPage,
    totalPages,
    hasMore,
    isLoading,
    loadPage,
    loadNextPage,
    loadPreviousPage,
    refresh,
  };
}