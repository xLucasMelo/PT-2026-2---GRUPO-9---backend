import { BadRequestException } from '@nestjs/common';
import { jest } from '@jest/globals';
import * as bcrypt from 'bcrypt';
import type { AuthService as AuthServiceType } from './auth.service';

// O client Prisma gerado usa imports ".js" que a configuração atual do Jest
// não resolve; os testes usam um Prisma simulado.
jest.unstable_mockModule('../prisma/prisma.service', () => ({
  PrismaService: class PrismaService {},
}));
jest.unstable_mockModule('../users/users.service', () => ({
  UsersService: class UsersService {},
}));

let AuthService: typeof AuthServiceType;
let hashResetToken: (token: string) => string;
beforeAll(async () => {
  const servicePath = './auth.service';
  ({ AuthService, hashResetToken } = (await import(servicePath)) as {
    AuthService: typeof AuthServiceType;
    hashResetToken: (token: string) => string;
  });
});

type ResetRow = {
  id: number;
  userId: number;
  tokenHash: string;
  expiresAt: Date;
  used: boolean;
};

function setup(options: { env?: Record<string, string> } = {}) {
  const users = [{ id: 1, email: 'maria@exemplo.com', passwordHash: 'hash-antigo' }];
  const resets: ResetRow[] = [];

  const passwordReset = {
    updateMany: jest.fn(async ({ where, data }: { where: Partial<ResetRow> & { expiresAt?: { gt: Date } }; data: Partial<ResetRow> }) => {
      let count = 0;
      for (const row of resets) {
        const matches =
          (where.id === undefined || row.id === where.id) &&
          (where.userId === undefined || row.userId === where.userId) &&
          (where.used === undefined || row.used === where.used) &&
          (where.expiresAt === undefined || row.expiresAt > where.expiresAt.gt);
        if (matches) {
          Object.assign(row, data);
          count++;
        }
      }
      return { count };
    }),
    create: jest.fn(async ({ data }: { data: Omit<ResetRow, 'id' | 'used'> }) => {
      const row = { id: resets.length + 1, used: false, ...data };
      resets.push(row);
      return row;
    }),
    findUnique: jest.fn(async ({ where }: { where: { tokenHash: string } }) =>
      resets.find((row) => row.tokenHash === where.tokenHash) ?? null),
  };
  const user = {
    findUnique: jest.fn(async ({ where }: { where: { email: string } }) =>
      users.find((u) => u.email === where.email) ?? null),
    update: jest.fn(async ({ where, data }: { where: { id: number }; data: { passwordHash: string } }) => {
      const found = users.find((u) => u.id === where.id)!;
      found.passwordHash = data.passwordHash;
      return found;
    }),
  };
  const prisma = {
    user,
    passwordReset,
    $transaction: jest.fn(async (arg: unknown) =>
      typeof arg === 'function'
        ? (arg as (tx: unknown) => Promise<unknown>)({ user, passwordReset })
        : Promise.all(arg as Promise<unknown>[])),
  };

  const sendPasswordResetLink = jest.fn(async (_to: string, _link: string, _minutes: number) => undefined);
  const env = options.env ?? { FRONT_URL: 'https://stock.example/' };
  const config = { get: (key: string) => env[key] };

  const service = new AuthService(
    {} as never,
    {} as never,
    prisma as never,
    { sendPasswordResetLink } as never,
    config as never,
  );
  return { service, users, resets, sendPasswordResetLink, passwordReset };
}

const GENERIC = 'Se o e-mail informado estiver cadastrado, você receberá um link para redefinir sua senha.';

function tokenFromLink(link: string) {
  return new URL(link).searchParams.get('token')!;
}

