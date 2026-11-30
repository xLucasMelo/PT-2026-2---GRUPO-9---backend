import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { jest } from '@jest/globals';
import type { StoresService as StoresServiceType } from './stores.service';

// O client Prisma gerado usa imports ".js" que a configuração atual do Jest
// não resolve; os testes usam um Prisma simulado.
jest.unstable_mockModule('../prisma/prisma.service', () => ({
  PrismaService: class PrismaService {},
}));

let StoresService: typeof StoresServiceType;
beforeAll(async () => {
  const servicePath = './stores.service';
  ({ StoresService } = (await import(servicePath)) as { StoresService: typeof StoresServiceType });
});

const PUBLIC = 'https://x.supabase.co/storage/v1/object/public/product-images/';

function setup(store: unknown) {
  const productDeleteMany = jest.fn(() => 'deleteMany-op');
  const storeDelete = jest.fn(() => 'delete-op');
  const transaction = jest.fn(async (ops: unknown[]) => ops);
  const prisma = {
    store: { findUnique: jest.fn(async () => store), delete: storeDelete },
    product: { deleteMany: productDeleteMany },
    $transaction: transaction,
  };
  const removeQuietly = jest.fn(async (_paths: string[]) => undefined);
  const storage = { removeQuietly, productImagesBucket: 'product-images' };
  const service = new StoresService(prisma as never, storage as never);
  return { service, productDeleteMany, storeDelete, transaction, removeQuietly };
}

describe('StoresService.remove', () => {
  it('exclui produtos e loja numa transação e limpa as imagens do Storage', async () => {
    const ctx = setup({
      userId: 10,
      logoUrl: `${PUBLIC}stores/3/branding/logo.png`,
      bannerUrl: null,
      stickerUrl: 'https://outro-site.com/externo.png',
      products: [{ images: [{ imageUrl: `${PUBLIC}stores/3/products/a.jpg` }] }, { images: [] }],
    });

    await expect(ctx.service.remove(10, 3)).resolves.toEqual({ message: 'Loja excluída com sucesso.' });
    expect(ctx.productDeleteMany).toHaveBeenCalledWith({ where: { storeId: 3 } });
    expect(ctx.storeDelete).toHaveBeenCalledWith({ where: { id: 3 } });
    expect(ctx.transaction).toHaveBeenCalledWith(['deleteMany-op', 'delete-op']);
    // URL externa é ignorada.
    expect(ctx.removeQuietly).toHaveBeenCalledWith(['stores/3/branding/logo.png', 'stores/3/products/a.jpg']);
  });

  it('não exclui loja de outro usuário', async () => {
    const ctx = setup({ userId: 99, logoUrl: null, bannerUrl: null, stickerUrl: null, products: [] });
    await expect(ctx.service.remove(10, 3)).rejects.toBeInstanceOf(ForbiddenException);
    expect(ctx.transaction).not.toHaveBeenCalled();
    expect(ctx.removeQuietly).not.toHaveBeenCalled();
  });

  it('retorna 404 para loja inexistente', async () => {
    const ctx = setup(null);
    await expect(ctx.service.remove(10, 3)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('não apaga imagens se o banco falhar', async () => {
    const ctx = setup({ userId: 10, logoUrl: `${PUBLIC}x.png`, bannerUrl: null, stickerUrl: null, products: [] });
    ctx.transaction.mockImplementationOnce(async () => { throw new Error('db'); });
    await expect(ctx.service.remove(10, 3)).rejects.toThrow('db');
    expect(ctx.removeQuietly).not.toHaveBeenCalled();
  });
});
