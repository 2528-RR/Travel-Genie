import { Capacitor, CapacitorHttp } from "@capacitor/core";
import { SecureStoragePlugin as secure } from "capacitor-secure-storage-plugin";
import { create } from "zustand";
export const native = Capacitor.isNativePlatform();
export let api = native
  ? import.meta.env.VITE_API_URL || "http://127.0.0.1:4317"
  : "";
export type Point = { name: string; lat: number; lon: number };
export type Place = Point & {
  id: string;
  kind: string;
  tags: Record<string, string>;
  stars: number | null;
  n: number;
  distance: number;
  why: string;
  open: boolean | null;
  score: number;
  position: number;
};
export type Route = {
  geometry: { type: string; coordinates: any };
  duration: number;
  distance: number;
  id: string;
  seed: boolean;
};
export type Stop = Point & { day: number };
export type Trip = {
  title: string;
  points: Point[];
  stops: Stop[];
  mode: string;
  reminder?: string;
};
export type Saved = {
  id: string;
  revision: number;
  body: Trip;
  until?: number;
};
export const initial: Trip = {
  title: "Bengaluru to Mysuru",
  mode: "car",
  points: [
    { name: "Bengaluru", lat: 12.9716, lon: 77.5946 },
    { name: "Mysuru", lat: 12.2958, lon: 76.6394 },
  ],
  stops: [],
};
export const useStore = create<{
  panel: string;
  trip: Trip;
  show: (panel: string) => void;
  edit: (t: Trip) => void;
}>((set) => ({
  panel: "",
  trip: initial,
  show: (panel) => set({ panel }),
  edit: (trip) => set({ trip }),
}));
let tokens: any = null;
const ready = native
  ? secure
      .get({ key: "session" })
      .then((r) => (tokens = JSON.parse(r.value)))
      .catch(() => null)
  : Promise.resolve();
const config =
  native && api === "http://127.0.0.1:4317"
    ? import("@capacitor/device").then(async ({ Device }) => {
        if ((await Device.getInfo()).isVirtual) api = "http://10.0.2.2:4317";
      })
    : Promise.resolve();
let refreshing: Promise<any> | undefined;
export async function request(
  path: string,
  body?: any,
  method = body === undefined ? "GET" : "POST",
  retry = true,
): Promise<any> {
  await ready;
  await config;
  const response = native
    ? await CapacitorHttp.request({
        url: api + "/v1/" + path,
        method,
        headers: {
          "Content-Type": "application/json",
          "X-Client": "android",
          ...(tokens ? { Authorization: "Bearer " + tokens.access } : {}),
        },
        data: body,
        connectTimeout: 10000,
        readTimeout: 75000,
      }).then((r) => ({
        status: r.status,
        ok: r.status >= 200 && r.status < 300,
        json: async () => r.data,
      }))
    : await fetch(api + "/v1/" + path, {
        method,
        credentials: native ? "omit" : "include",
        headers: {
          "Content-Type": "application/json",
          "X-Client": native ? "android" : "web",
          ...(tokens ? { Authorization: "Bearer " + tokens.access } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
  const data = await response.json().catch(() => null);
  if (
    retry &&
    (response.status === 401 ||
      (!data && path === "session" && localStorage.member)) &&
    !path.startsWith("auth/")
  ) {
    try {
      await (refreshing ??= request(
        "auth/refresh",
        { refresh: tokens?.refresh },
        "POST",
        false,
      ).finally(() => (refreshing = undefined)));
      return request(path, body, method, false);
    } catch {
      delete localStorage.member;
      if (path === "session") return null;
    }
  }
  if (!response.ok)
    throw Error(
      data?.error ||
        (response.status === 429
          ? "Please slow down and try again shortly."
          : "Could not complete that request."),
    );
  if (native && data?.access) {
    tokens = data;
    await secure.set({ key: "session", value: JSON.stringify(data) });
  }
  if (path === "auth/logout") {
    tokens = null;
    if (native) await secure.remove({ key: "session" }).catch(() => {});
  }
  return data;
}
export async function share(url: string) {
  if (native) {
    const { Share } = await import("@capacitor/share");
    await Share.share({ url });
  } else if (navigator.share) await navigator.share({ url });
  else await navigator.clipboard.writeText(url);
}
export async function locate(): Promise<Point> {
  const p = native
    ? await (
        await import("@capacitor/geolocation")
      ).Geolocation.getCurrentPosition()
    : await new Promise<GeolocationPosition>((ok, no) =>
        navigator.geolocation.getCurrentPosition(ok, no, { timeout: 12000 }),
      );
  return {
    name: "My location",
    lat: p.coords.latitude,
    lon: p.coords.longitude,
  };
}
export async function remind(t: Saved) {
  const at = new Date(t.body.reminder || 0);
  if (!(at.getTime() > Date.now())) return;
  if (native) {
    const { LocalNotifications: n } =
      await import("@capacitor/local-notifications");
    if ((await n.requestPermissions()).display === "granted")
      await n.schedule({
        notifications: [
          {
            id: parseInt(t.id.slice(0, 7), 16),
            title: t.body.title,
            body: "Time for your trip",
            schedule: { at },
          },
        ],
      });
  } else if (
    "Notification" in window &&
    (await Notification.requestPermission()) === "granted" &&
    at.getTime() - Date.now() < 2147483647
  )
    setTimeout(
      () =>
        void navigator.serviceWorker.ready.then((r) =>
          r.showNotification(t.body.title, { body: "Time for your trip" }),
        ),
      at.getTime() - Date.now(),
    );
}
