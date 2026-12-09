import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';

import type { SettingKey } from './settings.constants';

export async function findSettingValue(key: SettingKey): Promise<unknown> {
  const row = await prisma.setting.findUnique({ where: { key } });
  return row?.value ?? null;
}

export async function saveSettingValue(
  key: SettingKey,
  value: Prisma.InputJsonValue,
): Promise<void> {
  await prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
}
