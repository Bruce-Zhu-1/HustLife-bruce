import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { env } from '../env.js';

export interface StorageAdapter {
  readonly driver: 'local' | 'supabase';
  saveBase64(filename: string, base64Data: string, mimeType: string): Promise<{ url: string; key: string }>;
}

class LocalDiskStorageAdapter implements StorageAdapter {
  readonly driver = 'local' as const;

  constructor(private readonly dir: string) {
    fs.mkdirSync(dir, { recursive: true });
  }

  async saveBase64(filename: string, base64Data: string): Promise<{ url: string; key: string }> {
    const ext = path.extname(filename) || '.bin';
    const key = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
    const clean = base64Data.replace(/^data:[^;]+;base64,/, '');
    fs.writeFileSync(path.join(this.dir, key), Buffer.from(clean, 'base64'));
    return { key, url: `/uploads/${key}` };
  }
}

class SupabaseStorageAdapter implements StorageAdapter {
  readonly driver = 'supabase' as const;

  async saveBase64(filename: string, base64Data: string, mimeType: string): Promise<{ url: string; key: string }> {
    const ext = path.extname(filename) || '.bin';
    const key = `uploads/${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
    const clean = base64Data.replace(/^data:[^;]+;base64,/, '');
    const body = Buffer.from(clean, 'base64');

    const uploadUrl = `${env.SUPABASE_URL}/storage/v1/object/${env.SUPABASE_STORAGE_BUCKET}/${key}`;
    const res = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        'Content-Type': mimeType,
      },
      body,
    });
    if (!res.ok) {
      throw new Error(`Supabase Storage 上传失败: ${res.status}`);
    }
    return {
      key,
      url: `${env.SUPABASE_URL}/storage/v1/object/public/${env.SUPABASE_STORAGE_BUCKET}/${key}`,
    };
  }
}

export const storageAdapter: StorageAdapter =
  env.STORAGE_DRIVER === 'supabase' && env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
    ? new SupabaseStorageAdapter()
    : new LocalDiskStorageAdapter(env.LOCAL_UPLOAD_DIR);
