import { NextRequest, NextResponse } from 'next/server';
import {
    CAJA_COOKIE_NAME,
    clearFailedLogins,
    createCajaSessionToken,
    getCajaCookieOptions,
    isCajaAuthenticated,
    isCajaConfigured,
    isLoginRateLimited,
    recordFailedLogin,
    verifyCajaPassword,
} from '@/lib/caja-auth';
import { hasWriteCredentials } from '@/lib/caja-woocommerce';

function getClientIp(request: NextRequest): string {
    return (
        request.headers.get('cf-connecting-ip')?.trim() ||
        request.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
        request.headers.get('x-real-ip')?.trim() ||
        'unknown'
    );
}

export async function GET() {
    const authenticated = await isCajaAuthenticated();
    return NextResponse.json(
        {
            authenticated,
            configured: isCajaConfigured(),
            hasWriteKey: hasWriteCredentials(),
            isDev: process.env.NODE_ENV !== 'production',
        },
        { headers: { 'Cache-Control': 'no-store' } }
    );
}

export async function POST(request: NextRequest) {
    const noStore = { 'Cache-Control': 'no-store' };

    if (!isCajaConfigured()) {
        return NextResponse.json(
            { error: 'Falta configurar CAJA_PASSWORD en las variables de entorno.' },
            { status: 500, headers: noStore }
        );
    }

    const ip = getClientIp(request);
    if (isLoginRateLimited(ip)) {
        return NextResponse.json(
            { error: 'Demasiados intentos fallidos. Espera 5 minutos e intenta nuevamente.' },
            { status: 429, headers: noStore }
        );
    }

    try {
        const body = await request.json();
        const password = typeof body?.password === 'string' ? body.password : '';

        if (!verifyCajaPassword(password)) {
            recordFailedLogin(ip);
            return NextResponse.json(
                { error: 'Contraseña incorrecta.' },
                { status: 401, headers: noStore }
            );
        }

        clearFailedLogins(ip);
        const token = createCajaSessionToken();
        const response = NextResponse.json(
            {
                authenticated: true,
                hasWriteKey: hasWriteCredentials(),
                isDev: process.env.NODE_ENV !== 'production',
            },
            { headers: noStore }
        );
        response.cookies.set(CAJA_COOKIE_NAME, token, getCajaCookieOptions());
        return response;
    } catch {
        return NextResponse.json({ error: 'Solicitud inválida.' }, { status: 400, headers: noStore });
    }
}

export async function DELETE() {
    const response = NextResponse.json({ authenticated: false }, { headers: { 'Cache-Control': 'no-store' } });
    response.cookies.delete(CAJA_COOKIE_NAME);
    return response;
}
