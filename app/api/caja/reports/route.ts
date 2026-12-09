import { NextRequest, NextResponse } from 'next/server';
import { isCajaAuthenticated } from '@/lib/caja-auth';
import { listCajaOrders } from '@/lib/caja-woocommerce';
import { resolveComunaName } from '@/lib/chile-comunas';

export interface SalesReportResponse {
    range: { from: string; to: string; filter: string };
    summary: {
        totalRevenue: number;
        productsRevenue: number;
        shippingRevenue: number;
        ordersCount: number;
        unitsSold: number;
        avgTicket: number;
    };
    byDay: { date: string; total: number; orders: number; units: number }[];
    topProducts: { name: string; sku: string; units: number; revenue: number }[];
    byComuna: { comuna: string; orders: number; total: number; shipping: number }[];
    bySource: { source: 'web' | 'caja'; label: string; orders: number; total: number }[];
    orders: {
        id: number;
        number: string;
        date: string;
        status: string;
        customer: string;
        rut: string;
        comuna: string;
        source: 'web' | 'caja';
        payment: string;
        itemsSummary: string;
        units: number;
        shipping: number;
        total: number;
    }[];
}

export async function GET(request: NextRequest) {
    const noStore = { 'Cache-Control': 'no-store' };

    if (!(await isCajaAuthenticated())) {
        return NextResponse.json({ error: 'No autorizado.' }, { status: 401, headers: noStore });
    }

    const { searchParams } = request.nextUrl;
    const today = new Date();
    const defaultTo = today.toISOString().slice(0, 10);
    const defaultFromDate = new Date(today.getFullYear(), today.getMonth(), 1);
    const defaultFrom = defaultFromDate.toISOString().slice(0, 10);

    const from = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.get('from') || '')
        ? (searchParams.get('from') as string)
        : defaultFrom;
    const to = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.get('to') || '')
        ? (searchParams.get('to') as string)
        : defaultTo;
    const filter = searchParams.get('filter') || 'paid'; // 'paid' | 'completed' | 'all'

    try {
        const rawOrders = await listCajaOrders({
            after: `${from}T00:00:00`,
            before: `${to}T23:59:59`,
            perPage: 100,
            allPages: true,
        });

        const orders = rawOrders.filter((o) => {
            if (filter === 'completed') return o.status === 'completed';
            if (filter === 'paid') return o.status === 'processing' || o.status === 'completed';
            return true;
        });

        let totalRevenue = 0;
        let shippingRevenue = 0;
        let unitsSold = 0;

        const dayMap = new Map<string, { date: string; total: number; orders: number; units: number }>();
        const prodMap = new Map<string, { name: string; sku: string; units: number; revenue: number }>();
        const comunaMap = new Map<string, { comuna: string; orders: number; total: number; shipping: number }>();
        const sourceMap: Record<'web' | 'caja', { orders: number; total: number }> = {
            web: { orders: 0, total: 0 },
            caja: { orders: 0, total: 0 },
        };

        const rows: SalesReportResponse['orders'] = [];

        for (const o of orders) {
            const total = Math.round(Number(o.total) || 0);
            const shipping = Math.round(Number(o.shipping_total) || 0);
            const units = o.line_items.reduce((sum, li) => sum + (li.quantity || 0), 0);

            totalRevenue += total;
            shippingRevenue += shipping;
            unitsSold += units;

            const dayKey = (o.date_created || '').slice(0, 10) || from;
            const dayEntry = dayMap.get(dayKey) || { date: dayKey, total: 0, orders: 0, units: 0 };
            dayEntry.total += total;
            dayEntry.orders += 1;
            dayEntry.units += units;
            dayMap.set(dayKey, dayEntry);

            for (const li of o.line_items) {
                const key = `${li.product_id}-${li.variation_id}-${li.name}`;
                const existing = prodMap.get(key) || {
                    name: li.name,
                    sku: li.sku || '',
                    units: 0,
                    revenue: 0,
                };
                existing.units += li.quantity || 0;
                existing.revenue += Math.round(Number(li.total) || 0);
                prodMap.set(key, existing);
            }

            const addr = o.shipping?.address_1 ? o.shipping : o.billing;
            const comunaRaw = (addr.city?.trim() || resolveComunaName(addr.state) || 'Sin comuna').trim();
            const comunaKey = comunaRaw.toUpperCase();
            const comunaEntry = comunaMap.get(comunaKey) || {
                comuna: comunaRaw,
                orders: 0,
                total: 0,
                shipping: 0,
            };
            comunaEntry.orders += 1;
            comunaEntry.total += total;
            comunaEntry.shipping += shipping;
            comunaMap.set(comunaKey, comunaEntry);

            sourceMap[o.source].orders += 1;
            sourceMap[o.source].total += total;

            rows.push({
                id: o.id,
                number: o.number,
                date: o.date_created,
                status: o.status,
                customer: `${o.billing.first_name || ''} ${o.billing.last_name || ''}`.trim() || 'Cliente',
                rut: o.rut,
                comuna: comunaRaw,
                source: o.source,
                payment: o.payment_method_title || 'Webpay',
                itemsSummary: o.line_items.map((li) => `${li.name} x${li.quantity}`).join(' | '),
                units,
                shipping,
                total,
            });
        }

        const ordersCount = orders.length;
        const productsRevenue = Math.max(0, totalRevenue - shippingRevenue);
        const avgTicket = ordersCount > 0 ? Math.round(totalRevenue / ordersCount) : 0;

        const response: SalesReportResponse = {
            range: { from, to, filter },
            summary: {
                totalRevenue,
                productsRevenue,
                shippingRevenue,
                ordersCount,
                unitsSold,
                avgTicket,
            },
            byDay: Array.from(dayMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
            topProducts: Array.from(prodMap.values())
                .sort((a, b) => b.units - a.units || b.revenue - a.revenue)
                .slice(0, 20),
            byComuna: Array.from(comunaMap.values())
                .sort((a, b) => b.orders - a.orders || b.total - a.total)
                .slice(0, 20),
            bySource: [
                { source: 'web', label: 'Tienda Web (taconesonline.cl)', ...sourceMap.web },
                { source: 'caja', label: 'Módulo Caja', ...sourceMap.caja },
            ],
            orders: rows,
        };

        return NextResponse.json(response, { headers: noStore });
    } catch (error) {
        console.error('[Caja Reports GET]', error);
        return NextResponse.json(
            { error: 'No se pudo generar el reporte desde WooCommerce.' },
            { status: 502, headers: noStore }
        );
    }
}
