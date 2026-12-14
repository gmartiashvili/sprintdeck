"use client";

import { useState, type FormEvent } from "react";

type AuthMode = "login" | "register";

type LoginFormProps = {
  onLogin: (username: string, password: string) => Promise<boolean>;
  onRegister?: (
    username: string,
    password: string,
    options?: { display_name?: string; email?: string }
  ) => Promise<void>;
  initialError?: string;
};

export const LoginForm = ({
  onLogin,
  onRegister,
  initialError = "",
}: LoginFormProps) => {
  const [mode, setMode] = useState<AuthMode>("login");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState(initialError);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isRegister = mode === "register";

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError("");
    setPassword("");
    setConfirmPassword("");
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    const trimmedUsername = username.trim();
    if (!trimmedUsername) {
      setError("Username is required.");
      return;
    }

    if (isRegister) {
      if (trimmedUsername.length < 2) {
        setError("Username must be at least 2 characters.");
        return;
      }
      if (password.length < 4) {
        setError("Password must be at least 4 characters.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Passwords do not match.");
        return;
      }
    }

    setError("");
    setIsSubmitting(true);
    try {
      if (isRegister && onRegister) {
        await onRegister(trimmedUsername, password, {
          display_name: displayName.trim(),
          email: email.trim(),
        });
      } else {
        const ok = await onLogin(trimmedUsername, password);
        if (!ok) {
          setError("Invalid username or password.");
        }
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not reach the server. Please try again."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-6 py-12">
      <div className="pointer-events-none absolute left-0 top-0 h-[460px] w-[460px] -translate-x-1/3 -translate-y-1/3 rounded-full bg-[radial-gradient(circle,_rgba(32,157,215,0.18)_0%,_rgba(117,57,145,0.08)_55%,_transparent_72%)]" />
      <div className="pointer-events-none absolute bottom-0 right-0 h-[520px] w-[520px] translate-x-1/4 translate-y-1/4 rounded-full bg-[radial-gradient(circle,_rgba(117,57,145,0.22)_0%,_rgba(236,173,10,0.08)_55%,_transparent_75%)]" />

      <main className="relative w-full max-w-md overflow-hidden rounded-[28px] border border-[var(--purple-border)] bg-white/90 shadow-[var(--shadow)] backdrop-blur-xl">
        <div className="h-1.5 w-full bg-gradient-to-r from-[var(--accent-yellow)] via-[var(--primary-blue)] to-[var(--secondary-purple)]" />

        <div className="p-9">
          <div className="flex items-center gap-3">
            <span className="h-3 w-3 rounded-full bg-[var(--accent-yellow)]" />
            <h1 className="font-display text-3xl font-semibold tracking-tight text-[var(--navy-dark)]">
              SprintDeck
            </h1>
          </div>
          <p className="mt-2 text-sm font-medium text-[var(--gray-text)]">
            {isRegister
              ? "Create a new workspace account."
              : "Sign in to access your SprintDeck workspace."}
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="username"
                className="block text-xs font-semibold uppercase tracking-[0.18em] text-[var(--gray-text)]"
              >
                Username
              </label>
              <input
                id="username"
                name="username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="Username"
                disabled={isSubmitting}
                className="mt-1.5 w-full rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/50 px-4 py-3 text-sm font-medium text-[var(--navy-dark)] outline-none transition focus:border-[var(--primary-blue)] focus:bg-white focus:ring-2 focus:ring-[#209dd7]/20 disabled:opacity-60"
                required
              />
            </div>

            {isRegister && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="display-name"
                    className="block text-xs font-semibold uppercase tracking-[0.18em] text-[var(--gray-text)]"
                  >
                    Display name
                  </label>
                  <input
                    id="display-name"
                    name="displayName"
                    type="text"
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    placeholder="Optional"
                    disabled={isSubmitting}
                    className="mt-1.5 w-full rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/50 px-3.5 py-2.5 text-sm font-medium text-[var(--navy-dark)] outline-none transition focus:border-[var(--primary-blue)] focus:bg-white focus:ring-2 focus:ring-[#209dd7]/20 disabled:opacity-60"
                  />
                </div>
                <div>
                  <label
                    htmlFor="register-email"
                    className="block text-xs font-semibold uppercase tracking-[0.18em] text-[var(--gray-text)]"
                  >
                    Email
                  </label>
                  <input
                    id="register-email"
                    name="email"
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="Optional"
                    disabled={isSubmitting}
                    className="mt-1.5 w-full rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/50 px-3.5 py-2.5 text-sm font-medium text-[var(--navy-dark)] outline-none transition focus:border-[var(--primary-blue)] focus:bg-white focus:ring-2 focus:ring-[#209dd7]/20 disabled:opacity-60"
                  />
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="password"
                className="block text-xs font-semibold uppercase tracking-[0.18em] text-[var(--gray-text)]"
              >
                Password
              </label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete={isRegister ? "new-password" : "current-password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Password"
                disabled={isSubmitting}
                className="mt-1.5 w-full rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/50 px-4 py-3 text-sm font-medium text-[var(--navy-dark)] outline-none transition focus:border-[var(--primary-blue)] focus:bg-white focus:ring-2 focus:ring-[#209dd7]/20 disabled:opacity-60"
                required
              />
            </div>

            {isRegister && (
              <div>
                <label
                  htmlFor="confirm-password"
                  className="block text-xs font-semibold uppercase tracking-[0.18em] text-[var(--gray-text)]"
                >
                  Confirm password
                </label>
                <input
                  id="confirm-password"
                  name="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="Confirm password"
                  disabled={isSubmitting}
                  className="mt-1.5 w-full rounded-xl border border-[var(--purple-border)] bg-[var(--purple-surface)]/50 px-4 py-3 text-sm font-medium text-[var(--navy-dark)] outline-none transition focus:border-[var(--primary-blue)] focus:bg-white focus:ring-2 focus:ring-[#209dd7]/20 disabled:opacity-60"
                  required
                />
              </div>
            )}

            {error && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="mt-2 w-full rounded-full bg-gradient-to-r from-[var(--purple-deep)] via-[var(--secondary-purple)] to-[var(--purple-bright)] px-5 py-3 text-xs font-semibold uppercase tracking-[0.2em] text-white shadow-[0_10px_24px_rgba(117,57,145,0.28)] transition hover:brightness-110 disabled:opacity-60"
            >
              {isSubmitting
                ? isRegister
                  ? "Creating account..."
                  : "Signing in..."
                : isRegister
                  ? "Create account"
                  : "Sign in"}
            </button>
          </form>

          {onRegister && (
            <div className="mt-5 text-center text-xs text-[var(--gray-text)]">
              {isRegister ? (
                <>
                  Already have an account?{" "}
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => switchMode("login")}
                    className="font-semibold text-[var(--primary-blue)] underline-offset-2 hover:underline disabled:opacity-60"
                  >
                    Sign in
                  </button>
                </>
              ) : (
                <>
                  Need an account?{" "}
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => switchMode("register")}
                    className="font-semibold text-[var(--primary-blue)] underline-offset-2 hover:underline disabled:opacity-60"
                  >
                    Create account
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
