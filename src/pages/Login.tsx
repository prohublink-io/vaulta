import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Logo } from "@/components/vaulta/Logo";
import { BrandLoader } from "@/components/vaulta/BrandLoader";
import { useAppState } from "@/state/AppState";
import { fetchStateFromServer, saveStateToServer } from "@/lib/api";
import { cn } from "@/lib/utils";

type UserKey = "alex" | "veronica";

interface Account {
  user: UserKey;
  name: string;
  email: string;
  pass: string;
}

const ACCOUNTS: Record<string, Account> = {
  "marcus.r@brexledger.com": { user: "alex", name: "Marcus Rashford", email: "marcus.r@brexledger.com", pass: "Marcus2026." },
  "veronica.a@nbai.com": { user: "veronica", name: "Veronica Anderson", email: "veronica.a@nbai.com", pass: "Anderson2026." },
};

const accountFor = (email: string): Account | undefined => ACCOUNTS[email.trim().toLowerCase()];

const passwordKey = (user: UserKey) => `vaulta_password_${user}`;

/** Read the locally-cached custom password (set via Settings or Forgot). */
const getLocalCustomPassword = (user: UserKey): string | null => {
  try { return localStorage.getItem(passwordKey(user)); }
  catch { return null; }
};

/** Cache a custom password locally so subsequent logins don't need a server round-trip. */
const cachePasswordLocally = (user: UserKey, pw: string) => {
  try { localStorage.setItem(passwordKey(user), pw); } catch { /* ignore */ }
};

