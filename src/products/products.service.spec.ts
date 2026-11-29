import { ForbiddenException, InternalServerErrorException } from '@nestjs/common';
import { jest } from '@jest/globals';
import type { PrismaService } from '../prisma/prisma.service';
import type { SupabaseStorageService } from '../storage/supabase-storage.service';
import type { ValidatedProductImage } from './product-images';
import type { ProductsService as ProductsServiceType } from './products.service';

// O client Prisma gerado usa imports ".js" que a configuração atual do Jest
// não resolve; o teste usa um Prisma simulado, então o módulo é substituído
// antes de carregar o service.
jest.unstable_mockModule('../prisma/prisma.service', () => ({
  PrismaService: class PrismaService {},
}));
let ProductsService: typeof ProductsServiceType;
beforeAll(async () => {
  const servicePath = './products.service';
  ({ ProductsService } = (await import(servicePath)) as {
    ProductsService: typeof ProductsServiceType;
  });
});

const dto = {
  name: 'Camiseta',
  description: 'Algodão',
  price: 59.9,
  stock: 3,
  categoryId: 2,
  storeId: 7,
};

const image = (extension: string): ValidatedProductImage => ({
  buffer: Buffer.from([1, 2, 3]),
  mimeType: extension === 'png' ? 'image/png' : 'image/jpeg',
  extension,
});

function setup(storeOwnerId = 10) {
  const productCreate = jest.fn(async (args: { data: object }) => ({
    id: 1,
    ...args.data,
  }));
  const prisma = {
    store: { findUnique: jest.fn(async () => ({ userId: storeOwnerId })) },
    category: { findUnique: jest.fn(async () => ({ id: dto.categoryId })) },
    product: { create: productCreate },
  };
  const upload = jest.fn(async (path: string) => ({
    path,
    publicUrl: `https://cdn.test/${path}`,
  }));
  const removeQuietly = jest.fn(async (_paths: string[]) => undefined);
  const storage = { upload, removeQuietly };
  const service = new ProductsService(
    prisma as unknown as PrismaService,
    storage as unknown as SupabaseStorageService,
  );
  return { service, productCreate, upload, removeQuietly };
}

describe('ProductsService.create', () => {
  it('cria produto sem imagens sem acessar o Storage', async () => {
    const { service, productCreate, upload } = setup();
    await service.create(10, dto);
    expect(upload).not.toHaveBeenCalled();
    expect(productCreate.mock.calls[0][0].data).not.toHaveProperty('images');
  });

  it('não envia imagens quando o usuário não é dono da loja', async () => {
    const { service, upload } = setup(99);
    await expect(service.create(10, dto, [image('jpg')])).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(upload).not.toHaveBeenCalled();
  });

  it('envia com caminho gerado no servidor e grava URLs na ordem', async () => {
    const { service, productCreate, upload } = setup();
    await service.create(10, dto, [image('jpg'), image('png')]);

    const paths = upload.mock.calls.map((call) => call[0]);
    for (const path of paths) {
      expect(path).toMatch(
        /^stores\/7\/products\/[0-9a-f-]{36}\.(jpg|png)$/,
      );
    }
    expect(new Set(paths).size).toBe(2);

    const data = productCreate.mock.calls[0][0].data as {
      images: { create: { imageUrl: string; order: number }[] };
    };
    expect(data.images.create).toEqual([
      { imageUrl: `https://cdn.test/${paths[0]}`, order: 0 },
      { imageUrl: `https://cdn.test/${paths[1]}`, order: 1 },
    ]);
  });

  it('remove uploads já concluídos se outro upload falhar', async () => {
    const { service, upload, removeQuietly, productCreate } = setup();
    upload.mockImplementationOnce(async (path: string) => ({
      path,
      publicUrl: 'ok',
    }));
    upload.mockImplementationOnce(async () => {
      throw new InternalServerErrorException('falhou');
    });

    await expect(
      service.create(10, dto, [image('jpg'), image('png')]),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(removeQuietly).toHaveBeenCalledWith([upload.mock.calls[0][0]]);
    expect(productCreate).not.toHaveBeenCalled();
  });

  it('remove do Storage os arquivos enviados se o banco falhar', async () => {
    const { service, upload, removeQuietly, productCreate } = setup();
    const dbError = new Error('db down');
    productCreate.mockImplementationOnce(async () => {
      throw dbError;
    });

    await expect(service.create(10, dto, [image('jpg')])).rejects.toBe(dbError);
    expect(removeQuietly).toHaveBeenCalledWith([upload.mock.calls[0][0]]);
  });
});
