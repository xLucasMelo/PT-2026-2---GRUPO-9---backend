import { BadRequestException } from '@nestjs/common';
import { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface';
import { randomUUID } from 'crypto';
import { mkdirSync } from 'fs';
import { unlink } from 'fs/promises';
import { diskStorage } from 'multer';
import { extname, join } from 'path';

// 1 foto principal + 3 menores, igual ao modal do front
export const MAX_IMAGENS_POR_PRODUTO = 4;
export const PASTA_UPLOAD = join(process.cwd(), 'uploads', 'produtos');
export const URL_BASE = '/uploads/produtos';

const TIPOS_PERMITIDOS = ['image/jpeg', 'image/png', 'image/webp'];

mkdirSync(PASTA_UPLOAD, { recursive: true });

export const multerConfig: MulterOptions = {
  storage: diskStorage({
    destination: PASTA_UPLOAD,
    filename: (_req, file, cb) => {
      cb(null, `${randomUUID()}${extname(file.originalname).toLowerCase()}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
  fileFilter: (_req, file, cb) => {
    if (!TIPOS_PERMITIDOS.includes(file.mimetype)) {
      return cb(
        new BadRequestException('Formato inválido. Envie JPG, PNG ou WEBP.'),
        false,
      );
    }
    cb(null, true);
  },
};

export async function removerArquivos(caminhos: string[]) {
  await Promise.all(caminhos.map((c) => unlink(c).catch(() => undefined)));
}

export function caminhoPelaUrl(url: string) {
  return join(PASTA_UPLOAD, url.replace(`${URL_BASE}/`, ''));
}