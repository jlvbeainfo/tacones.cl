'use client';

import Image from 'next/image';
import { useCallback, useEffect, useState } from 'react';
import type { CajaCategory, CajaProductItem, CajaVariationItem } from '@/lib/caja-woocommerce';

interface InventoryTabProps {
    hasWriteKey: boolean;
    onUnauthorized: () => void;
    onCatalogChanged: () => void;
}

interface EditableVariation extends CajaVariationItem {
    dirty?: boolean;
}

function formatCLP(value: string | number): string {
    return `$${Math.round(Number(value) || 0).toLocaleString('es-CL')}`;
}

export function InventoryTab({ hasWriteKey, onUnauthorized, onCatalogChanged }: InventoryTabProps) {
    const [products, setProducts] = useState<CajaProductItem[]>([]);
    const [categories, setCategories] = useState<CajaCategory[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [categoryFilter, setCategoryFilter] = useState<string>('all');
    const [statusFilter, setStatusFilter] = useState<'all' | 'instock' | 'outofstock' | 'draft'>('all');
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

    // Editor inline de variaciones (Tallas / Colores / Stock / Precio)
    const [expandedId, setExpandedId] = useState<number | null>(null);
    const [variationsMap, setVariationsMap] = useState<Record<number, EditableVariation[]>>({});
    const [loadingVarsId, setLoadingVarsId] = useState<number | null>(null);
    const [savingVarsId, setSavingVarsId] = useState<number | null>(null);
    const [newVar, setNewVar] = useState({ color: '', size: '', sku: '', regular_price: '', sale_price: '', stock: '1' });

    // Modal Crear Producto
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [creating, setCreating] = useState(false);
    const [createForm, setCreateForm] = useState({
        name: '',
        sku: '',
        type: 'variable' as 'variable' | 'simple',
        status: 'publish' as 'publish' | 'draft',
        regular_price: '',
        sale_price: '',
        description: '',
        categoryIds: [] as number[],
        imageUrlsText: '',
        color: 'NEGRO',
        sizesText: '35, 36, 37, 38, 39, 40',
        initialStockPerSize: '1',
        simpleStock: '1',
    });

    // Modal Editar Producto
    const [editingProduct, setEditingProduct] = useState<CajaProductItem | null>(null);
    const [savingProduct, setSavingProduct] = useState(false);
    const [editForm, setEditForm] = useState({
        name: '',
        sku: '',
        status: 'publish' as 'publish' | 'draft' | 'private',
        regular_price: '',
        sale_price: '',
        description: '',
        categoryIds: [] as number[],
        imageUrlsText: '',
        manage_stock: true,
        stock_quantity: '0',
        stock_status: 'instock' as 'instock' | 'outofstock',
    });

    const loadInventory = useCallback(async () => {
        setLoading(true);
        try {
            const res = await fetch('/api/caja/products?includeDrafts=1&includeCategories=1');
            if (res.status === 401) {
                onUnauthorized();
                return;
            }
            const data = await res.json();
            if (Array.isArray(data?.products)) setProducts(data.products);
            if (Array.isArray(data?.categories)) setCategories(data.categories);
        } finally {
            setLoading(false);
        }
    }, [onUnauthorized]);

    useEffect(() => {
        const t = setTimeout(() => {
            loadInventory();
        }, 0);
        return () => clearTimeout(t);
    }, [loadInventory]);

    const loadVariations = async (product: CajaProductItem) => {
        if (expandedId === product.id) {
            setExpandedId(null);
            return;
        }
        setExpandedId(product.id);
        setFeedback(null);
        const defaultColor =
            product.attributes?.find((a) => a.name.toUpperCase() === 'COLOR')?.options?.[0] || '';
        setNewVar({
            color: defaultColor,
            size: '',
            sku: '',
            regular_price: product.regular_price || product.price || '',
            sale_price: product.sale_price || '',
            stock: '1',
        });

        setLoadingVarsId(product.id);
        try {
            const res = await fetch(`/api/caja/products/${product.id}/variations`);
            if (res.status === 401) {
                onUnauthorized();
                return;
            }
            const data = await res.json();
            if (Array.isArray(data?.variations)) {
                setVariationsMap((prev) => ({ ...prev, [product.id]: data.variations }));
            }
        } finally {
            setLoadingVarsId(null);
        }
    };

    const updateLocalVariation = (productId: number, varId: number, patch: Partial<EditableVariation>) => {
        setVariationsMap((prev) => ({
            ...prev,
            [productId]: (prev[productId] || []).map((v) =>
                v.id === varId ? { ...v, ...patch, dirty: true } : v
            ),
        }));
    };

    const handleSaveVariations = async (productId: number) => {
        const list = variationsMap[productId] || [];
        const dirty = list.filter((v) => v.dirty);
        if (dirty.length === 0) return;

        setSavingVarsId(productId);
        setFeedback(null);
        try {
            const res = await fetch(`/api/caja/products/${productId}/variations`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    update: dirty.map((v) => ({
                        id: v.id,
                        sku: v.sku,
                        regular_price: v.regular_price,
                        sale_price: v.sale_price,
                        manage_stock: v.manage_stock,
                        stock_quantity: v.manage_stock ? Math.max(0, Number(v.stock_quantity) || 0) : null,
                        stock_status: v.stock_status,
                    })),
                }),
            });
            const data = await res.json().catch(() => null);
            if (!res.ok) {
                setFeedback({ type: 'err', text: data?.error || 'Error guardando variaciones.' });
                return;
            }
            setVariationsMap((prev) => ({ ...prev, [productId]: data.variations || [] }));
            setFeedback({ type: 'ok', text: 'Stock y precios de tallas actualizados en WooCommerce y la tienda.' });
            onCatalogChanged();
            loadInventory();
        } finally {
            setSavingVarsId(null);
        }
    };

    const handleAddVariation = async (productId: number) => {
        if (!newVar.size.trim()) {
            setFeedback({ type: 'err', text: 'Ingresa la talla para la nueva variación.' });
            return;
        }
        setSavingVarsId(productId);
        setFeedback(null);
        try {
            const qty = Math.max(0, parseInt(newVar.stock, 10) || 0);
            const res = await fetch(`/api/caja/products/${productId}/variations`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    create: [
                        {
                            color: newVar.color.trim(),
                            size: newVar.size.trim(),
                            sku: newVar.sku.trim(),
                            regular_price: newVar.regular_price || '0',
                            sale_price: newVar.sale_price,
                            manage_stock: true,
                            stock_quantity: qty,
                            stock_status: qty > 0 ? 'instock' : 'outofstock',
                        },
                    ],
                }),
            });
            const data = await res.json().catch(() => null);
            if (!res.ok) {
                setFeedback({ type: 'err', text: data?.error || 'No se pudo agregar la talla.' });
                return;
            }
            setVariationsMap((prev) => ({ ...prev, [productId]: data.variations || [] }));
            setNewVar((n) => ({ ...n, size: '', sku: '' }));
            setFeedback({ type: 'ok', text: `Talla ${newVar.size} agregada al producto.` });
            onCatalogChanged();
            loadInventory();
        } finally {
            setSavingVarsId(null);
        }
    };

    const handleDeleteVariation = async (productId: number, varId: number, sizeLabel: string) => {
        if (!confirm(`¿Eliminar la variación "${sizeLabel}"?`)) return;
        setSavingVarsId(productId);
        setFeedback(null);
        try {
            const res = await fetch(`/api/caja/products/${productId}/variations`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ delete: [varId] }),
            });
            const data = await res.json().catch(() => null);
            if (!res.ok) {
                setFeedback({ type: 'err', text: data?.error || 'No se pudo eliminar la variación.' });
                return;
            }
            setVariationsMap((prev) => ({ ...prev, [productId]: data.variations || [] }));
            setFeedback({ type: 'ok', text: `Variación "${sizeLabel}" eliminada.` });
            onCatalogChanged();
            loadInventory();
        } finally {
            setSavingVarsId(null);
        }
    };

    const openEditModal = (p: CajaProductItem) => {
        setEditingProduct(p);
        setEditForm({
            name: p.name,
            sku: p.sku,
            status: (p.status as 'publish' | 'draft' | 'private') || 'publish',
            regular_price: p.regular_price || p.price || '',
            sale_price: p.sale_price || '',
            description: p.description.replace(/<[^>]+>/g, '').trim(),
            categoryIds: p.categories.map((c) => c.id),
            imageUrlsText: p.images.map((i) => i.src).join('\n'),
            manage_stock: p.manage_stock,
            stock_quantity: String(p.stock_quantity ?? 0),
            stock_status: p.stock_status === 'outofstock' ? 'outofstock' : 'instock',
        });
    };

    const handleSaveProduct = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!editingProduct) return;
        setSavingProduct(true);
        setFeedback(null);

        try {
            const imageUrls = editForm.imageUrlsText
                .split(/\r?\n/)
                .map((u) => u.trim())
                .filter(Boolean);

            const payload: Record<string, unknown> = {
                name: editForm.name,
                sku: editForm.sku,
                status: editForm.status,
                description: editForm.description,
                categoryIds: editForm.categoryIds,
                imageUrls,
            };

            if (editingProduct.type !== 'variable') {
                payload.regular_price = editForm.regular_price;
                payload.sale_price = editForm.sale_price;
                payload.manage_stock = editForm.manage_stock;
                payload.stock_quantity = editForm.manage_stock ? parseInt(editForm.stock_quantity, 10) || 0 : null;
                payload.stock_status = editForm.stock_status;
            }

            const res = await fetch(`/api/caja/products/${editingProduct.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            const data = await res.json().catch(() => null);
            if (!res.ok) {
                setFeedback({ type: 'err', text: data?.error || 'No se pudo actualizar el producto.' });
                return;
            }
            setEditingProduct(null);
            setFeedback({ type: 'ok', text: `Producto "${data.product.name}" actualizado.` });
            onCatalogChanged();
            loadInventory();
        } finally {
            setSavingProduct(false);
        }
    };

    const handleDeleteProduct = async (p: CajaProductItem) => {
        if (!confirm(`¿Enviar a la papelera el producto "${p.name}"?`)) return;
        setFeedback(null);
        const res = await fetch(`/api/caja/products/${p.id}`, { method: 'DELETE' });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
            setFeedback({ type: 'err', text: data?.error || 'No se pudo eliminar el producto.' });
            return;
        }
        setEditingProduct(null);
        setFeedback({ type: 'ok', text: `Producto "${p.name}" movido a la papelera.` });
        onCatalogChanged();
        loadInventory();
    };

    const handleCreateProduct = async (e: React.FormEvent) => {
        e.preventDefault();
        setCreating(true);
        setFeedback(null);
        try {
            const sizes = createForm.sizesText
                .split(/[,;\n]+/)
                .map((s) => s.trim())
                .filter(Boolean);
            const imageUrls = createForm.imageUrlsText
                .split(/\r?\n/)
                .map((u) => u.trim())
                .filter(Boolean);

            const res = await fetch('/api/caja/products', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: createForm.name,
                    sku: createForm.sku,
                    type: createForm.type,
                    status: createForm.status,
                    regular_price: createForm.regular_price,
                    sale_price: createForm.sale_price,
                    description: createForm.description,
                    categoryIds: createForm.categoryIds,
                    imageUrls,
                    color: createForm.color,
                    sizes,
                    initialStockPerSize: parseInt(createForm.initialStockPerSize, 10) || 1,
                    manage_stock: true,
                    stock_quantity: parseInt(createForm.simpleStock, 10) || 1,
                }),
            });
            const data = await res.json().catch(() => null);
            if (!res.ok) {
                setFeedback({ type: 'err', text: data?.error || 'No se pudo crear el producto.' });
                return;
            }
            setShowCreateModal(false);
            setCreateForm({
                name: '',
                sku: '',
                type: 'variable',
                status: 'publish',
                regular_price: '',
                sale_price: '',
                description: '',
                categoryIds: [],
                imageUrlsText: '',
                color: 'NEGRO',
                sizesText: '35, 36, 37, 38, 39, 40',
                initialStockPerSize: '1',
                simpleStock: '1',
            });
            setFeedback({ type: 'ok', text: `Producto "${data.product.name}" creado en WooCommerce.` });
            onCatalogChanged();
            loadInventory();
        } finally {
            setCreating(false);
        }
    };

    const filteredProducts = products.filter((p) => {
        if (search.trim()) {
            const q = search.trim().toLowerCase();
            const matchName = p.name.toLowerCase().includes(q);
            const matchSku = p.sku.toLowerCase().includes(q);
            if (!matchName && !matchSku) return false;
        }
        if (categoryFilter !== 'all') {
            if (!p.categories.some((c) => String(c.id) === categoryFilter)) return false;
        }
        if (statusFilter === 'draft') return p.status !== 'publish';
        if (statusFilter === 'instock') return p.status === 'publish' && p.stock_status === 'instock';
        if (statusFilter === 'outofstock') return p.stock_status !== 'instock';
        return true;
    });

    const totalPublished = products.filter((p) => p.status === 'publish').length;
    const totalDrafts = products.filter((p) => p.status !== 'publish').length;
    const totalOutOfStock = products.filter((p) => p.stock_status !== 'instock').length;

    return (
        <section className="space-y-5">
            {/* Resumen KPI de inventario */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="bg-white border border-gray-200 p-4">
                    <p className="text-[11px] font-bold uppercase text-gray-500">Total Productos</p>
                    <p className="text-2xl font-black text-gray-900 mt-1">{products.length}</p>
                </div>
                <div className="bg-white border border-gray-200 p-4">
                    <p className="text-[11px] font-bold uppercase text-gray-500">Publicados</p>
                    <p className="text-2xl font-black text-green-600 mt-1">{totalPublished}</p>
                </div>
                <div className="bg-white border border-gray-200 p-4">
                    <p className="text-[11px] font-bold uppercase text-gray-500">Borradores / Ocultos</p>
                    <p className="text-2xl font-black text-amber-600 mt-1">{totalDrafts}</p>
                </div>
                <div className="bg-white border border-gray-200 p-4">
                    <p className="text-[11px] font-bold uppercase text-gray-500">Agotados</p>
                    <p className="text-2xl font-black text-red-600 mt-1">{totalOutOfStock}</p>
                </div>
            </div>

            {feedback && (
                <div
                    className={`px-4 py-3 text-xs font-bold border flex items-center justify-between ${
                        feedback.type === 'ok'
                            ? 'bg-green-50 border-green-300 text-green-900'
                            : 'bg-red-50 border-red-300 text-red-900'
                    }`}
                >
                    <span>{feedback.text}</span>
                    <button type="button" onClick={() => setFeedback(null)} className="underline ml-4">
                        Cerrar
                    </button>
                </div>
            )}

            {/* Barra de filtros + botón Nuevo Producto */}
            <div className="bg-white border border-gray-200 p-4 flex flex-wrap items-center gap-3">
                <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filtrar inventario por nombre o SKU..."
                    className="flex-1 min-w-[200px] border-2 border-gray-200 px-3.5 py-2 text-sm focus:border-pink-600 outline-none"
                />
                <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="border-2 border-gray-200 px-3 py-2 text-sm"
                >
                    <option value="all">Todas las categorías</option>
                    {categories.map((c) => (
                        <option key={c.id} value={String(c.id)}>
                            {c.name} ({c.count})
                        </option>
                    ))}
                </select>
                <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                    className="border-2 border-gray-200 px-3 py-2 text-sm"
                >
                    <option value="all">Todos ({products.length})</option>
                    <option value="instock">En stock</option>
                    <option value="outofstock">Agotados</option>
                    <option value="draft">Borradores / Ocultos</option>
                </select>
                <button
                    type="button"
                    onClick={loadInventory}
                    className="border border-gray-300 text-gray-700 hover:bg-gray-50 font-bold text-xs uppercase px-4 py-2.5"
                >
                    Actualizar
                </button>
                <button
                    type="button"
                    disabled={!hasWriteKey}
                    onClick={() => setShowCreateModal(true)}
                    className="bg-pink-600 hover:bg-pink-700 disabled:bg-gray-300 text-white font-bold text-xs uppercase tracking-wider px-5 py-2.5 rounded transition-colors"
                >
                    + Nuevo Producto
                </button>
            </div>

            {/* Listado de productos */}
            <div className="bg-white border border-gray-200 p-4">
                {loading ? (
                    <p className="text-center py-12 text-sm text-pink-600 font-bold uppercase animate-pulse">
                        Cargando inventario completo...
                    </p>
                ) : filteredProducts.length === 0 ? (
                    <p className="text-center py-12 text-sm text-gray-500">
                        No hay productos que coincidan con los filtros.
                    </p>
                ) : (
                    <div className="space-y-3">
                        {filteredProducts.map((p) => {
                            const isExpanded = expandedId === p.id;
                            const vars = variationsMap[p.id];
                            const hasDirtyVars = Boolean(vars?.some((v) => v.dirty));

                            return (
                                <div key={p.id} className="border border-gray-200 rounded p-3.5">
                                    <div className="flex flex-wrap items-center gap-3">
                                        <div className="relative w-14 h-16 bg-gray-50 flex-shrink-0 border border-gray-100 overflow-hidden">
                                            {p.image && (
                                                <Image src={p.image} alt={p.name} fill sizes="56px" className="object-cover" />
                                            )}
                                        </div>

                                        <div className="flex-1 min-w-[200px]">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <p className="font-bold text-sm text-gray-900 uppercase">{p.name}</p>
                                                <span
                                                    className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                                                        p.status === 'publish'
                                                            ? 'bg-green-100 text-green-800'
                                                            : 'bg-amber-100 text-amber-800'
                                                    }`}
                                                >
                                                    {p.status === 'publish' ? 'Publicado' : 'Borrador'}
                                                </span>
                                                <span
                                                    className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                                                        p.stock_status === 'instock'
                                                            ? 'bg-blue-100 text-blue-800'
                                                            : 'bg-red-100 text-red-700'
                                                    }`}
                                                >
                                                    {p.stock_status === 'instock' ? 'En stock' : 'Agotado'}
                                                </span>
                                            </div>
                                            <p className="text-xs text-gray-500 mt-0.5">
                                                ID #{p.id} · SKU: <strong>{p.sku || 'N/A'}</strong> ·{' '}
                                                {p.categories.map((c) => c.name).join(', ') || 'Sin categoría'} ·{' '}
                                                <span className="text-pink-600 font-bold">
                                                    {p.price ? formatCLP(p.price) : 'Sin precio'}
                                                </span>
                                                {p.type === 'variable'
                                                    ? ` · ${p.variations.length} tallas/variaciones`
                                                    : p.manage_stock
                                                    ? ` · Stock: ${p.stock_quantity ?? 0}`
                                                    : ''}
                                            </p>
                                        </div>

                                        <div className="flex items-center gap-2 flex-wrap">
                                            {p.type === 'variable' && (
                                                <button
                                                    type="button"
                                                    onClick={() => loadVariations(p)}
                                                    className={`px-3.5 py-2 text-xs font-bold uppercase tracking-wider rounded transition-colors ${
                                                        isExpanded
                                                            ? 'bg-pink-600 text-white'
                                                            : 'bg-gray-900 hover:bg-pink-600 text-white'
                                                    }`}
                                                >
                                                    {isExpanded ? 'Cerrar Tallas' : 'Tallas / Stock'}
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                disabled={!hasWriteKey}
                                                onClick={() => openEditModal(p)}
                                                className="px-3.5 py-2 text-xs font-bold uppercase border border-gray-300 text-gray-800 hover:bg-gray-100 disabled:opacity-40 rounded"
                                            >
                                                Editar
                                            </button>
                                        </div>
                                    </div>

                                    {/* Editor inline de variaciones */}
                                    {isExpanded && (
                                        <div className="mt-4 pt-4 border-t border-gray-200 space-y-3">
                                            {loadingVarsId === p.id ? (
                                                <p className="text-xs text-gray-500 animate-pulse">
                                                    Cargando tallas y stock real...
                                                </p>
                                            ) : (
                                                <>
                                                    <div className="overflow-x-auto">
                                                        <table className="w-full text-xs border border-gray-200">
                                                            <thead className="bg-gray-50 uppercase text-gray-600">
                                                                <tr>
                                                                    <th className="p-2 text-left">Color / Talla</th>
                                                                    <th className="p-2 text-left">SKU</th>
                                                                    <th className="p-2 text-left">Precio Reg.</th>
                                                                    <th className="p-2 text-left">Oferta</th>
                                                                    <th className="p-2 text-left">Stock</th>
                                                                    <th className="p-2 text-left">Estado</th>
                                                                    <th className="p-2 text-right">Acción</th>
                                                                </tr>
                                                            </thead>
                                                            <tbody>
                                                                {(vars || []).map((v) => (
                                                                    <tr
                                                                        key={v.id}
                                                                        className={`border-t border-gray-200 ${
                                                                            v.dirty ? 'bg-amber-50' : ''
                                                                        }`}
                                                                    >
                                                                        <td className="p-2 font-bold uppercase whitespace-nowrap">
                                                                            {[v.color, v.size ? `Talla ${v.size}` : `#${v.id}`]
                                                                                .filter(Boolean)
                                                                                .join(' · ')}
                                                                        </td>
                                                                        <td className="p-2">
                                                                            <input
                                                                                type="text"
                                                                                value={v.sku}
                                                                                disabled={!hasWriteKey}
                                                                                onChange={(e) =>
                                                                                    updateLocalVariation(p.id, v.id, {
                                                                                        sku: e.target.value,
                                                                                    })
                                                                                }
                                                                                className="w-28 border border-gray-300 rounded px-2 py-1"
                                                                            />
                                                                        </td>
                                                                        <td className="p-2">
                                                                            <input
                                                                                type="number"
                                                                                min={0}
                                                                                value={v.regular_price}
                                                                                disabled={!hasWriteKey}
                                                                                onChange={(e) =>
                                                                                    updateLocalVariation(p.id, v.id, {
                                                                                        regular_price: e.target.value,
                                                                                    })
                                                                                }
                                                                                className="w-24 border border-gray-300 rounded px-2 py-1 font-bold"
                                                                            />
                                                                        </td>
                                                                        <td className="p-2">
                                                                            <input
                                                                                type="number"
                                                                                min={0}
                                                                                placeholder="-"
                                                                                value={v.sale_price}
                                                                                disabled={!hasWriteKey}
                                                                                onChange={(e) =>
                                                                                    updateLocalVariation(p.id, v.id, {
                                                                                        sale_price: e.target.value,
                                                                                    })
                                                                                }
                                                                                className="w-24 border border-gray-300 rounded px-2 py-1"
                                                                            />
                                                                        </td>
                                                                        <td className="p-2">
                                                                            <div className="flex items-center gap-1">
                                                                                <button
                                                                                    type="button"
                                                                                    disabled={!hasWriteKey}
                                                                                    onClick={() => {
                                                                                        const next = Math.max(
                                                                                            0,
                                                                                            (v.stock_quantity ?? 0) - 1
                                                                                        );
                                                                                        updateLocalVariation(p.id, v.id, {
                                                                                            manage_stock: true,
                                                                                            stock_quantity: next,
                                                                                            stock_status:
                                                                                                next > 0
                                                                                                    ? 'instock'
                                                                                                    : 'outofstock',
                                                                                        });
                                                                                    }}
                                                                                    className="w-6 h-6 border border-gray-300 font-bold hover:bg-gray-100"
                                                                                >
                                                                                    −
                                                                                </button>
                                                                                <input
                                                                                    type="number"
                                                                                    min={0}
                                                                                    disabled={!hasWriteKey}
                                                                                    value={v.stock_quantity ?? 0}
                                                                                    onChange={(e) => {
                                                                                        const next = Math.max(
                                                                                            0,
                                                                                            parseInt(e.target.value, 10) || 0
                                                                                        );
                                                                                        updateLocalVariation(p.id, v.id, {
                                                                                            manage_stock: true,
                                                                                            stock_quantity: next,
                                                                                            stock_status:
                                                                                                next > 0
                                                                                                    ? 'instock'
                                                                                                    : 'outofstock',
                                                                                        });
                                                                                    }}
                                                                                    className="w-14 text-center border border-gray-300 rounded py-1 font-bold"
                                                                                />
                                                                                <button
                                                                                    type="button"
                                                                                    disabled={!hasWriteKey}
                                                                                    onClick={() => {
                                                                                        const next =
                                                                                            (v.stock_quantity ?? 0) + 1;
                                                                                        updateLocalVariation(p.id, v.id, {
                                                                                            manage_stock: true,
                                                                                            stock_quantity: next,
                                                                                            stock_status: 'instock',
                                                                                        });
                                                                                    }}
                                                                                    className="w-6 h-6 border border-gray-300 font-bold hover:bg-gray-100"
                                                                                >
                                                                                    +
                                                                                </button>
                                                                            </div>
                                                                        </td>
                                                                        <td className="p-2">
                                                                            <select
                                                                                disabled={!hasWriteKey}
                                                                                value={v.stock_status}
                                                                                onChange={(e) =>
                                                                                    updateLocalVariation(p.id, v.id, {
                                                                                        stock_status: e.target.value,
                                                                                        ...(e.target.value === 'outofstock'
                                                                                            ? {
                                                                                                  manage_stock: true,
                                                                                                  stock_quantity: 0,
                                                                                              }
                                                                                            : {}),
                                                                                    })
                                                                                }
                                                                                className="border border-gray-300 rounded px-2 py-1"
                                                                            >
                                                                                <option value="instock">En stock</option>
                                                                                <option value="outofstock">Agotado</option>
                                                                            </select>
                                                                        </td>
                                                                        <td className="p-2 text-right">
                                                                            <button
                                                                                type="button"
                                                                                disabled={!hasWriteKey || savingVarsId === p.id}
                                                                                onClick={() =>
                                                                                    handleDeleteVariation(
                                                                                        p.id,
                                                                                        v.id,
                                                                                        v.size || `#${v.id}`
                                                                                    )
                                                                                }
                                                                                className="text-red-600 hover:underline font-bold disabled:opacity-40"
                                                                            >
                                                                                Eliminar
                                                                            </button>
                                                                        </td>
                                                                    </tr>
                                                                ))}
                                                            </tbody>
                                                        </table>
                                                    </div>

                                                    {/* Guardar cambios de variaciones */}
                                                    {hasDirtyVars && hasWriteKey && (
                                                        <div className="flex justify-end">
                                                            <button
                                                                type="button"
                                                                disabled={savingVarsId === p.id}
                                                                onClick={() => handleSaveVariations(p.id)}
                                                                className="bg-green-600 hover:bg-green-700 disabled:bg-gray-400 text-white font-bold text-xs uppercase tracking-wider px-5 py-2.5 rounded"
                                                            >
                                                                {savingVarsId === p.id
                                                                    ? 'Guardando en WooCommerce...'
                                                                    : 'Guardar Cambios de Stock / Precios'}
                                                            </button>
                                                        </div>
                                                    )}

                                                    {/* Agregar nueva talla rápida */}
                                                    {hasWriteKey && (
                                                        <div className="bg-gray-50 border border-gray-200 p-3 rounded flex flex-wrap items-end gap-2 text-xs">
                                                            <div>
                                                                <label className="block font-bold uppercase text-[10px] text-gray-600">
                                                                    Color
                                                                </label>
                                                                <input
                                                                    type="text"
                                                                    value={newVar.color}
                                                                    onChange={(e) =>
                                                                        setNewVar((n) => ({ ...n, color: e.target.value }))
                                                                    }
                                                                    placeholder="Ej: NEGRO"
                                                                    className="w-24 border border-gray-300 rounded px-2 py-1.5 bg-white"
                                                                />
                                                            </div>
                                                            <div>
                                                                <label className="block font-bold uppercase text-[10px] text-gray-600">
                                                                    Nueva Talla *
                                                                </label>
                                                                <input
                                                                    type="text"
                                                                    value={newVar.size}
                                                                    onChange={(e) =>
                                                                        setNewVar((n) => ({ ...n, size: e.target.value }))
                                                                    }
                                                                    placeholder="Ej: 39"
                                                                    className="w-20 border border-gray-300 rounded px-2 py-1.5 bg-white"
                                                                />
                                                            </div>
                                                            <div>
                                                                <label className="block font-bold uppercase text-[10px] text-gray-600">
                                                                    Precio
                                                                </label>
                                                                <input
                                                                    type="number"
                                                                    value={newVar.regular_price}
                                                                    onChange={(e) =>
                                                                        setNewVar((n) => ({
                                                                            ...n,
                                                                            regular_price: e.target.value,
                                                                        }))
                                                                    }
                                                                    className="w-24 border border-gray-300 rounded px-2 py-1.5 bg-white"
                                                                />
                                                            </div>
                                                            <div>
                                                                <label className="block font-bold uppercase text-[10px] text-gray-600">
                                                                    Stock
                                                                </label>
                                                                <input
                                                                    type="number"
                                                                    min={0}
                                                                    value={newVar.stock}
                                                                    onChange={(e) =>
                                                                        setNewVar((n) => ({ ...n, stock: e.target.value }))
                                                                    }
                                                                    className="w-16 border border-gray-300 rounded px-2 py-1.5 bg-white"
                                                                />
                                                            </div>
                                                            <div>
                                                                <label className="block font-bold uppercase text-[10px] text-gray-600">
                                                                    SKU (opc.)
                                                                </label>
                                                                <input
                                                                    type="text"
                                                                    value={newVar.sku}
                                                                    onChange={(e) =>
                                                                        setNewVar((n) => ({ ...n, sku: e.target.value }))
                                                                    }
                                                                    className="w-24 border border-gray-300 rounded px-2 py-1.5 bg-white"
                                                                />
                                                            </div>
                                                            <button
                                                                type="button"
                                                                disabled={savingVarsId === p.id}
                                                                onClick={() => handleAddVariation(p.id)}
                                                                className="bg-gray-900 hover:bg-pink-600 text-white font-bold uppercase px-4 py-1.5 rounded"
                                                            >
                                                                + Agregar Talla
                                                            </button>
                                                        </div>
                                                    )}
                                                </>
                                            )}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* MODAL CREAR NUEVO PRODUCTO */}
            {showCreateModal && (
                <div className="fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
                    <form
                        onSubmit={handleCreateProduct}
                        className="bg-white rounded-lg shadow-2xl max-w-2xl w-full p-6 space-y-4 my-auto"
                    >
                        <div className="flex items-center justify-between border-b pb-3">
                            <h3 className="font-black uppercase text-base text-gray-900">Crear Nuevo Producto</h3>
                            <button
                                type="button"
                                onClick={() => setShowCreateModal(false)}
                                className="text-xs font-bold text-gray-500 hover:text-gray-900 uppercase"
                            >
                                Cerrar
                            </button>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <input
                                type="text"
                                required
                                placeholder="Nombre del calzado *"
                                value={createForm.name}
                                onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))}
                                className="border border-gray-300 rounded px-3 py-2 text-sm"
                            />
                            <input
                                type="text"
                                placeholder="SKU base (opcional)"
                                value={createForm.sku}
                                onChange={(e) => setCreateForm((f) => ({ ...f, sku: e.target.value }))}
                                className="border border-gray-300 rounded px-3 py-2 text-sm"
                            />
                            <select
                                value={createForm.type}
                                onChange={(e) =>
                                    setCreateForm((f) => ({
                                        ...f,
                                        type: e.target.value === 'simple' ? 'simple' : 'variable',
                                    }))
                                }
                                className="border border-gray-300 rounded px-3 py-2 text-sm"
                            >
                                <option value="variable">Producto Variable (con Tallas)</option>
                                <option value="simple">Producto Simple (sin tallas)</option>
                            </select>
                            <select
                                value={createForm.status}
                                onChange={(e) =>
                                    setCreateForm((f) => ({
                                        ...f,
                                        status: e.target.value === 'draft' ? 'draft' : 'publish',
                                    }))
                                }
                                className="border border-gray-300 rounded px-3 py-2 text-sm"
                            >
                                <option value="publish">Publicado en la tienda</option>
                                <option value="draft">Borrador (oculto)</option>
                            </select>
                            <input
                                type="number"
                                required
                                min={0}
                                placeholder="Precio Regular (CLP) *"
                                value={createForm.regular_price}
                                onChange={(e) => setCreateForm((f) => ({ ...f, regular_price: e.target.value }))}
                                className="border border-gray-300 rounded px-3 py-2 text-sm font-bold"
                            />
                            <input
                                type="number"
                                min={0}
                                placeholder="Precio Oferta (opcional)"
                                value={createForm.sale_price}
                                onChange={(e) => setCreateForm((f) => ({ ...f, sale_price: e.target.value }))}
                                className="border border-gray-300 rounded px-3 py-2 text-sm"
                            />
                        </div>

                        {createForm.type === 'variable' ? (
                            <div className="bg-gray-50 border border-gray-200 p-3.5 rounded grid grid-cols-1 md:grid-cols-3 gap-3">
                                <div>
                                    <label className="block text-[11px] font-bold uppercase text-gray-600 mb-1">
                                        Color
                                    </label>
                                    <input
                                        type="text"
                                        value={createForm.color}
                                        onChange={(e) => setCreateForm((f) => ({ ...f, color: e.target.value }))}
                                        className="w-full border border-gray-300 rounded px-2.5 py-1.5 text-sm bg-white"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[11px] font-bold uppercase text-gray-600 mb-1">
                                        Tallas (separadas por coma)
                                    </label>
                                    <input
                                        type="text"
                                        value={createForm.sizesText}
                                        onChange={(e) => setCreateForm((f) => ({ ...f, sizesText: e.target.value }))}
                                        className="w-full border border-gray-300 rounded px-2.5 py-1.5 text-sm bg-white"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[11px] font-bold uppercase text-gray-600 mb-1">
                                        Stock inicial c/talla
                                    </label>
                                    <input
                                        type="number"
                                        min={0}
                                        value={createForm.initialStockPerSize}
                                        onChange={(e) =>
                                            setCreateForm((f) => ({ ...f, initialStockPerSize: e.target.value }))
                                        }
                                        className="w-full border border-gray-300 rounded px-2.5 py-1.5 text-sm bg-white"
                                    />
                                </div>
                            </div>
                        ) : (
                            <div>
                                <label className="block text-xs font-bold uppercase text-gray-700 mb-1">
                                    Stock inicial
                                </label>
                                <input
                                    type="number"
                                    min={0}
                                    value={createForm.simpleStock}
                                    onChange={(e) => setCreateForm((f) => ({ ...f, simpleStock: e.target.value }))}
                                    className="w-32 border border-gray-300 rounded px-3 py-2 text-sm"
                                />
                            </div>
                        )}

                        <div>
                            <label className="block text-xs font-bold uppercase text-gray-700 mb-1.5">Categorías</label>
                            <div className="flex flex-wrap gap-2">
                                {categories.map((cat) => {
                                    const checked = createForm.categoryIds.includes(cat.id);
                                    return (
                                        <label
                                            key={cat.id}
                                            className={`px-3 py-1.5 text-xs font-bold border rounded cursor-pointer ${
                                                checked
                                                    ? 'bg-pink-600 text-white border-pink-600'
                                                    : 'bg-white text-gray-700 border-gray-300'
                                            }`}
                                        >
                                            <input
                                                type="checkbox"
                                                className="hidden"
                                                checked={checked}
                                                onChange={() =>
                                                    setCreateForm((f) => ({
                                                        ...f,
                                                        categoryIds: checked
                                                            ? f.categoryIds.filter((id) => id !== cat.id)
                                                            : [...f.categoryIds, cat.id],
                                                    }))
                                                }
                                            />
                                            {cat.name}
                                        </label>
                                    );
                                })}
                            </div>
                        </div>

                        <textarea
                            rows={2}
                            placeholder="Descripción del producto (opcional)"
                            value={createForm.description}
                            onChange={(e) => setCreateForm((f) => ({ ...f, description: e.target.value }))}
                            className="w-full border border-gray-300 rounded px-3 py-2 text-sm"
                        />

                        <div>
                            <label className="block text-xs font-bold uppercase text-gray-700 mb-1">
                                URLs de imágenes (una por línea, opcional)
                            </label>
                            <textarea
                                rows={2}
                                placeholder="https://api.taconesonline.cl/wp-content/uploads/..."
                                value={createForm.imageUrlsText}
                                onChange={(e) => setCreateForm((f) => ({ ...f, imageUrlsText: e.target.value }))}
                                className="w-full border border-gray-300 rounded px-3 py-2 text-xs font-mono"
                            />
                        </div>

                        <div className="flex justify-end gap-3 pt-2 border-t">
                            <button
                                type="button"
                                onClick={() => setShowCreateModal(false)}
                                className="px-4 py-2 text-xs font-bold uppercase border border-gray-300 rounded"
                            >
                                Cancelar
                            </button>
                            <button
                                type="submit"
                                disabled={creating}
                                className="bg-pink-600 hover:bg-pink-700 disabled:bg-gray-400 text-white font-bold text-xs uppercase tracking-wider px-6 py-2.5 rounded"
                            >
                                {creating ? 'Creando en WooCommerce...' : 'Crear Producto'}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {/* MODAL EDITAR PRODUCTO */}
            {editingProduct && (
                <div className="fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
                    <form
                        onSubmit={handleSaveProduct}
                        className="bg-white rounded-lg shadow-2xl max-w-2xl w-full p-6 space-y-4 my-auto"
                    >
                        <div className="flex items-center justify-between border-b pb-3">
                            <h3 className="font-black uppercase text-base text-gray-900">
                                Editar Producto #{editingProduct.id}
                            </h3>
                            <button
                                type="button"
                                onClick={() => setEditingProduct(null)}
                                className="text-xs font-bold text-gray-500 hover:text-gray-900 uppercase"
                            >
                                Cerrar
                            </button>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <input
                                type="text"
                                required
                                value={editForm.name}
                                onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                                placeholder="Nombre"
                                className="border border-gray-300 rounded px-3 py-2 text-sm"
                            />
                            <input
                                type="text"
                                value={editForm.sku}
                                onChange={(e) => setEditForm((f) => ({ ...f, sku: e.target.value }))}
                                placeholder="SKU"
                                className="border border-gray-300 rounded px-3 py-2 text-sm"
                            />
                            <select
                                value={editForm.status}
                                onChange={(e) =>
                                    setEditForm((f) => ({
                                        ...f,
                                        status: e.target.value as 'publish' | 'draft' | 'private',
                                    }))
                                }
                                className="border border-gray-300 rounded px-3 py-2 text-sm"
                            >
                                <option value="publish">Publicado</option>
                                <option value="draft">Borrador (oculto)</option>
                                <option value="private">Privado</option>
                            </select>

                            {editingProduct.type !== 'variable' && (
                                <div className="flex items-center gap-2">
                                    <input
                                        type="number"
                                        min={0}
                                        value={editForm.stock_quantity}
                                        onChange={(e) =>
                                            setEditForm((f) => ({
                                                ...f,
                                                manage_stock: true,
                                                stock_quantity: e.target.value,
                                            }))
                                        }
                                        placeholder="Stock"
                                        className="w-28 border border-gray-300 rounded px-3 py-2 text-sm font-bold"
                                    />
                                    <span className="text-xs text-gray-500">unidades en stock</span>
                                </div>
                            )}

                            {editingProduct.type !== 'variable' && (
                                <>
                                    <input
                                        type="number"
                                        min={0}
                                        value={editForm.regular_price}
                                        onChange={(e) => setEditForm((f) => ({ ...f, regular_price: e.target.value }))}
                                        placeholder="Precio Regular"
                                        className="border border-gray-300 rounded px-3 py-2 text-sm font-bold"
                                    />
                                    <input
                                        type="number"
                                        min={0}
                                        value={editForm.sale_price}
                                        onChange={(e) => setEditForm((f) => ({ ...f, sale_price: e.target.value }))}
                                        placeholder="Precio Oferta"
                                        className="border border-gray-300 rounded px-3 py-2 text-sm"
                                    />
                                </>
                            )}
                        </div>

                        <div>
                            <label className="block text-xs font-bold uppercase text-gray-700 mb-1.5">Categorías</label>
                            <div className="flex flex-wrap gap-2">
                                {categories.map((cat) => {
                                    const checked = editForm.categoryIds.includes(cat.id);
                                    return (
                                        <label
                                            key={cat.id}
                                            className={`px-3 py-1.5 text-xs font-bold border rounded cursor-pointer ${
                                                checked
                                                    ? 'bg-pink-600 text-white border-pink-600'
                                                    : 'bg-white text-gray-700 border-gray-300'
                                            }`}
                                        >
                                            <input
                                                type="checkbox"
                                                className="hidden"
                                                checked={checked}
                                                onChange={() =>
                                                    setEditForm((f) => ({
                                                        ...f,
                                                        categoryIds: checked
                                                            ? f.categoryIds.filter((id) => id !== cat.id)
                                                            : [...f.categoryIds, cat.id],
                                                    }))
                                                }
                                            />
                                            {cat.name}
                                        </label>
                                    );
                                })}
                            </div>
                        </div>

                        <textarea
                            rows={3}
                            value={editForm.description}
                            onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))}
                            placeholder="Descripción"
                            className="w-full border border-gray-300 rounded px-3 py-2 text-sm"
                        />

                        <div>
                            <label className="block text-xs font-bold uppercase text-gray-700 mb-1">
                                Imágenes (una URL por línea)
                            </label>
                            <textarea
                                rows={2}
                                value={editForm.imageUrlsText}
                                onChange={(e) => setEditForm((f) => ({ ...f, imageUrlsText: e.target.value }))}
                                className="w-full border border-gray-300 rounded px-3 py-2 text-xs font-mono"
                            />
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t">
                            <button
                                type="button"
                                onClick={() => handleDeleteProduct(editingProduct)}
                                className="text-xs font-bold uppercase text-red-600 hover:underline"
                            >
                                Mover a Papelera
                            </button>
                            <div className="flex gap-3">
                                <button
                                    type="button"
                                    onClick={() => setEditingProduct(null)}
                                    className="px-4 py-2 text-xs font-bold uppercase border border-gray-300 rounded"
                                >
                                    Cancelar
                                </button>
                                <button
                                    type="submit"
                                    disabled={savingProduct}
                                    className="bg-gray-900 hover:bg-pink-600 disabled:bg-gray-400 text-white font-bold text-xs uppercase tracking-wider px-6 py-2.5 rounded"
                                >
                                    {savingProduct ? 'Guardando...' : 'Guardar Producto'}
                                </button>
                            </div>
                        </div>
                    </form>
                </div>
            )}
        </section>
    );
}
