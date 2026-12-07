export interface CajaOrderAddress {
    first_name: string;
    last_name: string;
    company?: string;
    address_1: string;
    address_2?: string;
    city: string;
    state: string;
    postcode?: string;
    country: string;
    email?: string;
    phone?: string;
}

export interface CajaOrderLineItem {
    id: number;
    name: string;
    product_id: number;
    variation_id: number;
    quantity: number;
    total: string;
    sku: string;
    meta_data?: { id?: number; key: string; display_key?: string; value: unknown; display_value?: unknown }[];
}

export interface CajaShippingLine {
    id?: number;
    method_id: string;
    method_title: string;
    total: string;
}

export interface CajaOrder {
    id: number;
    number: string;
    status: string;
    date_created: string;
    total: string;
    shipping_total: string;
    payment_method: string;
    payment_method_title: string;
    customer_note: string;
    rut: string;
    courier: string;
    billing: CajaOrderAddress;
    shipping: CajaOrderAddress;
    line_items: CajaOrderLineItem[];
    shipping_lines: CajaShippingLine[];
}

export interface CajaProductItem {
    id: number;
    name: string;
    slug: string;
    sku: string;
    type: string;
    price: string;
    stock_status: string;
    stock_quantity: number | null;
    purchasable: boolean;
    image: string;
    variations: number[];
    attributes: { name: string; slug: string; options: string[] }[];
}

export interface CajaVariationItem {
    id: number;
    sku: string;
    price: string;
    purchasable: boolean;
    stock_status: string;
    stock_quantity: number | null;
    size: string;
    color: string;
}

export interface CreateCajaOrderPayload {
    items: {
        productId: number;
        variationId?: number;
        quantity: number;
    }[];
    shippingCost: number;
    shippingTitle: string;
    courier: string;
    paymentNote?: string;
    customerNote?: string;
    status: 'processing' | 'completed';
    customer: {
        firstName: string;
        lastName: string;
        rut: string;
        phone: string;
        email: string;
        address1: string;
        address2: string;
        city: string;
        state: string;
    };
}

function getApiUrl(): string {
    return (process.env.WOOCOMMERCE_API_URL || '').replace(/\/$/, '');
}

function getWpOrigin(): string {
    try {
        const raw =
            process.env.NEXT_PUBLIC_WORDPRESS_URL ||
            (process.env.WOOCOMMERCE_API_URL ? new URL(process.env.WOOCOMMERCE_API_URL).origin : '');
        return raw.replace(/\/$/, '');
    } catch {
        return '';
    }
}

function maskImageUrl(url: string): string {
    const wpOrigin = getWpOrigin();
    if (!url || !wpOrigin) return url;
    return url.split(`${wpOrigin}/wp-content/`).join('/wp-content/');
}

function getReadAuthHeader(): string | null {
    const key = process.env.WOOCOMMERCE_POS_CONSUMER_KEY?.trim() || process.env.WOOCOMMERCE_CONSUMER_KEY?.trim();
    const secret =
        process.env.WOOCOMMERCE_POS_CONSUMER_SECRET?.trim() || process.env.WOOCOMMERCE_CONSUMER_SECRET?.trim();
    if (!key || !secret) return null;
    return `Basic ${Buffer.from(`${key}:${secret}`).toString('base64')}`;
}

function getWriteAuthHeader(): string | null {
    const key = process.env.WOOCOMMERCE_POS_CONSUMER_KEY?.trim();
    const secret = process.env.WOOCOMMERCE_POS_CONSUMER_SECRET?.trim();
    if (!key || !secret) return null;
    return `Basic ${Buffer.from(`${key}:${secret}`).toString('base64')}`;
}

export function hasWriteCredentials(): boolean {
    return Boolean(getWriteAuthHeader());
}

function extractMeta(metaData: { key: string; value: unknown }[] | undefined, keys: string[]): string {
    if (!Array.isArray(metaData)) return '';
    for (const key of keys) {
        const found = metaData.find((m) => m.key === key && m.value !== null && m.value !== undefined && String(m.value).trim() !== '');
        if (found) return String(found.value).trim();
    }
    return '';
}

interface RawWcOrder {
    id: number;
    number?: string;
    status: string;
    date_created: string;
    total: string;
    shipping_total: string;
    payment_method: string;
    payment_method_title: string;
    customer_note: string;
    billing: CajaOrderAddress;
    shipping: CajaOrderAddress;
    line_items: CajaOrderLineItem[];
    shipping_lines: CajaShippingLine[];
    meta_data?: { key: string; value: unknown }[];
}

