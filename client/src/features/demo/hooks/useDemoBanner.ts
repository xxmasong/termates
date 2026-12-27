import { useCallback, useState } from 'react';

/** The banner stays dismissed until the next reload. */
export const useDemoBanner = () => {
  const [open, setOpen] = useState(true);
  const dismiss = useCallback(() => setOpen(false), []);
  return { dismiss, open };
};
