import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, MaxLength } from 'class-validator';

export class ForgotPasswordDto {
  @ApiProperty({
    example: 'joao.silva@exemplo.com',
    description: 'E-mail da conta que receberá o link de redefinição (US08)',
  })
  @IsEmail({}, { message: 'Informe um endereço de e-mail válido' })
  @IsNotEmpty({ message: 'O e-mail é obrigatório' })
  @MaxLength(254, { message: 'O e-mail deve ter no máximo 254 caracteres' })
  email: string;
}
