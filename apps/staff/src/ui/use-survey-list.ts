import type { IntakeStatus } from '@je-solar/domain/contract';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { IntakeSummary } from '../domain/staff.ts';
import type { ApiFailure, StaffApi } from '../infrastructure/api-client.ts';

export interface SurveyListState {
  readonly filter: IntakeStatus | null;
  readonly items: readonly IntakeSummary[];
  readonly nextCursor: string | null;
  readonly loading: 'first' | 'more' | null;
  /** The last failed load: of the first page (nothing to show) or of the next one. */
  readonly failure: { readonly page: 'first' | 'more'; readonly error: ApiFailure } | null;
}

export interface SurveyList extends SurveyListState {
  readonly setFilter: (filter: IntakeStatus | null) => void;
  readonly loadMore: () => void;
  readonly retry: () => void;
  /** Puts a survey changed on its page back into the list, in place. */
  readonly replace: (summary: IntakeSummary) => void;
}

const INITIAL: SurveyListState = {
  filter: null,
  items: [],
  nextCursor: null,
  loading: 'first',
  failure: null,
};

/**
 * The survey list's pages (keyset paging with the API's `nextCursor`). A later request wins: the
 * answer to a filter the user has already left is dropped.
 */
export function useSurveyList(api: StaffApi): SurveyList {
  const [state, setState] = useState<SurveyListState>(INITIAL);
  const latest = useRef(0);

  /** Asks for a page; the caller has already shown it loading. */
  const fetchPage = useCallback(
    async (filter: IntakeStatus | null, before: string | null) => {
      const request = ++latest.current;
      const page = before === null ? 'first' : 'more';
      const result = await api.listIntakes({
        ...(filter === null ? {} : { status: filter }),
        ...(before === null ? {} : { before }),
      });
      if (request !== latest.current) return;
      setState((current) =>
        result.ok
          ? {
              ...current,
              items:
                page === 'first' ? result.value.items : [...current.items, ...result.value.items],
              nextCursor: result.value.nextCursor,
              loading: null,
            }
          : { ...current, loading: null, failure: { page, error: result.error } },
      );
    },
    [api],
  );

  const load = (filter: IntakeStatus | null, before: string | null): void => {
    const page = before === null ? 'first' : 'more';
    setState((current) => ({
      ...current,
      filter,
      ...(page === 'first' ? { items: [], nextCursor: null } : {}),
      loading: page,
      failure: null,
    }));
    void fetchPage(filter, before);
  };

  useEffect(() => {
    // The initial state is already "loading the first page".
    void fetchPage(null, null);
  }, [fetchPage]);

  const replace = useCallback((summary: IntakeSummary) => {
    setState((current) => ({
      ...current,
      items: current.items.map((item) =>
        item.referenceCode === summary.referenceCode ? summary : item,
      ),
    }));
  }, []);

  return {
    ...state,
    setFilter: (filter) => {
      load(filter, null);
    },
    loadMore: () => {
      if (state.nextCursor !== null) load(state.filter, state.nextCursor);
    },
    retry: () => {
      load(state.filter, state.failure?.page === 'more' ? state.nextCursor : null);
    },
    replace,
  };
}
