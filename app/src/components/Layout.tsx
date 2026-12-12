import { useState, type ReactNode } from 'react';
import { CoingeckoCredit } from './AttributionBadge';
import { Link, NavLink } from 'react-router-dom';
import { useWallet } from '@solana/wallet-adapter-react';
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import { shortenAddress } from '../config/solana';
import { DevnetWalletModal } from './DevnetWalletModal';

interface LayoutProps {
  children: ReactNode;
}

export function Layout({ children }: LayoutProps) {
  const { publicKey } = useWallet();
  const [walletHelperOpen, setWalletHelperOpen] = useState(false);
  const altarPath = publicKey ? `/a/${publicKey.toBase58()}` : '/a/demo';

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="top-bar__inner">
          <div className="top-bar__brand">
            <Link to="/" className="brand-link">
              <span aria-hidden="true">⛩️</span>
              <span>godsare.fun</span>
            </Link>
            <span className="pill pill--devnet" title="Solana Devnet cluster only">
              DEVNET ONLY
            </span>
          </div>

          <nav className="top-nav" aria-label="Primary navigation">
            <NavLink
              to="/"
              end
              className={({ isActive }) => `nav-link${isActive ? ' nav-link--active' : ''}`}
            >
              Omens &amp; Shrines
            </NavLink>
            <NavLink
              to={altarPath}
              className={({ isActive }) => `nav-link${isActive ? ' nav-link--active' : ''}`}
            >
              My Altar
              {publicKey ? ` (${shortenAddress(publicKey.toBase58(), 3, 3)})` : ''}
            </NavLink>
          </nav>

          <div className="top-bar__actions">
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => setWalletHelperOpen(true)}
            >
              Devnet Guide &amp; Faucet
            </button>
            <WalletMultiButton />
          </div>
        </div>
      </header>

      <main className="main-content">{children}</main>

      <footer className="site-footer">
        <div className="site-footer__inner">
          <span>Spiritual-culture entertainment · Devnet only, no real money</span>
          <span>
            <CoingeckoCredit /> · Authorities via Solana RPC
          </span>
        </div>
      </footer>

      <DevnetWalletModal open={walletHelperOpen} onClose={() => setWalletHelperOpen(false)} />
    </div>
  );
}
