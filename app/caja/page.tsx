import { isCajaAuthenticated, isCajaConfigured } from '@/lib/caja-auth';
import { hasWriteCredentials } from '@/lib/caja-woocommerce';
import { CajaClient } from './CajaClient';

export const metadata = {
    title: 'Caja y Etiquetas | Tacones.cl',
    robots: {
        index: false,
        follow: false,
    },
};

export default async function CajaPage() {
    const authenticated = await isCajaAuthenticated();

    return (
        <CajaClient
            initialAuthenticated={authenticated}
            initialConfigured={isCajaConfigured()}
            initialHasWriteKey={hasWriteCredentials()}
            isDev={process.env.NODE_ENV !== 'production'}
        />
    );
}
