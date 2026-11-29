import { PartialType } from '@nestjs/mapped-types';
import { IsOptional, IsString, Matches } from 'class-validator';
import { CreateProductDto } from './create-product.dto';

export class UpdateProductDto extends PartialType(CreateProductDto, {
  skipNullProperties: false,
}) {
  /**
   * Disposição final das imagens (até 4, na ordem): ids de imagens já
   * existentes deste produto ou "new" para cada arquivo enviado em "images",
   * na ordem do envio. Ex.: "12,new,15". String vazia remove todas.
   * Omitido: as imagens não são alteradas.
   */
  @IsOptional()
  @IsString()
  @Matches(/^(?:(?:\d+|new)(?:,(?:\d+|new)){0,3})?$/, {
    message:
      'imageLayout deve listar até 4 itens separados por vírgula: ids de imagens existentes ou "new".',
  })
  imageLayout?: string;
}
