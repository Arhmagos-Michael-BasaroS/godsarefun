/**
 * Every number of a sale, in ONE place, and one rule for every Temple, Shrine and memorial (freeze v1.16; the amounts wait
 * for Arhmagos's plain yes). The program decides who is paid (`split_price` in programs/shrine/src/math.rs); this file only
 * says the same thing on the page. Whoever changes a share changes it there first, then here.
 */
export const US_PERCENT = 5;
/** The artist's part, and as much again for the keeper. A space that names no keeper is looked after by Us. */
export const EACH_PERCENT = (100 - US_PERCENT) / 2;

/** A share as it is said on a page, out of $100: "$47.50", "$5". */
export const ofHundred = (percent: number): string => `$${Number.isInteger(percent) ? percent : percent.toFixed(2)}`;

/**
 * A memorial's payment goes out at the LATER of two moments: this many days after its sale, and this many days after the
 * memorial opened (MEMORIAL_WAIT_SECONDS and MEMORIAL_FIRST_WEEK_SECONDS in programs/shrine/src/constants.rs).
 */
export const MEMORIAL_WAIT_DAYS = 3;
export const MEMORIAL_FIRST_DAYS = 7;
