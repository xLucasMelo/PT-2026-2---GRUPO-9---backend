import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { MAX_IMAGENS_POR_PRODUTO } from '../Produtos_img.upload';

// O arquivo novo (campo "image") vem pelo multipart, aqui fica só o que é texto
export class UpdateProdutoImgDto {
  @IsOptional()
  @Type(() => Number) // multipart manda tudo como string
  @IsInt()
  @Min(0)
  @Max(MAX_IMAGENS_POR_PRODUTO - 1)
  order?: number;
}