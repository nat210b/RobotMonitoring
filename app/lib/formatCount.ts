const fullCount = new Intl.NumberFormat("en-US");

/** Every digit, with separators ("12,345"): never abbreviated, since a touch screen can't hover to reveal the rest. */
export const formatCount = (n: number) => fullCount.format(n);
