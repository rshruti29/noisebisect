import type { Variants } from "framer-motion";

export const ease = [0.22, 1, 0.36, 1] as const;

/** Parent of `rise` items: they enter one after another. */
export const stagger: Variants = { hidden: {}, shown: { transition: { staggerChildren: 0.06 } } };

export const rise: Variants = {
  hidden: { opacity: 0, y: 32 },
  shown: { opacity: 1, y: 0, transition: { duration: 0.7, ease } },
};

/** Spread on a motion element to play it once, when it scrolls into view. */
export const onView = { initial: "hidden", whileInView: "shown", viewport: { once: true, amount: 0.2 } } as const;
