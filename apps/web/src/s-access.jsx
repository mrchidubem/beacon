// Password recovery, password reset links, and workspace invitation acceptance.
import { useEffect, useState } from "react";
import { api, ApiError, navigate, useAction, useLoad } from "./lib";
import { Field, forgetMe, Label, Loading, Problem, ThemeToggle, Wordmark } from "./ui";

function Plain({ title, lead, children }) {
  useEffect(() => void (document.title = `${title} · Beacon`), [title]);
  return (
    <div className="min-h-svh flex flex-col px-5 py-6 sm:px-10">
      <div className="flex items-center justify-between">
        <a href="/"><Wordmark /></a>
        <ThemeToggle className="size-9!" />
      </div>
      <main className="my-auto w-full max-w-[410px] self-center py-12">
        <div className="sheet p-6 sm:p-7">
          <h1 className="h-title text-[27px]">{title}</h1>
          {lead && <p className="mt-2 text-[14px] leading-[1.55] text-ink-2">{lead}</p>}
          {children}
        </div>
      </main>
    </div>
  );
}

export function Forgot() {
  const [email, setEmail] = useState("");
  const [done, setDone] = useState(false);
  const send = useAction(async () => {
    await api.post("/v1/password/forgot", { email: email.trim() });
    setDone(true);
  });
  return (
    <Plain title="Forgot your password?" lead="Enter your email. If it has a Beacon account, we'll send a link to choose a new password.">
      {done ? (
        <div className="mt-6 rounded-[9px] border border-line bg-grid p-4 rise" role="status">
          <p className="text-[14.5px]">If an account uses <span className="font-[620] break-all">{email.trim()}</span>, a link is on its way. It works once, for 30 minutes.</p>
          <p className="mt-2 text-[13px] text-muted">Nothing after a few minutes? Check spam, then try again.</p>
        </div>
      ) : (
        <form className="mt-6 grid gap-4" onSubmit={(e) => { e.preventDefault(); send.run(); }}>
          <Field label="Work email"><input className="field" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" /></Field>
          <button className="btn btn-lg" disabled={send.busy}>{send.busy ? "Sending…" : "Send me a link"}</button>
          <Problem error={send.error} />
        </form>
      )}
      <p className="mt-5 text-[13.5px]"><a href="/signin" className="font-[580] text-brand underline underline-offset-2">Back to sign in</a></p>
    </Plain>
  );
}

export function Reset({ token }) {
  const [f, setF] = useState({ password: "", again: "" });
  const go = useAction(async () => {
    if (f.password !== f.again) throw new Error("The two passwords don't match.");
    forgetMe();
    await api.post("/v1/password/reset", { token, password: f.password });
    navigate("/app");
  });
  const short = go.error instanceof ApiError ? go.error.about("password") : undefined;
  return (
    <Plain title="Choose a new password" lead="You'll be signed in here, and signed out everywhere else.">
      <form className="mt-6 grid gap-4" onSubmit={(e) => { e.preventDefault(); go.run(); }}>
        <Field label="New password" hint="At least 10 characters" error={short}><input className="field" type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required minLength={10} autoComplete="new-password" /></Field>
        <Field label="The same again"><input className="field" type="password" value={f.again} onChange={(e) => setF({ ...f, again: e.target.value })} required autoComplete="new-password" /></Field>
        <button className="btn btn-lg" disabled={go.busy}>{go.busy ? "Saving…" : "Save and sign in"}</button>
        {go.error && !short && <p role="alert" className="text-[13.5px] text-down">{go.error.message} {go.error.status === 404 && <a href="/forgot" className="underline">Ask for a new link</a>}</p>}
      </form>
    </Plain>
  );
}

const ROLE = { admin: "an admin", responder: "a responder", viewer: "a viewer" };

export function Invite({ token }) {
  const inv = useLoad(`/v1/invite/${token}`);
  const [me, setMe] = useState(undefined);
  useEffect(() => void api.get("/v1/me").then(setMe, () => setMe(null)), []);
  const [f, setF] = useState({ name: "", password: "" });
  const accept = useAction(async () => {
    forgetMe();
    const out = await api.post(`/v1/invite/${token}/accept`, me ? {} : { name: f.name.trim(), password: f.password });
    navigate(`/o/${out.org}`);
  });
  const leave = useAction(async () => {
    await api.post("/v1/signout");
    forgetMe();
    setMe(null);
  });
  if (inv.error) return <Plain title="This invitation doesn't work" lead={inv.error.message}><p className="mt-5 text-[14px] text-muted">Ask whoever invited you to send a new one.</p></Plain>;
  if (!inv.data || me === undefined) return <Plain title="An invitation"><Loading rows={2} className="mt-5" /></Plain>;
  const d = inv.data;
  const err = (k) => (accept.error instanceof ApiError ? accept.error.about(k) : undefined);
  return (
    <Plain title={`Join ${d.org.name} on Beacon`} lead={`${d.invited_by ?? "Someone"} invited you as ${ROLE[d.role]}.`}>
      <p className="mt-4 text-[13.5px] text-muted">This invitation is for <span className="font-[600] text-ink break-all">{d.email}</span>.</p>
      {me ? (
        me.email === d.email ? (
          <div className="mt-6 grid gap-3">
            <button className="btn btn-lg" onClick={() => accept.run()} disabled={accept.busy}>{accept.busy ? "Joining…" : `Join ${d.org.name}`}</button>
            <Problem error={accept.error} />
          </div>
        ) : (
          <div className="mt-6 rounded-[9px] border border-line bg-grid p-4">
            <p className="text-[14px]">You're signed in as <span className="font-[600] break-all">{me.email}</span>. Sign out, then accept as {d.email}.</p>
            <button className="btn btn-line mt-3" onClick={() => leave.run()} disabled={leave.busy}>Sign out</button>
          </div>
        )
      ) : d.account_exists ? (
        <div className="mt-6"><a href={`/signin?next=${encodeURIComponent(`/invite/${token}`)}`} className="btn btn-lg w-full">Sign in to accept</a></div>
      ) : (
        <form className="mt-6 grid gap-4" onSubmit={(e) => { e.preventDefault(); accept.run(); }}>
          <Label>Create your account</Label>
          <Field label="Your name" error={err("name")}><input className="field" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required autoComplete="name" /></Field>
          <Field label="Choose a password" hint="At least 10 characters" error={err("password")}><input className="field" type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required minLength={10} autoComplete="new-password" /></Field>
          <button className="btn btn-lg" disabled={accept.busy}>{accept.busy ? "Joining…" : "Create my account and join"}</button>
          {accept.error && !err("name") && !err("password") && <Problem error={accept.error} />}
        </form>
      )}
    </Plain>
  );
}
