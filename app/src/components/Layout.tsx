import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigationType } from 'react-router-dom';
import { CoingeckoCredit } from './AttributionBadge';
import { useWallet } from '@solana/wallet-adapter-react';
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import { shortenAddress } from '../config/solana';
import { DEVNET_LIVE_SPACES, SHRINE_PROGRAM_ID, devnetExplorerUrl } from '../config/shrine';
import { activePlace, navItems } from '../lib/siteNav';
import { Backdrop } from './Backdrop';
import { BrandMark } from './BrandMark';
import { DevnetWalletModal } from './DevnetWalletModal';
import { Tour } from './Tour';
import { PaletteButton, PaletteList } from './PalettePicker';

const TEMPLE_IDS = new Set(DEVNET_LIVE_SPACES.filter((s) => s.kind === 'Temple').map((s) => s.spaceId));
const isTempleId = (spaceId: string) => TEMPLE_IDS.has(spaceId);

interface LayoutProps {
  children: ReactNode;
}

export function Layout({ children }: LayoutProps) {
  const { publicKey } = useWallet();
  const { pathname, hash } = useLocation();
  const [walletHelperOpen, setWalletHelperOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const wallet = publicKey?.toBase58();
  const altarPath = wallet ? `/a/${wallet}` : '/a/demo';
  const items = navItems();
  const here = activePlace(pathname, hash, isTempleId);

  // A new page starts at its top. "Back" keeps the place the browser remembers, and a #section finds its own.
  const how = useNavigationType();
  useEffect(() => {
    if (how === 'PUSH' && !window.location.hash) window.scrollTo(0, 0);
  }, [pathname, how]);

  // A new page closes the phone menu; so does Escape.
  useEffect(() => setMenuOpen(false), [pathname, hash]);
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  const openGuide = () => {
    setMenuOpen(false);
    setWalletHelperOpen(true);
  };

  const links = (where: string) =>
    items.map((item) => (
      <Link
        key={`${where}-${item.place}`}
        to={item.to}
        className={`site-nav__link${here === item.place ? ' is-active' : ''}`}
        aria-current={here === item.place ? 'page' : undefined}
      >
        {item.label}
      </Link>
    ));

  return (
    <div className="app-shell">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <Backdrop />

      <header className="site-header">
        <div className="site-header__inner">
          <div className="site-header__brand">
            <Link to="/" className="site-brand" aria-label="godsare.fun, home">
              <BrandMark size={30} />
              <span className="site-brand__name">godsare.fun</span>
            </Link>
            <span className="pill pill--devnet site-header__devnet" title="Solana Devnet only: test coins, no real money">
              DEVNET<span className="site-header__long">&nbsp;ONLY</span>
            </span>
          </div>

          <nav className="site-nav" aria-label="Primary">
            {links('top')}
          </nav>

          <div className="site-header__actions">
            <button type="button" className="btn btn--ghost btn--sm site-header__guide" data-tour="faucet" onClick={openGuide}>
              Devnet guide<span className="site-header__long">&amp; faucet</span>
            </button>
            <PaletteButton />
            <WalletMultiButton />
            <button
              type="button"
              className="site-menu-button"
              aria-expanded={menuOpen}
              aria-controls="site-menu"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              onClick={() => setMenuOpen((v) => !v)}
            >
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                {menuOpen ? (
                  <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                ) : (
                  <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                )}
              </svg>
            </button>
          </div>
        </div>

        {menuOpen && (
          <div id="site-menu" className="site-menu">
            <nav className="site-menu__nav" aria-label="Primary">
              {links('menu')}
            </nav>
            <button type="button" className="btn btn--ghost site-menu__guide" onClick={openGuide}>
              Devnet guide &amp; faucet
            </button>
            <PaletteList />
            <p className="site-menu__note">
              <span className="pill pill--devnet">Devnet</span> Test coins, no real money.
            </p>
          </div>
        )}
      </header>

      <main id="main" className="main-content" tabIndex={-1}>
        {children}
      </main>

      <footer className={`site-footer${here === 'shop' ? ' site-footer--slim' : ''}`}>
        <div className="site-footer__grid">
          <div className="site-footer__about">
            <Link to="/" className="site-brand">
              <BrandMark size={26} />
              <span className="site-brand__name">godsare.fun</span>
            </Link>
            <p>Every Solana token has a Shrine. Read its Omens, light a lantern, and keep your relics on My Altar.</p>
            <p className="site-footer__devnet">
              <span className="pill pill--devnet">Devnet</span> Test coins, no real money.
            </p>
            <p className="site-footer__contact">
              Contact: <a href="mailto:metaverse@michaelism.org">metaverse@michaelism.org</a>
            </p>
          </div>

          <nav className="site-footer__col" aria-label="Explore">
            <h2>Explore</h2>
            <ul>
              <li><Link to="/#temples">Temples</Link></li>
              <li><Link to="/#shrines">Shrines</Link></li>
              <li><Link to="/arena">The God Arena</Link></li>
              <li><Link to="/shop">Open Magic Shop</Link></li>
              <li><Link to="/m">Moments &amp; Memorials</Link></li>
              <li><Link to="/#altars">Altars</Link></li>
              <li><Link to={altarPath}>My Altar{wallet ? ` (${shortenAddress(wallet, 3, 3)})` : ''}</Link></li>
              {wallet && <li><Link to="/a/demo">Demo Altar</Link></li>}
            </ul>
          </nav>

          <nav className="site-footer__col" aria-label="Learn">
            <h2>Learn</h2>
            <ul>
              <li><Link to="/guide">Guide</Link></li>
              <li><Link to="/news">News</Link></li>
              <li><Link to="/fees">What We take</Link></li>
              <li>
                <button type="button" className="site-footer__link-button" data-tour="faucet" onClick={openGuide}>
                  Devnet guide &amp; faucet
                </button>
              </li>
            </ul>
          </nav>

          <div className="site-footer__col">
            <h2>Data</h2>
            <ul>
              <li>
                <CoingeckoCredit />
              </li>
              <li>Authorities via Solana RPC</li>
              <li>
                <a href={devnetExplorerUrl('address', SHRINE_PROGRAM_ID.toBase58())} target="_blank" rel="noreferrer">
                  Our program on Explorer ↗
                </a>
              </li>
            </ul>
          </div>
        </div>
        <div className="site-footer__base">
          <span>© 2026 godsare.fun</span>
          <span>Spiritual-culture entertainment</span>
        </div>
      </footer>

      <Tour />
      <DevnetWalletModal open={walletHelperOpen} onClose={() => setWalletHelperOpen(false)} />
    </div>
  );
}
