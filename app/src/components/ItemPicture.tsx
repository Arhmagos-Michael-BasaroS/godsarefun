import { useState } from 'react';
import type { ShopItem } from '../lib/magicShop';

/** An item's own picture, or the neutral "no picture" tile. Never another item's picture. */
export function ItemPicture({ item, alt = '' }: { item: Pick<ShopItem, 'pictureUri' | 'picturePending'>; alt?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  // Our studio pictures also exist cut out, so the palette shows behind them. NFT metadata keeps naming the JPEG.
  const uri = item.pictureUri?.replace(/^\/thumbs\/(thumb_\w+)\.jpg$/, '/thumbs/cut/$1.webp');
  if (!uri && item.picturePending) return <span className="picture-pending" />;
  if (!uri || broken === uri) {
    return (
      <span className="no-picture">
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
          <rect x="3.5" y="3.5" width="17" height="17" rx="3" />
          <path d="M3.5 16.5l5-5 4 4 2.5-2.5 5.5 5.5M4 20L20 4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span>No picture</span>
      </span>
    );
  }
  return <img src={uri} alt={alt} loading="lazy" decoding="async" draggable={false} onError={() => setBroken(uri)} />;
}
