import {
  BadRequestException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { UserResponseDto } from '../users/dto/user-response.dto';
import { UsersService } from '../users/users.service';
import { AuthResponseDto } from './dto/auth-response.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';

export const PASSWORD_RESET_TTL_MINUTES = 30;

const FORGOT_PASSWORD_MESSAGE =
  'Se o e-mail informado estiver cadastrado, você receberá um link para redefinir sua senha.';
const INVALID_RESET_TOKEN_MESSAGE =
  'Link de redefinição inválido ou expirado. Solicite um novo link.';

export function hashResetToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class AuthService {
  private readonly saltRounds = 10;
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    private readonly mailService: MailService,
    private readonly config: ConfigService,
  ) {}

  async register(registerDto: RegisterDto): Promise<{
    message: string;
    user: UserResponseDto;
  }> {
    const user = await this.usersService.create({
      name: registerDto.name,
      username: registerDto.username,
      email: registerDto.email,
      password: registerDto.password,
      profilePictureUrl: registerDto.profilePictureUrl,
    });

    return {
      message:
        'Cadastro realizado com sucesso. Redirecionando para a tela de login.',
      user,
    };
  }

  async login(loginDto: LoginDto): Promise<AuthResponseDto> {
    const normalizedEmail = loginDto.email.trim().toLowerCase();
    const user = await this.usersService.findByEmailWithPassword(normalizedEmail);

    if (!user) {
      throw new UnauthorizedException('E-mail ou senha incorretos.');
    }

    const isPasswordValid = await bcrypt.compare(
      loginDto.password,
      user.passwordHash,
    );

    if (!isPasswordValid) {
      throw new UnauthorizedException('E-mail ou senha incorretos.');
    }

    const payload = {
      sub: user.id,
      email: user.email,
      username: user.username,
    };

    const accessToken = await this.jwtService.signAsync(payload);

    return {
      accessToken,
      user: new UserResponseDto(user),
    };
  }

  async forgotPassword(
    forgotPasswordDto: ForgotPasswordDto,
  ): Promise<{ message: string }> {
    const normalizedEmail = forgotPasswordDto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true, email: true },
    });

    // Mesma resposta exista ou não a conta, para não revelar quem é cadastrado.
    if (!user) {
      return { message: FORGOT_PASSWORD_MESSAGE };
    }

    const frontUrl = this.frontUrl();
    if (!frontUrl) {
      this.logger.error('FRONT_URL não configurada: link de redefinição não gerado.');
      return { message: FORGOT_PASSWORD_MESSAGE };
    }

    // Token aleatório de 256 bits; o banco guarda apenas o hash SHA-256.
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MINUTES * 60 * 1000);

    // Invalida links anteriores ainda não usados e registra o novo.
    await this.prisma.$transaction([
      this.prisma.passwordReset.updateMany({
        where: { userId: user.id, used: false },
        data: { used: true },
      }),
      this.prisma.passwordReset.create({
        data: { userId: user.id, tokenHash: hashResetToken(token), expiresAt },
      }),
    ]);

    const resetLink = `${frontUrl}/redefinir-senha?token=${token}`;

    // Envio em segundo plano: a resposta não espera o SMTP, evitando que o
    // tempo de resposta denuncie se o e-mail existe. Falhas vão para o log.
    void this.mailService
      .sendPasswordResetLink(user.email, resetLink, PASSWORD_RESET_TTL_MINUTES)
      .catch((error: unknown) => {
        this.logger.error(
          `Falha ao enviar e-mail de redefinição de senha: ${(error as Error).message}`,
        );
      });

    return { message: FORGOT_PASSWORD_MESSAGE };
  }

  async resetPassword(
    resetPasswordDto: ResetPasswordDto,
  ): Promise<{ message: string }> {
    const resetRecord = await this.prisma.passwordReset.findUnique({
      where: { tokenHash: hashResetToken(resetPasswordDto.token) },
      select: { id: true, userId: true, used: true, expiresAt: true },
    });

    if (!resetRecord || resetRecord.used || resetRecord.expiresAt <= new Date()) {
      throw new BadRequestException(INVALID_RESET_TOKEN_MESSAGE);
    }

    const newPasswordHash = await bcrypt.hash(
      resetPasswordDto.newPassword,
      this.saltRounds,
    );

    await this.prisma.$transaction(async (tx) => {
      // Marca como usado de forma condicional: se dois pedidos chegarem ao
      // mesmo tempo com o mesmo token, só um consegue redefinir a senha.
      const claimed = await tx.passwordReset.updateMany({
        where: { id: resetRecord.id, used: false, expiresAt: { gt: new Date() } },
        data: { used: true },
      });
      if (claimed.count !== 1) {
        throw new BadRequestException(INVALID_RESET_TOKEN_MESSAGE);
      }

      await tx.user.update({
        where: { id: resetRecord.userId },
        data: { passwordHash: newPasswordHash },
      });

      // Qualquer outro link pendente deste usuário deixa de valer.
      await tx.passwordReset.updateMany({
        where: { userId: resetRecord.userId, used: false },
        data: { used: true },
      });
    });

    return {
      message:
        'Senha redefinida com sucesso. Faça login com suas novas credenciais.',
    };
  }

  /** URL pública do front-end, sem barra final. Em dev, usa localhost:3000. */
  private frontUrl(): string | null {
    const configured = this.config.get<string>('FRONT_URL')?.trim().replace(/\/+$/, '');
    if (configured) return configured;
    if (this.config.get<string>('NODE_ENV') === 'production') return null;
    return 'http://localhost:3000';
  }
}
