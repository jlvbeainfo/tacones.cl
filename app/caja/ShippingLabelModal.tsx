'use client';

import { useState } from 'react';
import type { CajaOrder } from '@/lib/caja-woocommerce';

interface ShippingLabelModalProps {
    order: CajaOrder;
    onClose: () => void;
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

export function ShippingLabelModal({ order, onClose }: ShippingLabelModalProps) {
    const shippingAddr = order.shipping?.address_1 ? order.shipping : order.billing;
    const recipientName = `${shippingAddr.first_name || order.billing.first_name || ''} ${
        shippingAddr.last_name || order.billing.last_name || ''
    }`.trim();
    const phone = shippingAddr.phone || order.billing.phone || '';
    const email = order.billing.email || '';

    const [preset, setPreset] = useState<LabelPreset>('100x150');
    const [showProducts, setShowProducts] = useState(true);
    const [courier, setCourier] = useState(order.courier || 'Despacho Propio');
    const [shippingPaymentLabel, setShippingPaymentLabel] = useState(
        Number(order.shipping_total) > 0 ? 'ENVÍO PAGADO' : 'POR PAGAR / RETIRO'
    );
    const [extraNote, setExtraNote] = useState(order.customer_note || '');

    const spec = LABEL_PRESETS[preset];
    const totalUnits = order.line_items.reduce((sum, item) => sum + (item.quantity || 1), 0);
    const formattedDate = new Date(order.date_created).toLocaleDateString('es-CL', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    });

    const addressLine = [shippingAddr.address_1 || 'Retiro / sin dirección', shippingAddr.address_2]
        .filter(Boolean)
        .join(', ');
    const cityStateLine = [shippingAddr.city, shippingAddr.state].filter(Boolean).join(' — ') || 'Chile';
    const shippingBadgeText =
        Number(order.shipping_total) > 0 && shippingPaymentLabel === 'ENVÍO PAGADO'
            ? `${shippingPaymentLabel} (${formatCLP(order.shipping_total)})`
            : shippingPaymentLabel;

