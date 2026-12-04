import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  isValidSolanaAddress,
  SAMPLE_TOKEN_SHRINES,
  shortenAddress,
} from '../config/solana';

export function HeroPage() {
  const navigate = useNavigate();
  const [mintInput, setMintInput] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleOpenShrine = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const candidate = mintInput.trim();
    if (!isValidSolanaAddress(candidate)) {
      setErrorMessage(
        'Enter a valid Solana token mint address (32–44 base58 characters, no spaces).'
      );
      return;
    }
    setErrorMessage(null);
    navigate(`/s/${candidate}`);
  };

  return (
    <div className="page-container">
      <section className="hero-panel">
        <div className="hero-panel__badge">Pray. Collect. Flex. · Solana Devnet</div>
        <h1 className="hero-panel__title">
          Read the Omens before you enter. Every Solana token has a Shrine.
        </h1>
        <p className="hero-panel__subtitle">
          Browse live Token Shrines with plain-English Omens drawn from market structure and
          on-chain authorities, light a daily prayer lantern, make an offering, and arrange relics
          on My Altar — no wallet required to explore.
        </p>

        <form className="mint-search" onSubmit={handleOpenShrine} noValidate>
          <label htmlFor="token-mint-input" className="sr-only">
            Paste any Solana token address
          </label>
          <input
            id="token-mint-input"
            type="text"
            className="mint-search__input"
            value={mintInput}
            onChange={(e) => {
              setMintInput(e.target.value);
              if (errorMessage) setErrorMessage(null);
            }}
            placeholder="Paste any Solana token address (e.g. DezXAZ...PB263)"
            spellCheck={false}
            autoComplete="off"
          />
          <button type="submit" className="btn btn--primary">
            Open Shrine
          </button>
        </form>

        {errorMessage && (
          <p className="form-error" role="alert">
            {errorMessage}
          </p>
        )}

        <div className="hero-panel__meta">
          <span className="pill">4 core pillars: Omens · Pray · Offer / Relics · My Altar</span>
          <span className="attribution-badge">Data by Coingecko API · live feed connects in F2</span>
        </div>
      </section>

      <section className="section-block" aria-labelledby="shrines-heading">
        <div className="section-header">
          <div>
            <h2 id="shrines-heading">Featured Token Shrines</h2>
            <p className="section-sub">
              Preview shrines scaffolded for F1. Live Coingecko trending &amp; new pools attach in
              W1/F2.
            </p>
          </div>
          <span className="attribution-badge">Data by Coingecko API · updated —</span>
        </div>

        <div className="shrine-grid">
          {SAMPLE_TOKEN_SHRINES.map((shrine) => (
            <article key={shrine.mint} className="shrine-card">
              <div className="shrine-card__top">
                <span className={`mood-dot mood-dot--${shrine.mood}`} aria-hidden="true" />
                <span className="shrine-card__symbol">${shrine.symbol}</span>
                <span className="pill pill--subtle">Token Shrine</span>
              </div>
              <h3 className="shrine-card__name">{shrine.name}</h3>
              <p className="shrine-card__tagline">{shrine.tagline}</p>
              <code className="mint-chip" title={shrine.mint}>
                {shortenAddress(shrine.mint, 6, 6)}
              </code>
              <div className="shrine-card__actions">
                <Link to={`/s/${shrine.mint}`} className="btn btn--secondary btn--full">
                  Inspect Omens &amp; Enter
                </Link>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
