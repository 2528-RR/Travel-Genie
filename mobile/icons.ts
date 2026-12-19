import sharp from "sharp";
import { readdirSync } from "node:fs";
const icon = (size: number, pad = 0) =>
  sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${-pad} ${-pad} ${100 + 2 * pad} ${100 + 2 * pad}"><rect x="-200" y="-200" height="500" width="500" fill="#005949"/><g transform="rotate(-17 50 50)" stroke="white" stroke-width="5" fill="none"><ellipse cx="50" cy="52" rx="39" ry="19"/><ellipse cx="50" cy="52" rx="19" ry="39"/></g><circle cx="50" cy="52" r="7" fill="#ffd272"/><path d="M75 7Q77 20 89 21Q77 23 75 36Q73 23 61 21Q73 19 75 7" fill="#ffd272"/></svg>`,
    ),
  ).png();
for (const n of [192, 512])
  await icon(n).toFile("web/public/icon" + n + ".png");
const res = "mobile/android/app/src/main/res/";
for (const dir of readdirSync(res)) {
  if (dir.startsWith("mipmap-"))
    for (const f of readdirSync(res + dir).filter((x) => x.endsWith(".png"))) {
      const p = res + dir + "/" + f;
      const { width } = await sharp(p).metadata();
      await icon(width || 192, f.includes("foreground") ? 40 : 8).toFile(p);
    }
  if (dir.startsWith("drawable"))
    for (const f of readdirSync(res + dir).filter((x) => x === "splash.png")) {
      const p = res + dir + "/" + f;
      const { width, height } = await sharp(p).metadata();
      await sharp({
        create: {
          width: width!,
          height: height!,
          channels: 3,
          background: "#005949",
        },
      })
        .composite([
          {
            input: await icon(
              Math.round(Math.min(width!, height!) / 3),
            ).toBuffer(),
          },
        ])
        .png()
        .toFile(p);
    }
}
