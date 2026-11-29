import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module'; // remova se o PrismaModule for @Global
import { ProdutosImgController } from './Produtos_img.controller';
import { ProdutosImgService } from './Produtos_img.service';

@Module({
  imports: [PrismaModule],
  controllers: [ProdutosImgController],
  providers: [ProdutosImgService],
  exports: [ProdutosImgService], // para o módulo de produtos usar removerArquivosDoProduto
})
export class ProdutosImgModule {}