'use client';

import { useState } from 'react';
import type { CajaOrder } from '@/lib/caja-woocommerce';
import { resolveComunaName } from '@/lib/chile-comunas';

interface ShippingLabelModalProps {
    orders: CajaOrder[];
    onClose: () => void;
    onMarkCompleted?: (orderIds: number[]) => Promise<void>;
    hasWriteKey?: boolean;
}

type LabelPreset = '100x150' | '100x100' | 'half-letter';

interface PresetSpec {
    label: string;
    subtitle: string;
    widthMm: number;
    heightMm: number;
    compact: boolean;
}

const LABEL_PRESETS: Record<LabelPreset, PresetSpec> = {
    '100x150': {
        label: '100 × 150 mm',
        subtitle: 'XP-420B (4"×6" estándar)',
        widthMm: 100,
        heightMm: 150,
        compact: false,
    },
    '100x100': {
        label: '100 × 100 mm',
        subtitle: 'XP-420B (4"×4" cuadrada)',
        widthMm: 100,
        heightMm: 100,
        compact: true,
    },
    'half-letter': {
        label: 'Media Hoja',
        subtitle: 'Impresora Carta / A4',
        widthMm: 140,
        heightMm: 190,
        compact: false,
    },
};

const COURIER_OPTIONS = [
    'Despacho Propio',
    'Starken',
    'Chilexpress',
    'Blue Express',
    'Correos de Chile',
    'Retiro en Tienda',
];

function formatCLP(value: string | number): string {
    const num = Math.round(Number(value) || 0);
    return `$${num.toLocaleString('es-CL')}`;
}

function escapeHtml(text: string): string {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getOrderDisplayFields(
    order: CajaOrder,
    courierOverride: string,
    shippingModeOverride: string,
    noteOverride: string | null
) {
    const shippingAddr = order.shipping?.address_1 ? order.shipping : order.billing;
    const recipientName = `${shippingAddr.first_name || order.billing.first_name || ''} ${
        shippingAddr.last_name || order.billing.last_name || ''
    }`.trim();
    const phone = shippingAddr.phone || order.billing.phone || '';
    const email = order.billing.email || '';
    const totalUnits = order.line_items.reduce((sum, item) => sum + (item.quantity || 1), 0);
    const formattedDate = new Date(order.date_created).toLocaleDateString('es-CL', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    });
    const addressLine = [shippingAddr.address_1 || 'Retiro / sin dirección', shippingAddr.address_2]
        .filter(Boolean)
        .join(', ');
    const resolvedCity = shippingAddr.city?.trim() || '';
    const resolvedState = resolveComunaName(shippingAddr.state);
    const cityStateLine =
        Array.from(new Set([resolvedCity, resolvedState].filter(Boolean))).join(' — ') || 'Chile';

    const resolvedCourier = courierOverride || order.courier || 'Despacho Propio';
    const resolvedShippingMode =
        shippingModeOverride || (Number(order.shipping_total) > 0 ? 'ENVÍO PAGADO' : 'POR PAGAR / RETIRO');
    const shippingBadgeText =
        Number(order.shipping_total) > 0 && resolvedShippingMode === 'ENVÍO PAGADO'
            ? `${resolvedShippingMode} (${formatCLP(order.shipping_total)})`
            : resolvedShippingMode;
    const resolvedNote = noteOverride !== null ? noteOverride : order.customer_note || '';

    return {
        recipientName,
        phone,
        email,
        totalUnits,
        formattedDate,
        addressLine,
        cityStateLine,
        resolvedCourier,
        shippingBadgeText,
        resolvedNote,
    };
}

