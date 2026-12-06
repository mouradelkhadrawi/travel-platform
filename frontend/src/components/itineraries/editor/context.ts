'use client';

import { createContext, useContext } from 'react';
import type { City, Itinerary } from '@/lib/types';

/** Shared by every part of the editor: the itinerary, reference lists and a reload function. */
export interface EditorCtx {
  it: Itinerary;
  cities: City[];
  currencies: string[];
  /** Re-reads the itinerary from the API (all totals are computed by the backend). */
  reload: () => Promise<void>;
}

export const EditorContext = createContext<EditorCtx | null>(null);

export function useEditor() {
  const c = useContext(EditorContext);
  if (!c) throw new Error('useEditor must be used inside the itinerary editor');
  return c;
}
