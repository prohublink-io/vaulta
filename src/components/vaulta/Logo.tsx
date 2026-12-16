import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { BRAND_NAME } from "@/lib/brand";

interface LogoProps {
  size?: number;
  showWordmark?: boolean;
  className?: string;
  animate?: boolean;
}

/**
 * Brand mark: a building logo that swaps with the theme — a near-black building
 * on light backgrounds, white on dark. Both are transparent PNGs cut from the
 * same artwork, so they register identically.
 */
export const Logo = ({
  size = 32,
  showWordmark = true,
  className,
  animate = true,
}: LogoProps) => {
  return (
    <div className={cn("flex items-center gap-2 text-foreground", className)}>
      <motion.div
        initial={animate ? { opacity: 0, scale: 0.85 } : false}
        animate={animate ? { opacity: 1, scale: 1 } : false}
        transition={{ duration: 0.5, ease: [0.34, 1.56, 0.64, 1] }}
        className="shrink-0"
        style={{ height: size }}
        aria-label={`${BRAND_NAME} logo`}
      >
        <img
          src="/logo-light.png"
          alt=""
          aria-hidden
          style={{ height: size }}
          className="block w-auto dark:hidden"
        />
        <img
          src="/logo-dark.png"
          alt=""
          aria-hidden
          style={{ height: size }}
          className="hidden w-auto dark:block"
        />
      </motion.div>
      {showWordmark && (
        <motion.span
          initial={animate ? { opacity: 0, x: -6 } : false}
          animate={animate ? { opacity: 1, x: 0 } : false}
          transition={{ duration: 0.4, delay: 0.25 }}
          className="font-display text-[1.05rem] font-bold leading-none tracking-tight text-foreground sm:text-[1.35rem]"
          style={{ letterSpacing: "-0.02em" }}
        >
          {BRAND_NAME}
        </motion.span>
      )}
    </div>
  );
};
