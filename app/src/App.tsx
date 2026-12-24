import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AltarPage } from './pages/AltarPage';
import { ArenaPage } from './pages/ArenaPage';
import { FeesPage } from './pages/FeesPage';
import { GuidePage } from './pages/GuidePage';
import { HeroPage } from './pages/HeroPage';
import { MagicShopPage } from './pages/MagicShopPage';
import { MomentSpacePage } from './pages/MomentSpacePage';
import { MomentsPage } from './pages/MomentsPage';
import { NewsPage } from './pages/NewsPage';
import { ShrinePage } from './pages/ShrinePage';
import { WalletContextProvider } from './providers/WalletContextProvider';

function NotFoundPage() {
  return (
    <div className="page-container">
      <section className="hero-panel">
        <h1>Shrine Not Found</h1>
        <p className="hero-panel__subtitle">
          This path is unlit. Return to the Token Shrines directory or open the Demo Altar.
        </p>
        <div className="shrine-card__actions">
          <Link to="/" className="btn btn--primary">
            Token Shrines
          </Link>
          <Link to="/a/demo" className="btn btn--secondary">
            Demo Altar
          </Link>
        </div>
      </section>
    </div>
  );
}

export function App() {
  return (
    <WalletContextProvider>
      <BrowserRouter>
        <Layout>
          <Routes>
            <Route path="/" element={<HeroPage />} />
            <Route path="/arena" element={<ArenaPage />} />
            <Route path="/shop" element={<MagicShopPage />} />
            <Route path="/fees" element={<FeesPage />} />
            <Route path="/guide" element={<GuidePage />} />
            <Route path="/news" element={<NewsPage />} />
            <Route path="/m" element={<MomentsPage />} />
            <Route path="/m/:slug" element={<MomentSpacePage />} />
            <Route path="/s/:mint" element={<ShrinePage />} />
            <Route path="/a" element={<Navigate to="/a/demo" replace />} />
            <Route path="/a/:wallet" element={<AltarPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Layout>
      </BrowserRouter>
    </WalletContextProvider>
  );
}

export default App;
