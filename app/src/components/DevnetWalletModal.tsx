import { useCallback, useEffect, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { LAMPORTS_PER_SOL } from '@solana/web3.js';
import { DEVNET_FAUCET_URL, shortenAddress } from '../config/solana';

interface DevnetWalletModalProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Newcomer-friendly devnet wallet helper with wallet selector trigger,
 * Phantom/Solflare/Backpack devnet switch guide, and 1-click devnet faucet airdrop.
 */
export function DevnetWalletModal({ open, onClose }: DevnetWalletModalProps) {
  const { connection } = useConnection();
  const { publicKey, connected, wallet, disconnect } = useWallet();
  const { setVisible } = useWalletModal();

  const [balanceSol, setBalanceSol] = useState<number | null>(null);
  const [loadingBalance, setLoadingBalance] = useState(false);
  const [airdropping, setAirdropping] = useState(false);
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const refreshBalance = useCallback(async () => {
    if (!publicKey) {
      setBalanceSol(null);
      return;
    }
    setLoadingBalance(true);
    try {
      const lamports = await connection.getBalance(publicKey, 'confirmed');
      setBalanceSol(lamports / LAMPORTS_PER_SOL);
    } catch {
      setBalanceSol(null);
    } finally {
      setLoadingBalance(false);
    }
  }, [connection, publicKey]);

  useEffect(() => {
    if (!open) return undefined;
    void refreshBalance();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, refreshBalance]);

  if (!open) {
    return null;
  }

  const handleChooseWallet = () => {
    onClose();
    setVisible(true);
  };

  const handleCopyAddress = async () => {
    if (!publicKey || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(publicKey.toBase58());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setFeedback('Could not copy address automatically.');
    }
  };

  const handleAirdrop = async () => {
    if (!publicKey) return;
    setAirdropping(true);
    setFeedback(null);
    try {
      const sig = await connection.requestAirdrop(publicKey, LAMPORTS_PER_SOL);
      const latest = await connection.getLatestBlockhash('confirmed');
      await connection.confirmTransaction(
        {
          signature: sig,
          blockhash: latest.blockhash,
          lastValidBlockHeight: latest.lastValidBlockHeight,
        },
        'confirmed'
      );
      await refreshBalance();
      setFeedback('Received 1 devnet SOL.');
    } catch {
      setFeedback(
        'Devnet RPC faucet is busy right now. Use the official Solana Faucet link below with your address.'
      );
    } finally {
      setAirdropping(false);
    }
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="devnet-wallet-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-panel__header">
          <div>
            <span className="pill pill--devnet">SOLANA DEVNET ONLY</span>
            <h2 id="devnet-wallet-modal-title" className="modal-title">
              Devnet Wallet &amp; Faucet Helper
            </h2>
          </div>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={onClose}
            aria-label="Close devnet wallet modal"
          >
            Close
          </button>
        </div>

        <p className="hud-copy">
          godsare.fun runs exclusively on Solana Devnet. Test SOL carries zero monetary value.
        </p>

        <section className="mechanic-card">
          <h3>1. Wallet Connection</h3>
          {connected && publicKey ? (
            <div className="wallet-status-stack">
              <div className="wallet-status-row">
                <span>
                  Connected ({wallet?.adapter.name ?? 'Wallet'}):{' '}
                  <code>{shortenAddress(publicKey.toBase58(), 6, 6)}</code>
                </span>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => void handleCopyAddress()}
                >
                  {copied ? 'Copied' : 'Copy Address'}
                </button>
              </div>
              <div className="wallet-status-row">
                <span>
                  Devnet Balance:{' '}
                  <strong>
                    {loadingBalance
                      ? 'Checking...'
                      : balanceSol === null
                        ? 'Unavailable'
                        : `${balanceSol.toFixed(4)} SOL`}
                  </strong>
                </span>
                <div className="helper-box__actions">
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={() => void refreshBalance()}
                    disabled={loadingBalance}
                  >
                    Refresh
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={() => void disconnect()}
                  >
                    Disconnect
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="wallet-status-stack">
              <p className="hud-copy">
                Browsing Token Shrines and reading Omens requires no wallet. Connect Solflare,
                Phantom, or Backpack when you want to light an on-chain lantern or offer a relic.
              </p>
              <button type="button" className="btn btn--primary" onClick={handleChooseWallet}>
                Choose Solana Wallet
              </button>
            </div>
          )}
        </section>

        <section className="mechanic-card">
          <h3>2. Switch Your Wallet to Devnet</h3>
          <ul className="devnet-guide-list">
            <li>
              <strong>Solflare:</strong> Settings → Network → Select <strong>Devnet</strong>.
            </li>
            <li>
              <strong>Phantom:</strong> Settings → Developer Settings → Toggle{' '}
              <strong>Testnet Mode</strong> → Select <strong>Solana Devnet</strong>.
            </li>
            <li>
              <strong>Backpack:</strong> Settings → Solana → RPC Connection →{' '}
              <strong>Devnet</strong>.
            </li>
          </ul>
        </section>

        <section className="mechanic-card">
          <h3>3. Get Free Test SOL</h3>
          <div className="helper-box__actions">
            {connected && publicKey && (
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => void handleAirdrop()}
                disabled={airdropping}
              >
                {airdropping ? 'Requesting 1 Devnet SOL...' : 'Request 1 Devnet SOL'}
              </button>
            )}
            <a
              href={DEVNET_FAUCET_URL}
              target="_blank"
              rel="noreferrer"
              className="btn btn--ghost btn--sm"
            >
              Open Official Solana Faucet ↗
            </a>
          </div>
          {feedback && (
            <p className="status-banner" role="status">
              {feedback}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
