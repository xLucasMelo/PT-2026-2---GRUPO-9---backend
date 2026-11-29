import {BadRequestException,ForbiddenException,Injectable,NotFoundException} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import {
  SupabaseStorageService,
  type StoredObject,
} from '../storage/supabase-storage.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import type { ValidatedProductImage } from './product-images';

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: SupabaseStorageService,
  ) {}

  async create(
    userId: number,
    createProductDto: CreateProductDto,
    images: ValidatedProductImage[] = [],
  ) {
    await this.ensureStoreOwnedByUser(createProductDto.storeId, userId);
    await this.ensureCategoryExists(createProductDto.categoryId);

    // Só envia ao Storage depois de confirmar autorização e categoria.
    const uploaded = await this.uploadProductImages(
      createProductDto.storeId,
      images,
    );

    try {
      return await this.prisma.product.create({
        data: {
          name: createProductDto.name,
          description: createProductDto.description,
          price: createProductDto.price,
          stock: createProductDto.stock,
          categoryId: createProductDto.categoryId,
          storeId: createProductDto.storeId,
          ...(uploaded.length > 0 && {
            images: {
              create: uploaded.map((object, order) => ({
                imageUrl: object.publicUrl,
                order,
              })),
            },
          }),
        },
        include: {
          images: { orderBy: { order: 'asc' } },
        },
      });
    } catch (error) {
      // Evita objetos órfãos no Storage se o banco rejeitar a criação.
      await this.storage.removeQuietly(uploaded.map((object) => object.path));
      throw error;
    }
  }

  /**
   * Envia as imagens com caminhos gerados no servidor
   * (`stores/{storeId}/products/{uuid}.{ext}`). Se qualquer envio falhar,
   * remove os que já tinham sido enviados nesta requisição e relança o erro.
   */
  private async uploadProductImages(
    storeId: number,
    images: ValidatedProductImage[],
  ): Promise<StoredObject[]> {
    if (images.length === 0) return [];

    const results = await Promise.allSettled(
      images.map((image) =>
        this.storage.upload(
          `stores/${storeId}/products/${randomUUID()}.${image.extension}`,
          image.buffer,
          image.mimeType,
        ),
      ),
    );

    const succeeded = results
      .filter(
        (result): result is PromiseFulfilledResult<StoredObject> =>
          result.status === 'fulfilled',
      )
      .map((result) => result.value);
    const failure = results.find(
      (result): result is PromiseRejectedResult => result.status === 'rejected',
    );

    if (failure) {
      await this.storage.removeQuietly(succeeded.map((object) => object.path));
      throw failure.reason;
    }

    return succeeded;
  }

  async findAll() {
    return this.prisma.product.findMany({
      include: {
        category: true,
        store: true,
        images: true,
      },
    });
  }

  async findOne(id: number) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: {
        category: true,
        store: true,
        images: true,
        ratings: true,
      },
    });

    if (!product) {
      throw new NotFoundException('Produto não encontrado.');
    }

    return product;
  }

  async update(
    id: number,
    userId: number,
    updateProductDto: UpdateProductDto,
    images: ValidatedProductImage[] = [],
  ) {
    const product = await this.findOne(id);
    await this.ensureStoreOwnedByUser(product.storeId, userId);

    if (updateProductDto.storeId !== undefined) {
      await this.ensureStoreOwnedByUser(updateProductDto.storeId, userId);
    }

    if (updateProductDto.categoryId !== undefined) {
      await this.ensureCategoryExists(updateProductDto.categoryId);
    }

    // Valida a nova disposição antes de enviar qualquer arquivo ao Storage.
    const layout = this.resolveImageLayout(
      product.images,
      updateProductDto.imageLayout,
      images.length,
    );
    const uploaded = layout
      ? await this.uploadProductImages(
          updateProductDto.storeId ?? product.storeId,
          images,
        )
      : [];

    try {
      const updated = await this.prisma.product.update({
        where: { id },
        data: {
          ...this.productFieldsToUpdate(updateProductDto),
          ...(layout && {
            images: {
              deleteMany: {},
              create: layout.slots.map((slot, order) => ({
                imageUrl:
                  slot.kind === 'existing'
                    ? slot.imageUrl
                    : uploaded[slot.uploadIndex].publicUrl,
                order,
              })),
            },
          }),
        },
        include: {
          images: { orderBy: { order: 'asc' } },
        },
      });

      // Só apaga do Storage as imagens descartadas depois que o banco confirmou.
      if (layout) {
        await this.storage.removeQuietly(
          layout.removedUrls
            .map((url) => this.storage.pathFromPublicUrl(url))
            .filter((path): path is string => path !== null),
        );
      }
      return updated;
    } catch (error) {
      await this.storage.removeQuietly(uploaded.map((object) => object.path));
      throw error;
    }
  }

  /**
   * Interpreta "imageLayout". Retorna null quando as imagens não devem mudar.
   * Garante que ids pertencem ao produto, não se repetem e que a quantidade
   * de "new" corresponde aos arquivos enviados.
   */
  private resolveImageLayout(
    currentImages: { id: number; imageUrl: string }[],
    imageLayout: string | undefined,
    uploadedCount: number,
  ): {
    slots: Array<
      | { kind: 'existing'; imageUrl: string }
      | { kind: 'new'; uploadIndex: number }
    >;
    removedUrls: string[];
  } | null {
    if (imageLayout === undefined) {
      if (uploadedCount > 0) {
        throw new BadRequestException(
          'Informe "imageLayout" para indicar a posição das novas imagens.',
        );
      }
      return null;
    }

    const tokens = imageLayout === '' ? [] : imageLayout.split(',');
    const byId = new Map(currentImages.map((image) => [image.id, image]));
    const keptIds = new Set<number>();
    let uploadIndex = 0;

    const slots = tokens.map((token) => {
      if (token === 'new') return { kind: 'new' as const, uploadIndex: uploadIndex++ };
      const imageId = Number(token);
      const image = byId.get(imageId);
      if (!image) {
        throw new BadRequestException(
          `A imagem ${token} não pertence a este produto.`,
        );
      }
      if (keptIds.has(imageId)) {
        throw new BadRequestException(`A imagem ${token} foi repetida.`);
      }
      keptIds.add(imageId);
      return { kind: 'existing' as const, imageUrl: image.imageUrl };
    });

    if (uploadIndex !== uploadedCount) {
      throw new BadRequestException(
        'A quantidade de imagens novas não corresponde a "imageLayout".',
      );
    }

    return {
      slots,
      removedUrls: currentImages
        .filter((image) => !keptIds.has(image.id))
        .map((image) => image.imageUrl),
    };
  }

  private productFieldsToUpdate(updateProductDto: UpdateProductDto) {
    return {
        ...(updateProductDto.name !== undefined && {
          name: updateProductDto.name,
        }),
        ...(updateProductDto.description !== undefined && {
          description: updateProductDto.description,
        }),
        ...(updateProductDto.price !== undefined && {
          price: updateProductDto.price,
        }),
        ...(updateProductDto.stock !== undefined && {
          stock: updateProductDto.stock,
        }),
        ...(updateProductDto.categoryId !== undefined && {
          categoryId: updateProductDto.categoryId,
        }),
        ...(updateProductDto.storeId !== undefined && {
          storeId: updateProductDto.storeId,
        }),
    };
  }

  async remove(id: number, userId: number) {
    const product = await this.findOne(id);
    await this.ensureStoreOwnedByUser(product.storeId, userId);

    const deleted = await this.prisma.product.delete({
      where: { id },
    });

    // As linhas de ProductImage saem em cascata; apaga também os arquivos
    // do Storage (só depois que o banco confirmou a exclusão).
    await this.storage.removeQuietly(
      product.images
        .map((image) => this.storage.pathFromPublicUrl(image.imageUrl))
        .filter((path): path is string => path !== null),
    );

    return deleted;
  }

  private async ensureStoreOwnedByUser(storeId: number, userId: number) {
    const store = await this.prisma.store.findUnique({
      where: { id: storeId },
      select: { userId: true },
    });

    if (!store) {
      throw new NotFoundException('Loja não encontrada.');
    }

    if (store.userId !== userId) {
      throw new ForbiddenException('Você não tem permissão para esta loja.');
    }
  }

  private async ensureCategoryExists(categoryId: number) {
    const category = await this.prisma.category.findUnique({
      where: { id: categoryId },
      select: { id: true },
    });

    if (!category) {
      throw new NotFoundException('Categoria não encontrada.');
    }
  }
}
