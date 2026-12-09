import { NextRequest, NextResponse } from 'next/server';
import { isCajaAuthenticated } from '@/lib/caja-auth';
import {
    createCajaProduct,
    getCajaVariations,
    listCajaCategories,
    listCajaProducts,
} from '@/lib/caja-woocommerce';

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
        const includeDrafts = searchParams.get('includeDrafts') === '1';
        const includeCategories = searchParams.get('includeCategories') === '1';

        const [products, categories] = await Promise.all([
            listCajaProducts(search, { includeDrafts }),
            includeCategories ? listCajaCategories() : Promise.resolve(undefined),
        ]);

        return NextResponse.json(
            { products, ...(categories ? { categories } : {}) },
            { headers: noStore }
        );
    } catch (error) {
        console.error('[Caja Products GET]', error);
        return NextResponse.json(
            { error: 'No se pudieron consultar los productos en WooCommerce.' },
            { status: 502, headers: noStore }
        );
    }
}

export async function POST(request: NextRequest) {
    const noStore = { 'Cache-Control': 'no-store' };

    if (!(await isCajaAuthenticated())) {
        return NextResponse.json({ error: 'No autorizado.' }, { status: 401, headers: noStore });
    }

    try {
        const body = await request.json();
        const name = String(body?.name || '').trim();
        if (!name) {
            return NextResponse.json({ error: 'El nombre del producto es obligatorio.' }, { status: 400, headers: noStore });
        }

        const type = body?.type === 'variable' ? 'variable' : 'simple';
        const status = body?.status === 'draft' ? 'draft' : 'publish';
        const categoryIds = Array.isArray(body?.categoryIds)
            ? body.categoryIds.map(Number).filter((id: number) => Number.isInteger(id) && id > 0)
            : [];
        const sizes = Array.isArray(body?.sizes)
            ? body.sizes.map((s: unknown) => String(s).trim()).filter(Boolean)
            : [];
        const imageUrls = Array.isArray(body?.imageUrls)
            ? body.imageUrls.map((u: unknown) => String(u).trim()).filter(Boolean)
            : [];

        const result = await createCajaProduct({
            name,
            sku: typeof body?.sku === 'string' ? body.sku : '',
            type,
            status,
            regular_price: String(body?.regular_price ?? '0'),
            sale_price: typeof body?.sale_price === 'string' ? body.sale_price : '',
            description: typeof body?.description === 'string' ? body.description : '',
            categoryIds,
            imageUrls,
            manage_stock: Boolean(body?.manage_stock),
            stock_quantity: body?.stock_quantity !== undefined && body?.stock_quantity !== null ? Number(body.stock_quantity) : 0,
            stock_status: body?.stock_status === 'outofstock' ? 'outofstock' : 'instock',
            color: typeof body?.color === 'string' ? body.color : '',
            sizes,
            initialStockPerSize: Number(body?.initialStockPerSize ?? 1),
        });

        if (result.error || !result.product) {
            return NextResponse.json(
                { error: result.error || 'No se pudo crear el producto.' },
                { status: result.status, headers: noStore }
            );
        }

        return NextResponse.json({ product: result.product }, { status: 201, headers: noStore });
    } catch (error) {
        console.error('[Caja Products POST]', error);
        return NextResponse.json({ error: 'Error inesperado al crear el producto.' }, { status: 500, headers: noStore });
    }
}
