import { Body, Controller, Get, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CreateStoreDto } from './dto/create-store.dto';
import { StoresService } from './stores.service';

@ApiTags('stores')
@Controller('stores')
export class StoresController {
  constructor(private readonly storesService: StoresService) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  create(@CurrentUser('id') userId: number, @Body() createStoreDto: CreateStoreDto) {
    return this.storesService.create(userId, createStoreDto);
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
}
