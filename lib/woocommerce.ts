export interface ShoeVariation {
    id: number;
    price: string;
    regular_price: string;
    sale_price: string;
    on_sale: boolean;
    purchasable: boolean;
    stock_status: string;
    stock_quantity: number | null;
    sku: string;
    attributes: { name: string; slug: string; option: string }[];
}

export interface ProductCategory {
    id: number;
    name: string;
    slug: string;
    count: number;
}

export interface Shoe {
    id: number;
    name: string;
    slug: string;
    sku: string;
    price: string;
    regular_price: string;
    sale_price: string;
    price_html: string;
    on_sale: boolean;
    purchasable: boolean;
    stock_status: string;
    stock_quantity: number | null;
    description: string;
    short_description: string;
    images: { id?: number; src: string; alt?: string }[];
    average_rating: string;
    rating_count: number;
    categories?: { id: number; name: string; slug: string }[];
    variations?: number[];
    attributes?: { id: number; name: string; slug: string; options: string[] }[];
    default_attributes?: { id: number; name: string; option: string }[];
    related_ids?: number[];
    meta_data?: { id: number; key: string; value: unknown }[];
}

const credentials = Buffer.from(
    `${process.env.WOOCOMMERCE_CONSUMER_KEY || ''}:${process.env.WOOCOMMERCE_CONSUMER_SECRET || ''}`
).toString('base64');
const headers = { Authorization: `Basic ${credentials}`, 'Content-Type': 'application/json' };

const wpOrigin = (() => {
    try {
        const raw =
            process.env.NEXT_PUBLIC_WORDPRESS_URL ||
            (process.env.WOOCOMMERCE_API_URL ? new URL(process.env.WOOCOMMERCE_API_URL).origin : '');
        return raw.replace(/\/$/, '');
    } catch {
        return '';
    }
})();

async function wcFetch(path: string, init?: RequestInit & { next?: { revalidate?: number } }): Promise<Response | null> {
    const apiUrl = (process.env.WOOCOMMERCE_API_URL || '').replace(/\/$/, '');
    if (!apiUrl) {
        console.error('[WooCommerce] WOOCOMMERCE_API_URL no está configurada.');
        return null;
    }

    try {
        const res = await fetch(`${apiUrl}${path}`, {
            headers,
            ...init,
        });
        if (!res.ok) {
            console.error(`[WooCommerce] Error ${res.status} en ${apiUrl}${path}`);
            return null;
        }
        return res;
    } catch (error) {
        console.error(`[WooCommerce] Error de red en ${apiUrl}${path}:`, error);
        return null;
    }
}

function maskUrl(text: string): string {
    if (!text || !wpOrigin) return text;
    return text.split(`${wpOrigin}/wp-content/`).join('/wp-content/');
}

function maskProductUrls(shoe: Shoe): Shoe {
    return {
        ...shoe,
        description: maskUrl(shoe.description || ''),
        short_description: maskUrl(shoe.short_description || ''),
        images: Array.isArray(shoe.images)
            ? shoe.images.map((img) => ({
                  ...img,
                  src: maskUrl(img.src),
              }))
            : [],
    };
}

function normalizeText(text: string): string {
    return text
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();
}

function stemSpanishWord(word: string): string {
    const w = normalizeText(word);
    const synonyms: Record<string, string> = {
        tacos: 'tacon',
        taco: 'tacon',
        tacones: 'tacon',
        botines: 'botin',
        sandalias: 'sandalia',
        zapatos: 'zapato',
        botas: 'bota',
        zuecos: 'sueco',
        zueco: 'sueco',
        suecos: 'sueco',
    };
    if (synonyms[w]) return synonyms[w];
    if (w.endsWith('es') && w.length > 4) return w.slice(0, -2);
    if (w.endsWith('s') && w.length > 3) return w.slice(0, -1);
    return w;
}

const CATALOG_REVALIDATE_SECONDS = 60;

