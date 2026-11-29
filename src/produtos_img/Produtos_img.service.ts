import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service'; // ajuste se o caminho for outro
import { ProdutoImgResponseDto } from './dto/Produto_img_response.dto';
import { UpdateProdutoImgDto } from './dto/Update_produto_img.dto';
import {
  MAX_IMAGENS_POR_PRODUTO,
  URL_BASE,
  caminhoPelaUrl,
  removerArquivos,
} from './Produtos_img.upload';

@Injectable()
export class ProdutosImgService {
  constructor(private readonly prisma: PrismaService) {}

  async create(productId: number, userId: number, files: Express.Multer.File[]) {
    if (!files?.length) {
      throw new BadRequestException('Envie pelo menos uma imagem.');
    }

    try {
      await this.garantirDono(productId, userId);

      const existentes = await this.prisma.productImage.count({
        where: { productId },
      });

      if (existentes + files.length > MAX_IMAGENS_POR_PRODUTO) {
        throw new BadRequestException(
          `O produto pode ter no máximo ${MAX_IMAGENS_POR_PRODUTO} imagens e já possui ${existentes}.`,
        );
      }

      const criadas = await this.prisma.$transaction(
        files.map((file, i) =>
          this.prisma.productImage.create({
            data: {
              productId,
              imageUrl: `${URL_BASE}/${file.filename}`,
              order: existentes + i,
            },
          }),
        ),
      );

      return criadas.map(ProdutoImgResponseDto.fromEntity);
    } catch (error) {
      // se algo falhar, não deixa arquivo órfão no disco
      await removerArquivos(files.map((f) => f.path));
      throw error;
    }
  }

  // Leitura é pública, a página da loja mostra as fotos para qualquer visitante
  async findAll(productId: number) {
    await this.garantirProduto(productId);

    const imagens = await this.prisma.productImage.findMany({
      where: { productId },
      orderBy: { order: 'asc' },
    });

    return imagens.map(ProdutoImgResponseDto.fromEntity);
  }

  async findOne(productId: number, imageId: number) {
    const imagem = await this.buscar(productId, imageId);
    return ProdutoImgResponseDto.fromEntity(imagem);
  }

  async update(
    productId: number,
    imageId: number,
    userId: number,
    dto: UpdateProdutoImgDto,
    file?: Express.Multer.File,
  ) {
    try {
      await this.garantirDono(productId, userId);
      const atual = await this.buscar(productId, imageId);

      if (dto.order === undefined && !file) {
        throw new BadRequestException('Nada para atualizar.');
      }

      const atualizada = await this.prisma.$transaction(async (tx) => {
        // troca de lugar com a imagem que ocupava a posição pedida
        if (dto.order !== undefined && dto.order !== atual.order) {
          await tx.productImage.updateMany({
            where: { productId, order: dto.order },
            data: { order: atual.order },
          });
        }

        return tx.productImage.update({
          where: { id: imageId },
          data: {
            ...(dto.order !== undefined && { order: dto.order }),
            ...(file && { imageUrl: `${URL_BASE}/${file.filename}` }),
          },
        });
      });

      if (file) await removerArquivos([caminhoPelaUrl(atual.imageUrl)]);

      return ProdutoImgResponseDto.fromEntity(atualizada);
    } catch (error) {
      if (file) await removerArquivos([file.path]);
      throw error;
    }
  }

  async remove(productId: number, imageId: number, userId: number) {
    await this.garantirDono(productId, userId);
    const atual = await this.buscar(productId, imageId);

    await this.prisma.$transaction([
      this.prisma.productImage.delete({ where: { id: imageId } }),
      // fecha o buraco na ordem das fotos
      this.prisma.productImage.updateMany({
        where: { productId, order: { gt: atual.order } },
        data: { order: { decrement: 1 } },
      }),
    ]);

    await removerArquivos([caminhoPelaUrl(atual.imageUrl)]);
  }

  // Para o service de produtos chamar antes de deletar um produto,
  // já que o cascade apaga as linhas mas não os arquivos do disco
  async removerArquivosDoProduto(productId: number) {
    const imagens = await this.prisma.productImage.findMany({
      where: { productId },
      select: { imageUrl: true },
    });
    await removerArquivos(imagens.map((i) => caminhoPelaUrl(i.imageUrl)));
  }

  private async garantirProduto(productId: number) {
    const produto = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { id: true },
    });
    if (!produto) throw new NotFoundException('Produto não encontrado.');
  }

  // Só o dono da loja do produto pode mexer nas imagens
  private async garantirDono(productId: number, userId: number) {
    const produto = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { store: { select: { userId: true } } },
    });
    if (!produto) throw new NotFoundException('Produto não encontrado.');
    if (produto.store.userId !== userId) {
      throw new ForbiddenException('Você não tem permissão para alterar este produto.');
    }
  }

  private async buscar(productId: number, imageId: number) {
    const imagem = await this.prisma.productImage.findFirst({
      where: { id: imageId, productId },
    });
    if (!imagem) throw new NotFoundException('Imagem não encontrada.');
    return imagem;
  }
}