'use client';

import { useCallback, useEffect, useState } from 'react';
import type { SalesReportResponse } from '@/app/api/caja/reports/route';

interface ReportsTabProps {
    onUnauthorized: () => void;
}

function formatCLP(value: number): string {
    return `$${Math.round(value || 0).toLocaleString('es-CL')}`;
}

function toISODate(d: Date): string {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

export function ReportsTab({ onUnauthorized }: ReportsTabProps) {
    const now = new Date();
    const [from, setFrom] = useState(() => toISODate(new Date(now.getFullYear(), now.getMonth(), 1)));
    const [to, setTo] = useState(() => toISODate(now));
    const [filter, setFilter] = useState<'paid' | 'completed' | 'all'>('paid');
    const [report, setReport] = useState<SalesReportResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const loadReport = useCallback(
        async (fromDate: string, toDate: string, statusFilter: string) => {
            setLoading(true);
            setError(null);
            try {
                const qs = new URLSearchParams({ from: fromDate, to: toDate, filter: statusFilter }).toString();
                const res = await fetch(`/api/caja/reports?${qs}`);
                if (res.status === 401) {
                    onUnauthorized();
                    return;
                }
                const data = await res.json().catch(() => null);
                if (!res.ok) {
                    setError(data?.error || 'No se pudo cargar el reporte.');
                    return;
                }
                setReport(data);
            } catch {
                setError('Error de red al consultar reportes.');
            } finally {
                setLoading(false);
            }
        },
        [onUnauthorized]
    );

    useEffect(() => {
        const t = setTimeout(() => {
            loadReport(from, to, filter);
        }, 0);
        return () => clearTimeout(t);
    }, [from, to, filter, loadReport]);

    const applyPreset = (preset: 'today' | '7d' | 'month' | 'prevMonth') => {
        const today = new Date();
        if (preset === 'today') {
            const d = toISODate(today);
            setFrom(d);
            setTo(d);
        } else if (preset === '7d') {
            const start = new Date(today);
            start.setDate(today.getDate() - 6);
            setFrom(toISODate(start));
            setTo(toISODate(today));
        } else if (preset === 'month') {
            setFrom(toISODate(new Date(today.getFullYear(), today.getMonth(), 1)));
            setTo(toISODate(today));
        } else {
            const start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
            const end = new Date(today.getFullYear(), today.getMonth(), 0);
            setFrom(toISODate(start));
            setTo(toISODate(end));
        }
    };

    const handleExportCSV = () => {
        if (!report) return;
        const headers = [
            'Pedido',
            'Fecha',
            'Estado',
            'Origen',
            'Cliente',
            'RUT',
            'Comuna',
            'Medio de Pago',
            'Productos',
            'Pares',
            'Envio (CLP)',
            'Total (CLP)',
        ];
        const escapeCell = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;
        const lines = [
            headers.map(escapeCell).join(';'),
            ...report.orders.map((o) =>
                [
                    `#${o.number}`,
                    new Date(o.date).toLocaleString('es-CL'),
                    o.status,
                    o.source === 'caja' ? 'Caja' : 'Web',
                    o.customer,
                    o.rut,
                    o.comuna,
                    o.payment,
                    o.itemsSummary,
                    o.units,
                    o.shipping,
                    o.total,
                ]
                    .map(escapeCell)
                    .join(';')
            ),
        ];

        // BOM UTF-8 para que Excel en español lea tildes y ñ correctamente
        const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `reporte-ventas-tacones-${report.range.from}-a-${report.range.to}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    };

    const maxDayTotal = report ? Math.max(1, ...report.byDay.map((d) => d.total)) : 1;

    return (
        <section className="space-y-6">
            {/* Barra de filtros de fechas y exportación */}
            <div className="bg-white border border-gray-200 p-4 flex flex-wrap items-end justify-between gap-4">
                <div className="flex flex-wrap items-end gap-3">
                    <div className="flex gap-1.5">
                        <button
                            type="button"
                            onClick={() => applyPreset('today')}
                            className="px-3 py-2 text-xs font-bold border border-gray-300 rounded hover:bg-gray-50"
                        >
                            Hoy
                        </button>
                        <button
                            type="button"
                            onClick={() => applyPreset('7d')}
                            className="px-3 py-2 text-xs font-bold border border-gray-300 rounded hover:bg-gray-50"
                        >
                            7 días
                        </button>
                        <button
                            type="button"
                            onClick={() => applyPreset('month')}
                            className="px-3 py-2 text-xs font-bold border border-gray-300 rounded hover:bg-gray-50"
                        >
                            Este mes
                        </button>
                        <button
                            type="button"
                            onClick={() => applyPreset('prevMonth')}
                            className="px-3 py-2 text-xs font-bold border border-gray-300 rounded hover:bg-gray-50"
                        >
                            Mes anterior
                        </button>
                    </div>

                    <div>
                        <label className="block text-[10px] font-bold uppercase text-gray-500">Desde</label>
                        <input
                            type="date"
                            value={from}
                            onChange={(e) => setFrom(e.target.value)}
                            className="border border-gray-300 rounded px-2.5 py-1.5 text-sm"
                        />
                    </div>
                    <div>
                        <label className="block text-[10px] font-bold uppercase text-gray-500">Hasta</label>
                        <input
                            type="date"
                            value={to}
                            onChange={(e) => setTo(e.target.value)}
                            className="border border-gray-300 rounded px-2.5 py-1.5 text-sm"
                        />
                    </div>
                    <div>
                        <label className="block text-[10px] font-bold uppercase text-gray-500">Estado</label>
                        <select
                            value={filter}
                            onChange={(e) => setFilter(e.target.value as typeof filter)}
                            className="border border-gray-300 rounded px-2.5 py-1.5 text-sm"
                        >
                            <option value="paid">Ventas pagadas (Procesando + Completado)</option>
                            <option value="completed">Solo Completados</option>
                            <option value="all">Todos los pedidos (incl. cancelados)</option>
                        </select>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        disabled={!report || report.orders.length === 0}
                        onClick={handleExportCSV}
                        className="bg-green-700 hover:bg-green-800 disabled:bg-gray-300 text-white font-bold text-xs uppercase tracking-wider px-4 py-2.5 rounded"
                    >
                        Exportar Excel (CSV)
                    </button>
                    <button
                        type="button"
                        onClick={() => window.print()}
                        className="bg-gray-900 hover:bg-pink-600 text-white font-bold text-xs uppercase tracking-wider px-4 py-2.5 rounded"
                    >
                        Imprimir
                    </button>
                </div>
            </div>

            {error && (
                <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 text-sm font-semibold">
                    {error}
                </div>
            )}

            {loading ? (
                <p className="text-center py-14 text-sm text-pink-600 font-bold uppercase animate-pulse">
                    Calculando reporte de ventas...
                </p>
            ) : report ? (
                <>
                    {/* KPIs principales */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="bg-white border border-gray-200 p-5">
                            <p className="text-xs font-bold uppercase text-gray-500">Ventas Totales</p>
                            <p className="text-3xl font-black text-pink-600 mt-1">
                                {formatCLP(report.summary.totalRevenue)}
                            </p>
                            <p className="text-xs text-gray-500 mt-1">
                                {report.range.from} al {report.range.to}
                            </p>
                        </div>
                        <div className="bg-white border border-gray-200 p-5">
                            <p className="text-xs font-bold uppercase text-gray-500">Productos vs Envíos</p>
                            <p className="text-2xl font-black text-gray-900 mt-1">
                                {formatCLP(report.summary.productsRevenue)}
                            </p>
                            <p className="text-xs text-gray-500 mt-1">
                                Envíos recaudados: <strong>{formatCLP(report.summary.shippingRevenue)}</strong>
                            </p>
                        </div>
                        <div className="bg-white border border-gray-200 p-5">
                            <p className="text-xs font-bold uppercase text-gray-500">Pedidos y Pares</p>
                            <p className="text-3xl font-black text-gray-900 mt-1">
                                {report.summary.ordersCount}{' '}
                                <span className="text-base font-bold text-gray-500">pedidos</span>
                            </p>
                            <p className="text-xs text-gray-500 mt-1">
                                Total pares vendidos: <strong>{report.summary.unitsSold}</strong>
                            </p>
                        </div>
                        <div className="bg-white border border-gray-200 p-5">
                            <p className="text-xs font-bold uppercase text-gray-500">Ticket Promedio</p>
                            <p className="text-3xl font-black text-gray-900 mt-1">
                                {formatCLP(report.summary.avgTicket)}
                            </p>
                            <p className="text-xs text-gray-500 mt-1">
                                Web: {report.bySource[0]?.orders || 0} · Caja: {report.bySource[1]?.orders || 0}
                            </p>
                        </div>
                    </div>

                    {/* Gráfico de barras: Ventas por Día */}
                    <div className="bg-white border border-gray-200 p-5">
                        <h3 className="text-xs font-black uppercase tracking-widest text-gray-700 border-b pb-2 mb-4">
                            Ventas por Día
                        </h3>
                        {report.byDay.length === 0 ? (
                            <p className="text-sm text-gray-400 py-6 text-center">
                                Sin ventas registradas en este rango de fechas.
                            </p>
                        ) : (
                            <div className="space-y-2.5">
                                {report.byDay.map((d) => {
                                    const pct = Math.max(4, Math.round((d.total / maxDayTotal) * 100));
                                    return (
                                        <div key={d.date} className="grid grid-cols-12 items-center gap-3 text-xs">
                                            <span className="col-span-3 sm:col-span-2 font-bold text-gray-700">
                                                {d.date}
                                            </span>
                                            <div className="col-span-5 sm:col-span-7 bg-gray-100 h-6 rounded overflow-hidden">
                                                <div
                                                    style={{ width: `${pct}%` }}
                                                    className="bg-pink-600 h-full transition-all"
                                                />
                                            </div>
                                            <span className="col-span-4 sm:col-span-3 text-right font-bold text-gray-900">
                                                {formatCLP(d.total)}{' '}
                                                <span className="text-gray-400 font-normal">({d.orders})</span>
                                            </span>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {/* Top Productos y Ventas por Comuna */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        <div className="bg-white border border-gray-200 p-5">
                            <h3 className="text-xs font-black uppercase tracking-widest text-gray-700 border-b pb-2 mb-3">
                                Top Productos / Tallas Más Vendidos
                            </h3>
                            {report.topProducts.length === 0 ? (
                                <p className="text-xs text-gray-400 py-4">Sin datos en este período.</p>
                            ) : (
                                <div className="overflow-x-auto">
                                    <table className="w-full text-xs">
                                        <thead>
                                            <tr className="border-b text-gray-500 uppercase">
                                                <th className="py-2 text-left">Producto</th>
                                                <th className="py-2 text-right">Pares</th>
                                                <th className="py-2 text-right">Venta</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {report.topProducts.map((p, idx) => (
                                                <tr key={`${p.name}-${idx}`} className="border-b last:border-b-0">
                                                    <td className="py-2 pr-2 font-semibold text-gray-800">{p.name}</td>
                                                    <td className="py-2 text-right font-black">{p.units}</td>
                                                    <td className="py-2 text-right font-bold text-pink-600">
                                                        {formatCLP(p.revenue)}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>

                        <div className="bg-white border border-gray-200 p-5 space-y-5">
                            <div>
                                <h3 className="text-xs font-black uppercase tracking-widest text-gray-700 border-b pb-2 mb-3">
                                    Canal de Venta (Web vs Caja)
                                </h3>
                                <div className="grid grid-cols-2 gap-3">
                                    {report.bySource.map((s) => (
                                        <div key={s.source} className="bg-gray-50 border border-gray-200 p-3 rounded">
                                            <p className="text-[11px] font-bold uppercase text-gray-500">{s.label}</p>
                                            <p className="text-lg font-black text-gray-900 mt-0.5">
                                                {formatCLP(s.total)}
                                            </p>
                                            <p className="text-xs text-gray-500">{s.orders} pedidos</p>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            <div>
                                <h3 className="text-xs font-black uppercase tracking-widest text-gray-700 border-b pb-2 mb-3">
                                    Ventas por Comuna / Ciudad
                                </h3>
                                {report.byComuna.length === 0 ? (
                                    <p className="text-xs text-gray-400 py-2">Sin datos en este período.</p>
                                ) : (
                                    <table className="w-full text-xs">
                                        <thead>
                                            <tr className="border-b text-gray-500 uppercase">
                                                <th className="py-1.5 text-left">Comuna</th>
                                                <th className="py-1.5 text-right">Pedidos</th>
                                                <th className="py-1.5 text-right">Envíos</th>
                                                <th className="py-1.5 text-right">Total</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {report.byComuna.map((c) => (
                                                <tr key={c.comuna} className="border-b last:border-b-0">
                                                    <td className="py-1.5 font-semibold text-gray-800">{c.comuna}</td>
                                                    <td className="py-1.5 text-right font-bold">{c.orders}</td>
                                                    <td className="py-1.5 text-right text-gray-600">
                                                        {formatCLP(c.shipping)}
                                                    </td>
                                                    <td className="py-1.5 text-right font-bold text-pink-600">
                                                        {formatCLP(c.total)}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Detalle de pedidos del período */}
                    <div className="bg-white border border-gray-200 p-5">
                        <h3 className="text-xs font-black uppercase tracking-widest text-gray-700 border-b pb-2 mb-3">
                            Detalle de Pedidos ({report.orders.length})
                        </h3>
                        <div className="overflow-x-auto">
                            <table className="w-full text-xs">
                                <thead>
                                    <tr className="border-b bg-gray-50 text-gray-600 uppercase">
                                        <th className="p-2 text-left">Pedido</th>
                                        <th className="p-2 text-left">Fecha</th>
                                        <th className="p-2 text-left">Cliente</th>
                                        <th className="p-2 text-left">Comuna</th>
                                        <th className="p-2 text-left">Canal</th>
                                        <th className="p-2 text-right">Envío</th>
                                        <th className="p-2 text-right">Total</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {report.orders.map((o) => (
                                        <tr key={o.id} className="border-b last:border-b-0">
                                            <td className="p-2 font-black">#{o.number}</td>
                                            <td className="p-2 text-gray-600 whitespace-nowrap">
                                                {new Date(o.date).toLocaleDateString('es-CL')}
                                            </td>
                                            <td className="p-2 font-semibold">{o.customer}</td>
                                            <td className="p-2 text-gray-600">{o.comuna}</td>
                                            <td className="p-2 uppercase font-bold text-[10px]">
                                                {o.source === 'caja' ? 'Caja' : 'Web'}
                                            </td>
                                            <td className="p-2 text-right text-gray-600">{formatCLP(o.shipping)}</td>
                                            <td className="p-2 text-right font-bold text-pink-600">
                                                {formatCLP(o.total)}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </>
            ) : null}
        </section>
    );
}
