import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

export const metadata: Metadata = {
  title: 'Настройки каталога',
};

export default async function PublicCatalogSettingsPage() {
  redirect('/admin/catalog-settings');
}
