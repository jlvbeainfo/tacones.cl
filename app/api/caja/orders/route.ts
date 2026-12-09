import { NextRequest, NextResponse } from 'next/server';
import { isCajaAuthenticated } from '@/lib/caja-auth';
import { CajaOrder, createCajaOrder, getCajaOrderById, listCajaOrders } from '@/lib/caja-woocommerce';

export async function GET(request: NextRequest) {
    const noStore = { 'Cache-Control': 'no-store' };

    if (!(await isCajaAuthenticated())) {
        return NextResponse.json({ error: 'No autorizado.' }, { status: 401, headers: noStore });
    }

    const { searchParams } = request.nextUrl;
    const idParam = searchParams.get('id');
    const search = searchParams.get('search') || undefined;
    const status = searchParams.get('status') || undefined;

    try {
        if (idParam) {
            const orderId = Number(idParam);
            if (!Number.isInteger(orderId) || orderId <= 0) {
                return NextResponse.json({ error: 'ID de pedido inválido.' }, { status: 400, headers: noStore });
            }
            const order = await getCajaOrderById(orderId);
            if (!order) {
                return NextResponse.json({ error: 'Pedido no encontrado.' }, { status: 404, headers: noStore });
            }
            return NextResponse.json({ order }, { headers: noStore });
        }

        const orders = await listCajaOrders({ search, status, perPage: 30 });
        return NextResponse.json({ orders }, { headers: noStore });
    } catch (error) {
        console.error('[Caja Orders GET]', error);
        return NextResponse.json(
            { error: 'No se pudieron cargar los pedidos desde WooCommerce.' },
            { status: 502, headers: noStore }
        );
    }
}

interface IncomingItem {
    productId: number;
    variationId?: number;
    quantity: number;
    name?: string;
    sku?: string;
    size?: string;
    unitPrice?: number;
}

export async function POST(request: NextRequest) {
    const noStore = { 'Cache-Control': 'no-store' };

    if (!(await isCajaAuthenticated())) {
        return NextResponse.json({ error: 'No autorizado.' }, { status: 401, headers: noStore });
    }

    try {
        const body = await request.json();
        const rawItems: IncomingItem[] = Array.isArray(body?.items) ? body.items : [];

        if (rawItems.length === 0 || rawItems.length > 20) {
            return NextResponse.json(
                { error: 'Agrega entre 1 y 20 productos antes de registrar la venta.' },
                { status: 400, headers: noStore }
            );
        }

        const items = rawItems.map((i) => ({
            productId: Number(i.productId),
            variationId: i.variationId ? Number(i.variationId) : undefined,
            quantity: Math.min(10, Math.max(1, Number(i.quantity) || 1)),
            name: String(i.name || ''),
            sku: String(i.sku || ''),
            size: String(i.size || ''),
            unitPrice: Math.max(0, Number(i.unitPrice) || 0),
        }));

        if (items.some((i) => !Number.isInteger(i.productId) || i.productId <= 0)) {
            return NextResponse.json({ error: 'Productos inválidos.' }, { status: 400, headers: noStore });
        }

        const shippingCost = Math.max(0, Math.round(Number(body?.shippingCost) || 0));
        const shippingTitle = String(body?.shippingTitle || (shippingCost > 0 ? 'Envío adicional' : '')).trim();
        const courier = String(body?.courier || '').trim();
        const paymentNote = String(body?.paymentNote || '').trim();
        const customerNote = String(body?.customerNote || '').trim();
        const orderStatus = body?.status === 'completed' ? 'completed' : 'processing';

        const customer = {
            firstName: String(body?.customer?.firstName || '').trim(),
            lastName: String(body?.customer?.lastName || '').trim(),
            rut: String(body?.customer?.rut || '').trim(),
            phone: String(body?.customer?.phone || '').trim(),
            email: String(body?.customer?.email || '').trim(),
            address1: String(body?.customer?.address1 || '').trim(),
            address2: String(body?.customer?.address2 || '').trim(),
            city: String(body?.customer?.city || '').trim(),
            state: String(body?.customer?.state || '').trim(),
        };

        // Modo simulación disponible SOLO en desarrollo local para probar sin afectar stock en producción
        const dryRun = Boolean(body?.dryRun) && process.env.NODE_ENV !== 'production';
        if (dryRun) {
            const subtotal = items.reduce((acc, i) => acc + i.unitPrice * i.quantity, 0);
            const simulatedOrder: CajaOrder = {
                id: Math.floor(900000 + Math.random() * 99999),
                number: `SIM-${Math.floor(1000 + Math.random() * 8999)}`,
                status: orderStatus,
                date_created: new Date().toISOString(),
                total: String(subtotal + shippingCost),
                shipping_total: String(shippingCost),
                payment_method: 'transbank_webpay_plus_rest',
                payment_method_title: paymentNote ? `Webpay (${paymentNote})` : 'Webpay (Simulación)',
                customer_note: customerNote,
                rut: customer.rut,
                courier: courier || shippingTitle,
                source: 'caja',
                billing: {
                    first_name: customer.firstName || 'Cliente',
                    last_name: customer.lastName || 'Prueba',
                    address_1: customer.address1,
                    address_2: customer.address2,
                    city: customer.city,
                    state: customer.state,
                    country: 'CL',
                    email: customer.email,
                    phone: customer.phone,
                },
                shipping: {
                    first_name: customer.firstName || 'Cliente',
                    last_name: customer.lastName || 'Prueba',
                    address_1: customer.address1,
                    address_2: customer.address2,
                    city: customer.city,
                    state: customer.state,
                    country: 'CL',
                    phone: customer.phone,
                },
                line_items: items.map((item, idx) => ({
                    id: idx + 1,
                    name: item.size ? `${item.name} - Talla ${item.size}` : item.name || `Producto #${item.productId}`,
                    product_id: item.productId,
                    variation_id: item.variationId || 0,
                    quantity: item.quantity,
                    total: String(item.unitPrice * item.quantity),
                    sku: item.sku,
                })),
                shipping_lines:
                    shippingCost > 0
                        ? [{ method_id: 'flat_rate', method_title: shippingTitle || 'Envío adicional', total: String(shippingCost) }]
                        : [],
            };
            return NextResponse.json({ order: simulatedOrder, simulated: true }, { status: 201, headers: noStore });
        }

        const result = await createCajaOrder({
            items: items.map(({ productId, variationId, quantity }) => ({ productId, variationId, quantity })),
            shippingCost,
            shippingTitle,
            courier,
            paymentNote,
            customerNote,
            status: orderStatus,
            customer,
        });

        if (result.error || !result.order) {
            return NextResponse.json(
                { error: result.error || 'No se pudo registrar la venta.' },
                { status: result.status, headers: noStore }
            );
        }

        return NextResponse.json({ order: result.order, simulated: false }, { status: 201, headers: noStore });
    } catch (error) {
        console.error('[Caja Orders POST]', error);
        return NextResponse.json(
            { error: 'Error inesperado al registrar la venta.' },
            { status: 500, headers: noStore }
        );
    }
}
