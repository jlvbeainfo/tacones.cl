import { NextRequest, NextResponse } from 'next/server';
import { isCajaAuthenticated } from '@/lib/caja-auth';
import { deleteCajaProduct, updateCajaProduct } from '@/lib/caja-woocommerce';

export async function PUT(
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
        const result = await updateCajaProduct(productId, {
            ...(body?.name !== undefined ? { name: String(body.name) } : {}),
            ...(body?.sku !== undefined ? { sku: String(body.sku) } : {}),
            ...(body?.status === 'publish' || body?.status === 'draft' || body?.status === 'private'
                ? { status: body.status }
                : {}),
            ...(body?.regular_price !== undefined ? { regular_price: String(body.regular_price) } : {}),
            ...(body?.sale_price !== undefined ? { sale_price: String(body.sale_price) } : {}),
            ...(body?.description !== undefined ? { description: String(body.description) } : {}),
            ...(Array.isArray(body?.categoryIds)
                ? { categoryIds: body.categoryIds.map(Number).filter((c: number) => Number.isInteger(c) && c > 0) }
                : {}),
            ...(Array.isArray(body?.imageUrls)
                ? { imageUrls: body.imageUrls.map((u: unknown) => String(u).trim()).filter(Boolean) }
                : {}),
            ...(body?.manage_stock !== undefined ? { manage_stock: Boolean(body.manage_stock) } : {}),
            ...(body?.stock_quantity !== undefined ? { stock_quantity: body.stock_quantity === null ? null : Number(body.stock_quantity) } : {}),
            ...(body?.stock_status === 'instock' || body?.stock_status === 'outofstock'
                ? { stock_status: body.stock_status }
                : {}),
        });

        if (result.error || !result.product) {
            return NextResponse.json(
                { error: result.error || 'No se pudo actualizar el producto.' },
                { status: result.status, headers: noStore }
            );
        }

        return NextResponse.json({ product: result.product }, { headers: noStore });
    } catch (error) {
        console.error('[Caja Product PUT]', error);
        return NextResponse.json({ error: 'Error inesperado al actualizar.' }, { status: 500, headers: noStore });
    }
}

export async function DELETE(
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
        const result = await deleteCajaProduct(productId);
        if (result.error) {
            return NextResponse.json({ error: result.error }, { status: result.status, headers: noStore });
        }
        return NextResponse.json({ deleted: true }, { headers: noStore });
    } catch (error) {
        console.error('[Caja Product DELETE]', error);
        return NextResponse.json({ error: 'Error al eliminar el producto.' }, { status: 500, headers: noStore });
    }
}
