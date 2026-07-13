import { z } from 'zod';
import { getSessionUser } from '@/lib/auth/session';
import { jsonErrorFromZod, jsonOk } from '@/lib/apiResponse';
import { saveProcurementCartSnapshot } from '@/lib/procurement/cartState';

export const runtime = 'nodejs';

const payloadSchema = z.object({
  cartId: z.string().min(8).max(120),
  locale: z.string().optional(),
  items: z.array(
    z.object({
      variantId: z.string(),
      quantity: z.number().int().positive(),
    }),
  ),
});

export async function PUT(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = payloadSchema.safeParse(body);
  if (!parsed.success) {
    return jsonErrorFromZod(parsed.error);
  }

  const user = await getSessionUser(request);
  const cart = await saveProcurementCartSnapshot({
    cartId: parsed.data.cartId,
    locale: parsed.data.locale,
    userId: user?.id ?? null,
    items: parsed.data.items,
  });

  return jsonOk({
    cart: {
      id: cart.id,
      itemCount: cart.itemCount,
      total: cart.total,
      updatedAt: cart.updatedAt,
    },
  });
}
