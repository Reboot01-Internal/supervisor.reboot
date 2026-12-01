import { useEffect, useState } from "react";
import { Eye, EyeOff, ArrowUpRight, LoaderCircle, UserRound, LockKeyhole } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth";
import placeholder from "../reboot.JPG";
import logo from "./logo.png";

const AUTH_URL = "https://learn.reboot01.com/api/auth/signin";
const LOCAL_API = import.meta.env.VITE_API_URL || "http://localhost:8080";

function normalizeToken(raw: string) {
  return raw.trim().replace(/^"|"$/g, "");
}

export default function LoginPage({ embedded = false }: { embedded?: boolean }) {
  const nav = useNavigate();
  const auth = useAuth();

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (auth.authenticated) {
      nav(auth.isAdmin ? "/admin" : "/dashboard");
    }
  }, [auth.authenticated, auth.isAdmin, nav]);

  async function onLogin(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      if (!identifier.trim()) throw new Error("Please enter your email or nickname.");
      if (!password.trim()) throw new Error("Please enter your password.");

      // 1) Sign in -> JWT
      const encoded = btoa(`${identifier.trim()}:${password}`);
      const authRes = await fetch(AUTH_URL, {
        method: "POST",
        headers: {
          Authorization: `Basic ${encoded}`,
          "Content-Type": "application/json",
        },
      });

      if (!authRes.ok) throw new Error("Invalid login. Please try again.");

      const raw = await authRes.text();
      const jwt = normalizeToken(raw);

      // 2) Reboot validates the JWT again and Taskflow issues its own HttpOnly session.
      const sessionRes = await fetch(`${LOCAL_API}/auth/session`, {
        method: "POST",
        headers: { Authorization: `Bearer ${jwt}` },
        credentials: "include",
      });
      const session = await sessionRes.json().catch(() => null);
      if (!sessionRes.ok || !session?.role) {
        throw new Error(session?.error || "Your account is not set up in Taskflow yet. Please contact an admin to complete your access.");
      }

      const role = String(session.role).trim().toLowerCase();
      const email = String(session.email || "").trim().toLowerCase();
      const login = String(session.nickname || "").trim();
      auth.setSession({ jwt, email, login, role, displayName: String(session.full_name || "").trim() });

      if (role === "admin") nav("/admin");
      else nav("/dashboard");
    } catch (err: any) {
      setError(err?.message || "Login failed");
    } finally {
      setLoading(false);
    }
  }

  if (embedded) return <div className="embedded-login">
    <form onSubmit={onLogin} className="flow-login-fields" aria-busy={loading}>
      <label className="login-field"><span>Email or nickname</span>
        <span className="flow-login-input"><UserRound size={17} aria-hidden="true" />
          <input type="text" aria-label="Email or nickname" autoComplete="username" autoCapitalize="none" spellCheck={false}
            autoFocus required disabled={loading} placeholder="Your Reboot email or nickname" value={identifier}
            aria-invalid={!!error} aria-describedby={error ? "login-error" : undefined}
            onChange={event => { setIdentifier(event.target.value); if(error) setError(""); }} />
        </span>
      </label>
      <label className="login-field"><span>Password</span>
        <span className="flow-login-input"><LockKeyhole size={17} aria-hidden="true" />
          <input type={showPassword ? "text" : "password"} aria-label="Password" autoComplete="current-password"
            required disabled={loading} placeholder="Your Reboot password" value={password}
            aria-invalid={!!error} aria-describedby={error ? "login-error" : "login-credentials-hint"}
            onChange={event => { setPassword(event.target.value); if(error) setError(""); }} />
          <button type="button" className="flow-login-password-toggle" aria-label={showPassword ? "Hide password" : "Show password"}
            aria-pressed={showPassword} onClick={() => setShowPassword(value => !value)}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button>
        </span>
      </label>
      <span className="flow-login-credentials-hint" id="login-credentials-hint">The same credentials you use on Reboot.</span>
      {error && <div className="flow-login-error" id="login-error" role="alert">{error}</div>}
      <button type="submit" className="flow-login-submit" disabled={loading}>
        <span>{loading ? "Opening your workspace…" : "Enter your workspace"}</span>
        {loading ? <LoaderCircle size={19} className="flow-login-spinner" /> : <ArrowUpRight size={19} />}
      </button>
    </form>
  </div>;

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#f7f8f4] p-4 sm:p-6">
      <div className="pointer-events-none absolute -top-16 -left-24 h-72 w-72 rounded-full bg-[#6d5efc]/15 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -right-20 h-80 w-80 rounded-full bg-[#9a8cff]/20 blur-3xl" />

      <div className="mx-auto grid min-h-[calc(100vh-2rem)] max-w-[1120px] place-items-center">
        <div className="grid w-full grid-cols-1 overflow-hidden rounded-[28px] border border-slate-200/80 bg-white/85 shadow-[0_24px_64px_rgba(15,23,42,0.14)] backdrop-blur-sm lg:grid-cols-[1.15fr_.85fr]">
          <section
            className="relative min-h-[280px] p-6 sm:p-8 lg:min-h-[640px]"
            style={{ backgroundImage: `url(${placeholder})`, backgroundSize: "cover", backgroundPosition: "center" }}
          >
            <div className="absolute inset-0 bg-gradient-to-br from-slate-900/70 via-slate-900/45 to-[#6d5efc]/40" />
            <div className="absolute inset-0 opacity-25" style={{ backgroundImage: "radial-gradient(circle at 1px 1px, rgba(255,255,255,.7) 1px, transparent 0)", backgroundSize: "20px 20px" }} />

            <div className="absolute left-5 top-5 z-10 sm:left-6 sm:top-6">
              <img
                src={logo}
                alt="TaskFlow logo"
                className="h-16 w-auto drop-shadow-[0_18px_30px_rgba(15,23,42,0.22)] sm:h-20"
              />
            </div>

            <div className="absolute bottom-8 left-6 z-10 text-left text-white drop-shadow-[0_12px_24px_rgba(15,23,42,0.28)] sm:bottom-10 sm:left-8">
              <div className="text-[15px] font-bold tracking-[-0.02em] text-white/88 sm:text-[17px]">
                Welcome to
              </div>
              <div className="mt-1 text-[30px] font-black tracking-[-0.05em] sm:text-[38px]">
                TaskFlow
              </div>
            </div>

            {/* <div className="relative z-10 flex h-full flex-col justify-between">
              <div className="inline-flex w-fit items-center gap-2 rounded-full border border-white/30 bg-white/20 px-3 py-1.5 text-[12px] font-extrabold text-white backdrop-blur-md">
                <span className="h-2 w-2 rounded-full bg-[#b7adff]" />
                TaskFlow Workspace
              </div>

              <div className="max-w-[420px]">
                <h2 className="text-[34px] font-black leading-[1.05] tracking-[-0.03em] text-white sm:text-[42px]">
                  Manage Boards.
                  <br />
                  Track Progress.
                </h2>
                <p className="mt-3 text-[14px] font-semibold text-white/90 sm:text-[15px]">
                  One clean workspace for admins, supervisors, and talents.
                </p>
              </div>
            </div> */}
          </section>

          <section className="grid place-items-center p-6 sm:p-8 lg:p-10">
            <div className="w-full max-w-[360px]">
              <div className="mb-5">
                <h1 className="text-[32px] font-black tracking-[-0.03em] text-slate-900">Sign In</h1>
                <p className="mt-1 text-[14px] font-semibold text-slate-500">
                  Enter your nickname or email to continue.
                </p>
              </div>

              <form onSubmit={onLogin} className="space-y-3">
                <input
                  type="text"
                  aria-label="Email or nickname" autoComplete="username" placeholder="Email or Nickname"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="w-full h-[48px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm font-semibold text-slate-900 outline-none transition focus:border-[#6d5efc]/35 focus:bg-white focus:ring-4 focus:ring-[#6d5efc]/12"
                />

                <input
                  type="password"
                  aria-label="Password" autoComplete="current-password" placeholder="Password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full h-[48px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm font-semibold text-slate-900 outline-none transition focus:border-[#6d5efc]/35 focus:bg-white focus:ring-4 focus:ring-[#6d5efc]/12"
                />

                {error ? (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] font-semibold text-rose-700">
                    {error}
                  </div>
                ) : null}

                <button
                  className="mt-1 h-[48px] w-full rounded-xl bg-[#6d5efc] text-white font-extrabold transition hover:bg-[#5f50f6] disabled:cursor-not-allowed disabled:opacity-70"
                  disabled={loading}
                >
                  {loading ? "Signing in..." : "Sign In"}
                </button>
              </form>

              {/* <div className="mt-6 border-t border-slate-200 pt-4 text-center text-xs font-semibold text-slate-400">
                © {new Date().getFullYear()} TaskFlow
              </div> */}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
