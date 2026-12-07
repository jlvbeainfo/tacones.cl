import { NextRequest, NextResponse } from 'next/server';
import { isCajaAuthenticated } from '@/lib/caja-auth';
import { getCajaVariations, listCajaProducts } from '@/lib/caja-woocommerce';

export async function GET(request: NextRequest) {
    const noStore = { 'Cache-Control': 'no-store' };

    if (!(await isCajaAuthenticated())) {
        return NextResponse.json({ error: 'No autorizado.' }, { status: 401, headers: noStore });
    }

    const { searchParams } = request.nextUrl;
    const productIdParam = searchParams.get('productId');

    try {
        if (productIdParam) {
            const productId = Number(productIdParam);
            if (!Number.isInteger(productId) || productId <= 0) {
                return NextResponse.json({ error: 'productId inválido.' }, { status: 400, headers: noStore });
            }
            const variations = await getCajaVariations(productId);
            return NextResponse.json({ variations }, { headers: noStore });
        }

        const search = searchParams.get('search') || undefined;
        const products = await listCajaProducts(search);
        return NextResponse.json({ products }, { headers: noStore });
    } catch (error) {
        console.error('[Caja Products API]', error);
        return NextResponse.json(
            { error: 'No se pudieron consultar los productos en WooCommerce.' },
            { status: 502, headers: noStore }
        );
    }
}
