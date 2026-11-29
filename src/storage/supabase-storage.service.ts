import {
  Injectable,
  InternalServerErrorException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const DEFAULT_PRODUCT_IMAGES_BUCKET = 'product-images';

export type StoredObject = {
  path: string;
  publicUrl: string;
};

/**
 * Acesso ao Supabase Storage restrito ao backend (chave service_role).
 *
 * O cliente é criado sob demanda: a ausência das variáveis de ambiente não
 * impede a inicialização da aplicação nem as rotas de leitura — apenas as
 * operações de upload/remoção falham com uma mensagem clara.
 */
@Injectable()
export class SupabaseStorageService {
  private readonly logger = new Logger(SupabaseStorageService.name);
  private client: SupabaseClient | null = null;

  constructor(private readonly config: ConfigService) {}

  get productImagesBucket(): string {
    return (
      this.config.get<string>('SUPABASE_PRODUCT_IMAGES_BUCKET')?.trim() ||
      DEFAULT_PRODUCT_IMAGES_BUCKET
    );
  }

  /**
   * Envia um objeto novo. `upsert: false` garante que um arquivo existente
   * nunca seja substituído; o caminho é sempre gerado pelo backend.
   */
  async upload(
    path: string,
    body: Buffer,
    contentType: string,
  ): Promise<StoredObject> {
    const bucket = this.getClient().storage.from(this.productImagesBucket);
    const { error } = await bucket.upload(path, body, {
      contentType,
      upsert: false,
      cacheControl: '31536000',
    });

    if (error) {
      this.logger.error(
        `Falha ao enviar objeto ao Storage (bucket "${this.productImagesBucket}"): ${error.message}`,
      );
      throw new InternalServerErrorException(
        'Não foi possível enviar as imagens do produto. Tente novamente.',
      );
    }

    const { data } = bucket.getPublicUrl(path);
    return { path, publicUrl: data.publicUrl };
  }

  /**
   * Extrai o caminho do objeto a partir de uma URL pública deste bucket.
   * Retorna null para URLs externas (que não devem ser removidas do Storage).
   */
  pathFromPublicUrl(url: string): string | null {
    const marker = `/storage/v1/object/public/${this.productImagesBucket}/`;
    const markerIndex = url.indexOf(marker);
    if (markerIndex < 0) return null;
    try {
      return decodeURIComponent(url.slice(markerIndex + marker.length).split('?')[0]);
    } catch {
      return null;
    }
  }

  /** Remove objetos (melhor esforço): falhas são registradas, nunca lançadas. */
  async removeQuietly(paths: string[]): Promise<void> {
    if (paths.length === 0) return;
    try {
      const { error } = await this.getClient()
        .storage.from(this.productImagesBucket)
        .remove(paths);
      if (error) {
        this.logger.warn(
          `Não foi possível remover ${paths.length} objeto(s) do Storage: ${error.message}. Caminhos: ${paths.join(', ')}`,
        );
      }
    } catch (error) {
      this.logger.warn(
        `Não foi possível remover ${paths.length} objeto(s) do Storage: ${(error as Error).message}. Caminhos: ${paths.join(', ')}`,
      );
    }
  }

  private getClient(): SupabaseClient {
    if (this.client) return this.client;

    const url = this.config.get<string>('SUPABASE_URL')?.trim();
    const serviceRoleKey = this.config
      .get<string>('SUPABASE_SERVICE_ROLE_KEY')
      ?.trim();

    if (!url || !serviceRoleKey) {
      const missing = [
        !url && 'SUPABASE_URL',
        !serviceRoleKey && 'SUPABASE_SERVICE_ROLE_KEY',
      ].filter(Boolean);
      this.logger.error(
        `Supabase Storage não configurado. Variáveis ausentes: ${missing.join(', ')}.`,
      );
      throw new ServiceUnavailableException(
        'O envio de imagens não está configurado no servidor. Cadastre o produto sem imagens ou contate o administrador.',
      );
    }

    this.client = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    return this.client;
  }
}
