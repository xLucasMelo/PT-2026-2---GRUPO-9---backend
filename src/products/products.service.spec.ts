import { BadRequestException, ForbiddenException, InternalServerErrorException } from '@nestjs/common';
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
  const productUpdate = jest.fn(async (args: { data: object }) => ({
    id: 1,
    ...args.data,
  }));
  const productDelete = jest.fn(async () => ({ id: 1 }));
  const existingProduct = {
    id: 1,
    storeId: dto.storeId,
    images: [
      { id: 11, imageUrl: 'https://x.supabase.co/storage/v1/object/public/product-images/stores/7/products/a.jpg', order: 0 },
      { id: 12, imageUrl: 'https://x.supabase.co/storage/v1/object/public/product-images/stores/7/products/b.png', order: 1 },
    ],
  };
  const prisma = {
    store: { findUnique: jest.fn(async () => ({ userId: storeOwnerId })) },
    category: { findUnique: jest.fn(async () => ({ id: dto.categoryId })) },
    product: {
      create: productCreate,
      update: productUpdate,
      delete: productDelete,
      findUnique: jest.fn(async () => existingProduct),
    },
  };
  const upload = jest.fn(async (path: string) => ({
    path,
    publicUrl: `https://cdn.test/${path}`,
  }));
  const removeQuietly = jest.fn(async (_paths: string[]) => undefined);
  const pathFromPublicUrl = (url: string) =>
    url.split('/product-images/')[1] ?? null;
  const storage = { upload, removeQuietly, pathFromPublicUrl };
  const service = new ProductsService(
    prisma as unknown as PrismaService,
    storage as unknown as SupabaseStorageService,
  );
  return { service, productCreate, productUpdate, productDelete, upload, removeQuietly };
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

describe('ProductsService.update', () => {
  it('sem imageLayout mantém as imagens e não acessa o Storage', async () => {
    const { service, productUpdate, upload, removeQuietly } = setup();
    await service.update(1, 10, { name: 'Novo' });
    const data = productUpdate.mock.calls[0][0].data;
    expect(data).toEqual({ name: 'Novo' });
    expect(upload).not.toHaveBeenCalled();
    expect(removeQuietly).not.toHaveBeenCalled();
  });

  it('reordena, adiciona nova imagem e apaga do Storage só a descartada', async () => {
    const { service, productUpdate, upload, removeQuietly } = setup();
    await service.update(1, 10, { imageLayout: '12,new' }, [image('jpg')]);

    const newPath = upload.mock.calls[0][0];
    expect(newPath).toMatch(/^stores\/7\/products\/[0-9a-f-]{36}\.jpg$/);
    const data = productUpdate.mock.calls[0][0].data as {
      images: { deleteMany: object; create: { imageUrl: string; order: number }[] };
    };
    expect(data.images.deleteMany).toEqual({});
    expect(data.images.create).toEqual([
      { imageUrl: expect.stringContaining('/b.png'), order: 0 },
      { imageUrl: `https://cdn.test/${newPath}`, order: 1 },
    ]);
    expect(removeQuietly).toHaveBeenCalledWith(['stores/7/products/a.jpg']);
  });

  it('imageLayout vazio remove todas as imagens', async () => {
    const { service, productUpdate, removeQuietly } = setup();
    await service.update(1, 10, { imageLayout: '' });
    const data = productUpdate.mock.calls[0][0].data as {
      images: { create: unknown[] };
    };
    expect(data.images.create).toEqual([]);
    expect(removeQuietly).toHaveBeenCalledWith([
      'stores/7/products/a.jpg',
      'stores/7/products/b.png',
    ]);
  });

  it('rejeita ids de outro produto, repetidos ou contagem de "new" divergente', async () => {
    const { service, upload, productUpdate } = setup();
    await expect(service.update(1, 10, { imageLayout: '99' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.update(1, 10, { imageLayout: '11,11' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.update(1, 10, { imageLayout: 'new' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.update(1, 10, {}, [image('png')])).rejects.toBeInstanceOf(BadRequestException);
    expect(upload).not.toHaveBeenCalled();
    expect(productUpdate).not.toHaveBeenCalled();
  });

  it('não altera imagens de produto de outra loja', async () => {
    const { service, upload } = setup(99);
    await expect(service.update(1, 10, { imageLayout: 'new' }, [image('jpg')])).rejects.toBeInstanceOf(ForbiddenException);
    expect(upload).not.toHaveBeenCalled();
  });

  it('se o banco falhar, apaga as novas e mantém as antigas no Storage', async () => {
    const { service, productUpdate, upload, removeQuietly } = setup();
    productUpdate.mockImplementationOnce(async () => { throw new Error('db'); });
    await expect(service.update(1, 10, { imageLayout: 'new' }, [image('jpg')])).rejects.toThrow('db');
    expect(removeQuietly).toHaveBeenCalledTimes(1);
    expect(removeQuietly).toHaveBeenCalledWith([upload.mock.calls[0][0]]);
  });
});

describe('ProductsService.remove', () => {
  it('apaga do Storage as imagens do produto depois de excluir no banco', async () => {
    const { service, productDelete, removeQuietly } = setup();
    await service.remove(1, 10);
    expect(productDelete).toHaveBeenCalledWith({ where: { id: 1 } });
    expect(removeQuietly).toHaveBeenCalledWith([
      'stores/7/products/a.jpg',
      'stores/7/products/b.png',
    ]);
  });

  it('não apaga imagens se a exclusão no banco falhar', async () => {
    const { service, productDelete, removeQuietly } = setup();
    productDelete.mockImplementationOnce(async () => { throw new Error('db'); });
    await expect(service.remove(1, 10)).rejects.toThrow('db');
    expect(removeQuietly).not.toHaveBeenCalled();
  });

  it('não exclui produto de outra loja', async () => {
    const { service, productDelete, removeQuietly } = setup(99);
    await expect(service.remove(1, 10)).rejects.toBeInstanceOf(ForbiddenException);
    expect(productDelete).not.toHaveBeenCalled();
    expect(removeQuietly).not.toHaveBeenCalled();
  });
});
