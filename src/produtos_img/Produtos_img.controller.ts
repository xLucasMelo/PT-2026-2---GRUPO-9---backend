import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
  UploadedFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { UpdateProdutoImgDto } from './dto/Update_produto_img.dto';
import { ProdutosImgService } from './Produtos_img.service';
import { MAX_IMAGENS_POR_PRODUTO, multerConfig } from './Produtos_img.upload';

// Se o projeto já tiver um decorator tipo @CurrentUser(), troque o @Req() por ele.
// Confira também se o JWT coloca o id em req.user.id ou em req.user.sub.
type RequestComUsuario = { user: { id: number } };

@Controller('products/:productId/images')
export class ProdutosImgController {
  constructor(private readonly produtosImgService: ProdutosImgService) {}

  // TODO: mesmo @UseGuards(...) do users.controller
  @Post()
  @UseInterceptors(
    FilesInterceptor('images', MAX_IMAGENS_POR_PRODUTO, multerConfig),
  )
  create(
    @Param('productId', ParseIntPipe) productId: number,
    @Req() req: RequestComUsuario,
    @UploadedFiles() files: Express.Multer.File[],
  ) {
    return this.produtosImgService.create(productId, req.user.id, files);
  }

  @Get()
  findAll(@Param('productId', ParseIntPipe) productId: number) {
    return this.produtosImgService.findAll(productId);
  }

  @Get(':imageId')
  findOne(
    @Param('productId', ParseIntPipe) productId: number,
    @Param('imageId', ParseIntPipe) imageId: number,
  ) {
    return this.produtosImgService.findOne(productId, imageId);
  }

  // TODO: mesmo @UseGuards(...) do users.controller
  @Patch(':imageId')
  @UseInterceptors(FileInterceptor('image', multerConfig))
  update(
    @Param('productId', ParseIntPipe) productId: number,
    @Param('imageId', ParseIntPipe) imageId: number,
    @Req() req: RequestComUsuario,
    @Body() dto: UpdateProdutoImgDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.produtosImgService.update(productId, imageId, req.user.id, dto, file);
  }

  // TODO: mesmo @UseGuards(...) do users.controller
  @Delete(':imageId')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @Param('productId', ParseIntPipe) productId: number,
    @Param('imageId', ParseIntPipe) imageId: number,
    @Req() req: RequestComUsuario,
  ) {
    return this.produtosImgService.remove(productId, imageId, req.user.id);
  }
}