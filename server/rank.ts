export type Candidate = {
  kind: string;
  name: string;
  tags: Record<string, string>;
  distance: number;
  stars: number | null;
  n: number;
  days: number;
  position: number;
  id: string;
};
export function score(q: number, d: number, t: number, f: number) {
  return Math.round(100 * (0.4 * q + 0.25 * d + 0.25 * t + 0.1 * f));
}
export function rank(p: Candidate, radius: number, taste: string[], prior = 3) {
  const q = p.n
    ? ((Number(p.stars) * p.n + 10 * prior) / (p.n + 10) - 1) / 4
    : 0.5;
  const d = Math.max(0, 1 - p.distance / radius);
  const match = taste.filter(
    (x) =>
      x &&
      [
        p.kind,
        p.tags.cuisine,
        p.tags["diet:vegetarian"] === "yes" ? "vegetarian" : "",
        p.tags["diet:vegan"] === "yes" ? "vegan" : "",
        p.tags.wheelchair === "yes" ? "accessible" : "",
        p.tags.price,
      ].some((s) => s?.toLowerCase().split(";").includes(x.toLowerCase())),
  );
  const t = match.length ? 1 : 0.5;
  return {
    ...p,
    score: score(q, d, t, 2 ** (-p.days / 90)),
    why: [
      Math.round(p.distance) + " m from path",
      ...match.map((x) => "Matches " + x),
      ...(p.n ? [p.n + " community rating(s)"] : []),
    ].join(" · "),
  };
}
