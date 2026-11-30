import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { SupabaseStorageService, type StoredObject } from '../storage/supabase-storage.service';
import { CreateStoreDto } from './dto/create-store.dto';
import { UpdateStoreDto } from './dto/update-store.dto';
import { STORE_IMAGE_FIELD_NAMES, type StoreImageField, type ValidatedStoreImages } from './store-images';

const storeImageUrlFields: Record<StoreImageField, 'stickerUrl' | 'logoUrl' | 'bannerUrl'> = {
  profileImage: 'stickerUrl',
  logoImage: 'logoUrl',
  bannerImage: 'bannerUrl',
};

@Injectable()
export class StoresService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: SupabaseStorageService,
  ) {}

  async create(userId: number, createStoreDto: CreateStoreDto, images: ValidatedStoreImages = {}) {
    const category = await this.prisma.category.findUnique({
      where: { id: createStoreDto.categoryId },
      select: { id: true, name: true },
    });
    if (!category) throw new NotFoundException('Categoria não encontrada.');

    const store = await this.prisma.store.create({
      data: { userId, categoryId: category.id, name: createStoreDto.name.trim() },
      select: { id: true, name: true, categoryId: true, logoUrl: true, bannerUrl: true, stickerUrl: true },
    });

    let uploaded: { urls: Partial<Record<'logoUrl' | 'bannerUrl' | 'stickerUrl', string>>; objects: StoredObject[] } = { urls: {}, objects: [] };
    try {
      uploaded = await this.uploadStoreImages(store.id, images);
      const updated = Object.keys(uploaded.urls).length
        ? await this.prisma.store.update({ where: { id: store.id }, data: uploaded.urls, select: { id: true, name: true, categoryId: true, logoUrl: true, bannerUrl: true, stickerUrl: true } })
        : store;
      return { ...updated, categoryName: category.name };
    } catch (error) {
      await this.storage.removeQuietly(uploaded.objects.map((object) => object.path));
      await this.prisma.store.delete({ where: { id: store.id } });
      throw error;
    }
  }

  async update(userId: number, storeId: number, updateStoreDto: UpdateStoreDto, images: ValidatedStoreImages = {}) {
    const existing = await this.prisma.store.findUnique({
      where: { id: storeId },
      select: {
        id: true, userId: true, categoryId: true, name: true,
        logoUrl: true, bannerUrl: true, stickerUrl: true,
        category: { select: { name: true } },
      },
    });
    if (!existing) throw new NotFoundException('Loja não encontrada.');
    if (existing.userId !== userId) throw new ForbiddenException('Você não é proprietário desta loja.');

    const category = updateStoreDto.categoryId === undefined
      ? null
      : await this.prisma.category.findUnique({ where: { id: updateStoreDto.categoryId }, select: { id: true, name: true } });
    if (updateStoreDto.categoryId !== undefined && !category) throw new NotFoundException('Categoria não encontrada.');

    const uploaded = await this.uploadStoreImages(storeId, images);
    const replacedPaths = STORE_IMAGE_FIELD_NAMES
      .filter((field) => images[field])
      .map((field) => existing[storeImageUrlFields[field]])
      .filter((url): url is string => Boolean(url))
      .map((url) => this.storagePathFromPublicUrl(url))
      .filter((path): path is string => path !== null);

    try {
      const updated = await this.prisma.store.update({
        where: { id: storeId },
        data: {
          ...(updateStoreDto.name !== undefined ? { name: updateStoreDto.name.trim() } : {}),
          ...(category ? { categoryId: category.id } : {}),
          ...uploaded.urls,
        },
        select: { id: true, name: true, categoryId: true, logoUrl: true, bannerUrl: true, stickerUrl: true },
      });
      await this.storage.removeQuietly(replacedPaths);
      return { ...updated, categoryName: category?.name ?? existing.category.name };
    } catch (error) {
      await this.storage.removeQuietly(uploaded.objects.map((object) => object.path));
      throw error;
    }
  }

  /**
   * Exclui a loja do usuário. Produtos não têm cascata a partir da loja, então
   * são removidos na mesma transação (imagens, avaliações e comentários
   * seguem em cascata). Os arquivos no Storage só são apagados depois que o
   * banco confirmou a exclusão.
   */
  async remove(userId: number, storeId: number): Promise<{ message: string }> {
    const store = await this.prisma.store.findUnique({
      where: { id: storeId },
      select: {
        userId: true,
        logoUrl: true,
        bannerUrl: true,
        stickerUrl: true,
        products: { select: { images: { select: { imageUrl: true } } } },
      },
    });
    if (!store) throw new NotFoundException('Loja não encontrada.');
    if (store.userId !== userId) throw new ForbiddenException('Você não é proprietário desta loja.');

    await this.prisma.$transaction([
      this.prisma.product.deleteMany({ where: { storeId } }),
      this.prisma.store.delete({ where: { id: storeId } }),
    ]);

    const urls = [
      store.logoUrl,
      store.bannerUrl,
      store.stickerUrl,
      ...store.products.flatMap((product) => product.images.map((image) => image.imageUrl)),
    ].filter((url): url is string => Boolean(url));
    await this.storage.removeQuietly(
      urls
        .map((url) => this.storagePathFromPublicUrl(url))
        .filter((path): path is string => path !== null),
    );

    return { message: 'Loja excluída com sucesso.' };
  }

  private async uploadStoreImages(storeId: number, images: ValidatedStoreImages): Promise<{
    urls: Partial<Record<'logoUrl' | 'bannerUrl' | 'stickerUrl', string>>;
    objects: StoredObject[];
  }> {
    const entries = STORE_IMAGE_FIELD_NAMES
      .map((field) => ({ field, image: images[field] }))
      .filter((entry): entry is { field: StoreImageField; image: NonNullable<ValidatedStoreImages[StoreImageField]> } => Boolean(entry.image));
    if (entries.length === 0) return { urls: {}, objects: [] };

    const results = await Promise.allSettled(entries.map(({ field, image }) => this.storage.upload(
      `stores/${storeId}/branding/${field}-${randomUUID()}.${image.extension}`,
      image.buffer,
      image.mimeType,
    )));
    const objects = results
      .filter((result): result is PromiseFulfilledResult<StoredObject> => result.status === 'fulfilled')
      .map((result) => result.value);
    const failure = results.find((result): result is PromiseRejectedResult => result.status === 'rejected');
    if (failure) {
      await this.storage.removeQuietly(objects.map((object) => object.path));
      throw failure.reason;
    }

    const urls: Partial<Record<'logoUrl' | 'bannerUrl' | 'stickerUrl', string>> = {};
    entries.forEach(({ field }, index) => { urls[storeImageUrlFields[field]] = objects[index].publicUrl; });
    return { urls, objects };
  }

  private storagePathFromPublicUrl(url: string): string | null {
    const marker = `/storage/v1/object/public/${this.storage.productImagesBucket}/`;
    const markerIndex = url.indexOf(marker);
    if (markerIndex < 0) return null;
    try {
      return decodeURIComponent(url.slice(markerIndex + marker.length).split('?')[0]);
    } catch {
      return null;
    }
  }

  async findPublicStores() {
    const stores = await this.prisma.store.findMany({
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, name: true, logoUrl: true, stickerUrl: true, category: { select: { name: true } } },
    });
    return stores.map((store) => ({ id: store.id, name: store.name, categoryName: store.category.name, logoUrl: store.logoUrl, stickerUrl: store.stickerUrl }));
  }

  async findPublicStore(storeId: number) {
    const store = await this.prisma.store.findUnique({
      where: { id: storeId },
      select: {
        id: true, name: true, categoryId: true, category: { select: { name: true } }, description: true,
        logoUrl: true, bannerUrl: true, stickerUrl: true, userId: true, user: { select: { name: true } },
      },
    });
    if (!store) throw new NotFoundException('Loja não encontrada.');
    return {
      id: store.id, name: store.name, categoryId: store.categoryId, categoryName: store.category.name,
      description: store.description, logoUrl: store.logoUrl, bannerUrl: store.bannerUrl, stickerUrl: store.stickerUrl,
      ownerId: store.userId, ownerName: store.user.name,
    };
  }

  async findPublicProducts(storeId: number) {
    const store = await this.prisma.store.findUnique({ where: { id: storeId }, select: { id: true } });
    if (!store) throw new NotFoundException('Loja não encontrada.');
    const products = await this.prisma.product.findMany({
      where: { storeId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true, name: true, description: true, price: true, stock: true, createdAt: true,
        images: { orderBy: { order: 'asc' }, select: { id: true, imageUrl: true, order: true } },
        category: { select: { name: true } }, ratings: { select: { rating: true } },
      },
    });
    return products.map(({ ratings, category, ...product }) => {
      const ratingCount = ratings.length;
      const averageRating = ratingCount ? ratings.reduce((sum, rating) => sum + rating.rating, 0) / ratingCount : null;
      return { ...product, categoryName: category.name, averageRating, ratingCount };
    });
  }
}
