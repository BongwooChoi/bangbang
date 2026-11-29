'use client';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { observeVisit, trackVisit } from '@/lib/visit-tracker';

export function VisitEntry() {
  const pathname = usePathname();
  useEffect(() => observeVisit(() => trackVisit('entry')), [pathname]);
  return null;
}
