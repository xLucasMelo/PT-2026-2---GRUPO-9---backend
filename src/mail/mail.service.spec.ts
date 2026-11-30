import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { MailService } from './mail.service';

describe('MailService', () => {
  let service: MailService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MailService,
        // Sem MAIL_USER/MAIL_APP_PASSWORD: modo sem envio real.
        { provide: ConfigService, useValue: { get: () => undefined } },
      ],
    }).compile();

    service = module.get<MailService>(MailService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
    expect(service.isConfigured).toBe(false);
  });

  it('sem credenciais, não lança erro ao "enviar" o link de redefinição', async () => {
    await expect(
      service.sendPasswordResetLink(
        'usuario@teste.com',
        'http://localhost:3000/redefinir-senha?token=abc',
        30,
      ),
    ).resolves.toBeUndefined();
  });
});