function normalizeOrder(raw: RawWcOrder): CajaOrder {
    const shippingTitle = raw.shipping_lines?.[0]?.method_title || '';
    const courierMeta = extractMeta(raw.meta_data, ['_tacones_courier', 'courier']);
    return {
        id: raw.id,
        number: raw.number || String(raw.id),
        status: raw.status,
        date_created: raw.date_created,
        total: raw.total || '0',
        shipping_total: raw.shipping_total || '0',
        payment_method: raw.payment_method || '',
        payment_method_title: raw.payment_method_title || '',
        customer_note: raw.customer_note || '',
        rut: extractMeta(raw.meta_data, ['_billing_rut', 'RUT', 'billing_rut']),
        courier: courierMeta || shippingTitle,
        billing: raw.billing,
        shipping: raw.shipping,
        line_items: Array.isArray(raw.line_items) ? raw.line_items : [],
        shipping_lines: Array.isArray(raw.shipping_lines) ? raw.shipping_lines : [],
    };
}

export async function listCajaProducts(search?: string): Promise<CajaProductItem[]> {
    const apiUrl = getApiUrl();
    const auth = getReadAuthHeader();
    if (!apiUrl || !auth) return [];

    const params = new URLSearchParams({ per_page: '100', status: 'publish', page: '1' });
    if (search?.trim()) {
        params.set('search', search.trim());
    }

    const firstRes = await fetch(`${apiUrl}/products?${params.toString()}`, {
        headers: { Authorization: auth, 'Content-Type': 'application/json' },
        cache: 'no-store',
    });
    if (!firstRes.ok) return [];

    const firstPage = await firstRes.json();
    if (!Array.isArray(firstPage)) return [];

    const totalPages = Math.min(20, Math.max(1, parseInt(firstRes.headers.get('x-wp-totalpages') || '1', 10) || 1));
    let rawAll = firstPage;

    if (totalPages > 1) {
        const rest = await Promise.all(
            Array.from({ length: totalPages - 1 }, (_, i) => {
                const pageParams = new URLSearchParams(params);
                pageParams.set('page', String(i + 2));
                return fetch(`${apiUrl}/products?${pageParams.toString()}`, {
                    headers: { Authorization: auth, 'Content-Type': 'application/json' },
                    cache: 'no-store',
                }).then(async (r) => {
                    if (!r.ok) return [];
                    const d = await r.json();
                    return Array.isArray(d) ? d : [];
                });
            })
        );
        rawAll = [firstPage, ...rest].flat();
    }

    return rawAll.map((p) => ({
        id: p.id,
        name: p.name || '',
        slug: p.slug || '',
        sku: p.sku || '',
        type: p.type || 'simple',
        price: p.price || '0',
        stock_status: p.stock_status || 'outofstock',
        stock_quantity: typeof p.stock_quantity === 'number' ? p.stock_quantity : null,
        purchasable: Boolean(p.purchasable),
        image: p.images?.[0]?.src ? maskImageUrl(p.images[0].src) : '',
        variations: Array.isArray(p.variations) ? p.variations : [],
        attributes: Array.isArray(p.attributes) ? p.attributes : [],
    }));
}

export async function getCajaVariations(productId: number): Promise<CajaVariationItem[]> {
    const apiUrl = getApiUrl();
    const auth = getReadAuthHeader();
    if (!apiUrl || !auth) return [];

    const res = await fetch(`${apiUrl}/products/${productId}/variations?per_page=50`, {
        headers: { Authorization: auth, 'Content-Type': 'application/json' },
        cache: 'no-store',
    });
    if (!res.ok) return [];

    const data = await res.json();
    if (!Array.isArray(data)) return [];

    return data.map((v) => {
        const attrs: { name: string; slug: string; option: string }[] = Array.isArray(v.attributes) ? v.attributes : [];
        const size =
            attrs.find((a) => a.name?.toUpperCase() === 'TALLA' || a.slug?.toLowerCase() === 'talla')?.option || '';
        const color =
            attrs.find((a) => a.name?.toUpperCase() === 'COLOR' || a.slug?.toLowerCase() === 'color')?.option || '';
        return {
            id: v.id,
            sku: v.sku || '',
            price: v.price || '0',
            purchasable: Boolean(v.purchasable),
            stock_status: v.stock_status || 'outofstock',
            stock_quantity: typeof v.stock_quantity === 'number' ? v.stock_quantity : null,
            size,
            color,
        };
    });
}

