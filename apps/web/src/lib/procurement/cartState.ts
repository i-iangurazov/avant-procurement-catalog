import 'server-only';

import { createHash } from 'node:crypto';
import { prisma, Prisma } from '@plumbing/db';
import {
  resolveOrderItemsFromVariants,
  resolveOrderLocale,
  normalizeVariantQuantities,
  type VariantQuantity,
} from '@/lib/orders/submitOrder';

export type ProcurementCartSendMode = 'manual' | 'auto';

const toJsonValue = (value: unknown): Prisma.InputJsonValue =>
  JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;

export const buildCartSnapshotHash = (items: VariantQuantity[]) => {
  const normalized = normalizeVariantQuantities(items);
  if (!normalized.length) return null;
  return createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
};

export const parseProcurementCartItems = (
  value: unknown,
): VariantQuantity[] => {
  if (!Array.isArray(value)) return [];
  return normalizeVariantQuantities(
    value
      .map((item) => {
        if (!item || typeof item !== 'object') return null;
        const record = item as Record<string, unknown>;
        return {
          variantId:
            typeof record.variantId === 'string' ? record.variantId : '',
          quantity: typeof record.quantity === 'number' ? record.quantity : 0,
        };
      })
      .filter((item): item is VariantQuantity => Boolean(item)),
  );
};

export const saveProcurementCartSnapshot = async ({
  cartId,
  locale,
  userId,
  items,
}: {
  cartId: string;
  locale?: string | null;
  userId?: string | null;
  items: VariantQuantity[];
}) => {
  const { language } = resolveOrderLocale(locale);
  const normalizedItems = normalizeVariantQuantities(items);

  const resolved = normalizedItems.length
    ? await resolveOrderItemsFromVariants({
        items: normalizedItems,
        locale: language,
        priceMode: 'wholesale',
      })
    : { validItems: [] as VariantQuantity[], total: 0 };

  const itemCount = resolved.validItems.reduce(
    (sum, item) => sum + item.quantity,
    0,
  );
  const snapshotHash = buildCartSnapshotHash(resolved.validItems);

  return prisma.procurementCart.upsert({
    where: { id: cartId },
    update: {
      userId: userId ?? null,
      locale: language,
      items: toJsonValue(resolved.validItems),
      total: resolved.total,
      itemCount,
      snapshotHash,
      status: 'ACTIVE',
      lastError: null,
    },
    create: {
      id: cartId,
      userId: userId ?? null,
      locale: language,
      items: toJsonValue(resolved.validItems),
      total: resolved.total,
      itemCount,
      snapshotHash,
      status: 'ACTIVE',
    },
  });
};

export const markProcurementCartSent = async ({
  cartId,
  mode,
  items,
  sentAt = new Date(),
}: {
  cartId: string;
  mode: ProcurementCartSendMode;
  items: VariantQuantity[];
  sentAt?: Date;
}) => {
  const normalizedItems = normalizeVariantQuantities(items);
  const fallbackHash = buildCartSnapshotHash(normalizedItems);
  const existing = await prisma.procurementCart.findUnique({
    where: { id: cartId },
  });
  const snapshotHash = existing?.snapshotHash ?? fallbackHash;

  const data = {
    lastSentAt: sentAt,
    lastManualSentAt: mode === 'manual' ? sentAt : existing?.lastManualSentAt,
    lastAutoSentAt: mode === 'auto' ? sentAt : existing?.lastAutoSentAt,
    lastSentHash: snapshotHash,
    lastAutoSentHash:
      mode === 'auto' ? snapshotHash : existing?.lastAutoSentHash,
    status: mode === 'auto' ? 'AUTO_SENT' : 'SENT',
    lastError: null,
  };

  if (existing) {
    return prisma.procurementCart.update({
      where: { id: cartId },
      data,
    });
  }

  return prisma.procurementCart.create({
    data: {
      id: cartId,
      items: toJsonValue(normalizedItems),
      itemCount: normalizedItems.reduce((sum, item) => sum + item.quantity, 0),
      snapshotHash,
      ...data,
    },
  });
};

export const markProcurementCartError = async (
  cartId: string,
  error: unknown,
) => {
  const message =
    error instanceof Error ? error.message : 'Telegram send failed.';
  await prisma.procurementCart.updateMany({
    where: { id: cartId },
    data: {
      status: 'ERROR',
      lastError: message,
    },
  });
};
