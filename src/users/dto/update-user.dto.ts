import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, IsUrl, Length, Matches, MaxLength } from 'class-validator';

export class UpdateUserDto {
  @ApiPropertyOptional({ example: 'João Pedro da Silva', description: 'Nome completo' })
  @IsOptional()
  @IsString({ message: 'O nome deve ser um texto' })
  @Length(2, 100, { message: 'O nome deve ter entre 2 e 100 caracteres' })
  name?: string;

  @ApiPropertyOptional({ example: 'joaopedro', description: 'Novo nome de usuário' })
  @IsOptional()
  @IsString({ message: 'O nome de usuário deve ser um texto' })
  @Matches(/^[a-zA-Z0-9_-]{3,30}$/, {
    message:
      'O nome de usuário deve conter de 3 a 30 caracteres alfanuméricos, hífen ou underline',
  })
  username?: string;

  @ApiPropertyOptional({ example: 'joao.novo@exemplo.com', description: 'Novo e-mail de acesso' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail({}, { message: 'Informe um endereço de e-mail válido' })
  @MaxLength(254, { message: 'O e-mail deve ter no máximo 254 caracteres' })
  email?: string;

  @ApiPropertyOptional({
    example: 'https://exemplo.com/fotos/perfil-novo.jpg',
    description: 'URL da nova foto de perfil',
  })
  @IsOptional()
  @IsUrl({}, { message: 'A foto de perfil deve ser uma URL válida' })
  profilePictureUrl?: string;
}