export async function listCajaOrders(options?: { search?: string; status?: string; perPage?: number }): Promise<CajaOrder[]> {
    const apiUrl = getApiUrl();
    const auth = getReadAuthHeader();
    if (!apiUrl || !auth) return [];

    const params = new URLSearchParams({
        per_page: String(options?.perPage || 30),
        orderby: 'date',
        order: 'desc',
    });
    if (options?.search?.trim()) params.set('search', options.search.trim());
    if (options?.status && options.status !== 'any') params.set('status', options.status);

    const res = await fetch(`${apiUrl}/orders?${params.toString()}`, {
        headers: { Authorization: auth, 'Content-Type': 'application/json' },
        cache: 'no-store',
    });
    if (!res.ok) return [];

    const data = await res.json();
    if (!Array.isArray(data)) return [];
    return data.map(normalizeOrder);
}

export async function getCajaOrderById(orderId: number): Promise<CajaOrder | null> {
    const apiUrl = getApiUrl();
    const auth = getReadAuthHeader();
    if (!apiUrl || !auth) return null;

    const res = await fetch(`${apiUrl}/orders/${orderId}`, {
        headers: { Authorization: auth, 'Content-Type': 'application/json' },
        cache: 'no-store',
    });
    if (!res.ok) return null;

    const data = await res.json();
    return data?.id ? normalizeOrder(data) : null;
}

export async function createCajaOrder(
    payload: CreateCajaOrderPayload
): Promise<{ order?: CajaOrder; error?: string; status: number }> {
    const apiUrl = getApiUrl();
    const auth = getWriteAuthHeader();
    if (!apiUrl) {
        return { error: 'WOOCOMMERCE_API_URL no está configurada.', status: 500 };
    }
    if (!auth) {
        return {
            error: 'Falta configurar WOOCOMMERCE_POS_CONSUMER_KEY y WOOCOMMERCE_POS_CONSUMER_SECRET (clave Lectura/Escritura de WooCommerce).',
            status: 500,
        };
    }

    const billing: CajaOrderAddress = {
        first_name: payload.customer.firstName || 'Cliente',
        last_name: payload.customer.lastName || 'Caja',
        address_1: payload.customer.address1 || '',
        address_2: payload.customer.address2 || '',
        city: payload.customer.city || '',
        state: payload.customer.state || '',
        country: 'CL',
        email: payload.customer.email || '',
        phone: payload.customer.phone || '',
    };

    const shipping: CajaOrderAddress = {
        first_name: billing.first_name,
        last_name: billing.last_name,
        address_1: billing.address_1,
        address_2: billing.address_2,
        city: billing.city,
        state: billing.state,
        country: 'CL',
        phone: billing.phone,
    };

    const shippingLines: CajaShippingLine[] =
        payload.shippingCost > 0
            ? [
                  {
                      method_id: 'flat_rate',
                      method_title: payload.shippingTitle || 'Envío adicional',
                      total: String(Math.round(payload.shippingCost)),
                  },
              ]
            : [];

    const metaData: { key: string; value: string }[] = [
        { key: '_tacones_caja_source', value: 'pos_web' },
    ];
    if (payload.customer.rut.trim()) {
        metaData.push({ key: '_billing_rut', value: payload.customer.rut.trim() });
        metaData.push({ key: 'RUT', value: payload.customer.rut.trim() });
    }
    if (payload.courier.trim()) {
        metaData.push({ key: '_tacones_courier', value: payload.courier.trim() });
    }
    if (payload.paymentNote?.trim()) {
        metaData.push({ key: '_tacones_payment_ref', value: payload.paymentNote.trim() });
    }

    const body = {
        payment_method: 'transbank_webpay_plus_rest',
        payment_method_title: payload.paymentNote?.trim()
            ? `Webpay (${payload.paymentNote.trim()})`
            : 'Webpay (Caja)',
        set_paid: true,
        status: payload.status,
        billing,
        shipping,
        customer_note: payload.customerNote || '',
        line_items: payload.items.map((item) => ({
            product_id: item.productId,
            ...(item.variationId ? { variation_id: item.variationId } : {}),
            quantity: item.quantity,
        })),
        shipping_lines: shippingLines,
        meta_data: metaData,
    };

    const res = await fetch(`${apiUrl}/orders`, {
        method: 'POST',
        headers: { Authorization: auth, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        cache: 'no-store',
    });

    const data = await res.json().catch(() => null);
    if (!res.ok) {
        const msg = data?.message || `Error WooCommerce (${res.status})`;
        return { error: msg, status: res.status };
    }

    return { order: normalizeOrder(data), status: 201 };
}