    // Imprime desde un iframe aislado con @page exacto en mm para Xprinter XP-420B (203 DPI)
    // Evita etiquetas en blanco adicionales, escalado incorrecto y tramado gris en térmica directa
    const handlePrint = () => {
        const isThermal = preset !== 'half-letter';
        const pageSizeCss = isThermal ? `${spec.widthMm}mm ${spec.heightMm}mm` : 'letter portrait';

        const productsHtml =
            showProducts && order.line_items.length > 0
                ? `<div class="box products">
                    <div class="products-head">
                        <span>CONTENIDO (${totalUnits} ${totalUnits === 1 ? 'PAR' : 'PARES'})</span>
                        <span>CANT.</span>
                    </div>
                    <ul class="products-list">
                        ${order.line_items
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

        const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>Etiqueta Pedido #${escapeHtml(order.number)}</title>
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
    ${isThermal ? `width: ${spec.widthMm}mm; height: ${spec.heightMm}mm; overflow: hidden;` : ''}
  }
  .label {
    width: ${spec.widthMm}mm;
    height: ${spec.heightMm}mm;
    padding: ${spec.compact ? '2.5mm' : '3.5mm'};
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    overflow: hidden;
    background: #ffffff;
    color: #000000;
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
  .order-meta {
    text-align: right;
  }
  .order-num {
    font-size: ${spec.compact ? '11.5pt' : '13pt'};
    font-weight: 900;
    line-height: 1;
    margin: 0;
  }
  .order-date {
    font-size: 8pt;
    font-weight: 700;
    margin: 1mm 0 0 0;
  }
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
  .products {
    padding: ${spec.compact ? '1.4mm 2mm' : '2mm 2.5mm'};
    margin-bottom: 1.5mm;
  }
  .products-head {
    display: flex;
    justify-content: space-between;
    font-size: 7.5pt;
    font-weight: 900;
    border-bottom: 0.35mm solid #000000;
    padding-bottom: 0.8mm;
    margin-bottom: 1mm;
  }
  .products-list {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .products-list li {
    display: flex;
    justify-content: space-between;
    gap: 2mm;
    font-size: ${spec.compact ? '7.5pt' : '8.5pt'};
    font-weight: 700;
    line-height: 1.22;
    margin-bottom: 0.6mm;
  }
  .prod-qty {
    font-weight: 900;
    white-space: nowrap;
  }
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
  .footer p {
    margin: 0;
  }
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
  <div class="label">
    <div class="frame">
      <div>
        <div class="header">
          <div>
            <p class="brand">TACONES.CL</p>
            <p class="brand-sub">taconesonline.cl · +56 9 84693207</p>
          </div>
          <div class="order-meta">
            <p class="order-num">PEDIDO #${escapeHtml(order.number)}</p>
            <p class="order-date">${escapeHtml(formattedDate)}</p>
          </div>
        </div>

        <div class="banner">
          <span>${escapeHtml(courier || 'ENVÍO')}</span>
          <span>${escapeHtml(shippingBadgeText)}</span>
        </div>

        <div class="box">
          <p class="section-title">DESTINATARIO</p>
          <p class="recipient-name">${escapeHtml(recipientName || 'Sin nombre registrado')}</p>
          ${order.rut ? `<p class="contact-line">RUT: ${escapeHtml(order.rut)}</p>` : ''}
          ${phone ? `<p class="contact-line">TEL: ${escapeHtml(phone)}</p>` : ''}
          ${!spec.compact && email ? `<p class="contact-line">EMAIL: ${escapeHtml(email)}</p>` : ''}

          <div class="address-block">
            <p class="address-label">DIRECCIÓN DE ENTREGA</p>
            <p class="address-main">${escapeHtml(addressLine)}</p>
            <p class="address-city">${escapeHtml(cityStateLine)}</p>
          </div>

          ${
              extraNote.trim()
                  ? `<div class="note-block">NOTA: ${escapeHtml(extraNote.trim())}</div>`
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
  </div>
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

    return (
        <div className="fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white rounded-lg shadow-2xl max-w-5xl w-full overflow-hidden my-auto">
                {/* Controles superiores */}
                <div className="bg-gray-900 text-white px-6 py-4 flex flex-wrap items-center justify-between gap-4">
                    <div>
                        <h2 className="font-bold uppercase tracking-wider text-sm">
                            Etiqueta Térmica XP-420B — Pedido #{order.number}
                        </h2>
                        <p className="text-xs text-gray-300 mt-0.5">
                            Calibrada en blanco/negro puro 203 DPI sin márgenes ni etiquetas en blanco.
                        </p>
                    </div>
                    <div className="flex items-center gap-3">
                        <button
                            type="button"
                            onClick={handlePrint}
                            className="bg-pink-600 hover:bg-pink-700 text-white font-bold text-xs uppercase tracking-wider px-5 py-2.5 rounded transition-colors"
                        >
                            Imprimir en XP-420B
                        </button>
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
                                value={courier}
                                onChange={(e) => setCourier(e.target.value)}
                                className="w-full border border-gray-300 rounded px-3 py-2 text-sm"
                            >
                                {COURIER_OPTIONS.map((opt) => (
                                    <option key={opt} value={opt}>
                                        {opt}
                                    </option>
                                ))}
                                {!COURIER_OPTIONS.includes(courier) && courier && (
                                    <option value={courier}>{courier}</option>
                                )}
                            </select>
                        </div>

                        <div>
                            <label htmlFor="label-shipping-mode" className="block text-xs font-bold uppercase text-gray-700 mb-1">
                                Modalidad de envío
                            </label>
                            <select
                                id="label-shipping-mode"
                                value={shippingPaymentLabel}
                                onChange={(e) => setShippingPaymentLabel(e.target.value)}
                                className="w-full border border-gray-300 rounded px-3 py-2 text-sm"
                            >
                                <option value="ENVÍO PAGADO">ENVÍO PAGADO</option>
                                <option value="POR PAGAR">POR PAGAR</option>
                                <option value="RETIRO EN TIENDA">RETIRO EN TIENDA</option>
                            </select>
                        </div>

                        <div>
                            <label htmlFor="label-note" className="block text-xs font-bold uppercase text-gray-700 mb-1">
                                Nota de entrega (editable)
                            </label>
                            <textarea
                                id="label-note"
                                rows={2}
                                value={extraNote}
                                onChange={(e) => setExtraNote(e.target.value)}
                                placeholder="Ej: Dejar en conserjería, llamar al llegar..."
                                className="w-full border border-gray-300 rounded px-3 py-2 text-sm"
                            />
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

                    {/* Vista previa a escala real en mm */}
                    <div className="lg:col-span-8 flex justify-center items-start overflow-x-auto">
                        <div
                            style={{ width: `${spec.widthMm}mm`, height: `${spec.heightMm}mm` }}
                            className="bg-white text-black p-[3mm] shadow-md flex-shrink-0 overflow-hidden"
                        >
                            <div className="border-2 border-black p-3 h-full flex flex-col justify-between">
                                <div>
                                    <div className="flex items-start justify-between border-b-2 border-black pb-2 mb-2.5">
                                        <div>
                                            <p className={`${spec.compact ? 'text-base' : 'text-lg'} font-black tracking-wider uppercase leading-none`}>
                                                TACONES.CL
                                            </p>
                                            <p className="text-[10px] font-bold mt-1">
                                                taconesonline.cl · +56 9 84693207
                                            </p>
                                        </div>
                                        <div className="text-right">
                                            <p className={`${spec.compact ? 'text-sm' : 'text-base'} font-black leading-none`}>
                                                PEDIDO #{order.number}
                                            </p>
                                            <p className="text-[10px] font-bold mt-1">{formattedDate}</p>
                                        </div>
                                    </div>

                                    <div className="flex items-center justify-between bg-black text-white px-2.5 py-1.5 mb-2.5 text-[11px] font-black uppercase tracking-wide">
                                        <span>{courier || 'ENVÍO'}</span>
                                        <span>{shippingBadgeText}</span>
                                    </div>

                                    <div className="border-2 border-black p-2.5 mb-2.5">
                                        <p className="text-[10px] font-black uppercase tracking-wider border-b border-black pb-1 mb-1.5">
                                            DESTINATARIO
                                        </p>
                                        <p className={`${spec.compact ? 'text-base' : 'text-lg'} font-black uppercase leading-tight`}>
                                            {recipientName || 'Sin nombre registrado'}
                                        </p>

                                        <div className="mt-1.5 space-y-0.5 text-xs font-bold">
                                            {order.rut && <p>RUT: {order.rut}</p>}
                                            {phone && <p>TEL: {phone}</p>}
                                            {!spec.compact && email && <p className="break-all">EMAIL: {email}</p>}
                                        </div>

                                        <div className="mt-2 pt-2 border-t border-black">
                                            <p className="text-[9px] font-black uppercase tracking-wider">
                                                DIRECCIÓN DE ENTREGA
                                            </p>
                                            <p className={`${spec.compact ? 'text-sm' : 'text-base'} font-black leading-tight mt-0.5`}>
                                                {addressLine}
                                            </p>
                                            <p className={`${spec.compact ? 'text-sm' : 'text-base'} font-black uppercase leading-tight mt-1`}>
                                                {cityStateLine}
                                            </p>
                                        </div>

                                        {extraNote.trim() && (
                                            <div className="mt-2 pt-1.5 border-t border-black text-xs font-bold">
                                                NOTA: {extraNote.trim()}
                                            </div>
                                        )}
                                    </div>

                                    {showProducts && order.line_items.length > 0 && (
                                        <div className="border border-black p-2 mb-2 text-[11px]">
                                            <div className="flex justify-between font-black uppercase text-[10px] border-b border-black pb-1 mb-1">
                                                <span>
                                                    CONTENIDO ({totalUnits} {totalUnits === 1 ? 'PAR' : 'PARES'})
                                                </span>
                                                <span>CANT.</span>
                                            </div>
                                            <ul className="space-y-0.5">
                                                {order.line_items.map((item) => (
                                                    <li key={item.id} className="flex justify-between gap-2 font-bold leading-tight">
                                                        <span>
                                                            {item.name}
                                                            {item.sku ? ` [${item.sku}]` : ''}
                                                        </span>
                                                        <span className="font-black whitespace-nowrap">×{item.quantity}</span>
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
