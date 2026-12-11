import { useMemo, type ReactNode } from 'react';
import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react';
import { WalletModalProvider } from '@solana/wallet-adapter-react-ui';
import { SolflareWalletAdapter } from '@solana/wallet-adapter-solflare';
import '@solana/wallet-adapter-react-ui/styles.css';
import { getRpcEndpoint, SOLANA_NETWORK } from '../config/solana';

interface WalletContextProviderProps {
  children: ReactNode;
}

/**
 * Provides Solana devnet RPC connection and wallet adapters (Solflare + Wallet Standard
 * wallets such as Phantom and Backpack) without locking visitors behind a wallet wall.
 */
export function WalletContextProvider({ children }: WalletContextProviderProps) {
  const endpoint = useMemo(() => getRpcEndpoint(), []);
  const wallets = useMemo(() => [new SolflareWalletAdapter({ network: SOLANA_NETWORK })], []);

  return (
    <ConnectionProvider endpoint={endpoint}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>{children}</WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
