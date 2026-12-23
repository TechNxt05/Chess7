import crypto from "node:crypto";
import { promisify } from "node:util";
import jwt from "jsonwebtoken";
import type { FastifyRequest } from "fastify";

function resolveJwtSecret(): string {
  const configured = process.env.JWT_SECRET?.trim();
  if (configured) return configured;
  if (process.env.NODE_ENV === "production") {
    // A publicly known default would let anyone forge a login, so use a one-off secret instead.
    console.warn(
      "[auth] JWT_SECRET is not set. Using a temporary secret: everyone is signed out on each restart."
    );
    return crypto.randomBytes(48).toString("hex");
  }
  return "chess7-dev-secret-change-in-prod";
}

const JWT_SECRET = resolveJwtSecret();

// The async form keeps live games responsive: scryptSync blocks the event loop for every login.
const scrypt = promisify(crypto.scrypt) as (pw: string, salt: string, len: number) => Promise<Buffer>;

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString("hex");
  return `${salt}:${(await scrypt(password, salt, 64)).toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, "hex");
  const derived = await scrypt(password, salt, 64);
  return expected.length === derived.length && crypto.timingSafeEqual(expected, derived);
}

export interface TokenPayload {
  userId: string;
  username: string;
}

export function signToken(payload: TokenPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: "30d" });
}

export function verifyToken(token: unknown): TokenPayload | null {
  if (typeof token !== "string") return null;
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as Partial<TokenPayload>;
    return decoded.userId && decoded.username
      ? { userId: decoded.userId, username: decoded.username }
      : null;
  } catch {
    return null;
  }
}

export function getAuthUser(req: FastifyRequest): TokenPayload | null {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return null;
  return verifyToken(header.slice(7));
}
