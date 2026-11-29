import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateStoreDto } from './dto/create-store.dto';

@Injectable()
export class StoresService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: number, createStoreDto: CreateStoreDto) {
    const category = await this.prisma.category.findUnique({
      where: { id: createStoreDto.categoryId },
      select: { id: true, name: true },
    });

    if (!category) {
      throw new NotFoundException('Categoria não encontrada.');
    }

    const store = await this.prisma.store.create({
      data: {
        userId,
        categoryId: category.id,
        name: createStoreDto.name.trim(),
      },
      select: {
        id: true,
        name: true,
        categoryId: true,
        logoUrl: true,
        bannerUrl: true,
        stickerUrl: true,
      },
    });

    return { ...store, categoryName: category.name };
  }

  async findPublicStores() {
    const stores = await this.prisma.store.findMany({
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        name: true,
        logoUrl: true,
        stickerUrl: true,
        category: { select: { name: true } },
      },
    });

    return stores.map((store) => ({
      id: store.id,
      name: store.name,
      categoryName: store.category.name,
      logoUrl: store.logoUrl,
      stickerUrl: store.stickerUrl,
    }));
  }

  async findPublicStore(storeId: number) {
    const store = await this.prisma.store.findUnique({
      where: { id: storeId },
      select: {
        id: true,
        name: true,
        categoryId: true,
        category: { select: { name: true } },
        description: true,
        logoUrl: true,
        bannerUrl: true,
        stickerUrl: true,
        userId: true,
        user: { select: { name: true } },
      },
    });

    if (!store) {
      throw new NotFoundException('Loja não encontrada.');
    }

    return {
      id: store.id,
      name: store.name,
      categoryId: store.categoryId,
      categoryName: store.category.name,
      description: store.description,
      logoUrl: store.logoUrl,
      bannerUrl: store.bannerUrl,
      stickerUrl: store.stickerUrl,
      ownerId: store.userId,
      ownerName: store.user.name,
    };
  }

  async findPublicProducts(storeId: number) {
    const store = await this.prisma.store.findUnique({
      where: { id: storeId },
      select: { id: true },
    });

    if (!store) {
      throw new NotFoundException('Loja não encontrada.');
    }

    const products = await this.prisma.product.findMany({
      where: { storeId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        name: true,
        description: true,
        price: true,
        stock: true,
        createdAt: true,
        images: {
          orderBy: { order: 'asc' },
          select: { id: true, imageUrl: true, order: true },
        },
        category: { select: { name: true } },
        ratings: { select: { rating: true } },
      },
    });

    return products.map(({ ratings, category, ...product }) => {
      const ratingCount = ratings.length;
      const averageRating = ratingCount
        ? ratings.reduce((sum, rating) => sum + rating.rating, 0) / ratingCount
        : null;

      return { ...product, categoryName: category.name, averageRating, ratingCount };
    });
  }
}
