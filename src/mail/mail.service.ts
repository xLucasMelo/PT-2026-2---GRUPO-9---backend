import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

export const SITE_NAME = 'Stock.io';

export type MailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
};

/**
 * Envio de e-mails via Gmail (SMTP com senha de app).
 *
 * Variáveis: MAIL_USER (conta Gmail do site) e MAIL_APP_PASSWORD (senha de
 * app de 16 caracteres). Sem elas, a aplicação continua funcionando e o envio
 * é registrado no log — o conteúdo só aparece fora de produção.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: nodemailer.Transporter | null;
  private readonly from: string | null;

  constructor(private readonly config: ConfigService) {
    const user = this.config.get<string>('MAIL_USER')?.trim();
    // A senha de app é exibida pelo Google em grupos de 4; espaços são ignorados.
    const pass = this.config.get<string>('MAIL_APP_PASSWORD')?.replace(/\s+/g, '');

    if (user && pass) {
      this.transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: { user, pass },
      });
      this.from = `"${SITE_NAME}" <${user}>`;
      this.logger.log('Envio de e-mails configurado via Gmail.');
    } else {
      this.transporter = null;
      this.from = null;
      this.logger.warn(
        'MAIL_USER ou MAIL_APP_PASSWORD não configurados: e-mails não serão enviados.',
      );
    }
  }

  get isConfigured(): boolean {
    return this.transporter !== null;
  }

  /** Envia um e-mail. Lança erro se o envio falhar. */
  async send(message: MailMessage): Promise<void> {
    if (!this.transporter || !this.from) {
      if (this.config.get<string>('NODE_ENV') !== 'production') {
        this.logger.log(
          `\n==================================================\n[DEV MAIL] Para: ${message.to}\nAssunto: ${message.subject}\n\n${message.text}\n==================================================`,
        );
      } else {
        this.logger.error(
          `E-mail "${message.subject}" não enviado: serviço de e-mail não configurado.`,
        );
      }
      return;
    }

    await this.transporter.sendMail({ from: this.from, ...message });
  }

  async sendPasswordResetLink(to: string, resetLink: string, expiresInMinutes: number): Promise<void> {
    const subject = `${SITE_NAME} - Redefinição de senha`;
    const text = [
      'Olá!',
      '',
      `Recebemos um pedido para redefinir a senha da sua conta no ${SITE_NAME}.`,
      'Para criar uma nova senha, acesse o link abaixo:',
      '',
      resetLink,
      '',
      `Este link expira em ${expiresInMinutes} minutos e só pode ser usado uma vez.`,
      'Se você não fez esse pedido, ignore este e-mail: sua senha continua a mesma.',
    ].join('\n');
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; color: #1a202c;">
        <h2 style="margin-top: 0;">Redefinição de senha</h2>
        <p>Olá!</p>
        <p>Recebemos um pedido para redefinir a senha da sua conta no <strong>${SITE_NAME}</strong>.</p>
        <p style="margin: 28px 0; text-align: center;">
          <a href="${resetLink}" style="display: inline-block; padding: 14px 28px; background-color: #7139ff; color: #ffffff; text-decoration: none; border-radius: 999px; font-weight: bold;">Criar nova senha</a>
        </p>
        <p style="font-size: 14px;">Se o botão não funcionar, copie e cole este endereço no navegador:<br /><a href="${resetLink}" style="color: #7139ff; word-break: break-all;">${resetLink}</a></p>
        <p style="font-size: 14px; color: #4a5568;">Este link expira em <strong>${expiresInMinutes} minutos</strong> e só pode ser usado uma vez.</p>
        <p style="font-size: 12px; color: #718096; margin-top: 32px;">Se você não fez esse pedido, ignore este e-mail: sua senha continua a mesma.</p>
      </div>
    `;

    await this.send({ to, subject, text, html });
  }
}
