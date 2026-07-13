'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ArrowLeft } from 'lucide-react';
import { useLanguage } from '@/lib/useLanguage';
import {
  buildSearchEntries,
  filterCatalogBySearch,
  indexCatalog,
  type CatalogCategory,
  type CatalogProduct,
  type CatalogResponse,
  type SearchEntry,
} from '@plumbing/catalog/catalogApi';
import { formatPrice } from '@plumbing/catalog/format';
import {
  getOrCreateCartId,
  useCartStore,
  type CartItemInput,
} from '@/lib/cart/cartStore';
import { toastError, toastSuccess } from '@/lib/toast';
import Header from './Header';
import ProductCard from './ProductCard';
import CartDrawer from './CartDrawer';
import FloatingCartBar from './FloatingCartBar';
import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import PwaAutoReload from '@/components/PwaAutoReload';
import { type EntryMeta } from './SearchWithSuggestions';

function AvantechContent() {
  const { lang } = useLanguage();
  const tCatalog = useTranslations('avantech.catalog');
  const tCart = useTranslations('avantech.cart');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('errors');
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchParamsString = searchParams.toString();
  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(true);
  const [catalogError, setCatalogError] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [submittedSearchQuery, setSubmittedSearchQuery] = useState('');
  const [autoSelectVariantId, setAutoSelectVariantId] = useState<string | null>(
    null,
  );
  const [cartId, setCartId] = useState<string | null>(null);
  const procurementModeEnabled = true;
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isOrdering, setIsOrdering] = useState(false);
  /** ID of the product currently shown in the single-product detail view. */
  const [selectedProductId, setSelectedProductId] = useState<string | null>(
    null,
  );
  const cartItems = useCartStore((state) => state.items);
  const addToCart = useCartStore((state) => state.addToCart);
  const increment = useCartStore((state) => state.increment);
  const decrement = useCartStore((state) => state.decrement);
  const setQuantity = useCartStore((state) => state.setQuantity);
  const removeItem = useCartStore((state) => state.removeItem);
  const clearCart = useCartStore((state) => state.clear);

  const currencyLabel = tCommon('labels.currency');
  const formatPriceLocalized = (amount: number) =>
    formatPrice(amount, lang, currencyLabel);

  useEffect(() => {
    setCartId(getOrCreateCartId());
  }, []);

  useEffect(() => {
    let isActive = true;
    const controller = new AbortController();

    const loadCatalog = async () => {
      setIsLoadingCatalog(true);
      setCatalogError(false);

      try {
        const response = await fetch(`/api/catalog?locale=${lang}`, {
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`Failed to load catalog (${response.status})`);
        }
        const payload = (await response.json()) as CatalogResponse;
        if (!isActive) return;
        setCategories(payload.categories ?? []);
      } catch (error) {
        if (!isActive) return;
        if (error instanceof Error && error.name === 'AbortError') return;
        setCatalogError(true);
      } finally {
        if (isActive) {
          setIsLoadingCatalog(false);
        }
      }
    };

    void loadCatalog();

    return () => {
      isActive = false;
      controller.abort();
    };
  }, [lang, reloadToken]);

  const { productsById, variantsById } = useMemo(
    () => indexCatalog(categories),
    [categories],
  );

  const cartLines = useMemo(
    () =>
      Object.values(cartItems)
        .filter((item) => item.quantity > 0)
        .map((item) => ({
          variantId: item.variantId,
          productName: item.productName,
          variantLabel: item.variantLabel,
          unitPrice: item.price,
          quantity: item.quantity,
        })),
    [cartItems],
  );

  const totalCount = useMemo(
    () => cartLines.reduce((sum, line) => sum + line.quantity, 0),
    [cartLines],
  );

  const totalPrice = useMemo(
    () =>
      cartLines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0),
    [cartLines],
  );

  const cartSyncItems = useMemo(
    () =>
      cartLines.map((line) => ({
        variantId: line.variantId,
        quantity: line.quantity,
      })),
    [cartLines],
  );

  useEffect(() => {
    if (!cartId) return;

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => {
      void fetch('/api/procurement-cart', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          cartId,
          locale: lang,
          items: cartSyncItems,
        }),
      }).catch((error) => {
        if (error instanceof Error && error.name === 'AbortError') return;
        console.error('Failed to sync procurement cart.', error);
      });
    }, 600);

    return () => {
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [cartId, cartSyncItems, lang]);

  const getCartQuantity = useCallback(
    (variantId: string) => cartItems[variantId]?.quantity ?? 0,
    [cartItems],
  );

  const buildCartItemInput = useCallback(
    (variantId: string): CartItemInput | null => {
      const variant = variantsById[variantId];
      if (!variant) return null;
      const product = productsById[variant.productId];
      if (!product) return null;

      return {
        variantId: variant.id,
        productId: product.id,
        productName: product.name,
        variantLabel: variant.label,
        price: variant.price,
        imageUrl: product.imageUrl ?? null,
      };
    },
    [productsById, variantsById],
  );

  const handleAddToCart = (item: CartItemInput) => {
    addToCart(item);
    setIsCartOpen(true);
  };

  const handleIncrement = (variantId: string) => {
    if (cartItems[variantId]) {
      increment(variantId);
      return;
    }

    const input = buildCartItemInput(variantId);
    if (input) {
      addToCart(input);
    }
  };

  const handleSetQuantity = (variantId: string, quantity: number) => {
    if (quantity <= 0) {
      removeItem(variantId);
      return;
    }

    if (cartItems[variantId]) {
      setQuantity(variantId, quantity);
      return;
    }

    const input = buildCartItemInput(variantId);
    if (input) {
      addToCart({ ...input, quantity });
    }
  };

  const handleOrder = async () => {
    if (cartLines.length === 0 || isOrdering) return;

    setIsOrdering(true);
    let didSucceed = false;

    try {
      const response = await fetch('/api/telegram-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          locale: lang,
          cartId,
          priceMode: 'wholesale',
          items: cartLines.map((line) => ({
            variantId: line.variantId,
            quantity: line.quantity,
          })),
        }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          message?: string;
        } | null;
        throw new Error(payload?.message || tCart('orderFailed'));
      }

      toastSuccess(tCart('orderSuccess'));
      clearCart();
      didSucceed = true;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : tErrors('generic');
      toastError(message);
    } finally {
      if (didSucceed) {
        setIsCartOpen(false);
      }
      setIsOrdering(false);
    }
  };

  /** Per-product metadata used by the search dropdown thumbnail. */
  const productMetaById = useMemo(() => {
    const map = new Map<string, EntryMeta>();
    categories.forEach((category) => {
      category.products.forEach((product) => {
        map.set(product.id, { imageUrl: product.imageUrl ?? null });
      });
    });
    return map;
  }, [categories]);

  /** Returns thumbnail for a given search entry. */
  const getEntryMeta = useCallback(
    (entry: SearchEntry): EntryMeta =>
      productMetaById.get(entry.productId) ?? { imageUrl: null },
    [productMetaById],
  );

  useEffect(() => {
    if (!categories.length) return;
    const params = new URLSearchParams(searchParamsString);
    const productParam = params.get('product');

    // Restore selected product from URL (deep-link support).
    if (productParam) {
      const product =
        Object.values(productsById).find(
          (p) => p.slug === productParam || p.id === productParam,
        ) ?? null;
      if (product) {
        setSelectedProductId(product.id);
        setSearchQuery(product.name);
      }
    }
  }, [categories.length, productsById, searchParamsString]);

  const submittedSearchQueryTrimmed = submittedSearchQuery.trim();
  const isSearching = submittedSearchQueryTrimmed.length > 0;

  const searchEntries = useMemo(() => {
    if (isLoadingCatalog || catalogError) return [];
    return buildSearchEntries(Object.values(variantsById), productsById);
  }, [catalogError, isLoadingCatalog, productsById, variantsById]);

  const searchFilteredCatalog = useMemo(
    () =>
      filterCatalogBySearch(
        categories,
        searchEntries,
        submittedSearchQueryTrimmed,
      ),
    [categories, searchEntries, submittedSearchQueryTrimmed],
  );

  const visibleCategories = searchFilteredCatalog.categories;
  const matchedVariantByProductId =
    searchFilteredCatalog.matchedVariantByProductId;

  /** Flat list of all matching products — shown when searching but no product is selected. */
  const flatSearchResults = useMemo<CatalogProduct[]>(() => {
    if (!isSearching || selectedProductId) return [];
    return visibleCategories.flatMap((category) => category.products);
  }, [isSearching, selectedProductId, visibleCategories]);

  /** The product currently shown in the single-product detail view. */
  const selectedProduct = useMemo<CatalogProduct | null>(
    () =>
      selectedProductId ? (productsById[selectedProductId] ?? null) : null,
    [selectedProductId, productsById],
  );

  // ------------------------------------------------------------------
  // Handlers
  // ------------------------------------------------------------------

  const handleSearchQueryChange = (query: string) => {
    setSearchQuery(query);
    setSubmittedSearchQuery('');
    // Typing always exits the single-product view.
    if (selectedProductId) {
      setSelectedProductId(null);
      // Remove the product param from the URL without a full navigation.
      const params = new URLSearchParams(searchParamsString);
      params.delete('product');
      router.replace(params.toString() ? `${pathname}?${params}` : pathname, {
        scroll: false,
      });
    }
    if (!query.trim()) {
      setAutoSelectVariantId(null);
    }
  };

  const handleSearchSubmit = (query: string) => {
    const trimmed = query.trim();
    setSubmittedSearchQuery(trimmed);
    setSelectedProductId(null);
    setAutoSelectVariantId(null);

    const params = new URLSearchParams(searchParamsString);
    params.delete('product');
    params.delete('category');
    params.delete('subcategory');
    router.replace(params.toString() ? `${pathname}?${params}` : pathname, {
      scroll: false,
    });
  };

  const handleSearchSelect = (entry: SearchEntry) => {
    // Keep the selected product name in the input so users can see what they chose.
    setSearchQuery(entry.title);
    setSubmittedSearchQuery('');
    setSelectedProductId(entry.productId);
    setAutoSelectVariantId(entry.variantId);

    // Push ?product=<slug|id> into the URL so the view is bookmarkable.
    const product = productsById[entry.productId];
    const productSlug = product?.slug ?? entry.productId;
    const params = new URLSearchParams(searchParamsString);
    params.set('product', productSlug);
    params.delete('category');
    params.delete('subcategory');
    router.replace(`${pathname}?${params}`, { scroll: false });
  };

  const handleBackToAll = () => {
    setSelectedProductId(null);
    setSearchQuery('');
    setSubmittedSearchQuery('');
    setAutoSelectVariantId(null);

    // Remove the product param and restore a clean URL.
    const params = new URLSearchParams(searchParamsString);
    params.delete('product');
    router.replace(params.toString() ? `${pathname}?${params}` : pathname, {
      scroll: false,
    });
  };

  // ------------------------------------------------------------------
  // Determine view mode
  // ------------------------------------------------------------------

  /** 'product' → single selected product detail view
   *  'search'  → flat grid of search results
   *  'empty'   → no products until the user searches */
  const viewMode =
    selectedProduct !== null ? 'product' : isSearching ? 'search' : 'empty';

  // ------------------------------------------------------------------
  // Render
  // ------------------------------------------------------------------

  const renderMainContent = () => {
    if (isLoadingCatalog) {
      return (
        <div className="rounded-xl border border-dashed border-border bg-white px-4 py-8 text-center text-sm text-muted-foreground">
          {tCatalog('searchPrompt')}
        </div>
      );
    }

    if (catalogError) {
      return (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border bg-white px-4 py-8 text-center text-sm text-muted-foreground">
          <span>{tErrors('generic')}</span>
          <Button
            type="button"
            variant="outline"
            className="h-9 rounded-md px-4 text-xs"
            onClick={() => setReloadToken((prev) => prev + 1)}
          >
            {tCommon('actions.refresh')}
          </Button>
        </div>
      );
    }

    if (categories.length === 0) {
      return (
        <div className="rounded-xl border border-dashed border-border bg-white px-4 py-8 text-center text-sm text-muted-foreground">
          {tCommon('states.empty')}
        </div>
      );
    }

    // ── Single product detail view ──────────────────────────────────
    if (viewMode === 'product' && selectedProduct) {
      return (
        <div className="space-y-4">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleBackToAll}
            className="gap-1.5 rounded-md"
          >
            <ArrowLeft className="size-4" />
            {tCatalog('backToAll')}
          </Button>
          <div className="mx-auto max-w-md">
            <ProductCard
              product={selectedProduct}
              variants={selectedProduct.variants}
              highlight={false}
              autoSelectVariantId={autoSelectVariantId}
              formatPrice={formatPriceLocalized}
              procurementModeEnabled={procurementModeEnabled}
              getCartQuantity={getCartQuantity}
              onAddToCart={handleAddToCart}
              onIncrement={handleIncrement}
              onDecrement={decrement}
              onSetQuantity={handleSetQuantity}
            />
          </div>
        </div>
      );
    }

    // ── Flat search results (searching, no product selected) ────────
    if (viewMode === 'search') {
      if (flatSearchResults.length === 0) {
        return (
          <div className="rounded-xl border border-dashed border-border bg-white px-4 py-8 text-center text-sm text-muted-foreground">
            {tCatalog('searchEmpty')}
          </div>
        );
      }
      return (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {flatSearchResults.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              variants={product.variants}
              highlight={false}
              autoSelectVariantId={
                matchedVariantByProductId.get(product.id) ?? null
              }
              formatPrice={formatPriceLocalized}
              procurementModeEnabled={procurementModeEnabled}
              getCartQuantity={getCartQuantity}
              onAddToCart={handleAddToCart}
              onIncrement={handleIncrement}
              onDecrement={decrement}
              onSetQuantity={handleSetQuantity}
            />
          ))}
        </div>
      );
    }

    return (
      <div className="rounded-xl border border-dashed border-border bg-white px-4 py-8 text-center text-sm text-muted-foreground">
        {tCatalog('searchPrompt')}
      </div>
    );
  };

  return (
    <div className="relative min-h-dvh overflow-x-hidden bg-slate-50 text-foreground">
      <PwaAutoReload />
      <div className="relative">
        <Header
          entries={searchEntries}
          searchQuery={searchQuery}
          onSearchQueryChange={handleSearchQueryChange}
          onSearchSubmit={handleSearchSubmit}
          onSelect={handleSearchSelect}
          formatPrice={formatPriceLocalized}
          getEntryMeta={getEntryMeta}
        />
        <main className="mx-auto flex w-full max-w-6xl flex-col px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-5 md:px-6 md:pt-6">
          {renderMainContent()}
        </main>
      </div>
      {procurementModeEnabled && totalCount > 0 ? (
        <FloatingCartBar
          totalLabel={tCart('total')}
          totalPrice={formatPriceLocalized(totalPrice)}
          itemCount={totalCount}
          cartLabel={tCart('title')}
          onOpenCart={() => setIsCartOpen(true)}
        />
      ) : null}
      <Sheet
        open={procurementModeEnabled && isCartOpen}
        onOpenChange={setIsCartOpen}
      >
        <CartDrawer
          lines={cartLines}
          totalPrice={formatPriceLocalized(totalPrice)}
          formatPrice={formatPriceLocalized}
          onIncrement={handleIncrement}
          onDecrement={decrement}
          onSetQuantity={handleSetQuantity}
          onRemove={removeItem}
          onOrder={handleOrder}
          isOrdering={isOrdering}
        />
      </Sheet>
    </div>
  );
}

export default function AvantechApp() {
  return <AvantechContent />;
}
