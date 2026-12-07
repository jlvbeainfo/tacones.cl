import Image from 'next/image';
import { connection } from 'next/server';

export const metadata = {
    title: 'Sitio en Mantenimiento | Tacones.cl',
    description: 'Estamos realizando mejoras en Tacones.cl. Volveremos muy pronto.',
    robots: {
        index: false,
        follow: false,
    },
};

export default async function MaintenancePage() {
    await connection();
    const customMessage =
        process.env.MAINTENANCE_MESSAGE?.trim() ||
        'Estamos actualizando nuestro catálogo y mejorando tu experiencia de compra. Volveremos en breve.';

    return (
        <div className="fixed inset-0 z-[200] bg-white overflow-y-auto flex flex-col">
            {/* Barra superior rosa */}
            <div className="bg-pink-600 text-white text-xs py-2.5 px-4 flex justify-between items-center">
                <span>Envío a todo Chile</span>
                <a
                    href="https://api.whatsapp.com/send?phone=56984693207"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:underline font-semibold"
                >
                    WhatsApp: +56 9 84693207
                </a>
            </div>

            {/* Contenido central */}
            <main className="flex-1 flex items-center justify-center px-6 py-16">
                <div className="max-w-xl w-full text-center space-y-8">
                    <div className="flex justify-center">
                        <Image
                            src="/logo.webp"
                            alt="Tacones.cl"
                            width={240}
                            height={96}
                            className="h-16 md:h-20 w-auto object-contain"
                            preload
                        />
                    </div>

                    <div className="inline-flex items-center gap-2 bg-pink-50 border border-pink-200 text-pink-700 text-xs font-bold uppercase tracking-widest px-4 py-1.5 rounded-full">
                        <span className="w-2 h-2 rounded-full bg-pink-600 animate-pulse" />
                        Sitio en Mantenimiento
                    </div>

                    <div className="space-y-4">
                        <h1 className="text-3xl md:text-4xl font-bold text-gray-900 uppercase tracking-tight">
                            Estamos renovando nuestra tienda
                        </h1>
                        <p className="text-gray-600 text-base md:text-lg leading-relaxed">
                            {customMessage}
                        </p>
                    </div>

                    <div className="bg-gray-50 border border-gray-200 p-6 space-y-4">
                        <p className="text-xs font-bold uppercase tracking-widest text-gray-500">
                            ¿Necesitas consultar por un modelo o talla?
                        </p>
                        <a
                            href="https://api.whatsapp.com/send?phone=56984693207&text=Hola%20Tacones.cl%2C%20quisiera%20hacer%20una%20consulta."
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center justify-center gap-2.5 bg-green-600 hover:bg-green-700 text-white font-bold uppercase tracking-widest text-sm px-8 py-4 transition-colors w-full sm:w-auto"
                        >
                            Escribir por WhatsApp
                        </a>
                        <div className="pt-2 flex flex-wrap justify-center gap-6 text-xs font-bold uppercase tracking-wider text-gray-500">
                            <a
                                href="https://www.instagram.com/tacones.cl/?hl=es"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="hover:text-pink-600 transition-colors"
                            >
                                Instagram
                            </a>
                            <a
                                href="https://www.facebook.com/tacones.cl"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="hover:text-pink-600 transition-colors"
                            >
                                Facebook
                            </a>
                            <a
                                href="mailto:ventas@taconesonline.cl"
                                className="hover:text-pink-600 transition-colors"
                            >
                                ventas@taconesonline.cl
                            </a>
                        </div>
                    </div>
                </div>
            </main>

            <footer className="border-t border-gray-200 py-5 text-center text-xs text-gray-400">
                © {new Date().getFullYear()} Tacones.cl — Todos los derechos reservados. Desarrollado por EAINFO SpA
            </footer>
        </div>
    );
}
