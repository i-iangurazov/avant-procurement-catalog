import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@plumbing/db';
import { defaultLocale, isLanguage } from '@/lib/i18n';
import { getSessionUser } from '@/lib/auth/session';
import {
  dispatchOrderNotifications,
  processNotificationJobs,
} from '@/lib/notifications/jobs';
import { type PriceMode } from '@plumbing/catalog/pricing';
import { createStoreOrderFromVariants } from '@/lib/orders/submitOrder';
import {
  markProcurementCartError,
  markProcurementCartSent,
} from '@/lib/procurement/cartState';

const payloadSchema = z.object({
  locale: z.string().optional(),
  cartId: z.string().min(8).max(120).optional().nullable(),
  priceMode: z.enum(['wholesale', 'retail']).optional(),
  items: z
    .array(
      z.object({
        variantId: z.string(),
        quantity: z.number().int().positive(),
      }),
    )
    .min(1),
});

type Messages = Record<string, unknown>;

const loadMessages = async (locale: string) => {
  const enMessages = (await import('@/messages/en.json')).default as Messages;
  if (locale === 'ru') {
    const ruMessages = (await import('@/messages/ru.json')).default as Messages;
    return { messages: ruMessages, fallback: enMessages };
  }
  if (locale === 'kg') {
    const kgMessages = (await import('@/messages/kg.json')).default as Messages;
    return { messages: kgMessages, fallback: enMessages };
  }
  return { messages: enMessages, fallback: enMessages };
};

const getMessage = (messages: Messages, path: string) => {
  const parts = path.split('.');
  let current: unknown = messages;
  for (const key of parts) {
    if (!current || typeof current !== 'object' || Array.isArray(current))
      return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return typeof current === 'string' ? current : undefined;
};

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = payloadSchema.safeParse(body);

  if (!parsed.success) {
    const localeCandidate =
      body && typeof body === 'object' && 'locale' in body
        ? (body as { locale?: string }).locale
        : undefined;
    const locale = isLanguage(localeCandidate)
      ? localeCandidate
      : defaultLocale;
    const { messages, fallback } = await loadMessages(locale);
    const t = (key: string) =>
      getMessage(messages, key) ?? getMessage(fallback, key) ?? key;
    return NextResponse.json(
      { message: t('avantech.telegram.invalidPayload') },
      { status: 400 },
    );
  }

  const language = isLanguage(parsed.data.locale)
    ? parsed.data.locale
    : defaultLocale;
  const priceMode: PriceMode = parsed.data.priceMode ?? 'wholesale';
  const { messages, fallback } = await loadMessages(language);
  const t = (key: string) =>
    getMessage(messages, key) ?? getMessage(fallback, key) ?? key;
  const user = await getSessionUser(request);
  const cartId = parsed.data.cartId ?? null;

  const submission = await createStoreOrderFromVariants({
    items: parsed.data.items,
    locale: language,
    priceMode,
    userId: user?.id ?? null,
  });

  if (!submission.order) {
    return NextResponse.json(
      { message: t('avantech.telegram.empty') },
      { status: 400 },
    );
  }

  await dispatchOrderNotifications(submission.order.id);
  try {
    await processNotificationJobs({
      orderId: submission.order.id,
      channel: 'TELEGRAM',
    });
  } catch (error) {
    if (cartId) {
      await markProcurementCartError(cartId, error);
    }
    const message =
      error instanceof Error ? error.message : t('avantech.cart.orderFailed');
    return NextResponse.json({ message }, { status: 502 });
  }

  const telegramJob = await prisma.orderNotificationJob.findFirst({
    where: { orderId: submission.order.id, channel: 'TELEGRAM' },
    orderBy: { createdAt: 'desc' },
  });

  if (!telegramJob || telegramJob.status !== 'SENT') {
    const message = telegramJob?.lastError || t('avantech.cart.orderFailed');
    if (cartId) {
      await markProcurementCartError(cartId, new Error(message));
    }
    return NextResponse.json({ message }, { status: 502 });
  }

  if (cartId) {
    await markProcurementCartSent({
      cartId,
      mode: 'manual',
      items: submission.validItems,
    });
  }

  return NextResponse.json({ ok: true, orderId: submission.order.id });
}
