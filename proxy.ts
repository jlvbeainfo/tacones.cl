import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const BYPASS_COOKIE = 'tacones_maintenance_bypass';
const BYPASS_MAX_AGE_SECONDS = 60 * 60 * 12; // 12 horas

function safeEqual(a: string, b: string): boolean {
    if (!a || !b || a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
        diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }
    return diff === 0;
}

function isAlwaysAllowedPath(pathname: string): boolean {
    if (
        pathname === '/mantenimiento' ||
        pathname.startsWith('/mantenimiento/') ||
        pathname === '/caja' ||
        pathname.startsWith('/caja/') ||
        pathname.startsWith('/api/caja/') ||
        pathname === '/api/revalidate' ||
        pathname.startsWith('/_next/')
    ) {
        return true;
    }

    // Permitir assets estáticos (logo, favicon, fuentes, etc.)
    if (/\.(?:ico|png|jpe?g|webp|gif|svg|avif|css|js|map|woff2?|ttf)$/i.test(pathname)) {
        return true;
    }

    return false;
}

export function proxy(request: NextRequest) {
    const isMaintenance = process.env.MAINTENANCE_MODE?.trim().toLowerCase() === 'true';
    if (!isMaintenance) {
        return NextResponse.next();
    }

    const { pathname, searchParams } = request.nextUrl;
    const bypassKey = process.env.MAINTENANCE_BYPASS_KEY?.trim() || '';

    // Permitir desactivar vista previa con ?preview=off
    const previewParam = searchParams.get('preview');
    if (previewParam === 'off') {
        const cleanUrl = request.nextUrl.clone();
        cleanUrl.searchParams.delete('preview');
        const res = NextResponse.redirect(cleanUrl);
        res.cookies.delete(BYPASS_COOKIE);
        return res;
    }

    // Permitir activar vista previa con ?preview=<MAINTENANCE_BYPASS_KEY>
    if (bypassKey && previewParam && safeEqual(previewParam, bypassKey)) {
        const cleanUrl = request.nextUrl.clone();
        cleanUrl.searchParams.delete('preview');
        const res = NextResponse.redirect(cleanUrl);
        res.cookies.set(BYPASS_COOKIE, bypassKey, {
            httpOnly: true,
            sameSite: 'lax',
            secure: process.env.NODE_ENV === 'production',
            path: '/',
            maxAge: BYPASS_MAX_AGE_SECONDS,
        });
        return res;
    }

    if (isAlwaysAllowedPath(pathname)) {
        return NextResponse.next();
    }

    // Si tiene cookie válida de vista previa, permitir navegar toda la tienda normalmente
    const cookieVal = request.cookies.get(BYPASS_COOKIE)?.value || '';
    if (bypassKey && cookieVal && safeEqual(cookieVal, bypassKey)) {
        return NextResponse.next();
    }

    // Para rutas API públicas (ej. /api/checkout), responder 503 JSON sin caché
    if (pathname.startsWith('/api/')) {
        return NextResponse.json(
            { error: 'La tienda se encuentra temporalmente en mantenimiento. Intenta nuevamente pronto.' },
            {
                status: 503,
                headers: {
                    'Retry-After': '3600',
                    'Cache-Control': 'no-store',
                },
            }
        );
    }

    // Reescribir a /mantenimiento con HTTP 503 (amigable con SEO y sin caché en Cloudflare)
    const maintenanceUrl = new URL('/mantenimiento', request.url);
    return NextResponse.rewrite(maintenanceUrl, {
        status: 503,
        headers: {
            'Retry-After': '3600',
            'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
    });
}

export const config = {
    matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
