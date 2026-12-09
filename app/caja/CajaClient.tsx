'use client';

import Image from 'next/image';
import { useCallback, useEffect, useState } from 'react';
import type { CajaOrder, CajaProductItem, CajaVariationItem } from '@/lib/caja-woocommerce';
import { formatChileanRut, isValidChileanRut, resolveComunaName } from '@/lib/chile-comunas';
import { ComunaSelect } from './ComunaSelect';
import { InventoryTab } from './InventoryTab';
import { ReportsTab } from './ReportsTab';
import { ShippingLabelModal } from './ShippingLabelModal';

interface CajaClientProps {
    initialAuthenticated: boolean;
    initialConfigured: boolean;
    initialHasWriteKey: boolean;
    isDev: boolean;
}

interface PosCartItem {
    key: string;
    productId: number;
    variationId?: number;
    name: string;
    sku: string;
    size: string;
    color: string;
    unitPrice: number;
    quantity: number;
    maxStock: number;
    image: string;
}

const STATUS_BADGES: Record<string, { label: string; cls: string }> = {
    processing: { label: 'Por despachar', cls: 'bg-blue-100 text-blue-800' },
    completed: { label: 'Completado', cls: 'bg-green-100 text-green-800' },
    pending: { label: 'Pendiente pago', cls: 'bg-yellow-100 text-yellow-800' },
    'on-hold': { label: 'En espera', cls: 'bg-orange-100 text-orange-800' },
    cancelled: { label: 'Cancelado', cls: 'bg-gray-200 text-gray-600' },
    failed: { label: 'Fallido', cls: 'bg-red-100 text-red-700' },
    refunded: { label: 'Reembolsado', cls: 'bg-purple-100 text-purple-700' },
};

function formatCLP(value: string | number): string {
    return `$${Math.round(Number(value) || 0).toLocaleString('es-CL')}`;
}

