import { useEffect, useState } from 'react';
import { useConnection } from '@solana/wallet-adapter-react';
import { anyMemorialOpen } from './memorialClient';

/**
 * Does any of Our memorials sell offerings? Asked on the chain, so the fees page and the Guide stay true on the day the first
 * one opens. null = not known, and then the pages say nothing.
 */
export function useMemorialsOpen(): boolean | null {
  const { connection } = useConnection();
  const [open, setOpen] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    void anyMemorialOpen(connection).then(
      (answer) => live && setOpen(answer),
      () => undefined
    );
    return () => {
      live = false;
    };
  }, [connection]);
  return open;
}
