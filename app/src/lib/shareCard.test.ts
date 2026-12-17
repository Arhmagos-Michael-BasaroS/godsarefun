import { describe, expect, it } from 'vitest';
import { buildPlainXCaption, buildShareUrl, FLEX_BADGES, sanitizeRefCode } from './shareCard';

describe('1200x630 Share Card helpers & X plain-text captions', () => {
  it('sanitizes ?ref= codes and builds clean share URLs', () => {
    expect(sanitizeRefCode(' @Arhmagos_01! ')).toBe('Arhmagos_01');
    expect(buildShareUrl('https://godsare.fun/', '/a/demo', '@Michael')).toBe(
      'https://godsare.fun/a/demo?ref=Michael'
    );
    expect(buildShareUrl('https://godsare.fun', 'arena')).toBe('https://godsare.fun/arena');
  });

  it('exposes all 5 canonical Flex Badges including Repost Herald', () => {
    expect(FLEX_BADGES.map((b) => b.id)).toEqual([
      'temple_keeper',
      'shrine_keeper',
      'shop_owner',
      'altar_owner',
      'repost_herald',
    ]);
  });

  it('generates plain-text X captions <= 280 chars without Markdown bold markers', () => {
    const caption = buildPlainXCaption({
      spaceKind: 'altar',
      title: 'My Devnet Altar',
      subtitle: 'Kept Metaplex Core relics and daily vigil streak',
      statPrimaryLabel: 'Grace Force',
      statPrimaryValue: '1,250 GGF',
      statSecondaryLabel: 'Astral Tier',
      statSecondaryValue: 'Celestial · 2.4/hr',
      badges: ['altar_owner', 'repost_herald'],
      routePath: '/a/demo',
      refCode: 'arhmagos',
    });

    expect(caption.length).toBeLessThanOrEqual(280);
    expect(caption).not.toContain('**');
    expect(caption).not.toContain('⛩️');
    expect(caption).toContain('?ref=arhmagos');
  });
});