async function fetchAllPublishedProducts(categoryId?: number): Promise<Shoe[]> {
    const baseParams = new URLSearchParams({
        per_page: '100',
        status: 'publish',
        page: '1',
    });
    if (categoryId) {
        baseParams.set('category', String(categoryId));
    }

    const firstRes = await wcFetch(`/products?${baseParams.toString()}`, {
        next: { revalidate: CATALOG_REVALIDATE_SECONDS },
    });
    if (!firstRes) return [];

    const firstPage: Shoe[] = await firstRes.json();
    if (!Array.isArray(firstPage)) return [];

    const totalPages = Math.min(20, Math.max(1, parseInt(firstRes.headers.get('x-wp-totalpages') || '1', 10) || 1));
    if (totalPages === 1) {
        return firstPage;
    }

    const remainingPages = await Promise.all(
        Array.from({ length: totalPages - 1 }, (_, i) => {
            const pageParams = new URLSearchParams(baseParams);
            pageParams.set('page', String(i + 2));
            return wcFetch(`/products?${pageParams.toString()}`, {
                next: { revalidate: CATALOG_REVALIDATE_SECONDS },
            }).then(async (res) => {
                if (!res) return [] as Shoe[];
                const data = await res.json();
                return Array.isArray(data) ? (data as Shoe[]) : [];
            });
        })
    );

    return [firstPage, ...remainingPages].flat();
}

export async function getProducts(options?: { categoryId?: number; search?: string }): Promise<Shoe[]> {
    const allProducts = await fetchAllPublishedProducts(options?.categoryId);

    // Si hay búsqueda por texto, filtramos sobre el catálogo completo con soporte de plurales, acentos, categorías y atributos (color/talla)
    if (options?.search) {
        const rawTokens = normalizeText(options.search)
            .split(/\s+/)
            .filter((t) => t.length > 0 && t !== 'de' && t !== 'con' && t !== 'en');
        const stemmedTokens = rawTokens.map(stemSpanishWord);

        return allProducts
            .filter((shoe) => {
                const searchableParts = [
                    shoe.name,
                    shoe.slug,
                    shoe.description,
                    ...(shoe.categories?.map((c) => `${c.name} ${c.slug}`) || []),
                    ...(shoe.attributes?.map((a) => `${a.name} ${a.options.join(' ')}`) || []),
                ];
                const haystack = normalizeText(searchableParts.join(' '));
                const haystackStemmed = haystack
                    .split(/[^a-z0-9]+/)
                    .filter(Boolean)
                    .map(stemSpanishWord)
                    .join(' ');

                return stemmedTokens.every(
                    (token, idx) =>
                        haystack.includes(rawTokens[idx]) ||
                        haystack.includes(token) ||
                        haystackStemmed.includes(token)
                );
            })
            .map(maskProductUrls);
    }

    return allProducts.map(maskProductUrls);
}

export async function getProductBySlug(slug: string): Promise<Shoe | null> {
    if (!slug) return null;
    const res = await wcFetch(`/products?slug=${encodeURIComponent(slug)}`, {
        next: { revalidate: CATALOG_REVALIDATE_SECONDS },
    });
    if (!res) return null;
    const data = await res.json();
    const product = Array.isArray(data) ? data[0] || null : null;
    return product ? maskProductUrls(product) : null;
}

export async function getProductVariations(
    productId: number,
    options?: { noStore?: boolean }
): Promise<ShoeVariation[]> {
    const res = await wcFetch(
        `/products/${productId}/variations?per_page=50`,
        options?.noStore ? { cache: 'no-store' } : { next: { revalidate: CATALOG_REVALIDATE_SECONDS } }
    );
    if (!res) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : [];
}

export async function getCategories(): Promise<ProductCategory[]> {
    const res = await wcFetch(`/products/categories?per_page=50&hide_empty=false`, {
        next: { revalidate: CATALOG_REVALIDATE_SECONDS },
    });
    if (!res) return [];
    const data = await res.json();
    const excludedSlugs = new Set(['uncategorized', 'sin-categorizar', 'coleccion-primavera-verano-2023']);
    const preferredOrder = ['zapatos', 'sandalias', 'botines', 'botas'];
    return Array.isArray(data)
        ? data
              .filter((c: ProductCategory) => !excludedSlugs.has(c.slug))
              .sort((a: ProductCategory, b: ProductCategory) => {
                  const idxA = preferredOrder.indexOf(a.slug);
                  const idxB = preferredOrder.indexOf(b.slug);
                  if (idxA !== -1 && idxB !== -1) return idxA - idxB;
                  if (idxA !== -1) return -1;
                  if (idxB !== -1) return 1;
                  return a.name.localeCompare(b.name, 'es');
              })
        : [];
}