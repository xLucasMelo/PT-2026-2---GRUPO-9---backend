import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { AuthResponseDto } from './dto/auth-response.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Cadastrar novo usuário no sistema (US01, US06)',
    description:
      'Registra um visitante preenchendo todos os campos obrigatórios e direciona para a tela de login (US03).',
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Usuário cadastrado com sucesso.',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Dados inválidos ou campos obrigatórios ausentes (US05).',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'E-mail ou nome de usuário já cadastrado.',
  })
  async register(@Body() registerDto: RegisterDto) {
    return this.authService.register(registerDto);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Realizar login com credenciais (US02, US07)',
    description:
      'Valida e-mail e senha cadastrados e retorna o token JWT de acesso.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Login bem-sucedido.',
    type: AuthResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'E-mail ou senha incorretos (US04).',
  })
  async login(@Body() loginDto: LoginDto): Promise<AuthResponseDto> {
    return this.authService.login(loginDto);
  }

  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Solicitar link de redefinição de senha (US08)',
    description:
      'Gera um token de uso único (válido por 30 minutos), guarda apenas o hash SHA-256 e envia o link FRONT_URL/redefinir-senha?token=... para o e-mail informado. A resposta é sempre a mesma, exista ou não a conta.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Mensagem genérica de solicitação recebida.',
  })
  async forgotPassword(@Body() forgotPasswordDto: ForgotPasswordDto) {
    return this.authService.forgotPassword(forgotPasswordDto);
  }

  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Redefinir senha com o token do link (US09)',
    description:
      'Valida o token (hash, expiração e uso único), salva a nova senha com bcrypt e invalida o link.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Senha redefinida com sucesso.',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Link de redefinição inválido, expirado ou já utilizado.',
  })
  async resetPassword(@Body() resetPasswordDto: ResetPasswordDto) {
    return this.authService.resetPassword(resetPasswordDto);
  }
}
