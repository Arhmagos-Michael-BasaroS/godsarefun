import { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildPlainXCaption,
  buildShareUrl,
  FLEX_BADGES,
  renderShareCardToCanvas,
  type FlexBadgeId,
  type ShareCardInput,
} from '../lib/shareCard';

export interface ShareCardModalProps {
  open: boolean;
  input: Omit<ShareCardInput, 'badges' | 'refCode'>;
  defaultBadges?: FlexBadgeId[];
  onClose: () => void;
}

export function ShareCardModal({ open, input, defaultBadges = ['altar_owner'], onClose }: ShareCardModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [badges, setBadges] = useState<FlexBadgeId[]>(defaultBadges);
  const [refCode, setRefCode] = useState('');
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);

  const fullInput: ShareCardInput = useMemo(
    () => ({
      ...input,
      badges,
      refCode,
    }),
    [input, badges, refCode]
  );

  useEffect(() => {
    if (!open) return undefined;
    setCopyFeedback(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !canvasRef.current) return;
    renderShareCardToCanvas(canvasRef.current, fullInput);
  }, [open, fullInput]);

  if (!open) return null;

  const toggleBadge = (id: FlexBadgeId) => {
    setBadges((prev) => (prev.includes(id) ? prev.filter((b) => b !== id) : [...prev, id]));
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://godsare.fun';
  const shareUrl = buildShareUrl(origin, input.routePath, refCode);
  const plainCaption = buildPlainXCaption(fullInput, origin);

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `godsarefun-${input.spaceKind}-card.png`;
    a.click();
    setCopyFeedback('Downloaded 1200x630 PNG card.');
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyFeedback(label);
    } catch {
      setCopyFeedback('Clipboard unavailable — copy manually from the preview.');
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel share-modal" role="dialog" aria-modal="true" aria-labelledby="share-card-title">
        <div className="modal-panel__header shop-modal__header">
          <div>
            <span className="eyebrow">X Social Flex Sandbox · 1200×630 PNG</span>
            <h2 id="share-card-title">Pray with Me — Share Card</h2>
          </div>
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="share-modal__canvas-wrap">
          <canvas ref={canvasRef} className="share-modal__canvas" width={1200} height={630} />
        </div>

        <div className="share-modal__controls">
          <div>
            <span className="field-label">Display Role &amp; Community Badges (max 5)</span>
            <div className="split-pills">
              {FLEX_BADGES.map((badge) => {
                const active = badges.includes(badge.id);
                return (
                  <button
                    key={badge.id}
                    type="button"
                    aria-pressed={active}
                    className={`tab-btn tab-btn--sm${active ? ' tab-btn--active' : ''}`}
                    onClick={() => toggleBadge(badge.id)}
                  >
                    {badge.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="shop-form-row">
            <div className="shop-field">
              <label htmlFor="share-ref-input" className="field-label">
                Attribution Tag (?ref=)
              </label>
              <input
                id="share-ref-input"
                type="text"
                maxLength={28}
                className="text-input"
                value={refCode}
                onChange={(e) => setRefCode(e.target.value)}
                placeholder="e.g. your X handle"
              />
            </div>

            <div className="shop-field">
              <span className="field-label">Share URL</span>
              <input type="text" readOnly className="text-input" value={shareUrl} aria-label="Generated share link" />
            </div>
          </div>

          <div className="share-modal__actions">
            <button type="button" className="btn btn--primary" onClick={handleDownloadPng}>
              Download 1200×630 PNG
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => void handleCopyText(plainCaption, 'Copied plain-text X caption.')}
            >
              Copy X Caption
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => void handleCopyText(shareUrl, 'Copied ?ref= share link.')}
            >
              Copy Link
            </button>
          </div>

          {copyFeedback && (
            <p className="quiet-hint" role="status">
              {copyFeedback}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
