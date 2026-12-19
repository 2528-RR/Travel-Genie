import { useEffect, useState, useRef } from "react";
import {
  Search,
  Plus,
  X,
  MapPin,
  LocateFixed,
  Car,
  Footprints,
  Bike,
  Bus,
  ArrowDownUp,
} from "lucide-react";
import {
  request,
  locate,
  native,
  useStore,
  type Trip,
  type Point,
} from "./client";
import { labels } from "./types";
export type Run = (fn: () => Promise<void>) => void;
export function Login({
  run,
  done,
}: {
  run: Run;
  done: (fresh: boolean) => Promise<void>;
}) {
  const [kind, K] = useState("login"),
    [email, E] = useState(""),
    [password, P] = useState(""),
    [id, I] = useState(""),
    [code, C] = useState(""),
    [test, T] = useState(false),
    [wait, W] = useState(0);
  useEffect(() => {
    if (wait) {
      const t = setTimeout(() => W(wait - 1), 1000);
      return () => clearTimeout(t);
    }
  }, [wait]);
  function send() {
    run(async () => {
      const r = await request("auth/begin", { kind, email, password });
      I(r.id);
      T(r.local);
      W(60);
      C("");
    });
  }
  function verify() {
    run(async () => {
      const r = await request("auth/verify", { id, code });
      if (r.reset) {
        K("login");
        P("");
        I("");
        return;
      }
      localStorage.member = "1";
      await done(kind === "signup");
    });
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (id) verify();
        else send();
      }}
    >
      {id ? (
        <>
          <h3>Verify your email</h3>
          <p>
            Enter the six digits for {email}. Codes expire after five minutes.
          </p>
          {test && (
            <div className="notice">
              Local test inbox · No email sent.
              <button
                type="button"
                onClick={() =>
                  run(async () => {
                    const x = await request("auth/inbox/" + id);
                    if (!x.code)
                      throw Error("Check your account or credentials.");
                    C(x.code);
                  })
                }
              >
                Use local code
              </button>
            </div>
          )}
          <label>
            Verification code
            <input
              value={code}
              onChange={(e) => C(e.target.value)}
              pattern="[0-9]{6}"
              required
              inputMode="numeric"
              autoComplete="one-time-code"
            />
          </label>
          <button className="primary wide">Verify</button>
          <button type="button" disabled={wait > 0} onClick={send}>
            Resend {wait || ""}
          </button>{" "}
          <button type="button" onClick={() => I("")}>
            Go back
          </button>
        </>
      ) : (
        <>
          <div className="chips">
            {["login", "signup", "reset"].map((k, i) => (
              <button
                type="button"
                className={kind === k ? "sel" : ""}
                key={k}
                onClick={() => K(k)}
              >
                {["Sign in", "Create account", "Reset"][i]}
              </button>
            ))}
          </div>
          <label>
            Email
            <input
              autoComplete="email"
              type="email"
              required
              value={email}
              onChange={(e) => E(e.target.value)}
            />
          </label>
          <label>
            {kind === "reset" ? "New password" : "Password"}
            <input
              placeholder="At least 10 characters"
              autoComplete={
                kind === "login" ? "current-password" : "new-password"
              }
              type="password"
              minLength={10}
              required
              value={password}
              onChange={(e) => P(e.target.value)}
            />
          </label>
          <button className="primary wide">Send verification code</button>
          <p>
            Every sign-in requires a code. You can explore without an account.
          </p>
        </>
      )}
    </form>
  );
}
const blank = {
  likes: [] as string[],
  party: "",
  budget: "",
  diet: "",
  history: false,
};
export function Taste({
  user,
  done,
  run,
}: {
  user: any;
  done: () => Promise<void>;
  run: Run;
}) {
  const [p, P] = useState<typeof blank>({ ...blank, ...user.profile });
  function save(reset = false) {
    run(async () => {
      await request("taste", reset ? { ...blank, reset } : p, "PUT");
      await done();
    });
  }
  return (
    <>
      <h3>What do you stop for?</h3>
      <div className="flex flex-wrap gap-2">
        {labels.map((k) => (
          <button
            key={k}
            className={p.likes.includes(k) ? "sel" : ""}
            onClick={() =>
              P({
                ...p,
                likes: p.likes.includes(k)
                  ? p.likes.filter((v) => v !== k)
                  : [...p.likes, k],
              })
            }
          >
            {k}
          </button>
        ))}
      </div>
      {(["party", "budget", "diet"] as const).map((k, i) => (
        <label key={k}>
          {["Who’s travelling?", "Typical budget", "Dietary preference"][i]}
          <select
            value={p[k]}
            onChange={(e) => P({ ...p, [k]: e.target.value })}
          >
            <option value="">No preference</option>
            {[
              ["Solo", "Couple", "Family", "Group"],
              ["Budget", "Mid-range", "Luxury"],
              ["Vegetarian", "Vegan", "Non-vegetarian"],
            ][i].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
      ))}
      <label>
        <input
          type="checkbox"
          checked={p.history}
          onChange={(e) => P({ ...p, history: e.target.checked })}
        />{" "}
        Learn from my searches, taps, saves, skips and reviews for 90 days.
        Turning this off deletes history.
      </label>
      <button className="primary wide" onClick={() => save()}>
        Save preferences
      </button>
      <button onClick={() => save(true)}>Reset taste and history</button>
    </>
  );
}
export function Planner({
  run,
  pin,
  apply,
}: {
  run: Run;
  pin: (index: number) => void;
  apply: (v: Trip) => void;
}) {
  const { trip } = useStore();
  const [pts, P] = useState<Point[]>(trip.points),
    [mode, M] = useState(trip.mode),
    [idx, I] = useState(trip.points.length - 1),
    [q, Q] = useState(""),
    [options, O] = useState<(Point & { detail?: string; source?: string })[]>(
      [],
    ),
    [searching, Searching] = useState(false),
    [hint, Hint] = useState("");
  const seq = useRef(0);
  async function lookup(local: boolean) {
    const id = ++seq.current;
    if (q.trim().length < 2) return;
    Searching(true);
    Hint("");
    try {
      const hits = await request(
        "search?" +
          (local ? "local=1&" : "") +
          "q=" +
          encodeURIComponent(q.trim()),
      );
      if (seq.current !== id) return;
      O(hits);
      if (!hits.length)
        Hint(
          local
            ? "Press Search to check addresses and landmarks."
            : "No verified matches. Include the city or state, or drop a pin.",
        );
    } catch {
      if (seq.current === id)
        Hint("Search unavailable. Try another name or drop a pin.");
    } finally {
      if (seq.current === id) Searching(false);
    }
  }
  useEffect(() => {
    seq.current++;
    O([]);
    Hint("");
    Searching(false);
    const timer = setTimeout(() => void lookup(true), 235);
    return () => clearTimeout(timer);
  }, [q, idx]);
  function select(o: Point) {
    const next = [...pts];
    next[idx] = { name: o.name, lat: o.lat, lon: o.lon };
    P(next);
    if (idx === 0 && next.length > 1) I(1);
    Q("");
    O([]);
  }
  return (
    <>
      <div className="chips">
        {[Car, Bike, Footprints, Bus].map((Icon, i) => {
          const m = ["car", "bike", "walk", "transit"][i];
          return (
            <button
              key={m}
              className={m === mode ? "sel" : ""}
              onClick={() => M(m)}
            >
              <Icon />
              {m}
            </button>
          );
        })}
      </div>
      {pts.map((p, i) => (
        <div key={i} className="row">
          <button
            className={"grow text-left " + (idx === i ? "on" : "")}
            onClick={() => {
              I(i);
              Q("");
              O([]);
            }}
          >
            {String.fromCharCode(65 + i)} · {p.name || "Choose stop"}
          </button>
          {pts.length > 1 && (
            <button
              aria-label="Remove point"
              onClick={() => {
                P(pts.filter((_, j) => j !== i));
                I(0);
              }}
            >
              <X />
            </button>
          )}
        </div>
      ))}
      <div className="row">
        <button
          disabled={pts.length >= 12}
          onClick={() => {
            const next = pts.slice();
            const i = pts.length === 1 ? 1 : pts.length - 1;
            next.splice(i, 0, { name: "", lat: 0, lon: 0 });
            P(next);
            I(i);
          }}
        >
          <Plus />
          Add stop
        </button>
        <button onClick={() => P(pts.slice().reverse())}>
          <ArrowDownUp />
          Reverse
        </button>
      </div>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          void lookup(false);
        }}
      >
        <input
          aria-label="Search places"
          autoComplete="off"
          minLength={2}
          required
          placeholder={"Search India for " + String.fromCharCode(65 + idx)}
          value={q}
          onChange={(e) => Q(e.target.value)}
        />
        <button aria-label="Search">
          <Search />
        </button>
      </form>
      <small role="status">
        {searching
          ? "Looking up places…"
          : hint ||
            "Select an endpoint above. Search by city, address or landmark."}
      </small>
      <div className="matches">
        {options.map((o, i) => (
          <button className="wide match" key={i} onClick={() => select(o)}>
            <MapPin />
            <span>
              {o.name}
              <small>{o.detail}</small>
            </span>
          </button>
        ))}
      </div>
      {options.length > 0 && (
        <small>
          Sources ·{" "}
          <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">
            GeoNames
          </a>{" "}
          · OpenStreetMap
        </small>
      )}
      <div className="row">
        <button onClick={() => run(async () => select(await locate()))}>
          <LocateFixed />
          Use GPS
        </button>
        <button
          onClick={() => {
            useStore.getState().edit({ ...trip, points: pts, mode });
            pin(idx);
          }}
        >
          <MapPin />
          Drop pin
        </button>
      </div>
      <p>
        Keep one point to explore an area. Driving, cycling and walking use
        public OSRM servers. Route coordinates are sent to the provider. Transit
        needs local coverage.
      </p>
      <button
        className="wide primary"
        disabled={pts.some((p) => !p.name)}
        onClick={() =>
          apply({
            ...trip,
            mode,
            points: pts,
            title: pts
              .map((p) => p.name.split(",")[0])
              .join(" to ")
              .slice(0, 90),
          })
        }
      >
        {pts.length === 1 ? "Explore area" : "Plan route"}
      </button>
    </>
  );
}
export function Downloads({ install, run }: { install: any; run: Run }) {
  const [r, R] = useState<any>(),
    [qr, Q] = useState("");
  useEffect(() => {
    request("release")
      .then(async (x) => {
        R(x);
        if (x) Q(await (await import("qrcode")).default.toDataURL(x.url));
      })
      .catch(() => R(null));
  }, []);
  return (
    <>
      <h3>Travel Genie for India</h3>
      <p>Start with a road trip, then choose where to eat, stay and explore.</p>
      <button
        className="primary wide"
        onClick={() => useStore.getState().show("")}
      >
        Explore India
      </button>
      <h3>Download Android App</h3>
      {r ? (
        <>
          <p>
            Version {r.version} · {(r.bytes / 1048576).toFixed(1)} MB
          </p>
          <a className="primary wide" href={r.url} download>
            Download APK
          </a>
          <img alt="QR code for APK download" src={qr} />
          <small className="break-all">SHA-256 {r.sha}</small>
          <p>
            Verify the file first. Open it and allow installation from your
            browser only if prompted. Disable that permission afterwards.
          </p>
          {r.local && (
            <p>
              Local build. On a USB-connected test device run adb reverse
              tcp:4317 tcp:4317 before opening this link or the app.
            </p>
          )}
        </>
      ) : (
        <p>Release file unavailable. Use the web app.</p>
      )}
      {!native && (
        <>
          <h3>Install as app</h3>
          {install ? (
            <button
              onClick={() =>
                run(async () => {
                  await install.prompt();
                })
              }
            >
              Install as app
            </button>
          ) : (
            <p>
              Use your browser’s Install or Add to Home Screen menu when
              available.
            </p>
          )}
        </>
      )}
    </>
  );
}