export function ShippingLabelModal({
    orders,
    onClose,
    onMarkCompleted,
    hasWriteKey = false,
}: ShippingLabelModalProps) {
    const isBatch = orders.length > 1;
    const [previewIndex, setPreviewIndex] = useState(0);
    const safeIndex = Math.min(previewIndex, Math.max(0, orders.length - 1));
    const currentOrder = orders[safeIndex];

    const [preset, setPreset] = useState<LabelPreset>('100x150');
    const [topOffsetMm, setTopOffsetMm] = useState<number>(() => {
        if (typeof window === 'undefined') return 0;
        const saved = Number(window.localStorage.getItem('tacones_xp420b_top_offset_mm'));
        return Number.isFinite(saved) ? Math.max(-10, Math.min(20, saved)) : 0;
    });
    const [showProducts, setShowProducts] = useState(true);
    const [courierOverride, setCourierOverride] = useState<string>(
        isBatch ? '' : currentOrder?.courier || 'Despacho Propio'
    );
    const [shippingModeOverride, setShippingModeOverride] = useState<string>(
        isBatch
            ? ''
            : Number(currentOrder?.shipping_total) > 0
            ? 'ENVÍO PAGADO'
            : 'POR PAGAR / RETIRO'
    );
    const [singleNote, setSingleNote] = useState<string>(isBatch ? '' : currentOrder?.customer_note || '');
    const [markingDone, setMarkingDone] = useState(false);

    if (!currentOrder) return null;

    const spec = LABEL_PRESETS[preset];
    const currentFields = getOrderDisplayFields(
        currentOrder,
        courierOverride,
        shippingModeOverride,
        isBatch ? null : singleNote
    );

    const handleTopOffsetChange = (next: number) => {
        const clamped = Math.max(-10, Math.min(20, next));
        setTopOffsetMm(clamped);
        if (typeof window !== 'undefined') {
            window.localStorage.setItem('tacones_xp420b_top_offset_mm', String(clamped));
        }
    };

    const handlePrint = () => {
        const isThermal = preset !== 'half-letter';
        const pageSizeCss = isThermal ? `${spec.widthMm}mm ${spec.heightMm}mm` : 'letter portrait';
        // Restar 2mm evita que el redondeo sub-píxel de Chrome genere una 2ª etiqueta en blanco
        const printableHeightMm = isThermal ? spec.heightMm - 2 : spec.heightMm;
        const basePadTop = (spec.compact ? 3 : 4.5) + topOffsetMm;
        const safePadTop = Math.max(0.5, basePadTop);
        const safePadBottom = Math.max(2, (spec.compact ? 3 : 4) - Math.max(0, topOffsetMm));

        const labelsHtml = orders
            .map((ord) => {
                const f = getOrderDisplayFields(
                    ord,
                    courierOverride,
                    shippingModeOverride,
                    isBatch ? null : singleNote
                );

                const productsHtml =
                    showProducts && ord.line_items.length > 0
                        ? `<div class="box products">
                            <div class="products-head">
                                <span>CONTENIDO (${f.totalUnits} ${f.totalUnits === 1 ? 'PAR' : 'PARES'})</span>
                                <span>CANT.</span>
                            </div>
                            <ul class="products-list">
                                ${ord.line_items
                                    .map(
                                        (item) =>
                                            `<li>
                                                <span class="prod-name">${escapeHtml(item.name)}${
                                                    item.sku ? ` [${escapeHtml(item.sku)}]` : ''
                                                }</span>
                                                <span class="prod-qty">x${item.quantity}</span>
                                            </li>`
                                    )
                                    .join('')}
                            </ul>
                        </div>`
                        : '';

                return `<div class="label">
    <div class="frame">
      <div>
        <div class="header">
          <div>
            <p class="brand">TACONES.CL</p>
            <p class="brand-sub">taconesonline.cl · +56 9 84693207</p>
          </div>
          <div class="order-meta">
            <p class="order-num">PEDIDO #${escapeHtml(ord.number)}</p>
            <p class="order-date">${escapeHtml(f.formattedDate)}</p>
          </div>
        </div>

        <div class="banner">
          <span>${escapeHtml(f.resolvedCourier)}</span>
          <span>${escapeHtml(f.shippingBadgeText)}</span>
        </div>

        <div class="box">
          <p class="section-title">DESTINATARIO</p>
          <p class="recipient-name">${escapeHtml(f.recipientName || 'Sin nombre registrado')}</p>
          ${ord.rut ? `<p class="contact-line">RUT: ${escapeHtml(ord.rut)}</p>` : ''}
          ${f.phone ? `<p class="contact-line">TEL: ${escapeHtml(f.phone)}</p>` : ''}
          ${!spec.compact && f.email ? `<p class="contact-line">EMAIL: ${escapeHtml(f.email)}</p>` : ''}

          <div class="address-block">
            <p class="address-label">DIRECCIÓN DE ENTREGA</p>
            <p class="address-main">${escapeHtml(f.addressLine)}</p>
            <p class="address-city">${escapeHtml(f.cityStateLine)}</p>
          </div>

          ${
              f.resolvedNote.trim()
                  ? `<div class="note-block">NOTA: ${escapeHtml(f.resolvedNote.trim())}</div>`
                  : ''
          }
        </div>

        ${productsHtml}
      </div>

      <div class="footer">
        <div>
          <p><strong>REMITENTE: TACONES.CL</strong></p>
          <p>WhatsApp: +56 9 84693207</p>
          ${!spec.compact ? `<p>ventas@taconesonline.cl</p>` : ''}
        </div>
        <div class="fragile">CALZADO · FRÁGIL</div>
      </div>
    </div>
  </div>`;
            })
            .join('\n');

        const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>${isBatch ? `Etiquetas (${orders.length} pedidos)` : `Etiqueta Pedido #${escapeHtml(currentOrder.number)}`}</title>
<style>
  @page {
    size: ${pageSizeCss};
    margin: ${isThermal ? '0' : '8mm'};
  }
  * {
    box-sizing: border-box;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  html, body {
    margin: 0;
    padding: 0;
    background: #ffffff;
    color: #000000;
    font-family: Arial, Helvetica, sans-serif;
  }
  .label {
    width: ${spec.widthMm}mm;
    height: ${printableHeightMm}mm;
    max-height: ${printableHeightMm}mm;
    padding: ${safePadTop}mm ${spec.compact ? '2.8mm' : '3.5mm'} ${safePadBottom}mm ${spec.compact ? '2.8mm' : '3.5mm'};
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    overflow: hidden;
    background: #ffffff;
    color: #000000;
    page-break-inside: avoid;
    break-inside: avoid;
    page-break-after: always;
    break-after: page;
  }
  .label:last-child {
    page-break-after: auto;
    break-after: auto;
  }
  .frame {
    border: 0.7mm solid #000000;
    padding: ${spec.compact ? '2.2mm' : '3mm'};
    height: 100%;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    border-bottom: 0.6mm solid #000000;
    padding-bottom: ${spec.compact ? '1.5mm' : '2.2mm'};
    margin-bottom: ${spec.compact ? '1.8mm' : '2.5mm'};
  }
  .brand {
    font-size: ${spec.compact ? '13pt' : '15pt'};
    font-weight: 900;
    letter-spacing: 0.5pt;
    line-height: 1;
    margin: 0;
  }
  .brand-sub {
    font-size: 7.5pt;
    font-weight: 700;
    margin: 1mm 0 0 0;
  }
  .order-meta { text-align: right; }
  .order-num {
    font-size: ${spec.compact ? '11.5pt' : '13pt'};
    font-weight: 900;
    line-height: 1;
    margin: 0;
  }
  .order-date { font-size: 8pt; font-weight: 700; margin: 1mm 0 0 0; }
  .banner {
    display: flex;
    justify-content: space-between;
    align-items: center;
    background: #000000;
    color: #ffffff;
    padding: ${spec.compact ? '1.2mm 2mm' : '1.8mm 2.5mm'};
    font-size: ${spec.compact ? '8pt' : '8.5pt'};
    font-weight: 900;
    text-transform: uppercase;
    letter-spacing: 0.3pt;
    margin-bottom: ${spec.compact ? '1.8mm' : '2.5mm'};
  }
  .box {
    border: 0.5mm solid #000000;
    padding: ${spec.compact ? '1.8mm 2.2mm' : '2.5mm 3mm'};
    margin-bottom: ${spec.compact ? '1.8mm' : '2.5mm'};
  }
  .section-title {
    font-size: 7.5pt;
    font-weight: 900;
    text-transform: uppercase;
    letter-spacing: 0.5pt;
    border-bottom: 0.35mm solid #000000;
    padding-bottom: 0.8mm;
    margin: 0 0 1.5mm 0;
  }
  .recipient-name {
    font-size: ${spec.compact ? '12.5pt' : '15pt'};
    font-weight: 900;
    text-transform: uppercase;
    line-height: 1.12;
    margin: 0 0 1.5mm 0;
    word-break: break-word;
  }
  .contact-line {
    font-size: ${spec.compact ? '8.5pt' : '9.5pt'};
    font-weight: 700;
    margin: 0.7mm 0;
    line-height: 1.2;
  }
  .address-block {
    margin-top: ${spec.compact ? '1.5mm' : '2.2mm'};
    padding-top: ${spec.compact ? '1.5mm' : '2mm'};
    border-top: 0.4mm solid #000000;
  }
  .address-label {
    font-size: 7pt;
    font-weight: 900;
    text-transform: uppercase;
    letter-spacing: 0.4pt;
    margin: 0 0 0.8mm 0;
  }
  .address-main {
    font-size: ${spec.compact ? '10.5pt' : '12pt'};
    font-weight: 900;
    line-height: 1.18;
    margin: 0;
    word-break: break-word;
  }
  .address-city {
    font-size: ${spec.compact ? '10.5pt' : '12.5pt'};
    font-weight: 900;
    text-transform: uppercase;
    line-height: 1.15;
    margin: 1mm 0 0 0;
  }
  .note-block {
    margin-top: 1.5mm;
    padding-top: 1.2mm;
    border-top: 0.3mm solid #000000;
    font-size: 8.5pt;
    font-weight: 700;
    line-height: 1.2;
  }
  .products { padding: ${spec.compact ? '1.4mm 2mm' : '2mm 2.5mm'}; margin-bottom: 1.5mm; }
  .products-head {
    display: flex;
    justify-content: space-between;
    font-size: 7.5pt;
    font-weight: 900;
    border-bottom: 0.35mm solid #000000;
    padding-bottom: 0.8mm;
    margin-bottom: 1mm;
  }
  .products-list { list-style: none; margin: 0; padding: 0; }
  .products-list li {
    display: flex;
    justify-content: space-between;
    gap: 2mm;
    font-size: ${spec.compact ? '7.5pt' : '8.5pt'};
    font-weight: 700;
    line-height: 1.22;
    margin-bottom: 0.6mm;
  }
  .prod-qty { font-weight: 900; white-space: nowrap; }
  .footer {
    border-top: 0.5mm solid #000000;
    padding-top: 1.5mm;
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 2mm;
    font-size: 7.5pt;
    font-weight: 700;
    line-height: 1.2;
  }
  .footer p { margin: 0; }
  .fragile {
    border: 0.45mm solid #000000;
    padding: 1mm 1.8mm;
    font-size: 7.5pt;
    font-weight: 900;
    text-transform: uppercase;
    text-align: center;
    white-space: nowrap;
  }
</style>
</head>
<body>
${labelsHtml}
</body>
</html>`;

        const iframe = document.createElement('iframe');
        iframe.setAttribute('aria-hidden', 'true');
        iframe.style.position = 'fixed';
        iframe.style.right = '0';
        iframe.style.bottom = '0';
        iframe.style.width = '0';
        iframe.style.height = '0';
        iframe.style.border = '0';
        document.body.appendChild(iframe);

        const cleanup = () => {
            if (iframe.parentNode) {
                iframe.parentNode.removeChild(iframe);
            }
        };

        const frameDoc = iframe.contentWindow?.document;
        if (!frameDoc || !iframe.contentWindow) {
            cleanup();
            return;
        }

        frameDoc.open();
        frameDoc.write(html);
        frameDoc.close();

        const triggerPrint = () => {
            const win = iframe.contentWindow;
            if (!win) {
                cleanup();
                return;
            }
            win.addEventListener('afterprint', cleanup, { once: true });
            win.focus();
            win.print();
            setTimeout(cleanup, 30000);
        };

        setTimeout(triggerPrint, 150);
    };

    const handleMarkAllCompleted = async () => {
        if (!onMarkCompleted || markingDone) return;
        setMarkingDone(true);
        try {
            await onMarkCompleted(orders.map((o) => o.id));
        } finally {
            setMarkingDone(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white rounded-lg shadow-2xl max-w-5xl w-full overflow-hidden my-auto">
                {/* Controles superiores */}
                <div className="bg-gray-900 text-white px-6 py-4 flex flex-wrap items-center justify-between gap-4">
                    <div>
                        <h2 className="font-bold uppercase tracking-wider text-sm">
                            {isBatch
                                ? `Impresión por Lote XP-420B — ${orders.length} Etiquetas`
                                : `Etiqueta Térmica XP-420B — Pedido #${currentOrder.number}`}
                        </h2>
                        <p className="text-xs text-gray-300 mt-0.5">
                            {isBatch
                                ? 'Se imprimirán todas las etiquetas seguidas en una sola tanda sin hojas en blanco.'
                                : 'Calibrada en blanco/negro puro 203 DPI sin márgenes ni etiquetas en blanco.'}
                        </p>
                    </div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                        <button
                            type="button"
                            onClick={handlePrint}
                            className="bg-pink-600 hover:bg-pink-700 text-white font-bold text-xs uppercase tracking-wider px-5 py-2.5 rounded transition-colors"
                        >
                            {isBatch ? `Imprimir ${orders.length} Etiquetas` : 'Imprimir en XP-420B'}
                        </button>
                        {onMarkCompleted && hasWriteKey && (
                            <button
                                type="button"
                                disabled={markingDone}
                                onClick={handleMarkAllCompleted}
                                className="bg-green-600 hover:bg-green-700 disabled:bg-gray-500 text-white font-bold text-xs uppercase tracking-wider px-4 py-2.5 rounded transition-colors"
                            >
                                {markingDone
                                    ? 'Actualizando...'
                                    : isBatch
                                    ? `Marcar ${orders.length} Completados`
                                    : 'Marcar Completado'}
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={onClose}
                            className="bg-gray-700 hover:bg-gray-600 text-white font-bold text-xs uppercase tracking-wider px-4 py-2.5 rounded transition-colors"
                        >
                            Cerrar
                        </button>
                    </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 p-6 bg-gray-100">
                    {/* Opciones rápidas */}
                    <div className="lg:col-span-4 space-y-4 bg-white p-5 rounded border border-gray-200 self-start">
                        <h3 className="text-xs font-bold uppercase tracking-widest text-gray-500 border-b pb-2">
                            Configuración XP-420B
                        </h3>

                        <div>
                            <label className="block text-xs font-bold uppercase text-gray-700 mb-1.5">
                                Tamaño de etiqueta / rollo
                            </label>
                            <div className="space-y-1.5">
                                {(Object.keys(LABEL_PRESETS) as LabelPreset[]).map((key) => {
                                    const item = LABEL_PRESETS[key];
                                    return (
                                        <button
                                            key={key}
                                            type="button"
                                            onClick={() => setPreset(key)}
                                            className={`w-full text-left py-2 px-3 rounded border transition-colors ${
                                                preset === key
                                                    ? 'bg-gray-900 text-white border-gray-900'
                                                    : 'bg-white text-gray-800 border-gray-300 hover:bg-gray-50'
                                            }`}
                                        >
                                            <span className="block text-xs font-bold">{item.label}</span>
                                            <span
                                                className={`block text-[11px] ${
                                                    preset === key ? 'text-gray-300' : 'text-gray-500'
                                                }`}
                                            >
                                                {item.subtitle}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        <div>
                            <label htmlFor="label-courier" className="block text-xs font-bold uppercase text-gray-700 mb-1">
                                Courier / Transporte
                            </label>
                            <select
                                id="label-courier"
                                value={courierOverride}
                                onChange={(e) => setCourierOverride(e.target.value)}
                                className="w-full border border-gray-300 rounded px-3 py-2 text-sm"
                            >
                                {isBatch && <option value="">Mantener courier de cada pedido</option>}
                                {COURIER_OPTIONS.map((opt) => (
                                    <option key={opt} value={opt}>
                                        {opt}
                                    </option>
                                ))}
                                {!COURIER_OPTIONS.includes(courierOverride) && courierOverride && (
                                    <option value={courierOverride}>{courierOverride}</option>
                                )}
                            </select>
                        </div>

                        <div>
                            <label htmlFor="label-shipping-mode" className="block text-xs font-bold uppercase text-gray-700 mb-1">
                                Modalidad de envío
                            </label>
                            <select
                                id="label-shipping-mode"
                                value={shippingModeOverride}
                                onChange={(e) => setShippingModeOverride(e.target.value)}
                                className="w-full border border-gray-300 rounded px-3 py-2 text-sm"
                            >
                                {isBatch && <option value="">Automático según cada pedido</option>}
                                <option value="ENVÍO PAGADO">ENVÍO PAGADO</option>
                                <option value="POR PAGAR">POR PAGAR</option>
                                <option value="RETIRO EN TIENDA">RETIRO EN TIENDA</option>
                            </select>
                        </div>

                        {!isBatch && (
                            <div>
                                <label htmlFor="label-note" className="block text-xs font-bold uppercase text-gray-700 mb-1">
                                    Nota de entrega (editable)
                                </label>
                                <textarea
                                    id="label-note"
                                    rows={2}
                                    value={singleNote}
                                    onChange={(e) => setSingleNote(e.target.value)}
                                    placeholder="Ej: Dejar en conserjería, llamar al llegar..."
                                    className="w-full border border-gray-300 rounded px-3 py-2 text-sm"
                                />
                            </div>
                        )}

                        <div>
                            <label className="block text-xs font-bold uppercase text-gray-700 mb-1">
                                Ajuste vertical XP-420B ({topOffsetMm >= 0 ? `+${topOffsetMm}` : topOffsetMm} mm)
                            </label>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => handleTopOffsetChange(topOffsetMm - 1)}
                                    className="px-2.5 py-1 border border-gray-300 rounded text-xs font-bold hover:bg-gray-50"
                                >
                                    −1 mm
                                </button>
                                <input
                                    type="range"
                                    min={-10}
                                    max={20}
                                    step={1}
                                    value={topOffsetMm}
                                    onChange={(e) => handleTopOffsetChange(Number(e.target.value))}
                                    className="flex-1 accent-pink-600"
                                />
                                <button
                                    type="button"
                                    onClick={() => handleTopOffsetChange(topOffsetMm + 1)}
                                    className="px-2.5 py-1 border border-gray-300 rounded text-xs font-bold hover:bg-gray-50"
                                >
                                    +1 mm
                                </button>
                            </div>
                            <p className="text-[10px] text-gray-500 mt-1">
                                Si se corta arriba, sube +mm; se guarda automáticamente en este PC.
                            </p>
                        </div>

                        <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer pt-1">
                            <input
                                type="checkbox"
                                checked={showProducts}
                                onChange={(e) => setShowProducts(e.target.checked)}
                                className="w-4 h-4 accent-pink-600"
                            />
                            <span>Mostrar detalle de productos</span>
                        </label>

                        <div className="bg-gray-50 border border-gray-200 rounded p-3 text-[11px] text-gray-600 space-y-1">
                            <p className="font-bold text-gray-800 uppercase">Ajuste rápido en Chrome/Edge:</p>
                            <p>• Destino: <strong>Xprinter XP-420B</strong></p>
                            <p>• Márgenes: <strong>Ninguno</strong> · Escala: <strong>100%</strong></p>
                            <p>• Encabezados y pies: <strong>Desactivado</strong></p>
                        </div>
                    </div>

                    {/* Vista previa a escala real en mm + navegador de lote */}
                    <div className="lg:col-span-8 flex flex-col items-center gap-4 overflow-x-auto">
                        {isBatch && (
                            <div className="flex items-center gap-3 bg-white border border-gray-200 rounded px-4 py-2 text-xs font-bold">
                                <button
                                    type="button"
                                    disabled={safeIndex === 0}
                                    onClick={() => setPreviewIndex((i) => Math.max(0, i - 1))}
                                    className="px-2.5 py-1 border border-gray-300 rounded disabled:opacity-40 hover:bg-gray-50"
                                >
                                    ← Anterior
                                </button>
                                <span className="text-gray-800 uppercase">
                                    Vista previa {safeIndex + 1} de {orders.length} (Pedido #{currentOrder.number})
                                </span>
                                <button
                                    type="button"
                                    disabled={safeIndex >= orders.length - 1}
                                    onClick={() => setPreviewIndex((i) => Math.min(orders.length - 1, i + 1))}
                                    className="px-2.5 py-1 border border-gray-300 rounded disabled:opacity-40 hover:bg-gray-50"
                                >
                                    Siguiente →
                                </button>
                            </div>
                        )}

                        <div
                            style={{ width: `${spec.widthMm}mm`, height: `${spec.heightMm}mm` }}
                            className="bg-white text-black p-[3mm] shadow-md flex-shrink-0 overflow-hidden"
                        >
                            <div className="border-2 border-black p-3 h-full flex flex-col justify-between">
                                <div>
                                    <div className="flex items-start justify-between border-b-2 border-black pb-2 mb-2.5">
                                        <div>
                                            <p
                                                className={`${
                                                    spec.compact ? 'text-base' : 'text-lg'
                                                } font-black tracking-wider uppercase leading-none`}
                                            >
                                                TACONES.CL
                                            </p>
                                            <p className="text-[10px] font-bold mt-1">
                                                taconesonline.cl · +56 9 84693207
                                            </p>
                                        </div>
                                        <div className="text-right">
                                            <p
                                                className={`${
                                                    spec.compact ? 'text-sm' : 'text-base'
                                                } font-black leading-none`}
                                            >
                                                PEDIDO #{currentOrder.number}
                                            </p>
                                            <p className="text-[10px] font-bold mt-1">{currentFields.formattedDate}</p>
                                        </div>
                                    </div>

                                    <div className="flex items-center justify-between bg-black text-white px-2.5 py-1.5 mb-2.5 text-[11px] font-black uppercase tracking-wide">
                                        <span>{currentFields.resolvedCourier}</span>
                                        <span>{currentFields.shippingBadgeText}</span>
                                    </div>

                                    <div className="border-2 border-black p-2.5 mb-2.5">
                                        <p className="text-[10px] font-black uppercase tracking-wider border-b border-black pb-1 mb-1.5">
                                            DESTINATARIO
                                        </p>
                                        <p
                                            className={`${
                                                spec.compact ? 'text-base' : 'text-lg'
                                            } font-black uppercase leading-tight`}
                                        >
                                            {currentFields.recipientName || 'Sin nombre registrado'}
                                        </p>

                                        <div className="mt-1.5 space-y-0.5 text-xs font-bold">
                                            {currentOrder.rut && <p>RUT: {currentOrder.rut}</p>}
                                            {currentFields.phone && <p>TEL: {currentFields.phone}</p>}
                                            {!spec.compact && currentFields.email && (
                                                <p className="break-all">EMAIL: {currentFields.email}</p>
                                            )}
                                        </div>

                                        <div className="mt-2 pt-2 border-t border-black">
                                            <p className="text-[9px] font-black uppercase tracking-wider">
                                                DIRECCIÓN DE ENTREGA
                                            </p>
                                            <p
                                                className={`${
                                                    spec.compact ? 'text-sm' : 'text-base'
                                                } font-black leading-tight mt-0.5`}
                                            >
                                                {currentFields.addressLine}
                                            </p>
                                            <p
                                                className={`${
                                                    spec.compact ? 'text-sm' : 'text-base'
                                                } font-black uppercase leading-tight mt-1`}
                                            >
                                                {currentFields.cityStateLine}
                                            </p>
                                        </div>

                                        {currentFields.resolvedNote.trim() && (
                                            <div className="mt-2 pt-1.5 border-t border-black text-xs font-bold">
                                                NOTA: {currentFields.resolvedNote.trim()}
                                            </div>
                                        )}
                                    </div>

                                    {showProducts && currentOrder.line_items.length > 0 && (
                                        <div className="border border-black p-2 mb-2 text-[11px]">
                                            <div className="flex justify-between font-black uppercase text-[10px] border-b border-black pb-1 mb-1">
                                                <span>
                                                    CONTENIDO ({currentFields.totalUnits}{' '}
                                                    {currentFields.totalUnits === 1 ? 'PAR' : 'PARES'})
                                                </span>
                                                <span>CANT.</span>
                                            </div>
                                            <ul className="space-y-0.5">
                                                {currentOrder.line_items.map((item) => (
                                                    <li
                                                        key={item.id}
                                                        className="flex justify-between gap-2 font-bold leading-tight"
                                                    >
                                                        <span>
                                                            {item.name}
                                                            {item.sku ? ` [${item.sku}]` : ''}
                                                        </span>
                                                        <span className="font-black whitespace-nowrap">
                                                            ×{item.quantity}
                                                        </span>
                                                    </li>
                                                ))}
                                            </ul>
                                        </div>
                                    )}
                                </div>

                                <div className="border-t-2 border-black pt-1.5 flex items-end justify-between text-[10px] font-bold leading-tight">
                                    <div>
                                        <p className="font-black uppercase">REMITENTE: TACONES.CL</p>
                                        <p>WhatsApp: +56 9 84693207</p>
                                        {!spec.compact && <p>ventas@taconesonline.cl</p>}
                                    </div>
                                    <div className="border border-black px-2 py-0.5 font-black uppercase whitespace-nowrap">
                                        CALZADO · FRÁGIL
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
