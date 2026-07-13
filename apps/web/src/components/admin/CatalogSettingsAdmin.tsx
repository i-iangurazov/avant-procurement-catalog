'use client';

import Link from 'next/link';
import { ArrowLeft, ExternalLink, FileText, ShoppingCart } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AdminPageShell } from './admin-ui';
import type { CatalogSettings } from '@/lib/catalogSettings';

type Props = {
  initialSettings: CatalogSettings;
};

export default function CatalogSettingsAdmin({ initialSettings }: Props) {
  const procurementModeEnabled = initialSettings.procurementModeEnabled;

  return (
    <AdminPageShell
      title="Настройки каталога"
      subtitle="Управление публичным каталогом и экспортом товарной базы."
      actions={
        <Button asChild variant="outline" className="rounded-md">
          <Link href="/">
            <ArrowLeft className="size-4" />
            <span>Назад в каталог</span>
          </Link>
        </Button>
      }
    >
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr),360px]">
        <section className="rounded-xl border border-border bg-white p-5 shadow-sm">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                <ShoppingCart className="size-5" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-foreground">
                  Режим закупок
                </h2>
                <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
                  В этой отдельной копии режим закупок включен постоянно: в
                  публичном каталоге всегда доступны добавление товаров, нижняя
                  корзина и отправка заявки менеджеру.
                </p>
              </div>
            </div>
            <div className="rounded-md border border-primary/20 bg-primary/10 px-3 py-2 text-sm font-semibold text-primary">
              Всегда включено
            </div>
          </div>
          <div className="mt-5 flex items-center gap-2 text-sm">
            <span
              className={
                procurementModeEnabled
                  ? 'font-semibold text-primary'
                  : 'text-muted-foreground'
              }
            >
              {procurementModeEnabled
                ? 'Включено для всех пользователей'
                : 'Требуется миграция настроек'}
            </span>
          </div>
        </section>

        <section className="rounded-xl border border-border bg-white p-5 shadow-sm">
          <div className="space-y-4">
            <div className="flex gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-md bg-brandTint/30 text-foreground">
                <FileText className="size-5" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-foreground">
                  Экспорт PDF
                </h2>
                <p className="text-sm leading-6 text-muted-foreground">
                  Сформировать клиентский каталог со всеми активными товарами,
                  фото, описаниями и ценами.
                </p>
              </div>
            </div>
            <Button asChild className="w-full rounded-md">
              <a
                href="/catalog-settings/print?print=1"
                target="_blank"
                rel="noreferrer"
              >
                <FileText className="size-4" />
                <span>Экспортировать в PDF</span>
                <ExternalLink className="size-4" />
              </a>
            </Button>
          </div>
        </section>
      </div>
    </AdminPageShell>
  );
}
