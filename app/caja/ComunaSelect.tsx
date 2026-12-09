'use client';

import { useEffect, useRef, useState } from 'react';
import { CHILE_COMUNAS, type ChileComuna } from '@/lib/chile-comunas';

interface ComunaSelectProps {
    value: string; // comuna code (e.g. "CL_286")
    onChange: (comuna: ChileComuna | null) => void;
    placeholder?: string;
}

function normalize(text: string): string {
    return text
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();
}

export function ComunaSelect({ value, onChange, placeholder = 'Seleccione una Comuna...' }: ComunaSelectProps) {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const containerRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    const selected = CHILE_COMUNAS.find((c) => c.code === value) || null;

    useEffect(() => {
        if (!open) return;
        const onClickOutside = (e: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
                setOpen(false);
                setQuery('');
            }
        };
        document.addEventListener('mousedown', onClickOutside);
        return () => document.removeEventListener('mousedown', onClickOutside);
    }, [open]);

    const normalizedQuery = normalize(query);
    const filtered = normalizedQuery
        ? CHILE_COMUNAS.filter((c) => normalize(c.name).includes(normalizedQuery))
        : CHILE_COMUNAS;

    const handleSelect = (comuna: ChileComuna) => {
        onChange(comuna);
        setOpen(false);
        setQuery('');
    };

    return (
        <div ref={containerRef} className="relative w-full">
            <div className="relative flex items-center">
                <button
                    type="button"
                    onClick={() => {
                        setOpen((o) => {
                            const next = !o;
                            if (next) {
                                setTimeout(() => inputRef.current?.focus(), 0);
                            }
                            return next;
                        });
                    }}
                    className="w-full text-left border border-gray-300 rounded px-3 py-2 text-sm bg-white flex items-center justify-between gap-2 focus:border-pink-600 outline-none"
                >
                    <span className={selected ? 'text-gray-900 font-medium' : 'text-gray-400'}>
                        {selected ? selected.name : placeholder}
                    </span>
                    <span className="text-gray-400 text-xs">{open ? '▲' : '▼'}</span>
                </button>
                {selected && (
                    <button
                        type="button"
                        aria-label="Limpiar comuna"
                        onClick={(e) => {
                            e.stopPropagation();
                            onChange(null);
                            setQuery('');
                        }}
                        className="absolute right-8 text-gray-400 hover:text-red-500 text-xs font-bold px-1"
                    >
                        ✕
                    </button>
                )}
            </div>

            {open && (
                <div className="absolute z-50 mt-1 w-full bg-white border border-gray-300 rounded shadow-lg overflow-hidden">
                    <div className="p-2 border-b border-gray-200 bg-gray-50">
                        <input
                            ref={inputRef}
                            type="search"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                    setOpen(false);
                                    setQuery('');
                                } else if (e.key === 'Enter' && filtered.length > 0) {
                                    e.preventDefault();
                                    handleSelect(filtered[0]);
                                }
                            }}
                            placeholder="Buscar comuna (ej: Ñuñoa, Maipú, Viña)..."
                            className="w-full border border-gray-300 rounded px-2.5 py-1.5 text-sm bg-white focus:border-pink-600 outline-none"
                        />
                    </div>
                    <ul className="max-h-56 overflow-y-auto divide-y divide-gray-100 text-sm">
                        {filtered.length === 0 ? (
                            <li className="px-3 py-2.5 text-gray-400 text-xs">No se encontraron comunas.</li>
                        ) : (
                            filtered.map((comuna) => (
                                <li key={comuna.code}>
                                    <button
                                        type="button"
                                        onClick={() => handleSelect(comuna)}
                                        className={`w-full text-left px-3 py-2 hover:bg-pink-50 hover:text-pink-700 transition-colors ${
                                            comuna.code === value ? 'bg-pink-600 text-white font-bold hover:bg-pink-700 hover:text-white' : 'text-gray-800'
                                        }`}
                                    >
                                        {comuna.name}
                                    </button>
                                </li>
                            ))
                        )}
                    </ul>
                </div>
            )}
        </div>
    );
}
