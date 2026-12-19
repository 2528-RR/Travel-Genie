import { randomInt } from "node:crypto";
export const newCode = () => randomInt(0, 1000000).toString().padStart(6, "0");
export const expiresAt = (now: number) => now + 5 * 60 * 1000;
export const validAt = (expires: number, now: number, attempts: number) =>
  expires > now && attempts < 5;
