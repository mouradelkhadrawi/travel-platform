import { BadRequestException } from '@nestjs/common';
import { mkdirSync, unlinkSync, writeFileSync } from 'fs';
import { join } from 'path';
import { randomUUID } from 'crypto';
import { memoryStorage } from 'multer';
import type { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface';

/**
 * GEN-08 shared media-upload rule: JPG or PNG, max 5 MB each, max 5 images per post /
 * activity / hotel, 1 logo per airline. Stored on the server, served by URL (/uploads/...).
 *
 * Usage in a controller:
 *   @Post(':id/images')
 *   @ApiConsumes('multipart/form-data') @ApiBody(IMAGE_UPLOAD_BODY)
 *   @UseInterceptors(FileInterceptor('file', IMAGE_UPLOAD_OPTIONS))
 *   upload(@UploadedFile() file: Express.Multer.File) { const url = saveImage(file, 'posts'); ... }
 * and check the item's current image count against MAX_IMAGES_PER_ITEM before saving.
 */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_IMAGES_PER_ITEM = 5;
export const UPLOAD_ROOT = process.env.UPLOAD_DIR ?? 'uploads';

export const IMAGE_UPLOAD_OPTIONS: MulterOptions = {
  storage: memoryStorage(), // keep in memory, validate the bytes, then write to disk
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
};

/** Swagger body so the "Try it out" button shows a file picker. */
export const IMAGE_UPLOAD_BODY = {
  schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } }, required: ['file'] },
};

/**
 * Checks the real file signature ("magic bytes"), not just the extension or the
 * Content-Type header, which the client controls.
 */
function detectType(buf: Buffer): 'jpg' | 'png' | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  return null;
}

/** Validates and stores an uploaded image; returns its public URL path, e.g. "/uploads/posts/abc.png". */
export function saveImage(file: Express.Multer.File | undefined, folder: string): string {
  if (!file) throw new BadRequestException({ message: 'No file uploaded', details: ['file'] });
  if (file.size > MAX_IMAGE_BYTES) throw new BadRequestException('Image must be at most 5 MB');
  const type = detectType(file.buffer);
  if (!type) throw new BadRequestException('Only JPG or PNG images are allowed');
  const dir = join(UPLOAD_ROOT, folder);
  mkdirSync(dir, { recursive: true });
  const name = `${randomUUID()}.${type}`;
  writeFileSync(join(dir, name), file.buffer);
  return `/uploads/${folder}/${name}`;
}

/** Deletes a file previously returned by saveImage (ignores missing files). */
export function deleteImage(url: string | undefined) {
  if (!url?.startsWith('/uploads/')) return;
  try {
    unlinkSync(join(UPLOAD_ROOT, url.slice('/uploads/'.length)));
  } catch {
    /* already gone */
  }
}
