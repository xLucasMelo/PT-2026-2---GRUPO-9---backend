import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import type { MulterModuleOptions } from '@nestjs/platform-express';

export const MAX_PROFILE_IMAGE_BYTES = 5 * 1024 * 1024;
const acceptedTypes = ['image/jpeg', 'image/png', 'image/webp'] as const;

export type UploadedProfileImage = {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
};

export type ValidatedProfileImage = {
  buffer: Buffer;
  mimeType: string;
  extension: string;
};

export const profileImageMulterOptions: MulterModuleOptions = {
  limits: { files: 1, fileSize: MAX_PROFILE_IMAGE_BYTES, fields: 10 },
  fileFilter: (_request, file, callback) => {
    if (acceptedTypes.includes(file.mimetype as (typeof acceptedTypes)[number])) {
      callback(null, true);
      return;
    }
    callback(new BadRequestException('Use uma imagem JPEG, PNG ou WebP para a foto de perfil.'), false);
  },
};

function detectImageType(buffer: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

@Injectable()
export class ProfileImageValidationPipe implements PipeTransform<UploadedProfileImage | undefined, ValidatedProfileImage | undefined> {
  transform(file: UploadedProfileImage | undefined): ValidatedProfileImage | undefined {
    if (!file) return undefined;
    if (!file.buffer?.length || file.size === 0) throw new BadRequestException('A imagem está vazia.');
    if (file.size > MAX_PROFILE_IMAGE_BYTES) throw new BadRequestException('A imagem excede o limite de 5 MB.');
    const mimeType = detectImageType(file.buffer);
    if (!mimeType || mimeType !== file.mimetype) throw new BadRequestException('O conteúdo do arquivo não corresponde a uma imagem JPEG, PNG ou WebP válida.');
    const extension = mimeType === 'image/jpeg' ? 'jpg' : mimeType === 'image/png' ? 'png' : 'webp';
    return { buffer: file.buffer, mimeType, extension };
  }
}
