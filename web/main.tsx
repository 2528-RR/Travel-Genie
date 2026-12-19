import {browserIntent,canUseBrowserAI} from "./browserGenie"
import { createRoot } from "react-dom/client";
import { useState, useEffect, useRef, lazy, Suspense, useMemo } from "react";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { animate } from "framer-motion/dom/mini";
import {
  Orbit,
  Map as MapIcon,
  Heart,
  Bookmark,
  Route as RouteIcon,
  UserRound,
  Smartphone,
  Send,
  Star,
  ShieldPlus,
  Car,
  Plus,
  X,
  Mic,
  Trash2,
  ChevronUp,
  ChevronDown,
  SlidersHorizontal,
  Pencil,
  Sparkles,
  SunMoon,
  Search,
  Share2,
  Compass,
  Navigation,
} from "lucide-react";
import {
  useStore,
  native,
  locate,
  request,
  share,
  remind,
  type Route,
  type Place,
  type Point,
  type Saved,
  type Trip,
} from "./client";
import { glyph, groups } from "./types";
import { Login, Planner, Taste, Downloads } from "./Forms";
import "./style.css";
const MapView = lazy(() => import("./Map"));
const client = new QueryClient({
  defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: false, staleTime: 600000 },
  },
});
let promptEvent: any;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  promptEvent = e;
});
if (!native && "serviceWorker" in navigator && import.meta.env.PROD)
  window.addEventListener(
    "load",
    () => void navigator.serviceWorker.register("/sw.js"),
  );
const defaults = {
  radius: 1200,
  veg: "",
  open: false,
  cuisine: "",
  stars: 0,
  price: "",
  access: false,
};
const modeLabel = (x: string) =>
  ({ car: "Drive", bike: "Cycle", walk: "Walk", transit: "Transit" })[x] || x;
const fmt = (n: number) =>
  n < 1000 ? Math.round(n) + " m" : (n / 1000).toFixed(1) + " km";
const miles = (r: Route) =>
  fmt(r.distance) +
  " · " +
  Math.floor(r.duration / 3600) +
  " h " +
  Math.floor((r.duration % 3600) / 60) +
  " min";