export function CajaClient({
    initialAuthenticated,
    initialConfigured,
    initialHasWriteKey,
    isDev,
}: CajaClientProps) {
    const [authenticated, setAuthenticated] = useState(initialAuthenticated);
    const [configured] = useState(initialConfigured);
    const [hasWriteKey, setHasWriteKey] = useState(initialHasWriteKey);
    const [password, setPassword] = useState('');
    const [loginError, setLoginError] = useState<string | null>(null);
    const [loginLoading, setLoginLoading] = useState(false);

    const [activeTab, setActiveTab] = useState<'sale' | 'orders' | 'inventory' | 'reports'>('sale');
    const [dryRun, setDryRun] = useState(isDev && !initialHasWriteKey);

    // Productos (Pestaña Nueva Venta)
    const [productSearch, setProductSearch] = useState('');
    const [products, setProducts] = useState<CajaProductItem[]>([]);
    const [loadingProducts, setLoadingProducts] = useState(false);
    const [expandedProductId, setExpandedProductId] = useState<number | null>(null);
    const [variationsCache, setVariationsCache] = useState<Record<number, CajaVariationItem[]>>({});
    const [loadingVariationsId, setLoadingVariationsId] = useState<number | null>(null);

    // Carrito POS + Cliente
    const [posCart, setPosCart] = useState<PosCartItem[]>([]);
    const [customerNote, setCustomerNote] = useState<string>('');
    const [customer, setCustomer] = useState({
        firstName: '',
        lastName: '',
        rut: '',
        phone: '',
        address1: '',
        address2: '',
        city: '',
        comunaCode: '',
    });

    const [submittingSale, setSubmittingSale] = useState(false);
    const [saleError, setSaleError] = useState<string | null>(null);
    const [createdOrder, setCreatedOrder] = useState<{ order: CajaOrder; simulated: boolean } | null>(null);

    // Pedidos y Etiquetas (incluye selección múltiple para impresión por lote)
    const [orders, setOrders] = useState<CajaOrder[]>([]);
    const [loadingOrders, setLoadingOrders] = useState(false);
    const [orderSearch, setOrderSearch] = useState('');
    const [orderStatusFilter, setOrderStatusFilter] = useState('any');
    const [selectedOrderIds, setSelectedOrderIds] = useState<number[]>([]);
    const [labelOrders, setLabelOrders] = useState<CajaOrder[] | null>(null);
    const [updatingOrders, setUpdatingOrders] = useState(false);

    const fetchProducts = useCallback(async (query?: string) => {
        setLoadingProducts(true);
        try {
            const qs = query?.trim() ? `?search=${encodeURIComponent(query.trim())}` : '';
            const res = await fetch(`/api/caja/products${qs}`);
            if (res.status === 401) {
                setAuthenticated(false);
                return;
            }
            const data = await res.json();
            if (Array.isArray(data?.products)) {
                setProducts(data.products);
            }
        } finally {
            setLoadingProducts(false);
        }
    }, []);

    const fetchOrders = useCallback(async (search?: string, status?: string) => {
        setLoadingOrders(true);
        try {
            const params = new URLSearchParams();
            if (search?.trim()) params.set('search', search.trim());
            if (status && status !== 'any') params.set('status', status);
            const qs = params.toString() ? `?${params.toString()}` : '';
            const res = await fetch(`/api/caja/orders${qs}`);
            if (res.status === 401) {
                setAuthenticated(false);
                return;
            }
            const data = await res.json();
            if (Array.isArray(data?.orders)) {
                setOrders(data.orders);
            }
        } finally {
            setLoadingOrders(false);
        }
    }, []);

    useEffect(() => {
        if (!authenticated) return;
        const timer = setTimeout(() => {
            fetchProducts();
            fetchOrders();
        }, 0);
        return () => clearTimeout(timer);
    }, [authenticated, fetchProducts, fetchOrders]);

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoginError(null);
        setLoginLoading(true);
        try {
            const res = await fetch('/api/caja/auth', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ password }),
            });
            const data = await res.json().catch(() => null);
            if (!res.ok) {
                setLoginError(data?.error || 'No se pudo iniciar sesión.');
                return;
            }
            setHasWriteKey(Boolean(data?.hasWriteKey));
            setPassword('');
            setAuthenticated(true);
        } catch {
            setLoginError('Error de conexión al iniciar sesión.');
        } finally {
            setLoginLoading(false);
        }
    };

    const handleLogout = async () => {
        await fetch('/api/caja/auth', { method: 'DELETE' });
        setAuthenticated(false);
        setPosCart([]);
        setCreatedOrder(null);
    };

    const handleToggleProduct = async (product: CajaProductItem) => {
        if (product.variations.length === 0) {
            if (!product.purchasable || product.stock_status !== 'instock') return;
            addItemToPosCart({
                key: `${product.id}-base`,
                productId: product.id,
                name: product.name,
                sku: product.sku,
                size: '',
                color: '',
                unitPrice: Math.round(Number(product.price) || 0),
                quantity: 1,
                maxStock: product.stock_quantity ?? 10,
                image: product.image,
            });
            return;
        }

        if (expandedProductId === product.id) {
            setExpandedProductId(null);
            return;
        }

        setExpandedProductId(product.id);
        if (!variationsCache[product.id]) {
            setLoadingVariationsId(product.id);
            try {
                const res = await fetch(`/api/caja/products?productId=${product.id}`);
                const data = await res.json();
                if (Array.isArray(data?.variations)) {
                    setVariationsCache((prev) => ({ ...prev, [product.id]: data.variations }));
                }
            } finally {
                setLoadingVariationsId(null);
            }
        }
    };

    const addItemToPosCart = (incoming: PosCartItem) => {
        setSaleError(null);
        setPosCart((prev) => {
            const existing = prev.find((i) => i.key === incoming.key);
            if (existing) {
                return prev.map((i) =>
                    i.key === incoming.key ? { ...i, quantity: Math.min(i.maxStock, i.quantity + 1) } : i
                );
            }
            return [...prev, incoming];
        });
    };

    const updateCartQty = (key: string, delta: number) => {
        setPosCart((prev) =>
            prev
                .map((i) =>
                    i.key === key ? { ...i, quantity: Math.min(i.maxStock, i.quantity + delta) } : i
                )
                .filter((i) => i.quantity > 0)
        );
    };

    const productsSubtotal = posCart.reduce((acc, i) => acc + i.unitPrice * i.quantity, 0);

    const handleSubmitSale = async (e: React.FormEvent) => {
        e.preventDefault();
        if (posCart.length === 0 || submittingSale) return;

        setSaleError(null);
        setSubmittingSale(true);

        try {
            const res = await fetch('/api/caja/orders', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    items: posCart.map((i) => ({
                        productId: i.productId,
                        variationId: i.variationId,
                        quantity: i.quantity,
                        name: i.name,
                        sku: i.sku,
                        size: i.size,
                        unitPrice: i.unitPrice,
                    })),
                    shippingCost: 0,
                    shippingTitle: '',
                    courier: 'Despacho Propio',
                    paymentNote: '',
                    customerNote,
                    status: 'processing',
                    customer: {
                        firstName: customer.firstName,
                        lastName: customer.lastName,
                        rut: customer.rut,
                        phone: customer.phone,
                        email: '',
                        address1: customer.address1,
                        address2: customer.address2,
                        city: customer.city,
                        state: customer.comunaCode,
                    },
                    dryRun: isDev && dryRun,
                }),
            });

            const data = await res.json().catch(() => null);
            if (!res.ok) {
                setSaleError(data?.error || 'No se pudo registrar la venta.');
                return;
            }

            setCreatedOrder({ order: data.order, simulated: Boolean(data.simulated) });
            setPosCart([]);
            setCustomerNote('');

            // Refrescar pedidos y limpiar caché de variaciones para ver el stock actualizado
            if (!data.simulated) {
                setVariationsCache({});
                fetchOrders(orderSearch, orderStatusFilter);
            } else {
                setOrders((prev) => [data.order, ...prev]);
            }
        } catch {
            setSaleError('Error de red al conectar con el servidor.');
        } finally {
            setSubmittingSale(false);
        }
    };

    const toggleOrderSelection = (id: number) => {
        setSelectedOrderIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    };

    const handleMarkOrdersCompleted = async (orderIds: number[]) => {
        if (orderIds.length === 0 || updatingOrders) return;
        setUpdatingOrders(true);
        try {
            await Promise.all(
                orderIds.map((id) =>
                    fetch(`/api/caja/orders/${id}`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ status: 'completed' }),
                    })
                )
            );
            setSelectedOrderIds((prev) => prev.filter((id) => !orderIds.includes(id)));
            await fetchOrders(orderSearch, orderStatusFilter);
        } finally {
            setUpdatingOrders(false);
        }
    };

    const selectedOrdersList = orders.filter((o) => selectedOrderIds.includes(o.id));

    // Pantalla de acceso
    if (!authenticated) {
        return (
            <main className="max-w-md mx-auto my-16 bg-white border border-gray-200 p-8 shadow-sm">
                <h1 className="text-2xl font-bold uppercase tracking-wider text-gray-900 mb-2">
                    Módulo de Caja
                </h1>
                <p className="text-sm text-gray-500 mb-6">
                    Acceso privado para ventas Webpay y etiquetas de envío de Tacones.cl.
                </p>

                {!configured ? (
                    <div className="bg-amber-50 border border-amber-200 text-amber-900 p-4 text-sm space-y-2">
                        <p className="font-bold">Falta configurar la contraseña de Caja</p>
                        <p>
                            Agrega <code className="bg-amber-100 px-1.5 py-0.5 rounded">CAJA_PASSWORD=tu_clave</code>{' '}
                            en tu archivo <code className="bg-amber-100 px-1.5 py-0.5 rounded">.env.local</code> (o en Komodo en producción) y reinicia el servidor.
                        </p>
                    </div>
                ) : (
                    <form onSubmit={handleLogin} className="space-y-4">
                        <div>
                            <label htmlFor="caja-password" className="block text-xs font-bold uppercase text-gray-700 mb-1.5">
                                Contraseña de Caja
                            </label>
                            <input
                                id="caja-password"
                                type="password"
                                required
                                autoFocus
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                placeholder="Ingresa la contraseña"
                                className="w-full border-2 border-gray-200 px-4 py-3 text-sm focus:border-pink-600 outline-none"
                            />
                        </div>
                        {loginError && <p className="text-sm text-red-600 font-medium">{loginError}</p>}
                        <button
                            type="submit"
                            disabled={loginLoading}
                            className="w-full bg-gray-900 hover:bg-pink-600 disabled:bg-gray-400 text-white font-bold uppercase tracking-widest py-3.5 text-sm transition-colors"
                        >
                            {loginLoading ? 'Verificando...' : 'Ingresar a Caja'}
                        </button>
                    </form>
                )}
            </main>
        );
    }

    return (
        <main className="max-w-7xl mx-auto px-4 md:px-8 py-8">
            {/* Barra superior de Caja */}
            <div className="bg-white border border-gray-200 p-4 md:p-5 mb-6 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3 flex-wrap">
                    <h1 className="text-xl font-black uppercase tracking-wider text-gray-900 mr-2">
                        Caja &amp; Envíos
                    </h1>
                    <button
                        type="button"
                        onClick={() => setActiveTab('sale')}
                        className={`px-4 py-2 text-xs font-bold uppercase tracking-wider rounded transition-colors ${
                            activeTab === 'sale'
                                ? 'bg-pink-600 text-white'
                                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                        }`}
                    >
                        + Nueva Venta
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setActiveTab('orders');
                            fetchOrders(orderSearch, orderStatusFilter);
                        }}
                        className={`px-4 py-2 text-xs font-bold uppercase tracking-wider rounded transition-colors ${
                            activeTab === 'orders'
                                ? 'bg-pink-600 text-white'
                                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                        }`}
                    >
                        Pedidos y Etiquetas ({orders.length})
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveTab('inventory')}
                        className={`px-4 py-2 text-xs font-bold uppercase tracking-wider rounded transition-colors ${
                            activeTab === 'inventory'
                                ? 'bg-pink-600 text-white'
                                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                        }`}
                    >
                        Inventario
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveTab('reports')}
                        className={`px-4 py-2 text-xs font-bold uppercase tracking-wider rounded transition-colors ${
                            activeTab === 'reports'
                                ? 'bg-pink-600 text-white'
                                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                        }`}
                    >
                        Reportes
                    </button>
                </div>

                <div className="flex items-center gap-3 flex-wrap">
                    {isDev && (
                        <label className="flex items-center gap-2 text-xs font-bold bg-amber-50 border border-amber-300 text-amber-900 px-3 py-1.5 rounded cursor-pointer">
                            <input
                                type="checkbox"
                                checked={dryRun}
                                onChange={(e) => setDryRun(e.target.checked)}
                                className="accent-amber-600"
                            />
                            <span>Modo Simulación (sin tocar WooCommerce)</span>
                        </label>
                    )}
                    <button
                        type="button"
                        onClick={handleLogout}
                        className="text-xs font-bold uppercase tracking-wider text-gray-500 hover:text-red-600 px-3 py-2 border border-gray-200 rounded"
                    >
                        Cerrar sesión
                    </button>
                </div>
            </div>

            {!hasWriteKey && !dryRun && (
                <div className="bg-amber-50 border border-amber-200 text-amber-900 px-4 py-3 mb-6 text-xs">
                    <span className="font-bold">Solo lectura activa:</span> puedes ver productos, consultar pedidos e imprimir etiquetas de envíos. Para crear nuevas ventas reales en WooCommerce agrega{' '}
                    <code className="bg-amber-100 px-1 rounded">WOOCOMMERCE_POS_CONSUMER_KEY</code> y{' '}
                    <code className="bg-amber-100 px-1 rounded">WOOCOMMERCE_POS_CONSUMER_SECRET</code> (clave Lectura/Escritura).
                </div>
            )}

            {/* Banner de confirmación tras registrar venta */}
            {createdOrder && (
                <div className="bg-green-50 border border-green-300 p-5 mb-6 flex flex-wrap items-center justify-between gap-4">
                    <div>
                        <p className="font-black text-green-900 uppercase text-sm">
                            {createdOrder.simulated
                                ? `Venta simulada #${createdOrder.order.number} (no guardada en WooCommerce)`
                                : `¡Venta registrada! Pedido #${createdOrder.order.number} — Stock descontado`}
                        </p>
                        <p className="text-xs text-green-800 mt-1">
                            Total Webpay: <strong>{formatCLP(createdOrder.order.total)}</strong> (incluye envío{' '}
                            {formatCLP(createdOrder.order.shipping_total)}) · Cliente:{' '}
                            <strong>
                                {createdOrder.order.billing.first_name} {createdOrder.order.billing.last_name}
                            </strong>
                        </p>
                    </div>
                    <div className="flex items-center gap-3">
                        <button
                            type="button"
                            onClick={() => setLabelOrders([createdOrder.order])}
                            className="bg-gray-900 hover:bg-pink-600 text-white font-bold text-xs uppercase tracking-wider px-5 py-2.5 rounded transition-colors"
                        >
                            Imprimir Etiqueta de Envío
                        </button>
                        <button
                            type="button"
                            onClick={() => setCreatedOrder(null)}
                            className="text-xs font-bold text-green-800 hover:underline"
                        >
                            Ocultar
                        </button>
                    </div>
                </div>
            )}

            {/* PESTAÑA 1: NUEVA VENTA */}
            {activeTab === 'sale' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    {/* Columna izquierda: Catálogo y tallas */}
                    <section className="lg:col-span-7 bg-white border border-gray-200 p-5">
                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                fetchProducts(productSearch);
                            }}
                            className="flex gap-2 mb-5"
                        >
                            <input
                                type="search"
                                value={productSearch}
                                onChange={(e) => setProductSearch(e.target.value)}
                                placeholder="Buscar calzado por nombre o SKU..."
                                className="flex-1 border-2 border-gray-200 px-4 py-2.5 text-sm focus:border-pink-600 outline-none"
                            />
                            <button
                                type="submit"
                                className="bg-gray-900 hover:bg-pink-600 text-white font-bold text-xs uppercase tracking-wider px-5 transition-colors"
                            >
                                Buscar
                            </button>
                            {productSearch && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setProductSearch('');
                                        fetchProducts('');
                                    }}
                                    className="border border-gray-300 text-gray-600 text-xs font-bold uppercase px-3 hover:bg-gray-50"
                                >
                                    Limpiar
                                </button>
                            )}
                        </form>

                        {loadingProducts ? (
                            <p className="text-center py-12 text-sm text-pink-600 font-bold uppercase animate-pulse">
                                Cargando catálogo...
                            </p>
                        ) : products.length === 0 ? (
                            <p className="text-center py-12 text-sm text-gray-500">
                                No se encontraron productos.
                            </p>
                        ) : (
                            <div className="space-y-3 max-h-[72vh] overflow-y-auto pr-1">
                                {products.map((p) => {
                                    const isExpanded = expandedProductId === p.id;
                                    const vars = variationsCache[p.id];
                                    const isLoadingVars = loadingVariationsId === p.id;

                                    return (
                                        <div key={p.id} className="border border-gray-200 rounded p-3">
                                            <div className="flex items-center gap-3">
                                                <div className="relative w-14 h-16 bg-gray-50 flex-shrink-0 overflow-hidden border border-gray-100">
                                                    {p.image && (
                                                        <Image
                                                            src={p.image}
                                                            alt={p.name}
                                                            fill
                                                            sizes="56px"
                                                            className="object-cover"
                                                        />
                                                    )}
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <p className="font-bold text-sm text-gray-900 uppercase truncate">
                                                        {p.name}
                                                    </p>
                                                    <p className="text-xs text-gray-500">
                                                        SKU: {p.sku || 'N/A'} ·{' '}
                                                        <span className="text-pink-600 font-bold">
                                                            {p.price ? formatCLP(p.price) : 'Ver tallas'}
                                                        </span>
                                                    </p>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => handleToggleProduct(p)}
                                                    className={`px-3.5 py-2 text-xs font-bold uppercase tracking-wider rounded transition-colors ${
                                                        isExpanded
                                                            ? 'bg-pink-600 text-white'
                                                            : 'bg-gray-900 hover:bg-pink-600 text-white'
                                                    }`}
                                                >
                                                    {p.variations.length > 0
                                                        ? isExpanded
                                                            ? 'Cerrar tallas'
                                                            : 'Elegir talla'
                                                        : '+ Agregar'}
                                                </button>
                                            </div>

                                            {isExpanded && (
                                                <div className="mt-3 pt-3 border-t border-gray-100">
                                                    {isLoadingVars ? (
                                                        <p className="text-xs text-gray-500 animate-pulse">
                                                            Consultando stock real de tallas...
                                                        </p>
                                                    ) : !vars || vars.length === 0 ? (
                                                        <p className="text-xs text-red-500">
                                                            Sin variaciones disponibles.
                                                        </p>
                                                    ) : (
                                                        <div className="flex flex-wrap gap-2">
                                                            {vars.map((v) => {
                                                                const available = v.purchasable && v.stock_status === 'instock';
                                                                const label = [v.color, v.size ? `Talla ${v.size}` : `#${v.id}`]
                                                                    .filter(Boolean)
                                                                    .join(' · ');
                                                                return (
                                                                    <button
                                                                        key={v.id}
                                                                        type="button"
                                                                        disabled={!available}
                                                                        onClick={() =>
                                                                            addItemToPosCart({
                                                                                key: `${p.id}-${v.id}`,
                                                                                productId: p.id,
                                                                                variationId: v.id,
                                                                                name: p.name,
                                                                                sku: v.sku || p.sku,
                                                                                size: v.size,
                                                                                color: v.color,
                                                                                unitPrice: Math.round(
                                                                                    Number(v.price || p.price) || 0
                                                                                ),
                                                                                quantity: 1,
                                                                                maxStock: v.stock_quantity ?? 10,
                                                                                image: p.image,
                                                                            })
                                                                        }
                                                                        className={`px-3 py-1.5 text-xs font-bold border rounded transition-colors ${
                                                                            available
                                                                                ? 'border-gray-300 bg-white hover:border-pink-600 hover:text-pink-600 text-gray-800'
                                                                                : 'border-gray-200 bg-gray-100 text-gray-400 line-through cursor-not-allowed'
                                                                        }`}
                                                                    >
                                                                        {label}
                                                                        {available && v.stock_quantity !== null
                                                                            ? ` (${v.stock_quantity})`
                                                                            : ''}
                                                                        {available && v.price
                                                                            ? ` · ${formatCLP(v.price)}`
                                                                            : ''}
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </section>

                    {/* Columna derecha: Carrito + Envío adicional + Cliente + Pago Webpay */}
                    <form onSubmit={handleSubmitSale} className="lg:col-span-5 space-y-5">
                        {/* Productos en la venta */}
                        <div className="bg-white border border-gray-200 p-5">
                            <h2 className="text-xs font-black uppercase tracking-widest text-gray-700 border-b pb-2 mb-3">
                                1. Productos ({posCart.reduce((a, b) => a + b.quantity, 0)})
                            </h2>

                            {posCart.length === 0 ? (
                                <p className="text-sm text-gray-400 py-4 text-center">
                                    Selecciona zapatos del catálogo para agregarlos a la venta.
                                </p>
                            ) : (
                                <div className="space-y-3">
                                    {posCart.map((item) => (
                                        <div key={item.key} className="flex items-center justify-between gap-3 border-b pb-2.5 last:border-b-0">
                                            <div className="min-w-0">
                                                <p className="text-xs font-bold uppercase text-gray-900 truncate">
                                                    {item.name}
                                                </p>
                                                <p className="text-[11px] text-gray-500">
                                                    {[item.color, item.size ? `Talla ${item.size}` : '']
                                                        .filter(Boolean)
                                                        .join(' · ') || 'Estándar'}{' '}
                                                    · {formatCLP(item.unitPrice)} c/u
                                                </p>
                                            </div>
                                            <div className="flex items-center gap-2 flex-shrink-0">
                                                <button
                                                    type="button"
                                                    onClick={() => updateCartQty(item.key, -1)}
                                                    className="w-7 h-7 border border-gray-300 font-bold text-sm hover:bg-gray-100"
                                                >
                                                    −
                                                </button>
                                                <span className="w-6 text-center text-sm font-bold">{item.quantity}</span>
                                                <button
                                                    type="button"
                                                    onClick={() => updateCartQty(item.key, 1)}
                                                    className="w-7 h-7 border border-gray-300 font-bold text-sm hover:bg-gray-100"
                                                >
                                                    +
                                                </button>
                                                <span className="text-xs font-bold text-pink-600 w-20 text-right">
                                                    {formatCLP(item.unitPrice * item.quantity)}
                                                </span>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Datos del cliente para el pedido y etiqueta */}
                        <div className="bg-white border border-gray-200 p-5 space-y-3">
                            <h2 className="text-xs font-black uppercase tracking-widest text-gray-700 border-b pb-2">
                                2. Datos del Cliente (para Etiqueta de Envío)
                            </h2>

                            <div className="grid grid-cols-2 gap-2.5">
                                <input
                                    type="text"
                                    placeholder="Nombre *"
                                    required
                                    value={customer.firstName}
                                    onChange={(e) => setCustomer((c) => ({ ...c, firstName: e.target.value }))}
                                    className="border border-gray-300 rounded px-3 py-2 text-sm"
                                />
                                <input
                                    type="text"
                                    placeholder="Apellido *"
                                    required
                                    value={customer.lastName}
                                    onChange={(e) => setCustomer((c) => ({ ...c, lastName: e.target.value }))}
                                    className="border border-gray-300 rounded px-3 py-2 text-sm"
                                />
                            </div>

                            <div className="grid grid-cols-2 gap-2.5">
                                <div>
                                    <input
                                        type="text"
                                        inputMode="text"
                                        maxLength={12}
                                        placeholder="RUT (ej: 12.345.678-9)"
                                        value={customer.rut}
                                        onChange={(e) =>
                                            setCustomer((c) => ({ ...c, rut: formatChileanRut(e.target.value) }))
                                        }
                                        className={`w-full border rounded px-3 py-2 text-sm ${
                                            customer.rut.replace(/[^0-9kK]/g, '').length >= 8
                                                ? isValidChileanRut(customer.rut)
                                                    ? 'border-green-500'
                                                    : 'border-amber-500'
                                                : 'border-gray-300'
                                        }`}
                                    />
                                    {customer.rut.replace(/[^0-9kK]/g, '').length >= 8 && (
                                        <p
                                            className={`text-[10px] font-bold mt-0.5 ${
                                                isValidChileanRut(customer.rut) ? 'text-green-600' : 'text-amber-600'
                                            }`}
                                        >
                                            {isValidChileanRut(customer.rut)
                                                ? '✓ RUT válido'
                                                : 'Revisa el dígito verificador'}
                                        </p>
                                    )}
                                </div>
                                <input
                                    type="tel"
                                    placeholder="Teléfono (+56 9 ...)"
                                    value={customer.phone}
                                    onChange={(e) => setCustomer((c) => ({ ...c, phone: e.target.value }))}
                                    className="border border-gray-300 rounded px-3 py-2 text-sm self-start"
                                />
                            </div>

                            <div className="grid grid-cols-3 gap-2.5">
                                <input
                                    type="text"
                                    placeholder="Dirección (calle y número)"
                                    value={customer.address1}
                                    onChange={(e) => setCustomer((c) => ({ ...c, address1: e.target.value }))}
                                    className="col-span-2 border border-gray-300 rounded px-3 py-2 text-sm"
                                />
                                <input
                                    type="text"
                                    placeholder="Depto / Casa"
                                    value={customer.address2}
                                    onChange={(e) => setCustomer((c) => ({ ...c, address2: e.target.value }))}
                                    className="border border-gray-300 rounded px-3 py-2 text-sm"
                                />
                            </div>

                            <ComunaSelect
                                value={customer.comunaCode}
                                onChange={(comuna) =>
                                    setCustomer((c) => ({
                                        ...c,
                                        comunaCode: comuna?.code || '',
                                        city: comuna?.name || '',
                                    }))
                                }
                            />

                            <input
                                type="text"
                                placeholder="Nota de entrega (opcional)"
                                value={customerNote}
                                onChange={(e) => setCustomerNote(e.target.value)}
                                className="w-full border border-gray-300 rounded px-3 py-2 text-sm"
                            />
                        </div>

                        {/* Totales y botón confirmar */}
                        <div className="bg-gray-900 text-white p-5 space-y-2">
                            <div className="flex justify-between text-xl font-black">
                                <span>TOTAL</span>
                                <span className="text-pink-400">{formatCLP(productsSubtotal)}</span>
                            </div>

                            {saleError && (
                                <p className="text-xs text-red-300 font-semibold pt-2">{saleError}</p>
                            )}

                            <button
                                type="submit"
                                disabled={posCart.length === 0 || submittingSale}
                                className="w-full mt-3 bg-pink-600 hover:bg-pink-700 disabled:bg-gray-600 text-white font-bold uppercase tracking-widest py-4 text-sm transition-colors"
                            >
                                {submittingSale
                                    ? 'Registrando...'
                                    : isDev && dryRun
                                    ? 'Simular Venta y Ver Etiqueta'
                                    : 'Registrar Venta'}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {/* PESTAÑA 2: PEDIDOS Y ETIQUETAS DE ENVÍO (INDIVIDUAL Y POR LOTE) */}
            {activeTab === 'orders' && (
                <section className="bg-white border border-gray-200 p-5 space-y-4">
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            fetchOrders(orderSearch, orderStatusFilter);
                        }}
                        className="flex flex-wrap gap-3"
                    >
                        <input
                            type="search"
                            value={orderSearch}
                            onChange={(e) => setOrderSearch(e.target.value)}
                            placeholder="Buscar por nombre, correo o N° de pedido..."
                            className="flex-1 min-w-[220px] border-2 border-gray-200 px-4 py-2.5 text-sm focus:border-pink-600 outline-none"
                        />
                        <select
                            value={orderStatusFilter}
                            onChange={(e) => {
                                const nextStatus = e.target.value;
                                setOrderStatusFilter(nextStatus);
                                fetchOrders(orderSearch, nextStatus);
                            }}
                            className="border-2 border-gray-200 px-3 py-2.5 text-sm"
                        >
                            <option value="any">Todos los estados</option>
                            <option value="processing">Por despachar</option>
                            <option value="completed">Completados</option>
                            <option value="pending">Pendiente de pago</option>
                            <option value="cancelled">Cancelados</option>
                        </select>
                        <button
                            type="submit"
                            className="bg-gray-900 hover:bg-pink-600 text-white font-bold text-xs uppercase tracking-wider px-5 py-2.5 transition-colors"
                        >
                            Actualizar
                        </button>
                    </form>

                    {/* Barra de selección múltiple e impresión por lote */}
                    {orders.length > 0 && (
                        <div className="bg-gray-50 border border-gray-200 p-3 rounded flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-2 flex-wrap text-xs">
                                <button
                                    type="button"
                                    onClick={() =>
                                        setSelectedOrderIds(
                                            orders.filter((o) => o.status === 'processing').map((o) => o.id)
                                        )
                                    }
                                    className="px-3 py-1.5 bg-white border border-gray-300 rounded font-bold hover:bg-gray-100"
                                >
                                    Seleccionar &quot;Por despachar&quot; (
                                    {orders.filter((o) => o.status === 'processing').length})
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setSelectedOrderIds(orders.map((o) => o.id))}
                                    className="px-3 py-1.5 bg-white border border-gray-300 rounded font-bold hover:bg-gray-100"
                                >
                                    Seleccionar todos
                                </button>
                                {selectedOrderIds.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => setSelectedOrderIds([])}
                                        className="px-2.5 py-1.5 text-gray-600 hover:text-red-600 font-bold"
                                    >
                                        Limpiar ({selectedOrderIds.length})
                                    </button>
                                )}
                            </div>

                            {selectedOrdersList.length > 0 && (
                                <div className="flex items-center gap-2 flex-wrap">
                                    <button
                                        type="button"
                                        onClick={() => setLabelOrders(selectedOrdersList)}
                                        className="bg-pink-600 hover:bg-pink-700 text-white font-bold text-xs uppercase tracking-wider px-4 py-2 rounded transition-colors"
                                    >
                                        Imprimir {selectedOrdersList.length} Etiquetas en XP-420B
                                    </button>
                                    {hasWriteKey && (
                                        <button
                                            type="button"
                                            disabled={updatingOrders}
                                            onClick={() =>
                                                handleMarkOrdersCompleted(selectedOrdersList.map((o) => o.id))
                                            }
                                            className="bg-green-600 hover:bg-green-700 disabled:bg-gray-400 text-white font-bold text-xs uppercase tracking-wider px-4 py-2 rounded transition-colors"
                                        >
                                            {updatingOrders
                                                ? 'Actualizando...'
                                                : `Marcar ${selectedOrdersList.length} Completados`}
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    {loadingOrders ? (
                        <p className="text-center py-12 text-sm text-pink-600 font-bold uppercase animate-pulse">
                            Cargando pedidos...
                        </p>
                    ) : orders.length === 0 ? (
                        <p className="text-center py-12 text-sm text-gray-500">
                            No se encontraron pedidos con este filtro.
                        </p>
                    ) : (
                        <div className="space-y-3">
                            {orders.map((ord) => {
                                const badge = STATUS_BADGES[ord.status] || {
                                    label: ord.status,
                                    cls: 'bg-gray-100 text-gray-700',
                                };
                                const addr = ord.shipping?.address_1 ? ord.shipping : ord.billing;
                                const isSelected = selectedOrderIds.includes(ord.id);
                                return (
                                    <div
                                        key={ord.id}
                                        className={`border rounded p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 transition-colors ${
                                            isSelected
                                                ? 'border-pink-500 bg-pink-50/40'
                                                : 'border-gray-200 hover:border-pink-200'
                                        }`}
                                    >
                                        <div className="flex items-start gap-3">
                                            <input
                                                type="checkbox"
                                                checked={isSelected}
                                                onChange={() => toggleOrderSelection(ord.id)}
                                                aria-label={`Seleccionar pedido #${ord.number}`}
                                                className="mt-1 w-4 h-4 accent-pink-600 cursor-pointer flex-shrink-0"
                                            />
                                            <div className="space-y-1">
                                                <div className="flex items-center gap-2.5 flex-wrap">
                                                    <span className="font-black text-base text-gray-900">
                                                        #{ord.number}
                                                    </span>
                                                    <span
                                                        className={`text-[11px] font-bold px-2.5 py-0.5 rounded uppercase ${badge.cls}`}
                                                    >
                                                        {badge.label}
                                                    </span>
                                                    <span className="text-xs text-gray-400">
                                                        {new Date(ord.date_created).toLocaleString('es-CL', {
                                                            day: '2-digit',
                                                            month: '2-digit',
                                                            year: 'numeric',
                                                            hour: '2-digit',
                                                            minute: '2-digit',
                                                        })}
                                                    </span>
                                                </div>
                                                <p className="text-sm font-bold text-gray-800">
                                                    {ord.billing.first_name} {ord.billing.last_name}
                                                    {ord.rut ? ` · RUT ${ord.rut}` : ''}
                                                    {ord.billing.phone ? ` · ${ord.billing.phone}` : ''}
                                                </p>
                                                <p className="text-xs text-gray-600">
                                                    {Array.from(
                                                        new Set(
                                                            [
                                                                addr.address_1,
                                                                addr.address_2,
                                                                addr.city,
                                                                resolveComunaName(addr.state),
                                                            ].filter(Boolean)
                                                        )
                                                    ).join(', ') || 'Sin dirección registrada'}
                                                </p>
                                                <p className="text-xs text-gray-500">
                                                    {ord.line_items
                                                        .map((li) => `${li.name} ×${li.quantity}`)
                                                        .join(' | ')}
                                                </p>
                                            </div>
                                        </div>

                                        <div className="flex items-center md:flex-col md:items-end justify-between gap-2 flex-shrink-0">
                                            <div className="text-right">
                                                <p className="text-lg font-black text-pink-600 leading-none">
                                                    {formatCLP(ord.total)}
                                                </p>
                                                <p className="text-[11px] text-gray-500 mt-1">
                                                    Envío: {formatCLP(ord.shipping_total)} ·{' '}
                                                    {ord.payment_method_title || 'Webpay'}
                                                </p>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                {hasWriteKey && ord.status === 'processing' && (
                                                    <button
                                                        type="button"
                                                        disabled={updatingOrders}
                                                        onClick={() => handleMarkOrdersCompleted([ord.id])}
                                                        className="border border-green-600 text-green-700 hover:bg-green-50 font-bold text-xs uppercase px-3 py-2 rounded transition-colors"
                                                    >
                                                        Completar
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => setLabelOrders([ord])}
                                                    className="bg-gray-900 hover:bg-pink-600 text-white font-bold text-xs uppercase tracking-wider px-4 py-2 rounded transition-colors"
                                                >
                                                    Etiqueta
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </section>
            )}

            {/* PESTAÑA 3: INVENTARIO COMPLETO DE WOOCOMMERCE */}
            {activeTab === 'inventory' && (
                <InventoryTab
                    hasWriteKey={hasWriteKey}
                    onUnauthorized={() => setAuthenticated(false)}
                    onCatalogChanged={() => {
                        setVariationsCache({});
                        fetchProducts(productSearch);
                    }}
                />
            )}

            {/* PESTAÑA 4: REPORTES DE VENTAS */}
            {activeTab === 'reports' && (
                <ReportsTab onUnauthorized={() => setAuthenticated(false)} />
            )}

            {labelOrders && labelOrders.length > 0 && (
                <ShippingLabelModal
                    orders={labelOrders}
                    onClose={() => setLabelOrders(null)}
                    hasWriteKey={hasWriteKey}
                    onMarkCompleted={async (ids) => {
                        await handleMarkOrdersCompleted(ids);
                        setLabelOrders(null);
                    }}
                />
            )}
        </main>
    );
}
