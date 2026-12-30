import type { Variants } from "framer-motion";

const ease = [0.2, 0.8, 0.2, 1] as const;

/** Parent of `rise` items: they enter one after another. */
export const stagger: Variants = { hidden: {}, shown: { transition: { staggerChildren: 0.09 } } };

export const rise: Variants = {
  hidden: { opacity: 0, y: 36 },
  shown: { opacity: 1, y: 0, transition: { duration: 0.7, ease } },
};

/** Spread on a motion element to play it once, when it scrolls into view. */
export const onView = { initial: "hidden", whileInView: "shown", viewport: { once: true, amount: 0.25 } } as const;
