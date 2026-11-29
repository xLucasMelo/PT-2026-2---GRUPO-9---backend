import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import type { MulterModuleOptions } from '@nestjs/platform-express';

export const STORE_IMAGE_FIELD_NAMES = ['profileImage', 'logoImage', 'bannerImage'] as const;
export type StoreImageField = (typeof STORE_IMAGE_FIELD_NAMES)[number];
export const STORE_IMAGE_FIELDS = STORE_IMAGE_FIELD_NAMES.map((name) => ({ name, maxCount: 1 }));
export const MAX_STORE_IMAGE_BYTES = 5 * 1024 * 1024;

const rasterTypes = ['image/jpeg', 'image/png', 'image/webp'] as const;
const acceptedTypes = [...rasterTypes, 'image/svg+xml'];

export type UploadedStoreImage = {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
};

export type ValidatedStoreImage = {
  buffer: Buffer;
  mimeType: string;
  extension: string;
};

export type UploadedStoreImages = Partial<Record<StoreImageField, UploadedStoreImage[]>>;
export type ValidatedStoreImages = Partial<Record<StoreImageField, ValidatedStoreImage>>;

export const storeImagesMulterOptions: MulterModuleOptions = {
  limits: { files: STORE_IMAGE_FIELD_NAMES.length, fileSize: MAX_STORE_IMAGE_BYTES, fields: 10 },
  fileFilter: (_request, file, callback) => {
    if (acceptedTypes.includes(file.mimetype as (typeof acceptedTypes)[number])) {
      callback(null, true);
      return;
    }
    callback(new BadRequestException(`Formato inválido para a imagem "${file.originalname}".`), false);
  },
};

function rasterTypeFromBuffer(buffer: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

function isSafeSvg(buffer: Buffer): boolean {
  const svg = buffer.toString('utf8');
  return /<svg\b/i.test(svg)
    && !/<\s*(script|foreignObject)\b/i.test(svg)
    && !/\bon[a-z]+\s*=/i.test(svg)
    && !/(href|xlink:href)\s*=\s*["']\s*(https?:|\/\/|javascript:|data:)/i.test(svg)
    && !/url\s*\(/i.test(svg);
}

@Injectable()
export class StoreImagesValidationPipe implements PipeTransform<UploadedStoreImages | undefined, ValidatedStoreImages> {
  transform(files: UploadedStoreImages | undefined): ValidatedStoreImages {
    const validated: ValidatedStoreImages = {};
    for (const field of STORE_IMAGE_FIELD_NAMES) {
      const received = files?.[field] ?? [];
      if (received.length > 1) throw new BadRequestException(`Envie no máximo uma imagem para ${field}.`);
      const file = received[0];
      if (!file) continue;
      if (!file.buffer?.length || file.size === 0) throw new BadRequestException(`A imagem "${file.originalname}" está vazia.`);
      if (file.size > MAX_STORE_IMAGE_BYTES) throw new BadRequestException(`A imagem "${file.originalname}" excede o limite de 5 MB.`);

      if (field === 'logoImage' && file.mimetype === 'image/svg+xml') {
        if (!isSafeSvg(file.buffer)) throw new BadRequestException('O SVG da logo contém conteúdo não permitido ou é inválido.');
        validated[field] = { buffer: file.buffer, mimeType: 'image/svg+xml', extension: 'svg' };
        continue;
      }

      const actualType = rasterTypeFromBuffer(file.buffer);
      if (!actualType || actualType !== file.mimetype || !rasterTypes.includes(actualType)) {
        throw new BadRequestException(`O conteúdo da imagem "${file.originalname}" não corresponde ao formato informado.`);
      }
      const extension = actualType === 'image/jpeg' ? 'jpg' : actualType === 'image/png' ? 'png' : 'webp';
      validated[field] = { buffer: file.buffer, mimeType: actualType, extension };
    }
    return validated;
  }
}
