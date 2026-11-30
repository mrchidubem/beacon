// The prototype's router: each screen has a plain #name. No name opens the canvas of every screen.
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { Canvas } from "./canvas";
import { Changes, Board, Dependencies, Heartbeats, Journey, Monitor, NewMonitor } from "./s-monitors";
import { Channels, Deliveries, Escalation, Incident, Incidents, Maintenance, OnCall, Postmortem } from "./s-incidents";
import { Embeds, StatusIncident, StatusPage, StatusPages } from "./s-status";
import { Account, Audit, Billing, Developers, Emails, NotFound, Reports, Team, Watcher } from "./s-org";
import { Home, PageAlert, Pricing, SignIn, Welcome } from "./s-public";

const SCREENS = {
  canvas: Canvas, home: Home, pricing: Pricing, signin: SignIn, welcome: Welcome,
  board: Board, monitor: Monitor, "new-monitor": NewMonitor, journey: Journey, heartbeats: Heartbeats, dependencies: Dependencies, changes: Changes,
  incident: Incident, "page-alert": PageAlert, incidents: Incidents, postmortem: Postmortem, oncall: OnCall, escalation: Escalation,
  status: StatusPage, "status-incident": StatusIncident, "status-pages": StatusPages, embeds: Embeds, emails: Emails,
  reports: Reports, team: Team, channels: Channels, deliveries: Deliveries, maintenance: Maintenance, developers: Developers, billing: Billing, audit: Audit, account: Account, watcher: Watcher, notfound: NotFound,
};

const current = () => {
  const h = window.location.hash.slice(1);
  if (!h) return "canvas";
  if (h.startsWith("home-")) return h; // a section of the landing page
  return h in SCREENS ? h : "notfound";
};

function Router() {
  const [name, setName] = useState(current);
  useEffect(() => {
    const on = () => {
      const next = current();
      // an in-page section of the landing page scrolls instead of changing screens
      if (next.startsWith("home-")) {
        setName("home");
        requestAnimationFrame(() => document.getElementById(next)?.scrollIntoView({ behavior: "smooth" }));
        return;
      }
      setName(next);
      window.scrollTo(0, 0);
    };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  const Screen = SCREENS[name.startsWith("home-") ? "home" : name] ?? NotFound;
  return <Screen key={name} />;
}

createRoot(document.getElementById("root")).render(<StrictMode><Router /></StrictMode>);
