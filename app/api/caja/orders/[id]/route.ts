import { NextRequest, NextResponse } from 'next/server';
import { isCajaAuthenticated } from '@/lib/caja-auth';
import { updateCajaOrderStatus } from '@/lib/caja-woocommerce';

const ALLOWED_STATUSES = new Set(['processing', 'completed', 'cancelled', 'on-hold']);

export async function PATCH(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const noStore = { 'Cache-Control': 'no-store' };
    if (!(await isCajaAuthenticated())) {
        return NextResponse.json({ error: 'No autorizado.' }, { status: 401, headers: noStore });
    }

    const { id } = await params;
    const orderId = Number(id);
    if (!Number.isInteger(orderId) || orderId <= 0) {
        return NextResponse.json({ error: 'ID de pedido inválido.' }, { status: 400, headers: noStore });
    }

    try {
        const body = await request.json();
        const status = String(body?.status || '');
        if (!ALLOWED_STATUSES.has(status)) {
            return NextResponse.json({ error: 'Estado de pedido inválido.' }, { status: 400, headers: noStore });
        }

        const result = await updateCajaOrderStatus(
            orderId,
            status as 'processing' | 'completed' | 'cancelled' | 'on-hold'
        );
        if (result.error || !result.order) {
            return NextResponse.json(
                { error: result.error || 'No se pudo actualizar el estado del pedido.' },
                { status: result.status, headers: noStore }
            );
        }

        return NextResponse.json({ order: result.order }, { headers: noStore });
    } catch (error) {
        console.error('[Caja Order PATCH]', error);
        return NextResponse.json({ error: 'Error inesperado al actualizar el pedido.' }, { status: 500, headers: noStore });
    }
}