describe('AuthService.forgotPassword', () => {
  it('envia o link ao e-mail informado e guarda só o hash do token', async () => {
    const { service, resets, sendPasswordResetLink } = setup();
    const result = await service.forgotPassword({ email: '  Maria@Exemplo.com ' });

    expect(result.message).toBe(GENERIC);
    expect(sendPasswordResetLink).toHaveBeenCalledTimes(1);
    const [to, link, minutes] = sendPasswordResetLink.mock.calls[0];
    expect(to).toBe('maria@exemplo.com');
    expect(minutes).toBe(30);
    expect(link).toMatch(/^https:\/\/stock\.example\/redefinir-senha\?token=[a-f0-9]{64}$/);

    const token = tokenFromLink(link);
    expect(resets).toHaveLength(1);
    expect(resets[0].tokenHash).toBe(hashResetToken(token));
    expect(resets[0].tokenHash).not.toBe(token);
    const minutesLeft = (resets[0].expiresAt.getTime() - Date.now()) / 60000;
    expect(minutesLeft).toBeGreaterThan(29);
    expect(minutesLeft).toBeLessThanOrEqual(30);
  });

  it('responde a mesma mensagem e não envia nada para e-mail não cadastrado', async () => {
    const { service, resets, sendPasswordResetLink } = setup();
    const result = await service.forgotPassword({ email: 'ninguem@exemplo.com' });
    expect(result.message).toBe(GENERIC);
    expect(sendPasswordResetLink).not.toHaveBeenCalled();
    expect(resets).toHaveLength(0);
  });

  it('invalida o link anterior ao gerar um novo', async () => {
    const { service, resets } = setup();
    await service.forgotPassword({ email: 'maria@exemplo.com' });
    await service.forgotPassword({ email: 'maria@exemplo.com' });
    expect(resets.map((row) => row.used)).toEqual([true, false]);
  });

  it('mantém a resposta genérica mesmo se o envio do e-mail falhar', async () => {
    const { service, sendPasswordResetLink } = setup();
    sendPasswordResetLink.mockImplementationOnce(async () => { throw new Error('smtp'); });
    await expect(service.forgotPassword({ email: 'maria@exemplo.com' })).resolves.toEqual({ message: GENERIC });
  });

  it('em produção sem FRONT_URL não gera link', async () => {
    const { service, resets, sendPasswordResetLink } = setup({ env: { NODE_ENV: 'production' } });
    await expect(service.forgotPassword({ email: 'maria@exemplo.com' })).resolves.toEqual({ message: GENERIC });
    expect(resets).toHaveLength(0);
    expect(sendPasswordResetLink).not.toHaveBeenCalled();
  });
});

describe('AuthService.resetPassword', () => {
  async function solicitarToken(ctx: ReturnType<typeof setup>) {
    await ctx.service.forgotPassword({ email: 'maria@exemplo.com' });
    return tokenFromLink(ctx.sendPasswordResetLink.mock.calls.at(-1)![1]);
  }

  it('redefine a senha com bcrypt e marca o token como usado', async () => {
    const ctx = setup();
    const token = await solicitarToken(ctx);

    const result = await ctx.service.resetPassword({ token, newPassword: 'NovaSenha123' });

    expect(result.message).toContain('sucesso');
    expect(await bcrypt.compare('NovaSenha123', ctx.users[0].passwordHash)).toBe(true);
    expect(ctx.resets[0].used).toBe(true);
  });

  it('não permite reutilizar o mesmo link', async () => {
    const ctx = setup();
    const token = await solicitarToken(ctx);
    await ctx.service.resetPassword({ token, newPassword: 'NovaSenha123' });
    await expect(ctx.service.resetPassword({ token, newPassword: 'OutraSenha123' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejeita token desconhecido, expirado ou substituído por um mais novo', async () => {
    const ctx = setup();
    await expect(ctx.service.resetPassword({ token: 'a'.repeat(64), newPassword: 'NovaSenha123' })).rejects.toBeInstanceOf(BadRequestException);

    const antigo = await solicitarToken(ctx);
    const novo = await solicitarToken(ctx);
    await expect(ctx.service.resetPassword({ token: antigo, newPassword: 'NovaSenha123' })).rejects.toBeInstanceOf(BadRequestException);

    ctx.resets[1].expiresAt = new Date(Date.now() - 1000);
    await expect(ctx.service.resetPassword({ token: novo, newPassword: 'NovaSenha123' })).rejects.toBeInstanceOf(BadRequestException);
    expect(ctx.users[0].passwordHash).toBe('hash-antigo');
  });
});
