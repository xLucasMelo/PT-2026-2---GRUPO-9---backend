import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Length, Matches } from 'class-validator';

export class ResetPasswordDto {
  @ApiProperty({
    example: '3f2a…(64 caracteres hexadecimais)',
    description: 'Token recebido no link enviado por e-mail (US09)',
  })
  @IsString({ message: 'O link de redefinição é inválido' })
  @Matches(/^[a-f0-9]{64}$/, { message: 'O link de redefinição é inválido ou expirou' })
  token: string;

  @ApiProperty({
    example: 'NovaSenhaForte123',
    description: 'Nova senha com maiúscula, minúscula, número e mín. 8 caracteres (US09)',
  })
  @IsString({ message: 'A nova senha deve ser um texto' })
  @IsNotEmpty({ message: 'A nova senha é obrigatória' })
  @Length(8, 100, { message: 'A nova senha deve conter entre 8 e 100 caracteres' })
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, {
    message:
      'A nova senha deve conter pelo menos uma letra maiúscula, uma minúscula e um número',
  })
  newPassword: string;
}
