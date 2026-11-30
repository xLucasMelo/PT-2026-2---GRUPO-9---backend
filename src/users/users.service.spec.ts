import { ConflictException } from '@nestjs/common';
import { jest } from '@jest/globals';
import type { UsersService as UsersServiceType } from './users.service';

// O client Prisma gerado usa imports ".js" que a configuração atual do Jest
// não resolve; os testes usam um Prisma simulado.
jest.unstable_mockModule('../prisma/prisma.service', () => ({
  PrismaService: class PrismaService {},
}));

let UsersService: typeof UsersServiceType;
beforeAll(async () => {
  const servicePath = './users.service';
  ({ UsersService } = (await import(servicePath)) as { UsersService: typeof UsersServiceType });
});

const user = {
  id: 1, name: 'Maria', username: 'maria', email: 'maria@exemplo.com', passwordHash: 'x',
  profilePictureUrl: null, createdAt: new Date(), updatedAt: new Date(),
};

function setup(emailOwner: { id: number } | null) {
  const update = jest.fn(async ({ data }: { data: object }) => ({ ...user, ...data }));
  const findFirst = jest.fn(async () => emailOwner);
  const prisma = { user: { findUnique: jest.fn(async () => user), findFirst, update } };
  const service = new UsersService(prisma as never, { removeQuietly: jest.fn() } as never);
  return { service, update, findFirst };
}

describe('UsersService.update (e-mail)', () => {
  it('altera o e-mail quando não está em uso por outra conta', async () => {
    const { service, update, findFirst } = setup(null);
    const result = await service.update(1, { email: 'maria.nova@exemplo.com' });
    expect(findFirst).toHaveBeenCalledWith({
      where: { email: 'maria.nova@exemplo.com', NOT: { id: 1 } },
      select: { id: true },
    });
    expect(update.mock.calls[0][0].data).toEqual({ email: 'maria.nova@exemplo.com' });
    expect(result.email).toBe('maria.nova@exemplo.com');
  });

  it('recusa e-mail que já pertence a outra conta', async () => {
    const { service, update } = setup({ id: 2 });
    await expect(service.update(1, { email: 'outro@exemplo.com' })).rejects.toBeInstanceOf(ConflictException);
    expect(update).not.toHaveBeenCalled();
  });
});
