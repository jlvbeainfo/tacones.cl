import { createHash, createHmac, timingSafeEqual } from 'crypto';
import { cookies } from 'next/headers';

export const CAJA_COOKIE_NAME = 'tacones_caja_session';
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 horas

const loginAttempts = new Map<string, { count: number; resetAt: number }>();
const MAX_LOGIN_ATTEMPTS = 10;
const LOGIN_WINDOW_MS = 5 * 60 * 1000;

function sha256Buffer(value: string): Buffer {
    return createHash('sha256').update(value).digest();
}

function getSigningKey(): string {
    const base = process.env.CHECKOUT_SIGNING_SECRET?.trim() || process.env.CAJA_PASSWORD?.trim() || '';
    return createHash('sha256').update(`tacones-caja-v1:${base}`).digest('hex');
}

export function isCajaConfigured(): boolean {
    return Boolean(process.env.CAJA_PASSWORD?.trim());
}

export function isLoginRateLimited(ip: string): boolean {
    const now = Date.now();
    if (loginAttempts.size > 500) {
        for (const [k, v] of loginAttempts) {
            if (v.resetAt <= now) loginAttempts.delete(k);
        }
    }
    const entry = loginAttempts.get(ip);
    if (!entry || entry.resetAt <= now) return false;
    return entry.count >= MAX_LOGIN_ATTEMPTS;
}

export function recordFailedLogin(ip: string): void {
    const now = Date.now();
    const entry = loginAttempts.get(ip);
    if (!entry || entry.resetAt <= now) {
        loginAttempts.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    } else {
        entry.count += 1;
    }
}

export function clearFailedLogins(ip: string): void {
    loginAttempts.delete(ip);
}

export function verifyCajaPassword(input: string): boolean {
    const expected = process.env.CAJA_PASSWORD?.trim();
    if (!expected || !input) return false;
    return timingSafeEqual(sha256Buffer(input), sha256Buffer(expected));
}

export function createCajaSessionToken(): string {
    const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
    const payload = `caja:${exp}`;
    const sig = createHmac('sha256', getSigningKey()).update(payload).digest('hex');
    return `${exp}.${sig}`;
}

export function verifyCajaSessionToken(token: string | undefined): boolean {
    if (!token || !isCajaConfigured()) return false;
    const parts = token.split('.');
    if (parts.length !== 2) return false;
    const [expStr, sig] = parts;
    if (!/^\d+$/.test(expStr) || !/^[0-9a-f]{64}$/i.test(sig)) return false;

    const exp = Number(expStr);
    if (exp <= Math.floor(Date.now() / 1000)) return false;

    const expectedSig = createHmac('sha256', getSigningKey()).update(`caja:${expStr}`).digest('hex');
    return timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expectedSig, 'hex'));
}

export async function isCajaAuthenticated(): Promise<boolean> {
    const cookieStore = await cookies();
    const token = cookieStore.get(CAJA_COOKIE_NAME)?.value;
    return verifyCajaSessionToken(token);
}

export function getCajaCookieOptions() {
    return {
        httpOnly: true,
        sameSite: 'strict' as const,
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: SESSION_TTL_SECONDS,
    };
}
