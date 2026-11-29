import { ProductImage } from '../../generated/prisma/client';

export class ProdutoImgResponseDto {
  id: number;
  productId: number;
  imageUrl: string;
  order: number;

  static fromEntity(img: ProductImage): ProdutoImgResponseDto {
    const dto = new ProdutoImgResponseDto();
    dto.id = img.id;
    dto.productId = img.productId;
    dto.imageUrl = img.imageUrl;
    dto.order = img.order;
    return dto;
  }
}