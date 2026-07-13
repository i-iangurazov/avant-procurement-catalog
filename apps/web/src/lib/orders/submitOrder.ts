import 'server-only';

import { prisma, Locale, Prisma } from '@plumbing/db';
import { type PriceMode, resolveVariantPrice } from '@plumbing/catalog/pricing';
import { defaultLocale, isLanguage, type Language } from '@/lib/i18n';

export type VariantQuantity = {
  variantId: string;
  quantity: number;
};

type Translation = { locale: Locale } & Record<string, unknown>;

const pickTranslation = <T extends Translation>(
  translations: T[],
  locale: Locale,
): T | undefined =>
  translations.find((t) => t.locale === locale) ??
  translations.find((t) => t.locale === Locale.ru) ??
  translations.find((t) => t.locale === Locale.en);

export const normalizeVariantQuantities = (items: VariantQuantity[]) => {
  const quantities = new Map<string, number>();

  items.forEach((item) => {
    const quantity = Math.floor(item.quantity);
    if (!item.variantId || quantity <= 0) return;
    quantities.set(
      item.variantId,
      (quantities.get(item.variantId) ?? 0) + quantity,
    );
  });

  return Array.from(quantities.entries())
    .map(([variantId, quantity]) => ({ variantId, quantity }))
    .sort((a, b) => a.variantId.localeCompare(b.variantId));
};

export const resolveOrderLocale = (
  locale?: string | null,
): { language: Language; locale: Locale } => {
  const language = isLanguage(locale) ? locale : defaultLocale;
  return { language, locale: language as Locale };
};

export const resolveOrderItemsFromVariants = async ({
  items,
  locale,
  priceMode = 'wholesale',
}: {
  items: VariantQuantity[];
  locale?: string | null;
  priceMode?: PriceMode;
}) => {
  const normalizedItems = normalizeVariantQuantities(items);
  const { locale: prismaLocale } = resolveOrderLocale(locale);
  const uniqueVariantIds = normalizedItems.map((item) => item.variantId);

  const variants = await prisma.variant.findMany({
    where: {
      id: { in: uniqueVariantIds },
      isActive: true,
      product: { isActive: true },
    },
    include: {
      translations: {
        where: { locale: { in: [prismaLocale, Locale.ru, Locale.en] } },
      },
      product: {
        include: {
          translations: {
            where: { locale: { in: [prismaLocale, Locale.ru, Locale.en] } },
          },
        },
      },
    },
  });

  const variantsById = Object.fromEntries(
    variants.map((variant) => [variant.id, variant]),
  );

  let total = 0;
  const validItems: VariantQuantity[] = [];
  const orderItems: Array<{
    productName: string;
    variantLabel: string;
    quantity: number;
    unitPrice: number;
    subtotal: number;
  }> = [];

  normalizedItems.forEach((item) => {
    const variant = variantsById[item.variantId];
    if (!variant) return;
    const productTranslation = pickTranslation(
      variant.product.translations,
      prismaLocale,
    );
    const variantTranslation = pickTranslation(
      variant.translations,
      prismaLocale,
    );
    const productName = productTranslation?.name ?? variant.productId;
    const variantLabel = variantTranslation?.label ?? variant.sku ?? variant.id;
    const unitPrice = resolveVariantPrice(variant, priceMode);
    const subtotal = unitPrice * item.quantity;
    total += subtotal;

    validItems.push(item);
    orderItems.push({
      productName,
      variantLabel,
      quantity: item.quantity,
      unitPrice,
      subtotal,
    });
  });

  return { orderItems, validItems, total };
};

export const createStoreOrderFromVariants = async ({
  items,
  locale,
  priceMode = 'wholesale',
  userId,
}: {
  items: VariantQuantity[];
  locale?: string | null;
  priceMode?: PriceMode;
  userId?: string | null;
}) => {
  const { language } = resolveOrderLocale(locale);
  const resolved = await resolveOrderItemsFromVariants({
    items,
    locale: language,
    priceMode,
  });

  if (resolved.orderItems.length === 0) {
    return { ...resolved, order: null, language };
  }

  const order = await prisma.storeOrder.create({
    data: {
      userId: userId ?? null,
      locale: language,
      total: resolved.total,
      items: resolved.orderItems as Prisma.InputJsonValue,
    },
  });

  return { ...resolved, order, language };
};
