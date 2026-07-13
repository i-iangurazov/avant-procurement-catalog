import { describe, expect, it, vi } from 'vitest';
import { prisma } from '@plumbing/db';
import { GET as runProcurementCartCron } from '@/app/api/cron/procurement-cart/route';
import { saveProcurementCartSnapshot } from '@/lib/procurement/cartState';
import { createCategory, createProduct, createVariant } from './helpers';

const sendTelegramMessageMock = vi.hoisted(() =>
  vi.fn(async () => ({ messageId: 'msg-1', responseJson: { ok: true } })),
);

vi.mock('@/lib/notifications/telegram', () => ({
  sendTelegramMessage: sendTelegramMessageMock,
}));

describe('procurement cart cron', () => {
  it('auto-sends due carts once per cart snapshot', async () => {
    process.env.CRON_SECRET = 'test-cron-secret';

    const category = await createCategory({ name: 'Трубы' });
    const product = await createProduct({
      categoryId: category.id,
      name: 'Pipe 20mm',
    });
    const variant = await createVariant({
      productId: product.id,
      label: '20 мм',
      price: 120,
    });
    const cart = await saveProcurementCartSnapshot({
      cartId: 'cart-test-1',
      locale: 'ru',
      items: [{ variantId: variant.id, quantity: 2 }],
    });
    const staleDate = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);

    await prisma.procurementCart.update({
      where: { id: cart.id },
      data: { updatedAt: staleDate },
    });

    const firstResponse = await runProcurementCartCron(
      new Request('http://localhost/api/cron/procurement-cart', {
        headers: { Authorization: 'Bearer test-cron-secret' },
      }),
    );
    const firstPayload = (await firstResponse.json()) as { sent?: number };

    expect(firstResponse.status).toBe(200);
    expect(firstPayload.sent).toBe(1);
    expect(sendTelegramMessageMock).toHaveBeenCalledTimes(1);

    const sentCart = await prisma.procurementCart.findUniqueOrThrow({
      where: { id: cart.id },
    });
    expect(sentCart.lastSentAt).toBeTruthy();
    expect(sentCart.lastAutoSentAt).toBeTruthy();
    expect(sentCart.lastAutoSentHash).toBe(sentCart.snapshotHash);

    await prisma.procurementCart.update({
      where: { id: cart.id },
      data: { lastSentAt: staleDate },
    });

    const secondResponse = await runProcurementCartCron(
      new Request('http://localhost/api/cron/procurement-cart', {
        headers: { Authorization: 'Bearer test-cron-secret' },
      }),
    );
    const secondPayload = (await secondResponse.json()) as {
      skippedDuplicate?: number;
    };

    expect(secondResponse.status).toBe(200);
    expect(secondPayload.skippedDuplicate).toBe(1);
    expect(sendTelegramMessageMock).toHaveBeenCalledTimes(1);
  });
});
