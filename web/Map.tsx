import { icons } from "./icons";
import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Place, Point, Route } from "./client";

export default function MapView({
  route,
  points,
  places,
  onPick,
  onPin,
  focus,
}: {
  route?: Route;
  points: Point[];
  places: Place[];
  onPick: (p: Place) => void;
  onPin: (p: Point) => void;
  focus?: Place;
}) {
  const root = useRef<HTMLDivElement>(null),
    map = useRef<L.Map | null>(null),
    handlers = useRef({ onPick, onPin });
  handlers.current = { onPick, onPin };
  useEffect(() => {
    const m = L.map(root.current!, {
      zoomControl: false,
      attributionControl: true,
    }).setView([12.64, 77.13], 9);
    map.current = m;
    if (points.length > 1)
      m.fitBounds(
        L.latLngBounds(points.map((p) => [p.lat, p.lon] as L.LatLngTuple)),
        { padding: [50, 65], animate: false },
      );
    L.control.zoom({ position: "topright" }).addTo(m);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · <a href="https://www.openstreetmap.org/fixthemap">Fix the map</a> · <a href="https://routing.openstreetmap.de/about.html">OSRM</a>',
    }).addTo(m);
    m.on("click", (e) =>
      handlers.current.onPin({
        name: e.latlng.lat.toFixed(4) + ", " + e.latlng.lng.toFixed(4),
        lat: e.latlng.lat,
        lon: e.latlng.lng,
      }),
    );
    const observer = new ResizeObserver(() => m.invalidateSize());
    observer.observe(root.current!);
    return () => {
      observer.disconnect();
      m.remove();
    };
  }, []);
  useEffect(() => {
    const m = map.current!,
      layer = L.layerGroup().addTo(m);
    if (route?.geometry.type === "LineString") {
      const line = route.geometry.coordinates.map(([x, y]: number[]) => [y, x]);
      L.polyline(line, { color: "#fff", opacity: 1, weight: 10 }).addTo(layer);
      L.polyline(line, {
        color: "#006956",
        opacity: 1,
        weight: 6,
        className: "road",
      }).addTo(layer);
      m.fitBounds(L.latLngBounds(line), { padding: [50, 65], animate: false });
    } else if (points.length === 1)
      m.setView([points[0].lat, points[0].lon], 14);
    points.forEach((p, i) =>
      L.marker([p.lat, p.lon], {
        interactive: false,
        zIndexOffset: 900,
        icon: L.divIcon({
          className: "end",
          html: String.fromCharCode(i + 65),
          iconSize: [34, 34],
        }),
      }).addTo(layer),
    );
    return () => {
      layer.remove();
    };
  }, [route, points]);
  useEffect(() => {
    const m = map.current!,
      layer = L.layerGroup().addTo(m);
    const draw = () => {
      layer.clearLayers();
      const used: L.Point[] = [];
      for (const p of [...(focus ? [focus] : []), ...places]) {
        const xy = m.latLngToContainerPoint([p.lat, p.lon]);
        if (
          xy.x < 10 ||
          xy.y < 10 ||
          xy.x > m.getSize().x - 10 ||
          xy.y > m.getSize().y - 10 ||
          used.some((u) => u.distanceTo(xy) < (m.getSize().x < 550 ? 42 : 58))
        )
          continue;
        used.push(xy);
        const Icon = icons[p.kind] || icons.attraction;
        const marker = L.marker([p.lat, p.lon], {
          title: p.name,
          alt: p.name,
          icon: L.divIcon({
            className: "poi " + (focus?.id === p.id ? "active" : ""),
            html: Icon,
            iconSize: [34, 34],
          }),
        }).addTo(layer);
        const tip = document.createElement("span");
        tip.textContent = p.name;
        marker.bindTooltip(tip).on("click", () => handlers.current.onPick(p));
        if (used.length >= 32) break;
      }
    };
    draw();
    m.on("moveend", draw);
    return () => {
      m.off("moveend", draw);
      layer.remove();
    };
  }, [places, focus]);
  useEffect(() => {
    if (focus) map.current?.panTo([focus.lat, focus.lon]);
  }, [focus]);
  return <div className="map" ref={root} aria-label="Interactive route map" />;
}
