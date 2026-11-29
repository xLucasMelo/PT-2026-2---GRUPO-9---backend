import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import type { MulterModuleOptions } from '@nestjs/platform-express';

export const PRODUCT_IMAGES_FIELD = 'images';
export const MAX_PRODUCT_IMAGES = 4;
export const MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024;

const ALLOWED_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const;

type AllowedMimeType = keyof typeof ALLOWED_TYPES;

/** Subconjunto do arquivo entregue pelo multer (memoryStorage) usado aqui. */
export type UploadedImageFile = {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
};

export type ValidatedProductImage = {
  buffer: Buffer;
  mimeType: AllowedMimeType;
  extension: string;
};

/**
 * Opções do multer para o campo de imagens: memória (nada vai para disco),
 * no máximo 4 arquivos de até 5 MB e filtro inicial pelo MIME declarado.
 * O MIME declarado não é confiável — o conteúdo é verificado no pipe abaixo.
 */
export const productImagesMulterOptions: MulterModuleOptions = {
  limits: {
    files: MAX_PRODUCT_IMAGES,
    fileSize: MAX_PRODUCT_IMAGE_BYTES,
    fields: 20,
  },
  fileFilter: (_req, file, callback) => {
    if (file.mimetype in ALLOWED_TYPES) {
      callback(null, true);
      return;
    }
    callback(
      new BadRequestException(
        `Formato de imagem não suportado em "${file.originalname}". Envie JPEG, PNG ou WebP.`,
      ),
      false,
    );
  },
};

/** Identifica o tipo real da imagem pelos bytes iniciais (assinatura). */
export function detectImageType(buffer: Buffer): AllowedMimeType | null {
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return 'image/jpeg';
  }
  if (
    buffer.length >= 8 &&
    buffer
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'image/png';
  }
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

/**
 * Valida as imagens recebidas no servidor (quantidade, tamanho e conteúdo
 * real) e devolve-as normalizadas, na ordem em que foram enviadas.
 */
@Injectable()
export class ProductImagesValidationPipe implements PipeTransform<
  UploadedImageFile[] | undefined,
  ValidatedProductImage[]
> {
  transform(files: UploadedImageFile[] | undefined): ValidatedProductImage[] {
    const list = files ?? [];

    if (list.length > MAX_PRODUCT_IMAGES) {
      throw new BadRequestException(
        `Envie no máximo ${MAX_PRODUCT_IMAGES} imagens por produto.`,
      );
    }

    return list.map((file) => {
      if (!file.buffer || file.size === 0) {
        throw new BadRequestException(
          `A imagem "${file.originalname}" está vazia.`,
        );
      }
      if (file.size > MAX_PRODUCT_IMAGE_BYTES) {
        throw new BadRequestException(
          `A imagem "${file.originalname}" excede o limite de 5 MB.`,
        );
      }

      const mimeType = detectImageType(file.buffer);
      if (!mimeType) {
        throw new BadRequestException(
          `O arquivo "${file.originalname}" não é uma imagem JPEG, PNG ou WebP válida.`,
        );
      }

      return {
        buffer: file.buffer,
        mimeType,
        extension: ALLOWED_TYPES[mimeType],
      };
    });
  }
}