function App() {
  const { panel, show, trip, edit } = useStore();
  const [alt, A] = useState(0),
    [group, G] = useState("All"),
    [filters, F] = useState(defaults),
    [focus, H] = useState<Place>(),
    [limit, L] = useState(14),
    [expanded, E] = useState(false),
    [busy, B] = useState(false),
    [error, Err] = useState(""),
    [toast, T] = useState(""),
    [pinIndex, Pin] = useState(-1),
    [point, Pt] = useState<Point>(),
    [picked, Pick] = useState<Saved>(),
    [saved, S] = useState<Saved[]>([]),
    [next, N] = useState(""),
    [text, Q] = useState(""),
    [chat, C] = useState<any[]>([]),
    [url, U] = useState(""),
    [lang, Lang] = useState(localStorage.lang || "en"),
    [dark, D] = useState(localStorage.dark === "1"),
    [photo, Photo] = useState(""),
    [drag, Drag] = useState(-1),
    [skip, Skip] = useState<string[]>([]),
    [offline, Off] = useState(!navigator.onLine);
  const modal = useRef<HTMLDialogElement>(null),
    sheet = useRef<HTMLElement>(null),
    touch = useRef(0),
    prev = useRef<Trip>(trip);
  const hindi = lang === "hi",
    tr = (a: string, b: string) => (hindi ? b : a);
  const session = useQuery({
    queryKey: ["session"],
    queryFn: () => request("session"),
  });
  const user = session.data;
  const [builtin,Builtin]=useState(false);useEffect(()=>{void canUseBrowserAI().then(Builtin)},[])
  const member = !!user;
  const sources = useQuery({
    queryKey: ["sources"],
    queryFn: () => request("sources"),
    enabled: true,
  });
  const external = useQuery({
    queryKey: ["external", focus?.id],
    queryFn: () =>
      request("external-reviews?pid=" + encodeURIComponent(focus!.id)),
    enabled: panel === "Google reviews",
    gcTime: 0,
    staleTime: 0,
  }).data;
  const query = useQuery<Route[]>({
    queryKey: ["routes", trip.points, trip.mode],
    queryFn: () => request("routes", { points: trip.points, mode: trip.mode }),
    enabled: pinIndex < 0,
  });
  const route = query.data?.[alt] || query.data?.[0];
  const params = { routeId: route?.id, radius: filters.radius };
  const discovery = useQuery<{
    places: Place[];
    warning: string;
    updating: boolean;
  }>({
    queryKey: ["discover", route?.id, filters.radius, user?.id, user?.profile],
    queryFn: () => request("discover", params),
    enabled: !!route,
    refetchInterval: (q) => (q.state.data?.updating ? 5500 : false),
  });
  const fav = useQuery<Place[]>({
    queryKey: ["favorites", user?.id],
    queryFn: () => request("favorites"),
    enabled: member,
  });
  const reviews = useQuery<any[]>({
    queryKey: ["reviews", focus?.id, user?.id],
    queryFn: () => request("reviews?pid=" + encodeURIComponent(focus!.id)),
    enabled: !!focus && panel === "Place",
  });
  const end = point || trip.points[trip.points.length - 1];
  const area = useQuery<any[]>({
    queryKey: ["area", end],
    queryFn: () => request("area?lat=" + end.lat + "&lon=" + end.lon),
    enabled: panel === "Local guide",
  });
  const history = useQuery<any[]>({
    queryKey: ["history", user?.id],
    queryFn: () => request("history"),
    enabled: panel === "History" && member,
  });
  const queue = useQuery<any[]>({
    queryKey: ["moderation", user?.id],
    queryFn: () => request("moderation"),
    enabled: panel === "Moderation" && member,
  });
  const favs = fav.data || [];
  const [needle, Needle] = useState(""),
    [order, Order] = useState("best");
  const places = useMemo(
    () =>
      (discovery.data?.places || [])
        .filter((p) => {
          if (group === "SOS") return groups.SOS.includes(p.kind);
          if (groups.SOS.includes(p.kind) || skip.includes(p.id)) return false;
          const t = p.tags;
          if (needle.trim()) {
            const searchable = [
              p.name,
              p.kind,
              t.brand,
              t.cuisine,
              t["addr:city"],
              ...Object.keys(t)
                .filter((k) => k.startsWith("name:"))
                .map((k) => t[k]),
            ]
              .join(" ")
              .toLowerCase()
              .replace(/_/g, " ");
            if (
              !needle
                .trim()
                .toLowerCase()
                .split(/\s+/)
                .every((x) => searchable.includes(x))
            )
              return false;
          }
          return (
            (group === "All" || groups[group].includes(p.kind)) &&
            (!filters.veg ||
              ["only", "yes"].includes(t["diet:" + filters.veg])) &&
            (!filters.open || p.open) &&
            (!filters.access || t.wheelchair === "yes") &&
            (!filters.stars || Number(p.stars) >= filters.stars) &&
            (!filters.price || t.price === filters.price) &&
            (!filters.cuisine ||
              t.cuisine?.toLowerCase().includes(filters.cuisine.toLowerCase()))
          );
        })
        .sort((a, b) =>
          order === "distance"
            ? a.distance - b.distance
            : order === "route"
              ? a.position - b.position
              : 0,
        ),
    [discovery.data, filters, group, skip, needle, order],
  );
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.dark = dark ? "1" : "0";
  }, [dark]);
  useEffect(() => {
    if (panel) {
      if (!modal.current?.open) modal.current?.showModal();
      if (modal.current) modal.current.scrollTop = 0;
    } else modal.current?.close();
    Err("");
  }, [panel]);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => T(""), 6000);
    return () => clearTimeout(id);
  }, [toast]);
  useEffect(() => {
    if (!member) return;
    void loadTrips();
  }, [user?.id]);
  useEffect(() => {
    const update = () => Off(!navigator.onLine);
    window.addEventListener("offline", update);
    window.addEventListener("online", update);
    if (location.hash.startsWith("#share="))
      run(async () => {
        const data = await request("shared/" + location.hash.slice(7));
        edit(data);
        show("Itinerary");
      });
    if (location.hash === "#download") show("Get app");
    if (native)
      void import("@capacitor/app").then(({ App }) =>
        App.addListener("backButton", () => {
          const s = useStore.getState();
          if (s.panel) s.show("");
          else App.minimizeApp();
        }),
      );
    if (!navigator.onLine && localStorage.member) {
      S(JSON.parse(localStorage.offlineTrips || "[]"));
      show("Trips");
    }
  }, []);
  async function loadTrips() {
    try {
      const rows = await request("trips");
      S(rows);
      localStorage.offlineTrips = JSON.stringify(rows);
      localStorage.tripOwner = user?.id || "";
    } catch {
      S(
        localStorage.tripOwner === user?.id
          ? JSON.parse(localStorage.offlineTrips || "[]")
          : [],
      );
    }
  }
  function run(fn: () => Promise<void>) {
    Err("");
    B(true);
    fn()
      .catch((e) => Err(e.message || "Try again"))
      .finally(() => B(false));
  }
  function gate(p: string) {
    if (member) {
      show(p);
      return;
    }
    N(p);
    show("Account");
  }
  function event(kind: string, feature: string) {
    if (user?.profile?.history)
      void request("events", { kind, feature: feature.slice(0, 120) }).catch(
        () => {},
      );
  }
  function detail(p: Place) {
    H(p);
    Photo("");
    event("tap", p.kind);
    show("Place");
  }
  function heart(p: Place) {
    if (!member) {
      gate("Favourites");
      return;
    }
    run(async () => {
      const on = !favs.some((x) => x.id === p.id);
      await request("favorites", { pid: p.id, on }, "PUT");
      if (on) event("save", p.kind);
      await fav.refetch();
      T(on ? "Added to favourites" : "Removed from favourites");
    });
  }
  function apply(t: Trip) {
    Needle("");
    Order("best");
    resetGenie();
    Backup(undefined);
    Pt(undefined);
    L(14);
    edit(t);
    Pick(undefined);
    G("All");
    H(undefined);
    A(0);
    Pin(-1);
    F(defaults);
    Skip([]);
    show("");
    E(false);
    event("search", t.mode);
  }
  function mapClick(p: Point) {
    if (pinIndex >= 0) {
      const pts = trip.points.slice();
      pts[pinIndex] = p;
      edit({ ...trip, points: pts });
      Pin(-1);
      show("Plan trip");
    } else {
      Pt(p);
      show("Map point");
    }
  }
  function add(p: Place) {
    if (trip.stops.some((s) => s.lat === p.lat && s.lon === p.lon)) {
      show("");
      T("Already in your itinerary");
      return;
    }
    prev.current = trip;
    edit({
      ...trip,
      stops: [...trip.stops, { name: p.name, lat: p.lat, lon: p.lon, day: 1 }],
    });
    show("");
    T("Stop added");
    if (native)
      void import("@capacitor/haptics").then((h) =>
        h.Haptics.impact({ style: h.ImpactStyle.Light }),
      );
  }
  function move(i: number, j: number) {
    if (j < 0 || j >= trip.stops.length) return;
    const stops = trip.stops.slice();
    stops.splice(j, 0, stops.splice(i, 1)[0]);
    edit({ ...trip, stops });
  }
  function save() {
    run(async () => {
      const row = await request("trips", {
        ...trip,
        id: picked?.id,
        revision: picked?.revision,
      });
      Pick(row);
      await loadTrips();
      event("trip", row.body.mode);
      show("Trips");
      T("Trip saved");
      await remind(row);
    });
  }
  const [progress, Progress] = useState("");
  const [backup, Backup] = useState<{
    trip: Trip;
    picked?: Saved;
    alt: number;
    filters: typeof defaults;
  }>();
  const requestVersion = useRef(0);
  function resetGenie() {
    requestVersion.current++;
    C([]);
    Progress("");
    B(false);
    Err("");
    Q("");
  }
  function ask(raw: string, extra: any = {}) {
    const message = raw.trim();
    if (!message || busy) return;
    const version = ++requestVersion.current;
    const previous = chat[0];
    const history = chat
      .slice(0, 6)
      .reverse()
      .map((r) => ({
        question: r.question,
        message: r.message.slice(0, 1400),
        names: r.places.map((p: Place) => p.name),
      }));
    const oldIds = chat
      .filter((r) => r.routeId === route?.id)
      .slice(0, 6)
      .flatMap((r) => r.places.map((p: Place) => p.id))
      .slice(0, 40);
    Q("");
    Progress("Understanding your request…");
    modal.current?.scrollTo(0, 0);
    run(async () => {
      try {
        const gps = extra.useGps ? await locate() : extra.gps;
        const devicePlan=builtin&&sources.data?.provider==='offline'&&!extra.pending?await browserIntent(message,history,trip.points.map(x=>x.name)):undefined
        const result = await request("genie", {
          devicePlan,
          ...params,
          points: trip.points,
          mode: trip.mode,
          history,
          last: previous?.plan,
          previous: oldIds,
          message,
          pending: extra.pending,
          selections: extra.selections,
          gps,
        });
        if (requestVersion.current !== version) return;
        const row = {
          ...result,
          routeId: route?.id,
          question: message,
          selections: extra.selections,
          position: gps,
        };
        if (result.add) {
          const chosen = chat.find(
            (r) => r.routeId === route?.id && r.places.length,
          )?.places[result.add - 1];
          if (chosen) {
            add(chosen);
            row.message = chosen.name + " · Added to itinerary";
          } else row.message = "Choose a place from the latest results first.";
        }
        if (result.change) {
          Progress("Checking the route and map…");
          const { points, mode } = result.change;
          const routes: Route[] = await request("routes", { points, mode });
          if (requestVersion.current !== version) return;
          if (!routes.length)
            throw Error("Route unavailable. Your map is unchanged.");
          const active = routes[0];
          const updated = {
            ...trip,
            points,
            mode,
            title: result.message.slice(0, 90),
          };
          client.setQueryData(["routes", points, mode], routes);
          Needle("");
          Order("best");
          Backup({ trip, picked, alt, filters });
          edit(updated);
          Pick(undefined);
          G("All");
          H(undefined);
          Pt(undefined);
          A(0);
          Pin(-1);
          F({ ...defaults, radius: result.radius });
          Skip([]);
          L(14);
          E(false);
          sheet.current?.scrollTo(0, 0);
          row.routeId = active.id;
          row.routeLabel = result.message;
          row.message = active.distance
            ? modeLabel(mode) + " · " + miles(active)
            : "Exploring within " + fmt(result.radius);
          if (trip.stops.length)
            row.message += " · Existing itinerary stops kept";
          C((old) => [row, ...old].slice(0, 20));
          if (result.discover) {
            Progress(
              "Finding places around " + points[points.length - 1].name + "…",
            );
            const key = [
              "discover",
              active.id,
              result.radius,
              user?.id,
              user?.profile,
            ];
            try {
              await client.fetchQuery({
                queryKey: key,
                queryFn: () =>
                  request("discover", {
                    routeId: active.id,
                    radius: result.radius,
                  }),
              });
              const picks = await request("genie/results", {
                routeId: active.id,
                radius: result.radius,
                message,
                plan: result.plan,
              });
              if (requestVersion.current === version)
                C((old) =>
                  old.map((x) =>
                    x === row
                      ? {
                          ...row,
                          ...picks,
                          message: row.message + " · " + picks.message,
                        }
                      : x,
                  ),
                );
            } catch {
              if (requestVersion.current === version)
                C((old) =>
                  old.map((x) =>
                    x === row
                      ? {
                          ...row,
                          warning:
                            "The map is ready. Place lookup timed out. Try again.",
                        }
                      : x,
                  ),
                );
            }
          }
          return;
        }
        if (result.plan?.radius && !result.choose && !result.gps)
          F({ ...filters, radius: result.plan.radius });
        C((old) => [row, ...old].slice(0, 20));
      } catch (e) {
        if (requestVersion.current === version) {
          Q(message);
          throw e;
        }
      } finally {
        if (requestVersion.current === version) Progress("");
      }
    });
  }
  function voice() {
    const Speech =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition;
    if (!Speech) {
      Err("Voice unavailable. Type your request instead.");
      return;
    }
    const rec = new Speech();
    rec.lang = hindi ? "hi-IN" : "en-IN";
    rec.onresult = (e: any) => Q(e.results[0][0].transcript);
    rec.onerror = () => Err("Could not hear you. Try typing.");
    rec.start();
  }
  function card(p: Place) {
    const Icon = glyph(p.kind),
      liked = favs.some((x) => x.id === p.id);
    return (
      <article
        className={"card " + (p.id === focus?.id ? "focused" : "")}
        key={p.id}
        onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touch.current - e.changedTouches[0].clientX > 72) detail(p);
        }}
      >
        <button className="summary" onClick={() => detail(p)}>
          <span className={"picture " + p.kind}>
            <Icon />
          </span>
          <span>
            <b>{p.name}</b>
            <small>
              {p.kind.replace("_", " ")}
              {p.distance != null ? " · " + fmt(p.distance) + " off route" : ""}
            </small>
            {p.n > 0 ? (
              <small>
                ★ {Number(p.stars).toFixed(1)} · Travel Genie community
              </small>
            ) : (
              <small>
                {p.tags.cuisine?.replace(/;/g, ", ") ||
                  p.tags.opening_hours ||
                  "OpenStreetMap"}
              </small>
            )}
          </span>
        </button>
        <button
          aria-label={(liked ? "Remove " : "Favourite ") + p.name}
          className="icon"
          onClick={() => heart(p)}
        >
          <Heart fill={liked ? "currentColor" : "none"} />
        </button>
      </article>
    );
  }
  const nav = [
    ["Explore", "खोजें", MapIcon],
    ["Trips", "यात्राएँ", RouteIcon],
    ["Favourites", "पसंद", Heart],
    ["Profile", "प्रोफ़ाइल", UserRound],
    ["Get app", "ऐप", Smartphone],
  ] as const;
  const status =
    error ||
    query.error?.message ||
    discovery.error?.message ||
    (discovery.data?.updating ? "" : discovery.data?.warning);
  const selected = focus;
  return (
    <>
      <nav>
        <div className="brand">
          <Orbit />
        </div>
        {nav.map(([v, h, Icon]) => (
          <button
            key={v}
            className={(!panel && v === "Explore") || panel === v ? "on" : ""}
            onClick={() => {
              if (v === "Explore") {
                show("");
                E(false);
                sheet.current?.scrollTo(0, 0);
                return;
              }
              if (v === "Favourites" || (v === "Trips" && !offline)) gate(v);
              else show(v);
            }}
          >
            <Icon />
            {tr(v, h)}
          </button>
        ))}
        <button
          className="night"
          aria-label="Toggle dark mode"
          onClick={() => D(!dark)}
        >
          <SunMoon />
        </button>
      </nav>
      <aside
        ref={sheet}
        className={expanded ? "big" : ""}
        onTouchStart={(e) => (touch.current = e.touches[0].clientY)}
        onTouchEnd={(e) => {
          if (
            sheet.current?.scrollTop === 0 &&
            e.changedTouches[0].clientY - touch.current > 100
          )
            void discovery.refetch();
        }}
      >
        <button
          id="handle"
          aria-label="Resize results"
          onClick={() => E(!expanded)}
          onPointerDown={(e) => {
            touch.current = e.clientY;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerUp={(e) => {
            if (Math.abs(touch.current - e.clientY) > 15) {
              E(touch.current > e.clientY);
              e.currentTarget.addEventListener(
                "click",
                (x) => x.stopPropagation(),
                { once: true },
              );
            }
          }}
        />
        <header>
          <strong>Travel Genie</strong>
          <button className="sos" onClick={() => show("Emergency")}>
            <ShieldPlus />
            SOS
          </button>
        </header>
        <div className="row">
          <h1>{tr("Your route", "आपका मार्ग")}</h1>
          <button className="edit" onClick={() => show("Plan trip")}>
            <Pencil />
            {tr("Edit", "बदलें")}
          </button>
        </div>
        <button className="path" onClick={() => show("Plan trip")}>
          {trip.points.map((p, i) => (
            <span key={i}>
              <i>{String.fromCharCode(65 + i)}</i>
              {p.name || "Drop a pin"}
            </span>
          ))}
        </button>
        <div className="row eta">
          <button onClick={() => show("Plan trip")}>
            <Car />
            {modeLabel(trip.mode)}
          </button>
          {route && <b>{route.distance ? miles(route) : "Area search"}</b>}
        </div>
        {(query.data?.length || 0) > 1 && (
          <div className="chips">
            {query.data?.map((r, i) => (
              <button
                key={r.id}
                className={i === alt ? "sel" : ""}
                onClick={() => A(i)}
              >
                {miles(r)}
              </button>
            ))}
          </div>
        )}
        <div className="row actions">
          <button className="primary grow" onClick={() => gate("Save trip")}>
            <Bookmark />
            {tr("Save trip", "सहेजें")}
          </button>
          <button onClick={() => show("Itinerary")}>
            <RouteIcon />
            {tr("Itinerary", "योजना")} {trip.stops.length || ""}
          </button>
        </div>
        <div className="row results">
          <h2>
            {group === "SOS"
              ? "Emergency services"
              : trip.points.length === 1
                ? tr("Around here", "आसपास")
                : tr("Along the way", "रास्ते में")}
          </h2>
          <button
            aria-label={"Filters · " + fmt(filters.radius)}
            onClick={() => show("Filters")}
          >
            <SlidersHorizontal />
            {fmt(filters.radius)}
          </button>
        </div>
        <div className="listSearch">
          <input
            aria-label="Search route results"
            type="search"
            value={needle}
            placeholder={tr("Name, cuisine or category", "नाम या व्यंजन")}
            onChange={(e) => {
              Needle(e.target.value);
              L(14);
              H(undefined);
            }}
          />
          <select
            aria-label="Sort places"
            value={order}
            onChange={(e) => Order(e.target.value)}
          >
            <option value="best">Best match</option>
            <option value="distance">Nearest</option>
            {!!route?.distance && <option value="route">Route order</option>}
          </select>
        </div>
        <div className="chips scroll">
          {Object.keys(groups)
            .slice(0, 7)
            .map((k) => (
              <button
                key={k}
                className={group === k ? "sel" : ""}
                onClick={() => {
                  G(k);
                  H(undefined);
                  L(14);
                  event("search", groups[k][0] || k);
                }}
              >
                {k}
              </button>
            ))}
        </div>
        {status && (
          <div className="notice" role="alert">
            {status}
            <button
              onClick={() => {
                Err("");
                void query.refetch();
              }}
            >
              Retry
            </button>
          </div>
        )}
        {query.isFetching || discovery.isLoading ? (
          <div className="skeleton" aria-label="Finding places" />
        ) : (
          <>
            <small>
              {places.length} places ·{" "}
              {discovery.data?.updating ? "Updating… · " : ""}
              {route?.seed ? "OSM route snapshot" : "OpenStreetMap"} ·{" "}
              {order === "best"
                ? "Ranked for you"
                : order === "route"
                  ? "In travel order"
                  : "Nearest first"}
            </small>
            {places.slice(0, limit).map(card)}
            {!places.length && !discovery.data?.updating && (
              <p>
                No confirmed matches. Try a wider radius or remove a filter.{" "}
                <button
                  className="wide"
                  onClick={() => {
                    G("All");
                    Needle("");
                    Skip([]);
                    F(defaults);
                  }}
                >
                  Clear filters
                </button>
              </p>
            )}
            {places.length > limit && (
              <button className="wide" onClick={() => L(limit + 15)}>
                Show more
              </button>
            )}
          </>
        )}
      </aside>
      <main hidden={panel === "Google reviews"}>
        <Suspense fallback={<div className="skeleton" />}>
          <MapView
            points={trip.points}
            route={route}
            places={places}
            onPick={detail}
            onPin={mapClick}
            focus={focus}
          />
        </Suspense>
        <div className="controls">
          <button onClick={() => show("Plan trip")}>
            <Search />
            {tr("Search India", "भारत में खोजें")}
          </button>
          <button
            onClick={() => {
              Pt(undefined);
              show("Local guide");
            }}
          >
            <Compass />
            {tr("Local guide", "स्थानीय गाइड")}
          </button>
        </div>
        {pinIndex >= 0 && (
          <div className="hint">
            Tap the map for point {String.fromCharCode(65 + pinIndex)}
          </div>
        )}
        <button
          onPointerDown={(event) => {
            if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
              animate(
                event.currentTarget,
                { transform: ["scale(1)", "scale(.95)", "scale(1)"] },
                { duration: 0.18 },
              );
          }}
          className="genie"
          onClick={() => show("Ask Genie")}
        >
          <Sparkles />
          {tr("Ask Genie", "जिनी से पूछें")}
        </button>
      </main>
      {toast && (
        <div className="toast" role="status">
          {toast}
          {toast === "Stop added" && (
            <button
              onClick={() => {
                edit(prev.current);
                T("");
              }}
            >
              Undo
            </button>
          )}
        </div>
      )}
      <dialog
        ref={modal}
        onCancel={() => show("")}
        onClick={(e) => {
          if (e.target === modal.current) show("");
        }}
        aria-labelledby="panel-title"
      >
        <section>
          <header>
            <h2 id="panel-title">
              {panel === "Place" ? selected?.name : panel}
            </h2>
            <button
              className="icon"
              aria-label="Close"
              onClick={() => show("")}
            >
              <X />
            </button>
          </header>
          {busy && <progress className="w-full" />}
          {error && (
            <div role="alert" className="notice">
              {error}
            </div>
          )}
          {panel === "Plan trip" && (
            <Planner
              run={run}
              apply={(t) =>
                run(async () => {
                  const routes = await request("routes", {
                    points: t.points,
                    mode: t.mode,
                  });
                  client.setQueryData(["routes", t.points, t.mode], routes);
                  apply(t);
                })
              }
              pin={(i) => {
                Pin(i);
                show("");
                E(false);
              }}
            />
          )}
          {panel === "Map point" && point && (
            <>
              <p>{point.name}</p>
              <button
                className="wide"
                onClick={() =>
                  apply({ ...trip, points: [point, ...trip.points.slice(1)] })
                }
              >
                Start here
              </button>
              <button
                className="wide"
                onClick={() =>
                  apply({
                    ...trip,
                    points: [...trip.points.slice(0, -1), point],
                  })
                }
              >
                End here
              </button>
              <button
                className="wide"
                onClick={() =>
                  apply({
                    ...trip,
                    points: [
                      ...trip.points.slice(0, -1),
                      point,
                      trip.points[trip.points.length - 1],
                    ],
                  })
                }
              >
                Add waypoint
              </button>
              <button
                className="wide"
                onClick={() =>
                  apply({ ...trip, points: [point], title: point.name })
                }
              >
                Explore nearby
              </button>
              <button className="wide" onClick={() => show("Local guide")}>
                What’s special here?
              </button>
            </>
          )}
          {panel === "Filters" && (
            <>
              <label>
                Distance from route · {fmt(filters.radius)}
                <input
                  type="range"
                  min={100}
                  max={5000}
                  step={100}
                  value={filters.radius}
                  onChange={(e) => F({ ...filters, radius: +e.target.value })}
                />
              </label>
              <label>
                Diet
                <select
                  value={filters.veg}
                  onChange={(e) => F({ ...filters, veg: e.target.value })}
                >
                  <option value="">Any</option>
                  <option value="vegetarian">Vegetarian</option>
                  <option value="vegan">Vegan</option>
                  <option value="meat">Meat served</option>
                </select>
              </label>
              <label>
                Cuisine
                <input
                  value={filters.cuisine}
                  onChange={(e) => F({ ...filters, cuisine: e.target.value })}
                />
              </label>
              <label>
                Price tag
                <input
                  placeholder="Exact published price"
                  value={filters.price}
                  onChange={(e) => F({ ...filters, price: e.target.value })}
                />
              </label>
              <label>
                Community rating
                <select
                  value={filters.stars}
                  onChange={(e) => F({ ...filters, stars: +e.target.value })}
                >
                  {[0, 3, 4, 4.5].map((x) => (
                    <option key={x} value={x}>
                      {x ? x + " stars or higher" : "Any"}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={filters.open}
                  onChange={(e) => F({ ...filters, open: e.target.checked })}
                />{" "}
                Open now in India
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={filters.access}
                  onChange={(e) => F({ ...filters, access: e.target.checked })}
                />{" "}
                Wheelchair accessible
              </label>
              <p>
                Missing information is excluded when you choose a filter.
                Straight-line distance can differ from driving detours.
              </p>
              <button onClick={() => F(defaults)}>Reset</button>
              <button className="wide primary" onClick={() => show("")}>
                Show places
              </button>
            </>
          )}
          {panel === "Place" && selected && (
            <>
              {chat[0]?.places?.some((p: Place) => p.id === selected.id) && (
                <button onClick={() => show("Ask Genie")}>Back to Genie</button>
              )}
              <p>
                {selected.kind} ·{" "}
                {selected.tags.cuisine ||
                  selected.tags.opening_hours ||
                  "Check details before visiting"}
              </p>
              <div className="notice">
                <b>Why this?</b>
                <br />
                {selected.why || "From your favourites"}
              </div>
              <a
                href={"https://www.openstreetmap.org/" + selected.id}
                target="_blank"
                rel="noreferrer"
              >
                View on OpenStreetMap
              </a>
              <button className="primary wide" onClick={() => add(selected)}>
                <Plus />
                Add to itinerary
              </button>
              <div className="row">
                <button onClick={() => heart(selected)}>
                  <Heart />
                  {favs.some((x) => x.id === selected.id)
                    ? "Unsave"
                    : "Favourite"}
                </button>
                <button
                  onClick={() => {
                    Pt(selected);
                    show("Local guide");
                  }}
                >
                  Local guide
                </button>
                <button
                  onClick={() => {
                    event("skip", selected.kind);
                    Skip([...skip, selected.id]);
                    H(undefined);
                    show("");
                  }}
                >
                  Skip
                </button>
              </div>
              {sources.data?.google && (
                <button className="wide" onClick={() => show("Google reviews")}>
                  Google reviews
                </button>
              )}
              <h3>Travel Genie community</h3>
              {reviews.data?.length === 0 && <p>No community reviews yet.</p>}
              {reviews.data?.map((r) => (
                <div key={r.id}>
                  <b>
                    {r.stars} ★ · {r.status}
                  </b>
                  <p>{r.body}</p>
                  {r.photo && <img alt="Reviewer upload" src={r.photo} />}
                  <div className="row">
                    {["Helpful " + r.helpful, "Report"].map((k, i) => (
                      <button
                        key={k}
                        onClick={() => {
                          if (!member) return gate("Place");
                          run(async () => {
                            const reason = i
                              ? prompt("Reason for reporting")
                              : null;
                            if (i && !reason) return;
                            await request("feedback", { id: r.id, reason });
                            await reviews.refetch();
                            T("Feedback received");
                          });
                        }}
                      >
                        {k}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <button className="wide" onClick={() => gate("Write review")}>
                <Star />
                Write a review
              </button>
            </>
          )}
          {panel === "Google reviews" && (
            <>
              <b>Google Maps</b>
              {external ? (
                <>
                  <h3>{external.displayName.text}</h3>
                  <p>
                    {external.rating ?? "Unrated"} ·{" "}
                    {external.userRatingCount || 0} ratings · Google
                  </p>
                  <a
                    href={external.googleMapsUri}
                    target="_blank"
                    rel="noreferrer"
                  >
                    See on Google Maps
                  </a>
                  {external.attributions?.map((a: any, i: number) => (
                    <a key={i} href={a.providerUri}>
                      {a.provider}
                    </a>
                  ))}
                  {external.reviews?.map((r: any, i: number) => (
                    <article key={i}>
                      <a href={r.authorAttribution.uri}>
                        {r.authorAttribution.displayName}
                      </a>
                      <p>
                        {r.rating} ★ · {r.relativePublishTimeDescription}
                      </p>
                      <p>{r.text?.text}</p>
                    </article>
                  ))}
                </>
              ) : (
                <p>
                  Checking for an exact match. If unavailable, use community
                  reviews.
                </p>
              )}
              <button className="wide" onClick={() => show("Place")}>
                Back to community reviews
              </button>
            </>
          )}
          {panel === "Write review" && selected && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                run(async () => {
                  await request("reviews", {
                    pid: selected.id,
                    body: form.get("body"),
                    stars: Number(form.get("stars")),
                    photo,
                  });
                  event("rate", selected.kind);
                  await reviews.refetch();
                  show("Place");
                });
              }}
            >
              <label>
                Rating
                <select name="stars" required defaultValue="">
                  <option value="">Select stars</option>
                  {[5, 4, 3, 2, 1].map((v) => (
                    <option key={v} value={v}>
                      {v} ★
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Review
                <textarea required name="body" maxLength={1500} />
              </label>
              <label>
                Optional photo
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    if (f.size > 1900000) {
                      Err("Choose a photo under 1.9 MB");
                      return;
                    }
                    const reader = new FileReader();
                    reader.onload = () => Photo(String(reader.result));
                    reader.readAsDataURL(f);
                  }}
                />
              </label>
              <button className="primary wide">Submit for moderation</button>
            </form>
          )}
          {panel === "Account" && sources.data?.guestOnly && (
            <>
              <p>
                Explore India as a guest. Accounts and cloud saves are
                unavailable in this free preview.
              </p>
              <button className="primary wide" onClick={() => show("")}>
                Continue exploring
              </button>
            </>
          )}
          {panel === "Account" && !sources.data?.guestOnly && (
            <Login
              run={run}
              done={async (fresh) => {
                await session.refetch();
                show(fresh ? "Your taste" : next || "Profile");
              }}
            />
          )}
          {panel === "Your taste" && member && (
            <Taste
              user={user}
              run={run}
              done={async () => {
                await session.refetch();
                show(next || "Profile");
                N("");
              }}
            />
          )}
          {panel === "Profile" && (
            <>
              <p>{user?.email || "Exploring as guest"}</p>
              <button className="wide" onClick={() => D(!dark)}>
                <SunMoon />
                Toggle appearance
              </button>
              <button
                className="wide"
                onClick={() => {
                  localStorage.lang = hindi ? "en" : "hi";
                  Lang(localStorage.lang);
                }}
              >
                Navigation · {hindi ? "English" : "हिन्दी"}
              </button>
              {!member ? (
                <button
                  className="primary wide"
                  onClick={() => gate("Profile")}
                >
                  Sign in or create account
                </button>
              ) : (
                <>
                  <button
                    className="wide"
                    onClick={() => {
                      N("");
                      show("Your taste");
                    }}
                  >
                    Your taste
                  </button>
                  <button className="wide" onClick={() => show("History")}>
                    History
                  </button>
                  {native && (
                    <button
                      className="wide"
                      onClick={() =>
                        run(async () => {
                          if (import.meta.env.VITE_PUSH !== "1")
                            throw Error(
                              "Push needs Firebase configuration. Local reminders are available.",
                            );
                          const { PushNotifications: p } =
                            await import("@capacitor/push-notifications");
                          if (
                            (await p.requestPermissions()).receive === "granted"
                          ) {
                            await p.addListener(
                              "registration",
                              (t) =>
                                void request("devices", { token: t.value }),
                            );
                            await p.register();
                          }
                        })
                      }
                    >
                      Enable push
                    </button>
                  )}
                  <button className="wide" onClick={() => show("Moderation")}>
                    Moderator queue
                  </button>
                  <button
                    className="wide"
                    onClick={() =>
                      run(async () => {
                        await request("auth/logout", {});
                        delete localStorage.member;
                        delete localStorage.offlineTrips;
                        delete localStorage.tripOwner;
                        location.reload();
                      })
                    }
                  >
                    Sign out
                  </button>
                </>
              )}
            </>
          )}
          {panel === "History" && (
            <>
              {!history.data?.length && (
                <p>
                  No history. Enable learning in Your taste to record activity.
                </p>
              )}
              {history.data?.map((r, i) => (
                <p key={i}>
                  {r.kind} · {r.feature}
                </p>
              ))}
            </>
          )}
          {panel === "Moderation" && (
            <>
              {queue.error?.message}
              {queue.data?.map((r) => (
                <div key={r.id}>
                  <p>
                    {r.body} · {r.stars} ★
                  </p>
                  {r.photo && <img src={r.photo} alt="Submission" />}
                  <p>{r.reasons?.join(", ")}</p>
                  {["published", "rejected"].map((status) => (
                    <button
                      key={status}
                      onClick={() =>
                        run(async () => {
                          await request("moderation", { id: r.id, status });
                          await queue.refetch();
                          void discovery.refetch();
                        })
                      }
                    >
                      {status}
                    </button>
                  ))}
                </div>
              ))}
            </>
          )}
          {panel === "Favourites" && (
            <>
              {!favs.length && <p>Tap the heart beside a place to save it.</p>}
              {favs.map(card)}
            </>
          )}
          {panel === "Save trip" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                save();
              }}
            >
              <label>
                Trip name
                <input
                  value={trip.title}
                  onChange={(e) => edit({ ...trip, title: e.target.value })}
                  maxLength={90}
                  required
                />
              </label>
              <label>
                Remind me
                <input
                  type="datetime-local"
                  value={trip.reminder || ""}
                  onChange={(e) => edit({ ...trip, reminder: e.target.value })}
                />
              </label>
              <p>
                Trip details stay on this device for offline access. Browser
                reminders require this page to stay open.
              </p>
              <button disabled={busy} className="primary wide">
                {picked ? "Save changes" : "Save itinerary"}
              </button>
            </form>
          )}
          {panel === "Itinerary" && (
            <>
              <h3>{trip.title}</h3>
              <p>{trip.points.map((x) => x.name).join(" · ")}</p>
              {!trip.stops.length && (
                <p>
                  Add a place from the map or results. You can then arrange
                  stops by day.
                </p>
              )}
              {trip.stops.map((s, i) => (
                <article
                  className="stop"
                  key={i}
                  draggable
                  onDragStart={() => Drag(i)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    move(drag, i);
                    Drag(-1);
                  }}
                >
                  <b>{s.name}</b>
                  <div className="row">
                    <label>
                      Day
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={s.day}
                        onChange={(e) =>
                          edit({
                            ...trip,
                            stops: trip.stops.map((p, j) =>
                              i === j
                                ? { ...p, day: Math.max(+e.target.value, 1) }
                                : p,
                            ),
                          })
                        }
                      />
                    </label>
                    <button
                      aria-label="Move earlier"
                      onClick={() => move(i, i - 1)}
                    >
                      <ChevronUp />
                    </button>
                    <button
                      aria-label="Move later"
                      onClick={() => move(i, i + 1)}
                    >
                      <ChevronDown />
                    </button>
                    <button
                      aria-label="Remove stop"
                      onClick={() =>
                        edit({
                          ...trip,
                          stops: trip.stops.filter((_, j) => j !== i),
                        })
                      }
                    >
                      <Trash2 />
                    </button>
                  </div>
                </article>
              ))}
              {!!trip.stops.length && (
                <button
                  className="wide"
                  disabled={trip.stops.length > 10}
                  onClick={() => {
                    edit({
                      ...trip,
                      points: [
                        trip.points[0],
                        ...trip.stops.slice().sort((a, b) => a.day - b.day),
                        trip.points[trip.points.length - 1],
                      ],
                    });
                    A(0);
                    show("");
                  }}
                >
                  Route through stops
                </button>
              )}
              <button
                className="primary wide"
                onClick={() => gate("Save trip")}
              >
                Save trip
              </button>
            </>
          )}
          {panel === "Trips" && (
            <>
              {offline && <p>Offline · Saved itinerary details only</p>}
              {!saved.length && <p>No saved trips yet.</p>}
              {saved.map((t) => (
                <div className="stop" key={t.id}>
                  <h3>{t.body.title}</h3>
                  <p>{t.body.points.map((x) => x.name).join(" · ")}</p>
                  {t.body.stops.map((s, i) => (
                    <small key={i}>
                      Day {s.day} · {s.name}
                    </small>
                  ))}
                  <div className="row">
                    <button
                      onClick={() => {
                        apply(t.body);
                        Pick(t);
                        show("Itinerary");
                      }}
                    >
                      Reopen
                    </button>
                    <button
                      disabled={offline}
                      onClick={() => {
                        Pick(t);
                        U("");
                        show("Share trip");
                      }}
                    >
                      <Share2 />
                      Share
                    </button>
                    <button
                      disabled={offline}
                      aria-label="Delete trip"
                      onClick={() => {
                        if (confirm("Delete this saved trip?"))
                          run(async () => {
                            await request("trips/" + t.id, {}, "DELETE");
                            await loadTrips();
                            Pick(undefined);
                          });
                      }}
                    >
                      <Trash2 />
                    </button>
                  </div>
                </div>
              ))}
              <button
                className="primary wide"
                onClick={() => {
                  Pick(undefined);
                  gate("Save trip");
                }}
              >
                Save current trip
              </button>
            </>
          )}
          {panel === "Share trip" && picked && (
            <>
              <h3>{picked.body.title}</h3>
              <p>
                Anyone with the link can view all stops and endpoints for seven
                days. Check for private addresses. Local links require access to
                this server.
              </p>
              <button
                className="wide"
                onClick={() =>
                  run(async () => {
                    U((await request("share", { id: picked.id })).url);
                  })
                }
              >
                Create read-only link
              </button>
              {url && (
                <>
                  <input
                    readOnly
                    value={url}
                    aria-label="Trip link"
                    onFocus={(e) => e.target.select()}
                  />
                  <button
                    onClick={() =>
                      run(async () => {
                        await share(url);
                        T("Link ready");
                      })
                    }
                  >
                    Copy or share
                  </button>
                </>
              )}
              <button
                className="wide"
                onClick={() =>
                  run(async () => {
                    await request("share", { id: picked.id, revoke: true });
                    U("");
                    show("Trips");
                  })
                }
              >
                Revoke link
              </button>
            </>
          )}
          {panel === "Ask Genie" && (
            <>
              <div className="context">
                <RouteIcon />
                <span>
                  {trip.points.map((p) => p.name.split(",")[0]).join(" → ")}
                  <small>
                    {sources.data?.provider === "device"
                      ? "Local language model"
                      : sources.data?.provider === "hosted"
                        ? "AI provider receives chat and place context"
                        : builtin?"Browser AI":"Trip planner · no cloud AI"}
                  </small>
                </span>
                {chat.length > 0 && (
                  <button onClick={resetGenie}>New chat</button>
                )}
              </div>
              {!chat.length && (
                <div className="welcome">
                  <Sparkles />
                  <h3>
                    {tr("Where would you like to go?", "आप कहाँ जाना चाहते हैं?")}
                  </h3>
                  <p>
                    {tr(
                      "Tell me your plans in your own words. I can set your route, find stops or explore an area.",
                      "अपनी भाषा में बताइए। मैं रास्ता बना सकता हूँ और आसपास की जगहें खोज सकता हूँ।",
                    )}
                  </p>
                  <small>
                    Try “Take me from Pune to Mumbai via Lonavala” or “मैसूर में क्या
                    देखें?”
                  </small>
                </div>
              )}
              <form
                className="row composer"
                onSubmit={(e) => {
                  e.preventDefault();
                  ask(text);
                }}
              >
                <textarea
                  aria-label="Ask Genie"
                  placeholder={tr("Message Genie…", "जिनी से पूछें…")}
                  maxLength={600}
                  rows={2}
                  value={text}
                  onChange={(e) => Q(e.target.value)}
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" &&
                      !e.shiftKey &&
                      !e.nativeEvent.isComposing
                    ) {
                      e.preventDefault();
                      ask(text);
                    }
                  }}
                />
                <button aria-label="Voice input" type="button" onClick={voice}>
                  <Mic />
                </button>
                <button
                  disabled={busy || !text.trim()}
                  className="primary"
                  aria-label="Send"
                >
                  <Send />
                </button>
              </form>
              <div role="status">{progress && <small>{progress}</small>}</div>
              {chat.map((r, i) => (
                <div key={i} className="turn">
                  <p className="mine">{r.question}</p>
                  {r.routeLabel && <h3>{r.routeLabel}</h3>}
                  <p>{r.message}</p>
                  {r.model === "offline" && (
                    <small>Using place search and route rules</small>
                  )}
                  {r.warning && <small>{r.warning}</small>}
                  {i === 0 && r.gps && (
                    <button
                      onClick={() =>
                        ask(r.question, {
                          pending: r.plan,
                          selections: r.selections,
                          useGps: true,
                        })
                      }
                    >
                      Use my location
                    </button>
                  )}
                  {i === 0 &&
                    r.choices?.map((hit: any) => (
                      <button
                        className="match wide"
                        key={hit.code}
                        disabled={busy}
                        onClick={() =>
                          ask(r.question, {
                            pending: r.plan,
                            selections: {
                              ...r.selections,
                              [r.choose]: hit.code,
                            },
                            gps: r.position,
                          })
                        }
                      >
                        <span>
                          {hit.name}
                          <small>{hit.detail}</small>
                        </span>
                      </button>
                    ))}
                  {i === 0 && r.routeLabel && (
                    <div className="row">
                      <button className="primary grow" onClick={() => show("")}>
                        <MapIcon />
                        View map
                      </button>
                      {backup && (
                        <button
                          disabled={busy}
                          onClick={() => {
                            edit(backup.trip);
                            Pick(backup.picked);
                            A(backup.alt);
                            F(backup.filters);
                            H(undefined);
                            Pt(undefined);
                            Backup(undefined);
                            resetGenie();
                            show("");
                          }}
                        >
                          Undo route
                        </button>
                      )}
                    </div>
                  )}
                  {r.places.length > 0 && r.routeId !== route?.id ? (
                    <small>From an earlier map search</small>
                  ) : (
                    r.places.map((p: Place, j: number) => (
                      <div key={p.id}>
                        {card(p)}
                        <small>
                          {j + 1} · {p.why}
                        </small>
                      </div>
                    ))
                  )}
                  {i === 0 && r.places.length > 0 && !r.routeLabel && (
                    <button className="wide" onClick={() => show("")}>
                      View map
                    </button>
                  )}
                </div>
              ))}
              <small>
                Places ·{" "}
                <a
                  href="https://www.geonames.org/"
                  target="_blank"
                  rel="noreferrer"
                >
                  GeoNames
                </a>{" "}
                · OpenStreetMap
              </small>
            </>
          )}
          {panel === "Local guide" && (
            <>
              <h3>{end.name}</h3>
              {Math.hypot(end.lat - 12.2958, end.lon - 76.6394) < 0.1 && (
                <>
                  <p>
                    Try Mysore Pak or Bisi Bele Bath. For cooler days, compare
                    December and January in the{" "}
                    <a
                      href="https://www.incredibleindia.gov.in/en/karnataka/mysuru"
                      target="_blank"
                      rel="noreferrer"
                    >
                      India tourism guide
                    </a>
                    .
                  </p>
                  <p>
                    Look for the ornate Durbar Hall at Mysuru Palace. For a
                    hilltop stop, explore Chamundi Hill.
                  </p>
                  <div className="row">
                    <a
                      href="https://mysore.nic.in/en/tourist-place/mysuru-palace/"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Palace & Dasara
                    </a>
                    <a
                      href="https://mysore.nic.in/en/tourist-place/chamunid-hill/"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Chamundi Hill
                    </a>
                  </div>
                </>
              )}
              {area.isFetching ? (
                <p>Checking Wikipedia…</p>
              ) : !area.data?.length ? (
                <p>No additional verified highlights found.</p>
              ) : (
                area.data.map((x) => (
                  <article key={x.url}>
                    <h3>{x.title}</h3>
                    <p>{x.excerpt}</p>
                    <a target="_blank" rel="noreferrer" href={x.url}>
                      Wikipedia · CC BY-SA
                    </a>
                  </article>
                ))
              )}
              <button
                className="wide"
                onClick={() =>
                  apply({ ...trip, points: [end], title: end.name })
                }
              >
                Explore nearby places
              </button>
            </>
          )}
          {panel === "Emergency" && (
            <>
              <p>
                For emergencies in India, use the national emergency number.
                This app does not dispatch help.
              </p>
              <a className="wide primary" href="tel:112">
                Dial 112
              </a>
              <a href="https://112.gov.in/" target="_blank" rel="noreferrer">
                Emergency Response Support System
              </a>
              <button
                className="wide"
                onClick={() => {
                  G("SOS");
                  show("");
                  E(true);
                }}
              >
                Services along route
              </button>
              <button
                className="wide"
                onClick={() =>
                  run(async () => {
                    const loc = await (await import("./client")).locate();
                    apply({ ...trip, title: "Near me", points: [loc] });
                    G("SOS");
                    E(true);
                  })
                }
              >
                <Navigation />
                Search near me
              </button>
              <p>
                OpenStreetMap coverage may be incomplete. Confirm availability
                directly.
              </p>
            </>
          )}
          {panel === "Get app" && <Downloads run={run} install={promptEvent} />}
        </section>
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}>
    <App />
  </QueryClientProvider>,
);


