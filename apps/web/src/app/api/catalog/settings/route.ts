import { NextResponse } from 'next/server';
import { getCatalogSettings } from '@/lib/catalogSettings';

export const runtime = 'nodejs';

export async function GET() {
  const settings = await getCatalogSettings();
  return NextResponse.json(settings, {
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function PATCH() {
  return NextResponse.json(
    { message: 'Procurement mode is always enabled.' },
    { status: 405 },
  );
}
