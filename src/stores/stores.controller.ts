import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, UploadedFiles, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CreateStoreDto } from './dto/create-store.dto';
import { UpdateStoreDto } from './dto/update-store.dto';
import { STORE_IMAGE_FIELDS, StoreImagesValidationPipe, storeImagesMulterOptions, type ValidatedStoreImages } from './store-images';
import { StoresService } from './stores.service';

@ApiTags('stores')
@Controller('stores')
export class StoresController {
  constructor(private readonly storesService: StoresService) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data', 'application/json')
  @UseInterceptors(FileFieldsInterceptor(STORE_IMAGE_FIELDS, storeImagesMulterOptions))
  create(
    @CurrentUser('id') userId: number,
    @Body() createStoreDto: CreateStoreDto,
    @UploadedFiles(StoreImagesValidationPipe) images: ValidatedStoreImages,
  ) {
    return this.storesService.create(userId, createStoreDto, images);
  }

  @Get()
  findAll() {
    return this.storesService.findPublicStores();
  }

  @Get(':storeId')
  findOne(@Param('storeId', ParseIntPipe) storeId: number) {
    return this.storesService.findPublicStore(storeId);
  }

  @Get(':storeId/products')
  findProducts(@Param('storeId', ParseIntPipe) storeId: number) {
    return this.storesService.findPublicProducts(storeId);
  }

  @Patch(':storeId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data', 'application/json')
  @UseInterceptors(FileFieldsInterceptor(STORE_IMAGE_FIELDS, storeImagesMulterOptions))
  update(
    @Param('storeId', ParseIntPipe) storeId: number,
    @CurrentUser('id') userId: number,
    @Body() updateStoreDto: UpdateStoreDto,
    @UploadedFiles(StoreImagesValidationPipe) images: ValidatedStoreImages,
  ) {
    return this.storesService.update(userId, storeId, updateStoreDto, images);
  }

  @Delete(':storeId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  remove(
    @Param('storeId', ParseIntPipe) storeId: number,
    @CurrentUser('id') userId: number,
  ) {
    return this.storesService.remove(userId, storeId);
  }
}
