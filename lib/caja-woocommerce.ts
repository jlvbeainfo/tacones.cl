import { revalidatePath } from 'next/cache';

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
    source: 'caja' | 'web';
    billing: CajaOrderAddress;
    shipping: CajaOrderAddress;
    line_items: CajaOrderLineItem[];
    shipping_lines: CajaShippingLine[];
}

export interface CajaCategory {
    id: number;
    name: string;
    slug: string;
    count: number;
}

export interface CajaProductItem {
    id: number;
    name: string;
    slug: string;
    sku: string;
    type: string;
    status: string;
    price: string;
    regular_price: string;
    sale_price: string;
    on_sale: boolean;
    manage_stock: boolean;
    stock_status: string;
    stock_quantity: number | null;
    purchasable: boolean;
    description: string;
    image: string;
    images: { id?: number; src: string; alt?: string }[];
    categories: { id: number; name: string; slug: string }[];
    variations: number[];
    attributes: { id?: number; name: string; slug?: string; position?: number; visible?: boolean; variation?: boolean; options: string[] }[];
}

export interface CajaVariationItem {
    id: number;
    sku: string;
    price: string;
    regular_price: string;
    sale_price: string;
    purchasable: boolean;
    manage_stock: boolean;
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

export interface CreateCajaProductInput {
    name: string;
    sku?: string;
    type: 'simple' | 'variable';
    status: 'publish' | 'draft';
    regular_price: string;
    sale_price?: string;
    description?: string;
    categoryIds: number[];
    imageUrls?: string[];
    manage_stock?: boolean;
    stock_quantity?: number | null;
    stock_status?: 'instock' | 'outofstock';
    color?: string;
    sizes?: string[];
    initialStockPerSize?: number;
}

export interface UpdateCajaProductInput {
    name?: string;
    sku?: string;
    status?: 'publish' | 'draft' | 'private';
    regular_price?: string;
    sale_price?: string;
    description?: string;
    categoryIds?: number[];
    imageUrls?: string[];
    manage_stock?: boolean;
    stock_quantity?: number | null;
    stock_status?: 'instock' | 'outofstock';
}

export interface VariationBatchInput {
    create?: {
        color?: string;
        size: string;
        sku?: string;
        regular_price: string;
        sale_price?: string;
        manage_stock: boolean;
        stock_quantity: number | null;
        stock_status: 'instock' | 'outofstock';
    }[];
    update?: {
        id: number;
        sku?: string;
        regular_price?: string;
        sale_price?: string;
        manage_stock?: boolean;
        stock_quantity?: number | null;
        stock_status?: 'instock' | 'outofstock';
    }[];
    delete?: number[];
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

function unmaskImageUrl(url: string): string {
    const wpOrigin = getWpOrigin();
    if (!url) return '';
    if (url.startsWith('/wp-content/') && wpOrigin) {
        return `${wpOrigin}${url}`;
    }
    return url;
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

export function revalidateStorefrontCatalog(slug?: string): void {
    try {
        revalidatePath('/', 'layout');
        revalidatePath('/', 'page');
        revalidatePath('/producto/[slug]', 'page');
        if (slug && /^[a-z0-9-]+$/i.test(slug)) {
            revalidatePath(`/producto/${slug}`);
        }
    } catch {
        // Ignorar si se ejecuta fuera del ciclo de request de Next.js
    }
}

function extractMeta(metaData: { key: string; value: unknown }[] | undefined, keys: string[]): string {
    if (!Array.isArray(metaData)) return '';
    for (const key of keys) {
        const found = metaData.find(
            (m) => m.key === key && m.value !== null && m.value !== undefined && String(m.value).trim() !== ''
        );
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
    const cajaSource = extractMeta(raw.meta_data, ['_tacones_caja_source']);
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
        source: cajaSource === 'pos_web' ? 'caja' : 'web',
        billing: raw.billing,
        shipping: raw.shipping,
        line_items: Array.isArray(raw.line_items) ? raw.line_items : [],
        shipping_lines: Array.isArray(raw.shipping_lines) ? raw.shipping_lines : [],
    };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normalizeProduct(p: any): CajaProductItem {
    const images = Array.isArray(p.images)
        ? p.images.map((img: { id?: number; src?: string; alt?: string }) => ({
              id: img.id,
              src: img.src ? maskImageUrl(img.src) : '',
              alt: img.alt || '',
          }))
        : [];

    return {
        id: p.id,
        name: p.name || '',
        slug: p.slug || '',
        sku: p.sku || '',
        type: p.type || 'simple',
        status: p.status || 'publish',
        price: p.price || '0',
        regular_price: p.regular_price || p.price || '',
        sale_price: p.sale_price || '',
        on_sale: Boolean(p.on_sale),
        manage_stock: Boolean(p.manage_stock),
        stock_status: p.stock_status || 'outofstock',
        stock_quantity: typeof p.stock_quantity === 'number' ? p.stock_quantity : null,
        purchasable: Boolean(p.purchasable),
        description: p.description || '',
        image: images[0]?.src || '',
        images,
        categories: Array.isArray(p.categories) ? p.categories : [],
        variations: Array.isArray(p.variations) ? p.variations : [],
        attributes: Array.isArray(p.attributes) ? p.attributes : [],
    };
}

export async function listCajaCategories(): Promise<CajaCategory[]> {
    const apiUrl = getApiUrl();
    const auth = getReadAuthHeader();
    if (!apiUrl || !auth) return [];

    const res = await fetch(`${apiUrl}/products/categories?per_page=100&hide_empty=false`, {
        headers: { Authorization: auth, 'Content-Type': 'application/json' },
        cache: 'no-store',
    });
    if (!res.ok) return [];
    const data = await res.json();
    if (!Array.isArray(data)) return [];

    const excluded = new Set(['uncategorized', 'sin-categorizar']);
    return data
        .filter((c: CajaCategory) => !excluded.has(c.slug))
        .map((c: CajaCategory) => ({
            id: c.id,
            name: c.name,
            slug: c.slug,
            count: c.count || 0,
        }));
}

export async function listCajaProducts(
    search?: string,
    options?: { includeDrafts?: boolean }
): Promise<CajaProductItem[]> {
    const apiUrl = getApiUrl();
    const auth = getReadAuthHeader();
    if (!apiUrl || !auth) return [];

    const params = new URLSearchParams({
        per_page: '100',
        status: options?.includeDrafts ? 'any' : 'publish',
        page: '1',
    });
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

    return rawAll.map(normalizeProduct);
}

function normalizeAttrKey(value?: string): string {
    return (value || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();
}

function isColorAttribute(a: { name?: string; slug?: string }): boolean {
    const name = normalizeAttrKey(a.name);
    const slug = normalizeAttrKey(a.slug);
    return name === 'color' || name === 'colores' || slug === 'color' || slug === 'pa_color';
}

function isSizeAttribute(a: { name?: string; slug?: string }): boolean {
    const name = normalizeAttrKey(a.name);
    const slug = normalizeAttrKey(a.slug);
    return (
        name === 'talla' ||
        name === 'tallas' ||
        name === 'numero' ||
        name === 'numeros' ||
        name === 'size' ||
        slug === 'talla' ||
        slug === 'pa_talla' ||
        slug === 'numero' ||
        slug === 'pa_numero' ||
        slug === 'size' ||
        slug === 'pa_size'
    );
}

export async function getCajaVariations(productId: number): Promise<CajaVariationItem[]> {
    const apiUrl = getApiUrl();
    const auth = getReadAuthHeader();
    if (!apiUrl || !auth) return [];

    const res = await fetch(`${apiUrl}/products/${productId}/variations?per_page=100`, {
        headers: { Authorization: auth, 'Content-Type': 'application/json' },
        cache: 'no-store',
    });
    if (!res.ok) return [];

    const data = await res.json();
    if (!Array.isArray(data)) return [];

    return data.map((v) => {
        const attrs: { name: string; slug: string; option: string }[] = Array.isArray(v.attributes) ? v.attributes : [];
        const size = attrs.find(isSizeAttribute)?.option || '';
        const color = attrs.find(isColorAttribute)?.option || '';
        return {
            id: v.id,
            sku: v.sku || '',
            price: v.price || '0',
            regular_price: v.regular_price || v.price || '',
            sale_price: v.sale_price || '',
            purchasable: Boolean(v.purchasable),
            manage_stock: Boolean(v.manage_stock),
            stock_status: v.stock_status || 'outofstock',
            stock_quantity: typeof v.stock_quantity === 'number' ? v.stock_quantity : null,
            size,
            color,
        };
    });
}

export async function createCajaProduct(
    input: CreateCajaProductInput
): Promise<{ product?: CajaProductItem; error?: string; status: number }> {
    const apiUrl = getApiUrl();
    const auth = getWriteAuthHeader();
    if (!apiUrl) return { error: 'WOOCOMMERCE_API_URL no está configurada.', status: 500 };
    if (!auth) {
        return {
            error: 'Falta configurar WOOCOMMERCE_POS_CONSUMER_KEY y WOOCOMMERCE_POS_CONSUMER_SECRET (Lectura/Escritura).',
            status: 500,
        };
    }

    const sizes = (input.sizes || []).map((s) => s.trim()).filter(Boolean);
    const color = (input.color || '').trim();
    const isVariable = input.type === 'variable' && sizes.length > 0;

    const attributes = [];
    if (isVariable) {
        if (color) {
            attributes.push({
                name: 'COLOR',
                position: 0,
                visible: true,
                variation: true,
                options: [color],
            });
        }
        attributes.push({
            name: 'TALLA',
            position: color ? 1 : 0,
            visible: true,
            variation: true,
            options: sizes,
        });
    }

    const images = (input.imageUrls || [])
        .map((u) => unmaskImageUrl(u.trim()))
        .filter((u) => /^https?:\/\//i.test(u))
        .map((src) => ({ src }));

    const body: Record<string, unknown> = {
        name: input.name.trim(),
        type: isVariable ? 'variable' : 'simple',
        status: input.status || 'publish',
        sku: input.sku?.trim() || '',
        description: input.description || '',
        categories: input.categoryIds.map((id) => ({ id })),
        ...(images.length > 0 ? { images } : {}),
        ...(isVariable
            ? { attributes }
            : {
                  regular_price: String(Math.max(0, Math.round(Number(input.regular_price) || 0))),
                  sale_price:
                      input.sale_price && Number(input.sale_price) > 0
                          ? String(Math.round(Number(input.sale_price)))
                          : '',
                  manage_stock: Boolean(input.manage_stock),
                  ...(input.manage_stock
                      ? { stock_quantity: Math.max(0, Math.round(Number(input.stock_quantity) || 0)) }
                      : { stock_status: input.stock_status || 'instock' }),
              }),
    };

    const res = await fetch(`${apiUrl}/products`, {
        method: 'POST',
        headers: { Authorization: auth, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        cache: 'no-store',
    });

    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.id) {
        return { error: data?.message || `Error WooCommerce (${res.status})`, status: res.status };
    }

    if (isVariable) {
        const regPrice = String(Math.max(0, Math.round(Number(input.regular_price) || 0)));
        const salePrice =
            input.sale_price && Number(input.sale_price) > 0 ? String(Math.round(Number(input.sale_price))) : '';
        const defaultQty = Math.max(0, Math.round(Number(input.initialStockPerSize ?? 1)));

        const createPayload = sizes.map((size) => ({
            regular_price: regPrice,
            sale_price: salePrice,
            manage_stock: true,
            stock_quantity: defaultQty,
            stock_status: defaultQty > 0 ? 'instock' : 'outofstock',
            sku: input.sku?.trim() ? `${input.sku.trim()}-${size}` : '',
            attributes: [
                ...(color ? [{ name: 'COLOR', option: color }] : []),
                { name: 'TALLA', option: size },
            ],
        }));

        await fetch(`${apiUrl}/products/${data.id}/variations/batch`, {
            method: 'POST',
            headers: { Authorization: auth, 'Content-Type': 'application/json' },
            body: JSON.stringify({ create: createPayload }),
            cache: 'no-store',
        });

        // Releer producto actualizado para incluir IDs de variaciones creadas
        const refreshed = await fetch(`${apiUrl}/products/${data.id}`, {
            headers: { Authorization: auth, 'Content-Type': 'application/json' },
            cache: 'no-store',
        });
        const refreshedData = refreshed.ok ? await refreshed.json() : data;
        revalidateStorefrontCatalog(refreshedData?.slug);
        return { product: normalizeProduct(refreshedData), status: 201 };
    }

    revalidateStorefrontCatalog(data?.slug);
    return { product: normalizeProduct(data), status: 201 };
}

export async function updateCajaProduct(
    productId: number,
    input: UpdateCajaProductInput
): Promise<{ product?: CajaProductItem; error?: string; status: number }> {
    const apiUrl = getApiUrl();
    const auth = getWriteAuthHeader();
    if (!apiUrl) return { error: 'WOOCOMMERCE_API_URL no está configurada.', status: 500 };
    if (!auth) {
        return {
            error: 'Falta configurar WOOCOMMERCE_POS_CONSUMER_KEY y WOOCOMMERCE_POS_CONSUMER_SECRET (Lectura/Escritura).',
            status: 500,
        };
    }

    const body: Record<string, unknown> = {};
    if (input.name !== undefined) body.name = input.name.trim();
    if (input.sku !== undefined) body.sku = input.sku.trim();
    if (input.status !== undefined) body.status = input.status;
    if (input.description !== undefined) body.description = input.description;
    if (input.regular_price !== undefined) {
        body.regular_price = input.regular_price === '' ? '' : String(Math.max(0, Math.round(Number(input.regular_price) || 0)));
    }
    if (input.sale_price !== undefined) {
        body.sale_price =
            input.sale_price !== '' && Number(input.sale_price) > 0
                ? String(Math.round(Number(input.sale_price)))
                : '';
    }
    if (input.categoryIds !== undefined) {
        body.categories = input.categoryIds.map((id) => ({ id }));
    }
    if (input.imageUrls !== undefined) {
        body.images = input.imageUrls
            .map((u) => unmaskImageUrl(u.trim()))
            .filter((u) => /^https?:\/\//i.test(u))
            .map((src) => ({ src }));
    }
    if (input.manage_stock !== undefined) {
        body.manage_stock = input.manage_stock;
        if (input.manage_stock) {
            const qty = Math.max(0, Math.round(Number(input.stock_quantity) || 0));
            body.stock_quantity = qty;
            body.stock_status = qty > 0 ? 'instock' : 'outofstock';
        } else if (input.stock_status) {
            body.stock_status = input.stock_status;
        }
    } else if (input.stock_status !== undefined) {
        body.stock_status = input.stock_status;
    }

    const res = await fetch(`${apiUrl}/products/${productId}`, {
        method: 'PUT',
        headers: { Authorization: auth, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        cache: 'no-store',
    });

    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.id) {
        return { error: data?.message || `Error WooCommerce (${res.status})`, status: res.status };
    }

    revalidateStorefrontCatalog(data?.slug);
    return { product: normalizeProduct(data), status: 200 };
}

export async function deleteCajaProduct(productId: number): Promise<{ deleted?: boolean; error?: string; status: number }> {
    const apiUrl = getApiUrl();
    const auth = getWriteAuthHeader();
    if (!apiUrl) return { error: 'WOOCOMMERCE_API_URL no está configurada.', status: 500 };
    if (!auth) {
        return {
            error: 'Falta configurar WOOCOMMERCE_POS_CONSUMER_KEY y WOOCOMMERCE_POS_CONSUMER_SECRET (Lectura/Escritura).',
            status: 500,
        };
    }

    const res = await fetch(`${apiUrl}/products/${productId}`, {
        method: 'DELETE',
        headers: { Authorization: auth, 'Content-Type': 'application/json' },
        cache: 'no-store',
    });

    const data = await res.json().catch(() => null);
    if (!res.ok) {
        return { error: data?.message || `Error WooCommerce (${res.status})`, status: res.status };
    }

    revalidateStorefrontCatalog(data?.slug);
    return { deleted: true, status: 200 };
}

export async function batchUpdateCajaVariations(
    productId: number,
    input: VariationBatchInput
): Promise<{ variations?: CajaVariationItem[]; error?: string; status: number }> {
    const apiUrl = getApiUrl();
    const auth = getWriteAuthHeader();
    if (!apiUrl) return { error: 'WOOCOMMERCE_API_URL no está configurada.', status: 500 };
    if (!auth) {
        return {
            error: 'Falta configurar WOOCOMMERCE_POS_CONSUMER_KEY y WOOCOMMERCE_POS_CONSUMER_SECRET (Lectura/Escritura).',
            status: 500,
        };
    }

    // Si se están creando nuevas tallas/colores, asegurar que existan en los atributos del producto padre
    // (respetando si el producto usa atributo global "Número" / pa_numero o personalizado "TALLA")
    let parentSlug = '';
    let sizeAttrDef: { id?: number; name: string } = { name: 'TALLA' };
    let colorAttrDef: { id?: number; name: string } = { name: 'COLOR' };

    const parentRes = await fetch(`${apiUrl}/products/${productId}`, {
        headers: { Authorization: auth, 'Content-Type': 'application/json' },
        cache: 'no-store',
    });
    if (parentRes.ok) {
        const parent = await parentRes.json();
        parentSlug = parent?.slug || '';

        const existingAttrs: {
            id?: number;
            name: string;
            slug?: string;
            position?: number;
            visible?: boolean;
            variation?: boolean;
            options: string[];
        }[] = Array.isArray(parent.attributes) ? [...parent.attributes] : [];

        const existingSizeAttr = existingAttrs.find(isSizeAttribute);
        if (existingSizeAttr) {
            sizeAttrDef = existingSizeAttr.id
                ? { id: existingSizeAttr.id, name: existingSizeAttr.name }
                : { name: existingSizeAttr.name };
        }
        const existingColorAttr = existingAttrs.find(isColorAttribute);
        if (existingColorAttr) {
            colorAttrDef = existingColorAttr.id
                ? { id: existingColorAttr.id, name: existingColorAttr.name }
                : { name: existingColorAttr.name };
        }

        if (Array.isArray(input.create) && input.create.length > 0) {
            const addOption = (
                matcher: (a: { name?: string; slug?: string }) => boolean,
                fallbackName: string,
                optionVal: string
            ) => {
                const clean = optionVal.trim();
                if (!clean) return;
                const found = existingAttrs.find(matcher);
                if (found) {
                    if (!found.options.includes(clean)) {
                        found.options = [...found.options, clean];
                    }
                    found.variation = true;
                    found.visible = true;
                } else {
                    existingAttrs.push({
                        name: fallbackName,
                        position: existingAttrs.length,
                        visible: true,
                        variation: true,
                        options: [clean],
                    });
                }
            };

            for (const c of input.create) {
                if (c.color) addOption(isColorAttribute, 'COLOR', c.color);
                if (c.size) addOption(isSizeAttribute, 'TALLA', c.size);
            }

            await fetch(`${apiUrl}/products/${productId}`, {
                method: 'PUT',
                headers: { Authorization: auth, 'Content-Type': 'application/json' },
                body: JSON.stringify({ type: 'variable', attributes: existingAttrs }),
                cache: 'no-store',
            });
        }
    }

    const batchBody: Record<string, unknown> = {};
    if (Array.isArray(input.create) && input.create.length > 0) {
        batchBody.create = input.create.map((c) => {
            const qty = c.manage_stock ? Math.max(0, Math.round(Number(c.stock_quantity) || 0)) : null;
            return {
                sku: c.sku?.trim() || '',
                regular_price: String(Math.max(0, Math.round(Number(c.regular_price) || 0))),
                sale_price: c.sale_price && Number(c.sale_price) > 0 ? String(Math.round(Number(c.sale_price))) : '',
                manage_stock: c.manage_stock,
                ...(c.manage_stock
                    ? { stock_quantity: qty, stock_status: (qty || 0) > 0 ? 'instock' : 'outofstock' }
                    : { stock_status: c.stock_status }),
                attributes: [
                    ...(c.color?.trim()
                        ? [{ ...(colorAttrDef.id ? { id: colorAttrDef.id } : { name: colorAttrDef.name }), option: c.color.trim() }]
                        : []),
                    { ...(sizeAttrDef.id ? { id: sizeAttrDef.id } : { name: sizeAttrDef.name }), option: c.size.trim() },
                ],
            };
        });
    }

    if (Array.isArray(input.update) && input.update.length > 0) {
        batchBody.update = input.update.map((u) => {
            const payload: Record<string, unknown> = { id: u.id };
            if (u.sku !== undefined) payload.sku = u.sku.trim();
            if (u.regular_price !== undefined) {
                payload.regular_price =
                    u.regular_price === '' ? '' : String(Math.max(0, Math.round(Number(u.regular_price) || 0)));
            }
            if (u.sale_price !== undefined) {
                payload.sale_price =
                    u.sale_price !== '' && Number(u.sale_price) > 0 ? String(Math.round(Number(u.sale_price))) : '';
            }
            if (u.manage_stock !== undefined) {
                payload.manage_stock = u.manage_stock;
                if (u.manage_stock) {
                    const qty = Math.max(0, Math.round(Number(u.stock_quantity) || 0));
                    payload.stock_quantity = qty;
                    payload.stock_status = qty > 0 ? 'instock' : 'outofstock';
                } else if (u.stock_status) {
                    payload.stock_status = u.stock_status;
                }
            } else if (u.stock_status !== undefined) {
                payload.stock_status = u.stock_status;
            }
            return payload;
        });
    }

    if (Array.isArray(input.delete) && input.delete.length > 0) {
        batchBody.delete = input.delete;
    }

    const res = await fetch(`${apiUrl}/products/${productId}/variations/batch`, {
        method: 'POST',
        headers: { Authorization: auth, 'Content-Type': 'application/json' },
        body: JSON.stringify(batchBody),
        cache: 'no-store',
    });

    const data = await res.json().catch(() => null);
    if (!res.ok) {
        return { error: data?.message || `Error WooCommerce (${res.status})`, status: res.status };
    }

    revalidateStorefrontCatalog(parentSlug);
    const updatedVariations = await getCajaVariations(productId);
    return { variations: updatedVariations, status: 200 };
}

export async function listCajaOrders(options?: {
    search?: string;
    status?: string;
    perPage?: number;
    after?: string;
    before?: string;
    allPages?: boolean;
}): Promise<CajaOrder[]> {
    const apiUrl = getApiUrl();
    const auth = getReadAuthHeader();
    if (!apiUrl || !auth) return [];

    const params = new URLSearchParams({
        per_page: String(options?.perPage || 50),
        orderby: 'date',
        order: 'desc',
        page: '1',
    });
    if (options?.search?.trim()) params.set('search', options.search.trim());
    if (options?.status && options.status !== 'any') params.set('status', options.status);
    if (options?.after) params.set('after', options.after);
    if (options?.before) params.set('before', options.before);

    const firstRes = await fetch(`${apiUrl}/orders?${params.toString()}`, {
        headers: { Authorization: auth, 'Content-Type': 'application/json' },
        cache: 'no-store',
    });
    if (!firstRes.ok) return [];

    const firstPage = await firstRes.json();
    if (!Array.isArray(firstPage)) return [];

    let rawAll: RawWcOrder[] = firstPage;
    if (options?.allPages) {
        const totalPages = Math.min(10, Math.max(1, parseInt(firstRes.headers.get('x-wp-totalpages') || '1', 10) || 1));
        if (totalPages > 1) {
            const rest = await Promise.all(
                Array.from({ length: totalPages - 1 }, (_, i) => {
                    const pageParams = new URLSearchParams(params);
                    pageParams.set('page', String(i + 2));
                    return fetch(`${apiUrl}/orders?${pageParams.toString()}`, {
                        headers: { Authorization: auth, 'Content-Type': 'application/json' },
                        cache: 'no-store',
                    }).then(async (r) => {
                        if (!r.ok) return [] as RawWcOrder[];
                        const d = await r.json();
                        return Array.isArray(d) ? (d as RawWcOrder[]) : [];
                    });
                })
            );
            rawAll = [firstPage, ...rest].flat();
        }
    }

    return rawAll.map(normalizeOrder);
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

export async function updateCajaOrderStatus(
    orderId: number,
    newStatus: 'processing' | 'completed' | 'cancelled' | 'on-hold'
): Promise<{ order?: CajaOrder; error?: string; status: number }> {
    const apiUrl = getApiUrl();
    const auth = getWriteAuthHeader();
    if (!apiUrl) return { error: 'WOOCOMMERCE_API_URL no está configurada.', status: 500 };
    if (!auth) {
        return {
            error: 'Falta configurar WOOCOMMERCE_POS_CONSUMER_KEY y WOOCOMMERCE_POS_CONSUMER_SECRET (Lectura/Escritura).',
            status: 500,
        };
    }

    const res = await fetch(`${apiUrl}/orders/${orderId}`, {
        method: 'PUT',
        headers: { Authorization: auth, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
        cache: 'no-store',
    });

    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.id) {
        return { error: data?.message || `Error WooCommerce (${res.status})`, status: res.status };
    }

    if (newStatus === 'cancelled') {
        revalidateStorefrontCatalog();
    }
    return { order: normalizeOrder(data), status: 200 };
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

    const trimmedEmail = payload.customer.email?.trim() || '';
    const billing: CajaOrderAddress = {
        first_name: payload.customer.firstName || 'Cliente',
        last_name: payload.customer.lastName || 'Caja',
        address_1: payload.customer.address1 || '',
        address_2: payload.customer.address2 || '',
        city: payload.customer.city || '',
        state: payload.customer.state || '',
        country: 'CL',
        ...(trimmedEmail ? { email: trimmedEmail } : {}),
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
        const paramDetails = data?.data?.params ? ` (${JSON.stringify(data.data.params)})` : '';
        const msg = (data?.message || `Error WooCommerce (${res.status})`) + paramDetails;
        return { error: msg, status: res.status };
    }

    revalidateStorefrontCatalog();
    return { order: normalizeOrder(data), status: 201 };
}
