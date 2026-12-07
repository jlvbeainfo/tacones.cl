import { createHash, timingSafeEqual } from 'crypto';
import { revalidatePath } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';

function sha256(value: string): Buffer {
    return createHash('sha256').update(value).digest();
}

export async function POST(request: NextRequest) {
    const expectedSecret = process.env.CHECKOUT_SIGNING_SECRET?.trim();
    if (!expectedSecret) {
        return NextResponse.json({ error: 'Revalidation secret not configured' }, { status: 500 });
    }

    const provided = request.headers.get('x-revalidate-secret')?.trim() || '';
    if (!provided || !timingSafeEqual(sha256(provided), sha256(expectedSecret))) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const slug = typeof body?.slug === 'string' ? body.slug.trim() : '';

    revalidatePath('/', 'layout');
    revalidatePath('/', 'page');
    revalidatePath('/producto/[slug]', 'page');
    if (slug && /^[a-z0-9-]+$/i.test(slug)) {
        revalidatePath(`/producto/${slug}`);
    }

    return NextResponse.json(
        { revalidated: true, slug: slug || null, timestamp: Date.now() },
        { headers: { 'Cache-Control': 'no-store' } }
    );
}
