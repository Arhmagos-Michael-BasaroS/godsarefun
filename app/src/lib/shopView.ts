/**
 * How the visitor likes the Magic Shop on a computer (only on their screen):
 *   wide      it fills the window, and one shelf at a time stands right of the stage
 *   compact   it stands in the middle, small, with all shelves right of the stage under each other
 */
export type ShopView = 'wide' | 'compact';
const KEY = 'gaf.shop-view';

export function readShopView(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): ShopView {
  try {
    return storage?.getItem(KEY) === 'compact' ? 'compact' : 'wide';
  } catch {
    return 'wide';
  }
}

export function saveShopView(view: ShopView, storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage): void {
  try {
    storage?.setItem(KEY, view);
  } catch {
    // A private window may refuse storage; the view still changes for this visit.
  }
}
