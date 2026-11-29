import { useQuery } from "@tanstack/react-query";

import { loadDictionary } from "@/lib/dictionary";
import type { Dictionary, Language } from "@/lib/dictionary";
import { dictionaryKey } from "@/queries/query-keys";
import { readState } from "@/lib/read-state";
import type { ReadFailure, ReadStatus } from "@/lib/read-state";

export interface DictionaryState {
  status: ReadStatus;
  dictionary: Dictionary | null;
  failure: ReadFailure | null;
  retry: () => void;
}

export const useDictionary = (language: Language, enabled: boolean): DictionaryState => {
  const query = useQuery<Dictionary>({
    queryKey: dictionaryKey(language),
    enabled,
    queryFn: ({ signal }) => loadDictionary(language, signal),
    staleTime: Infinity,
    gcTime: Infinity,
  });
  const retry = () => {
    void query.refetch();
  };

  const read = readState({
    enabled,
    isPending: query.isPending,
    isFetching: query.isFetching,
    isError: query.isError,
    hasData: query.data !== undefined,
    error: query.error,
    errorUpdatedAt: query.errorUpdatedAt,
  });

  return {
    ...read,
    dictionary: read.status === "ready" ? (query.data ?? null) : null,
    retry,
  };
};
