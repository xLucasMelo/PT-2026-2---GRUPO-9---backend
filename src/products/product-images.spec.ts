import { BadRequestException } from '@nestjs/common';
import {
  MAX_PRODUCT_IMAGE_BYTES,
  ProductImagesValidationPipe,
  detectImageType,
  type UploadedImageFile,
} from './product-images';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const WEBP = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from('WEBPVP8 '),
]);

function file(buffer: Buffer, overrides: Partial<UploadedImageFile> = {}) {
  return {
    originalname: 'foto',
    mimetype: 'image/png',
    size: buffer.length,
    buffer,
    ...overrides,
  };
}

describe('detectImageType', () => {
  it('reconhece JPEG, PNG e WebP pela assinatura', () => {
    expect(detectImageType(JPEG)).toBe('image/jpeg');
    expect(detectImageType(PNG)).toBe('image/png');
    expect(detectImageType(WEBP)).toBe('image/webp');
  });

  it('rejeita conteúdo que não é imagem permitida', () => {
    expect(detectImageType(Buffer.from('<svg></svg>'))).toBeNull();
    expect(detectImageType(Buffer.from('GIF89a'))).toBeNull();
    expect(detectImageType(Buffer.alloc(0))).toBeNull();
  });
});

describe('ProductImagesValidationPipe', () => {
  const pipe = new ProductImagesValidationPipe();

  it('aceita ausência de imagens', () => {
    expect(pipe.transform(undefined)).toEqual([]);
  });

  it('normaliza tipo e extensão pelo conteúdo, preservando a ordem', () => {
    const result = pipe.transform([
      file(WEBP, { mimetype: 'image/png' }),
      file(JPEG),
    ]);
    expect(result.map((image) => [image.mimeType, image.extension])).toEqual([
      ['image/webp', 'webp'],
      ['image/jpeg', 'jpg'],
    ]);
  });

  it('rejeita arquivo com MIME de imagem mas conteúdo inválido', () => {
    expect(() =>
      pipe.transform([file(Buffer.from('not an image'), { mimetype: 'image/jpeg' })]),
    ).toThrow(BadRequestException);
  });

  it('rejeita mais de 4 imagens, arquivo vazio e arquivo acima de 5 MB', () => {
    expect(() => pipe.transform(Array.from({ length: 5 }, () => file(PNG)))).toThrow(
      BadRequestException,
    );
    expect(() => pipe.transform([file(Buffer.alloc(0))])).toThrow(
      BadRequestException,
    );
    expect(() =>
      pipe.transform([file(PNG, { size: MAX_PRODUCT_IMAGE_BYTES + 1 })]),
    ).toThrow(BadRequestException);
  });
});
