import { PROP_SLOT_ORDER, getCosmeticItem, isKnownCosmeticId, type CosmeticItem, type PropSlotId } from '../scene/cosmetics';

/**
 * "Try it on the demo Altar": the shop names a relic or a decoration in the link, and the Altar puts it in its place.
 * Only this visitor's screen changes, like with every other look they try.
 */
export function tryOnHref(slot: PropSlotId, cosmeticId: string): string {
  return `/a/demo?try=${slot}.${cosmeticId}`;
}

/** The piece a link asks for, or null: anyone can write a link, so an unknown place or piece changes nothing. */
export function readTryOn(value: string | null): CosmeticItem | null {
  const [slot, id, more] = (value ?? '').split('.');
  const known = PROP_SLOT_ORDER.find((s) => s === slot);
  return known && id && more === undefined && isKnownCosmeticId(known, id) ? getCosmeticItem(known, id) : null;
}
