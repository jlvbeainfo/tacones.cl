import { NextRequest, NextResponse } from 'next/server';
import { isCajaAuthenticated } from '@/lib/caja-auth';
import { batchUpdateCajaVariations, getCajaVariations } from '@/lib/caja-woocommerce';

export async function GET(
    _request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const noStore = { 'Cache-Control': 'no-store' };
    if (!(await isCajaAuthenticated())) {
        return NextResponse.json({ error: 'No autorizado.' }, { status: 401, headers: noStore });
    }

    const { id } = await params;
    const productId = Number(id);
    if (!Number.isInteger(productId) || productId <= 0) {
        return NextResponse.json({ error: 'ID de producto inválido.' }, { status: 400, headers: noStore });
    }

    try {
        const variations = await getCajaVariations(productId);
        return NextResponse.json({ variations }, { headers: noStore });
    } catch (error) {
        console.error('[Caja Variations GET]', error);
        return NextResponse.json({ error: 'No se pudieron cargar las variaciones.' }, { status: 502, headers: noStore });
    }
}

export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const noStore = { 'Cache-Control': 'no-store' };
    if (!(await isCajaAuthenticated())) {
        return NextResponse.json({ error: 'No autorizado.' }, { status: 401, headers: noStore });
    }

    const { id } = await params;
    const productId = Number(id);
    if (!Number.isInteger(productId) || productId <= 0) {
        return NextResponse.json({ error: 'ID de producto inválido.' }, { status: 400, headers: noStore });
    }

    try {
        const body = await request.json();
        const result = await batchUpdateCajaVariations(productId, {
            create: Array.isArray(body?.create) ? body.create : undefined,
            update: Array.isArray(body?.update) ? body.update : undefined,
            delete: Array.isArray(body?.delete) ? body.delete.map(Number).filter((n: number) => Number.isInteger(n) && n > 0) : undefined,
        });

        if (result.error) {
            return NextResponse.json({ error: result.error }, { status: result.status, headers: noStore });
        }

        return NextResponse.json({ variations: result.variations || [] }, { headers: noStore });
    } catch (error) {
        console.error('[Caja Variations POST]', error);
        return NextResponse.json({ error: 'No se pudieron guardar las variaciones.' }, { status: 500, headers: noStore });
    }
}
