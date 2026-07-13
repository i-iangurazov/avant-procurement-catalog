import { NextResponse } from 'next/server';
import { prisma } from '@plumbing/db';
import {
  dispatchOrderNotifications,
  processNotificationJobs,
} from '@/lib/notifications/jobs';
import { createStoreOrderFromVariants } from '@/lib/orders/submitOrder';
import {
  markProcurementCartError,
  markProcurementCartSent,
  parseProcurementCartItems,
} from '@/lib/procurement/cartState';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_CARTS_PER_RUN = 25;

const getProvidedSecret = (request: Request) => {
  const authorization = request.headers.get('authorization');
  if (authorization?.startsWith('Bearer ')) {
    return authorization.slice('Bearer '.length).trim();
  }
  return request.headers.get('x-cron-secret');
};

const assertCronSecret = (request: Request) => {
  const expected = process.env.CRON_SECRET;
  if (!expected) {
    return NextResponse.json(
      { message: 'CRON_SECRET is not configured.' },
      { status: 500 },
    );
  }

  const provided = getProvidedSecret(request);
  if (!provided || provided !== expected) {
    return NextResponse.json({ message: 'Unauthorized.' }, { status: 401 });
  }

  return null;
};

const runCron = async (request: Request) => {
  const unauthorized = assertCronSecret(request);
  if (unauthorized) return unauthorized;

  const now = new Date();
  const cutoff = new Date(now.getTime() - SEVEN_DAYS_MS);
  const carts = await prisma.procurementCart.findMany({
    where: {
      itemCount: { gt: 0 },
      snapshotHash: { not: null },
      OR: [
        { lastSentAt: null, updatedAt: { lte: cutoff } },
        { lastSentAt: { lte: cutoff } },
      ],
    },
    orderBy: { updatedAt: 'asc' },
    take: MAX_CARTS_PER_RUN,
  });

  const result = {
    checked: carts.length,
    sent: 0,
    skippedDuplicate: 0,
    skippedEmpty: 0,
    failed: 0,
  };

  for (const cart of carts) {
    if (cart.snapshotHash && cart.snapshotHash === cart.lastAutoSentHash) {
      result.skippedDuplicate += 1;
      continue;
    }

    const items = parseProcurementCartItems(cart.items);
    if (!items.length) {
      result.skippedEmpty += 1;
      continue;
    }

    try {
      const submission = await createStoreOrderFromVariants({
        items,
        locale: cart.locale,
        priceMode: 'wholesale',
        userId: cart.userId,
      });

      if (!submission.order) {
        result.skippedEmpty += 1;
        continue;
      }

      await dispatchOrderNotifications(submission.order.id);
      await processNotificationJobs({
        orderId: submission.order.id,
        channel: 'TELEGRAM',
      });

      const telegramJob = await prisma.orderNotificationJob.findFirst({
        where: { orderId: submission.order.id, channel: 'TELEGRAM' },
        orderBy: { createdAt: 'desc' },
      });

      if (!telegramJob || telegramJob.status !== 'SENT') {
        throw new Error(telegramJob?.lastError || 'Telegram send failed.');
      }

      await markProcurementCartSent({
        cartId: cart.id,
        mode: 'auto',
        items: submission.validItems,
        sentAt: now,
      });
      result.sent += 1;
    } catch (error) {
      await markProcurementCartError(cart.id, error);
      console.error('Procurement cart auto-send failed.', {
        cartId: cart.id,
        error: error instanceof Error ? error.message : error,
      });
      result.failed += 1;
    }
  }

  return NextResponse.json({ ok: true, ...result });
};

export async function GET(request: Request) {
  return runCron(request);
}

export async function POST(request: Request) {
  return runCron(request);
}
