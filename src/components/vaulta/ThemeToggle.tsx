import { Moon, Sun } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { flushSync } from "react-dom";
import { useAppState } from "@/state/AppState";
import { cn } from "@/lib/utils";

interface ThemeToggleProps {
  className?: string;
}

type ViewTransitionDocument = Document & {
  startViewTransition?: (callback: () => void) => { ready: Promise<void> };
};

export const ThemeToggle = ({ className }: ThemeToggleProps) => {
  const { state, toggleTheme } = useAppState();
  const isDark = state.theme === "dark";

  const handleToggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    const doc = document as ViewTransitionDocument;
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    // No View Transitions support (or reduced motion): just flip the theme.
    if (prefersReduced || typeof doc.startViewTransition !== "function") {
      toggleTheme();
      return;
    }

    // Circular reveal that radiates from the toggle button.
    const x = e.clientX;
    const y = e.clientY;
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );

    const transition = doc.startViewTransition(() => {
      flushSync(() => toggleTheme());
    });

    transition.ready.then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${endRadius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 480,
          easing: "cubic-bezier(0.4, 0, 0.2, 1)",
          pseudoElement: "::view-transition-new(root)",
        },
      );
    });
  };

  return (
    <button
      onClick={handleToggle}
      aria-label="Toggle theme"
      className={cn(
        "relative inline-flex h-9 w-16 items-center rounded-full border border-border bg-muted/60 p-1 transition-colors hover:bg-muted",
        className,
      )}
    >
      <motion.div
        layout
        transition={{ type: "spring", stiffness: 500, damping: 30 }}
        className={cn(
          "flex h-7 w-7 items-center justify-center rounded-full bg-card shadow-md",
          isDark ? "ml-auto" : "",
        )}
      >
        <AnimatePresence mode="wait" initial={false}>
          {isDark ? (
            <motion.span
              key="moon"
              initial={{ rotate: -90, opacity: 0, scale: 0.6 }}
              animate={{ rotate: 0, opacity: 1, scale: 1 }}
              exit={{ rotate: 90, opacity: 0, scale: 0.6 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="flex items-center justify-center"
            >
              <Moon className="h-4 w-4 text-primary" />
            </motion.span>
          ) : (
            <motion.span
              key="sun"
              initial={{ rotate: 90, opacity: 0, scale: 0.6 }}
              animate={{ rotate: 0, opacity: 1, scale: 1 }}
              exit={{ rotate: -90, opacity: 0, scale: 0.6 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="flex items-center justify-center"
            >
              <Sun className="h-4 w-4 text-primary" />
            </motion.span>
          )}
        </AnimatePresence>
      </motion.div>
    </button>
  );
};
