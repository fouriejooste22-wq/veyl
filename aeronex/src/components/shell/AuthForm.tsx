"use client";
import { useState } from "react";
import Link from "next/link";
import { Logo } from "./Logo";
import { api } from "@/lib/client";
import { Notice } from "../ui";

export function AuthForm({ mode, signupAllowed = true }: { mode: "login" | "register"; signupAllowed?: boolean }) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      await api(`/api/auth/${mode}`, { json: mode === "login" ? { email, password } : { email, name, password } });
      window.location.href = "/";
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  return (
    <div className="relative grid min-h-screen place-items-center overflow-hidden px-4">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,#0e2a45_0%,transparent_60%),radial-gradient(ellipse_at_bottom_right,#0b2236_0%,transparent_55%)]" />
      <svg className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.07]" aria-hidden>
        <defs><pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse"><path d="M48 0H0V48" fill="none" stroke="#38bdf8" strokeWidth="0.6" /></pattern></defs>
        <rect width="100%" height="100%" fill="url(#grid)" />
      </svg>
      <form onSubmit={submit} className="panel relative w-full max-w-[400px] p-7">
        <Logo />
        <h1 className="mt-6 text-[17px] font-semibold">{mode === "login" ? "Sign in to Flight Operations" : "Create your pilot account"}</h1>
        <p className="mt-1 text-[12.5px] text-ink-3">{mode === "login" ? "Your plans, aircraft and simulator logbook are stored on this AERONEX server." : "Accounts are local to this AERONEX server. Passwords are stored as salted scrypt hashes."}</p>
        <div className="mt-5 space-y-3">
          {mode === "register" && (
            <label className="block"><span className="label">Name</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required /></label>
          )}
          <label className="block"><span className="label">Email</span><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required /></label>
          <label className="block"><span className="label">Password</span><input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={mode === "register" ? 8 : undefined} required /></label>
        </div>
        {err && <Notice kind="error" className="mt-4">{err}</Notice>}
        <button className="btn-primary mt-5 w-full py-2" disabled={busy}>{busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}</button>
        <p className="mt-4 text-center text-[12.5px] text-ink-3">
          {mode === "login" ? (signupAllowed ? <>New to AERONEX? <Link className="text-cyan hover:underline" href="/register">Create an account</Link></> : "Sign-up is disabled on this server.") : <>Already registered? <Link className="text-cyan hover:underline" href="/login">Sign in</Link></>}
        </p>
        <p className="mt-5 border-t border-line pt-3 text-center text-[10.5px] text-ink-3">For flight simulation only. Not approved for real-world flight planning or navigation.</p>
      </form>
    </div>
  );
}
