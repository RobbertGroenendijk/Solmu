import { createContext, useContext, useState } from 'react';

/** How many rows a list on a card shows before the rest folds away. */
export const ListLimit = createContext(8);

/** { isLong, limit, all, setAll }: whether the rest is folded away, and where the list is cut then. */
export function useFold(count) {
  const limit = useContext(ListLimit);
  const [all, setAll] = useState(false);
  // Hiding a single row would not save any room.
  return { isLong: count > limit + 1, limit, all, setAll };
}
