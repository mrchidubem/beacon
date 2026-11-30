// Beacon's web app. Every screen has a real address; screens under /o/<organisation> first prove the visitor
// is signed in and belongs to it. Public status pages live at /s/<page>; one-click interactive demo lives at /demo.
import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { match, useLocation } from "./lib";
import { Board, Changes, Dependencies, Journey, Monitor, MonitorForm } from "./s-monitors";
import { HeartbeatsPage, MaintenancePage, PostmortemEditor, PostmortemsPage, ReportsPage } from "./s-watch";
import { Channels, Deliveries, Incident, Incidents, PageAlert } from "./s-incidents";
import { AckPage, Escalation, OnCall } from "./s-oncall";
import { Forgot, Invite, Reset } from "./s-access";
import { Embeds, StatusHistory, StatusPage, StatusPages, SubscribeConfirm, Unsubscribe } from "./s-status";
import { Account, Audit, Billing, Developers, Emails, Team } from "./s-org";
import { AppHome, DemoLaunch, Home, NotFound, Pricing, SignIn, Watcher, Welcome } from "./s-public";
import { applyDomTheme, Confirms, Loading, OrgShell, Toasts, useTheme } from "./ui";

const BookHome = lazy(() => import("./s-book").then((m) => ({ default: m.BookHome })));
const BookPart = lazy(() => import("./s-book").then((m) => ({ default: m.BookPart })));
const BookStory = lazy(() => import("./s-book").then((m) => ({ default: m.BookStory })));

const PUBLIC = [
  ["/", Home],
  ["/demo", DemoLaunch],
  ["/pricing", Pricing],
  ["/signin", () => <SignIn mode="in" />],
  ["/signup", () => <SignIn mode="up" />],
  ["/watcher", Watcher],
  ["/app", AppHome],
  ["/s/:slug", StatusPage],
  ["/s/:slug/history", StatusHistory],
  ["/s/:slug/incidents/:n", StatusHistory],
  ["/s/:slug/confirm/:token", SubscribeConfirm],
  ["/s/:slug/unsubscribe/:token", Unsubscribe],
  ["/a/:token", AckPage],
  ["/forgot", Forgot],
  ["/reset/:token", Reset],
  ["/invite/:token", Invite],
];

// first match wins: /monitors/new before /monitors/:id
const ORG = [
  ["/welcome/:org", Welcome],
  ["/o/:org", Board],
  ["/o/:org/monitors/new", MonitorForm],
  ["/o/:org/monitors/:id", Monitor],
  ["/o/:org/monitors/:id/edit", MonitorForm],
  ["/o/:org/journeys", Journey],
  ["/o/:org/heartbeats", HeartbeatsPage],
  ["/o/:org/dependencies", Dependencies],
  ["/o/:org/changes", Changes],
  ["/o/:org/incidents", Incidents],
  ["/o/:org/incidents/:n", Incident],
  ["/o/:org/incidents/:n/page", PageAlert],
  ["/o/:org/incidents/:n/postmortem", PostmortemEditor],
  ["/o/:org/postmortems", PostmortemsPage],
  ["/o/:org/oncall", OnCall],
  ["/o/:org/status-pages", StatusPages],
  ["/o/:org/embeds", Embeds],
  ["/o/:org/reports", ReportsPage],
  ["/o/:org/settings/team", Team],
  ["/o/:org/settings/channels", Channels],
  ["/o/:org/settings/deliveries", Deliveries],
  ["/o/:org/settings/emails", Emails],
  ["/o/:org/settings/escalation", Escalation],
  ["/o/:org/settings/maintenance", MaintenancePage],
  ["/o/:org/settings/developers", Developers],
  ["/o/:org/settings/billing", Billing],
  ["/o/:org/settings/audit", Audit],
  ["/o/:org/settings/account", Account],
  ["/o/:org/book", BookHome],
  ["/o/:org/book/stories/:story", BookStory],
  ["/o/:org/book/:part", BookPart],
];

function Router() {
  useTheme();
  const path = useLocation().split("?")[0].replace(/\/+$/, "") || "/";
  for (const [pattern, Screen] of PUBLIC) {
    const p = match(pattern, path);
    if (p) return <Screen key={pattern} {...p} />;
  }
  for (const [pattern, Screen] of ORG) {
    const p = match(pattern, path);
    if (p) {
      return (
        <OrgShell key={p.org} slug={p.org} fallback={<NotFound />}>
          <Suspense fallback={<div className="wrap pt-8"><Loading rows={4} /></div>}>
            <Screen key={path} {...p} />
          </Suspense>
        </OrgShell>
      );
    }
  }
  return <NotFound />;
}

applyDomTheme();

let reported = 0;
const report = (message, stack) => {
  if (reported++ >= 5) return;
  fetch("/v1/client-errors", {
    method: "POST",
    keepalive: true,
    headers: { "content-type": "application/json", "x-beacon": "1" },
    body: JSON.stringify({
      message: String(message).slice(0, 500),
      stack: stack ? String(stack).slice(0, 2000) : undefined,
      page: location.pathname.slice(0, 300),
    }),
  }).catch(() => {});
};
addEventListener("error", (e) => report(e.message, e.error?.stack));
addEventListener("unhandledrejection", (e) => report(e.reason?.message ?? e.reason, e.reason?.stack));

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <Router />
    <Toasts />
    <Confirms />
  </StrictMode>,
);