const Login = () => {
  const navigate = useNavigate();
  const { login } = useAppState();
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [shake, setShake] = useState(false);
  const [entering, setEntering] = useState(false);

  /** Show the branded sign-in loader for ~3s, then enter the dashboard. */
  const enter = (found: Account) => {
    setEntering(true);
    window.setTimeout(() => {
      login(found.user);
      navigate("/dashboard", { replace: true });
    }, 2800);
  };

  // Forgot password flow
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotStep, setForgotStep] = useState<1 | 2>(1);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotNewPw, setForgotNewPw] = useState("");
  const [forgotConfirmPw, setForgotConfirmPw] = useState("");
  const [forgotShowNew, setForgotShowNew] = useState(false);
  const [forgotShowConfirm, setForgotShowConfirm] = useState(false);

  const openForgot = () => {
    setForgotEmail(email.trim().toLowerCase());
    setForgotStep(1);
    setForgotNewPw("");
    setForgotConfirmPw("");
    setForgotShowNew(false);
    setForgotShowConfirm(false);
    setForgotOpen(true);
  };

  const closeForgot = () => {
    setForgotOpen(false);
    setForgotStep(1);
    setForgotEmail("");
    setForgotNewPw("");
    setForgotConfirmPw("");
  };

  const handleForgotContinue = (e: FormEvent) => {
    e.preventDefault();
    if (!accountFor(forgotEmail)) {
      toast.error("No account found with that email address.");
      return;
    }
    setForgotStep(2);
  };

  const handleForgotReset = (e: FormEvent) => {
    e.preventDefault();
    if (forgotNewPw.length < 8) {
      toast.error("Password must be at least 8 characters.");
      return;
    }
    if (forgotNewPw !== forgotConfirmPw) {
      toast.error("Passwords do not match.");
      return;
    }
    const found = accountFor(forgotEmail);
    if (!found) return;
    try {
      localStorage.setItem(passwordKey(found.user), forgotNewPw);
    } catch {
      toast.error("Could not save password. Please try again.");
      return;
    }
    // Sync to server so the new password works on all devices
    saveStateToServer(passwordKey(found.user), { password: forgotNewPw });
    toast.success("Password updated", { description: "You can now log in with your new password." });
    closeForgot();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);

    const fail = () => {
      setLoading(false);
      setShake(true);
      toast.error("Invalid credentials", { description: "Please check your email and password and try again." });
      setTimeout(() => setShake(false), 600);
    };

    const found = accountFor(email);
    if (!found) {
      fail();
      return;
    }

    const enteredPass = pass;

    // ── Check 1: hardcoded default (always works, any device, no server needed) ──
    const isDefault = enteredPass === found.pass;

    // ── Check 2: locally cached custom password (fast, no server needed) ────────
    const localCustom = getLocalCustomPassword(found.user);
    const isLocalCustom = !!localCustom && enteredPass === localCustom;

    if (isDefault || isLocalCustom) {
      enter(found);
      return;
    }

    // ── Check 3: server custom password (new device, nothing cached locally) ────
    // This lets a password changed on one device work on another device.
    const serverData = await fetchStateFromServer(passwordKey(found.user));
    const serverCustom = (serverData as { password?: string } | null)?.password ?? null;
    if (serverCustom) {
      cachePasswordLocally(found.user, serverCustom);
      if (enteredPass === serverCustom) {
        enter(found);
        return;
      }
    }

    // ── All checks failed ────────────────────────────────────────────────────────
    fail();
  };

  return (
    <div className="relative min-h-[100svh] overflow-hidden bg-muted/40">
      <AnimatePresence>
        {entering && <BrandLoader key="signin" label="Signing you in…" />}
      </AnimatePresence>

      {/* Brand bar */}
      <div className="absolute left-0 right-0 top-0 z-10 flex items-center justify-between px-4 py-3.5 sm:px-8 sm:py-5">
        <Logo size={26} showWordmark animate={false} />
      </div>

      <div className="relative z-0 flex min-h-[100svh] items-center justify-center px-4 pb-4 pt-12 sm:px-6 sm:py-20">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className={cn(
            "w-full max-w-[360px] overflow-hidden rounded-2xl border border-border bg-card shadow-[0_2px_8px_-2px_hsl(240_20%_12%/0.06),0_24px_48px_-16px_hsl(240_20%_12%/0.12)] sm:max-w-[420px]",
            shake && "animate-shake",
          )}
        >
          <div className="px-5 pb-8 pt-5 sm:px-8 sm:pt-8 sm:pb-10">
            <h1 className="font-display text-[1.375rem] font-semibold tracking-tight text-foreground sm:text-[1.625rem]">
              Log in
            </h1>

            <form onSubmit={handleSubmit} className="mt-4 space-y-3 sm:mt-6 sm:space-y-4">
              <div className="space-y-1">
                <Label htmlFor="email" className="text-[12.5px] font-medium text-foreground/80">
                  Email
                </Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-10 rounded-lg border-border bg-muted/40 px-3.5 text-[14.5px] focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-offset-0 sm:h-11 sm:text-[15px]"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="pass" className="text-[12.5px] font-medium text-foreground/80">
                  Password
                </Label>
                <div className="relative">
                  <Input
                    id="pass"
                    type={showPass ? "text" : "password"}
                    autoComplete="current-password"
                    value={pass}
                    onChange={(e) => setPass(e.target.value)}
                    className="h-10 rounded-lg border-border bg-muted/40 px-3.5 pr-11 text-[14.5px] focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-offset-0 sm:h-11 sm:text-[15px]"
                    required
                  />
                  <button
                    type="button"
                    aria-label={showPass ? "Hide password" : "Show password"}
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:h-9 sm:w-9"
                  >
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={openForgot}
                  className="text-[12.5px] font-medium text-foreground/70 hover:text-foreground hover:underline"
                >
                  Forgot password?
                </button>
              </div>

              <Button
                type="submit"
                disabled={loading}
                className="h-10 w-full rounded-full bg-foreground text-[15px] font-semibold text-background hover:bg-foreground/90 disabled:opacity-70 sm:h-11 sm:text-base"
              >
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Logging in…
                  </>
                ) : (
                  "Log in"
                )}
              </Button>
            </form>
          </div>
        </motion.div>
      </div>

      {/* Forgot password dialog */}
      <Dialog open={forgotOpen} onOpenChange={(open) => { if (!open) closeForgot(); }}>
        <DialogContent className="sm:max-w-sm">
          {forgotStep === 1 ? (
            <>
              <DialogHeader>
                <DialogTitle>Reset password</DialogTitle>
                <DialogDescription>
                  Enter the email address associated with your account.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleForgotContinue} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="forgot-email">Email address</Label>
                  <Input
                    id="forgot-email"
                    type="email"
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    autoComplete="email"
                    required
                  />
                </div>
                <DialogFooter className="gap-2 sm:gap-2">
                  <Button type="button" variant="ghost" onClick={closeForgot}>Cancel</Button>
                  <Button type="submit" className="bg-gradient-primary shadow-glow">Continue</Button>
                </DialogFooter>
              </form>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>Set new password</DialogTitle>
                <DialogDescription>
                  Choose a new password for{" "}
                  <span className="font-medium text-foreground">{forgotEmail}</span>.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleForgotReset} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="forgot-new">New password</Label>
                  <div className="relative">
                    <Input
                      id="forgot-new"
                      type={forgotShowNew ? "text" : "password"}
                      value={forgotNewPw}
                      onChange={(e) => setForgotNewPw(e.target.value)}
                      placeholder="At least 8 characters"
                      autoComplete="new-password"
                      required
                    />
                    <button
                      type="button"
                      aria-label={forgotShowNew ? "Hide" : "Show"}
                      onClick={() => setForgotShowNew((v) => !v)}
                      className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      {forgotShowNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="forgot-confirm">Confirm new password</Label>
                  <div className="relative">
                    <Input
                      id="forgot-confirm"
                      type={forgotShowConfirm ? "text" : "password"}
                      value={forgotConfirmPw}
                      onChange={(e) => setForgotConfirmPw(e.target.value)}
                      placeholder="Repeat new password"
                      autoComplete="new-password"
                      required
                    />
                    <button
                      type="button"
                      aria-label={forgotShowConfirm ? "Hide" : "Show"}
                      onClick={() => setForgotShowConfirm((v) => !v)}
                      className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      {forgotShowConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <DialogFooter className="gap-2 sm:gap-2">
                  <Button type="button" variant="ghost" onClick={() => setForgotStep(1)}>Back</Button>
                  <Button type="submit" className="bg-gradient-primary shadow-glow">Update password</Button>
                </DialogFooter>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Login;
