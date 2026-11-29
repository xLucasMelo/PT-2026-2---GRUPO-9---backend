import {Body,Controller,Delete,Get,Param,ParseIntPipe,Patch,Post,UploadedFiles,UseGuards,UseInterceptors,} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import {
  MAX_PRODUCT_IMAGES,
  PRODUCT_IMAGES_FIELD,
  ProductImagesValidationPipe,
  productImagesMulterOptions,
  type ValidatedProductImage,
} from './product-images';
import { ProductsService } from './products.service';

@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  // Aceita JSON (sem imagens) ou multipart/form-data com até 4 arquivos em "images".
  @Post()
  @ApiConsumes('multipart/form-data', 'application/json')
  @UseInterceptors(
    FilesInterceptor(
      PRODUCT_IMAGES_FIELD,
      MAX_PRODUCT_IMAGES,
      productImagesMulterOptions,
    ),
  )
  create(
    @CurrentUser('id') userId: number,
    @Body() createProductDto: CreateProductDto,
    @UploadedFiles(ProductImagesValidationPipe) images: ValidatedProductImage[],
  ) {
    return this.productsService.create(userId, createProductDto, images);
  }

  @Get()
  findAll() {
    return this.productsService.findAll();
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.productsService.findOne(id);
  }

  // JSON (sem mexer nas imagens) ou multipart com "imageLayout" + novos arquivos em "images".
  @Patch(':id')
  @ApiConsumes('multipart/form-data', 'application/json')
  @UseInterceptors(
    FilesInterceptor(
      PRODUCT_IMAGES_FIELD,
      MAX_PRODUCT_IMAGES,
      productImagesMulterOptions,
    ),
  )
  update(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('id') userId: number,
    @Body() updateProductDto: UpdateProductDto,
    @UploadedFiles(ProductImagesValidationPipe) images: ValidatedProductImage[],
  ) {
    return this.productsService.update(id, userId, updateProductDto, images);
  }

  @Delete(':id')
  remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('id') userId: number,
  ) {
    return this.productsService.remove(id, userId);
  }
}
