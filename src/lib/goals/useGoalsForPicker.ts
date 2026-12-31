'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@auth/supabaseClient';
import { loadGoalsForPicker } from '@/lib/goals/loadGoalsForPicker';

export type GoalPickerOption = { id: string; name: string };

export function useGoalsForPicker(userId: string | null): GoalPickerOption[] {
  const [loaded, setLoaded] = useState<{owner: string; goals: GoalPickerOption[]} | null>(null);
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void loadGoalsForPicker(supabase, userId).then(goals => {
      if (!cancelled) setLoaded({owner: userId, goals});
    });
    return () => { cancelled = true; };
  }, [userId]);
  return userId && loaded?.owner === userId ? loaded.goals : [];
}
