import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcrypt';
import { Pool } from 'pg';
import { PrismaClient } from '../src/generated/prisma/client';

const TEST_PASSWORD = 'StockioTeste2026!';
const TEST_USERS = [
  { email: 'leonardo@example.com', username: 'leonardo', name: 'Leonardo Hamato' },
  { email: 'raphael@example.com', username: 'raphael', name: 'Raphael Hamato' },
  { email: 'donatello@example.com', username: 'donatello', name: 'Donatello Hamato' },
  { email: 'michelangelo@example.com', username: 'michelangelo', name: 'Michelangelo Hamato' },
  { email: 'splinter@example.com', username: 'splinter', name: 'Mestre Splinter' },
  { email: 'skipper@example.com', username: 'skipper', name: 'Capitão Skipper' },
  { email: 'kowalski@example.com', username: 'kowalski', name: 'Kowalski' },
  { email: 'rico@example.com', username: 'rico', name: 'Rico Pinguim' },
  { email: 'recruta@example.com', username: 'recruta', name: 'Recruta Pinguim' },
  { email: 'naruto@example.com', username: 'naruto', name: 'Naruto Uzumaki' },
  { email: 'sasuke@example.com', username: 'sasuke', name: 'Sasuke Uchiha' },
  { email: 'kakashi@example.com', username: 'kakashi', name: 'Kakashi Hatake' },
  { email: 'itachi@example.com', username: 'itachi', name: 'Itachi Uchiha' },
  { email: 'shikamaru@example.com', username: 'shikamaru', name: 'Shikamaru Nara' },
  { email: 'optimus@example.com', username: 'optimus', name: 'Optimus Prime' },
  { email: 'baymax@example.com', username: 'baymax', name: 'Baymax' },
];

const CHARACTER_FIXTURES = [
  { ownerEmail: 'michelangelo@example.com', category: 'Mercado', store: 'Pizza do Mikey', products: [['Pizza Margherita', 'Pizza artesanal de queijo, tomate e manjericão.', '39.90', 12], ['Pizza Calabresa', 'Pizza artesanal com calabresa e cebola.', '44.90', 8], ['Pizza Quatro Queijos', 'Pizza artesanal com quatro tipos de queijo.', '49.90', 6], ['Esfiha de Carne', 'Esfiha assada de carne temperada.', '8.50', 24], ['Pão de Alho', 'Pão de alho recheado com queijo.', '12.00', 15]] },
  { ownerEmail: 'michelangelo@example.com', category: 'Mercado', store: 'Ninja Doces', products: [['Brownie Clássico', 'Brownie de chocolate meio amargo.', '9.90', 20], ['Brownie com Nutella', 'Brownie recheado com creme de avelã.', '13.90', 12], ['Brigadeiro Tradicional', 'Brigadeiro artesanal coberto com granulado.', '4.50', 40], ['Brigadeiro de Pistache', 'Brigadeiro artesanal de pistache.', '6.00', 18], ['Bolo no Pote', 'Bolo de chocolate com brigadeiro no pote.', '15.90', 10]] },
  { ownerEmail: 'donatello@example.com', category: 'Eletrônico', store: 'Donnie Tech', products: [['Fone Bluetooth', 'Fone sem fio com estojo de carregamento.', '189.90', 14], ['Carregador USB-C', 'Carregador rápido USB-C.', '89.90', 25], ['Smartwatch', 'Relógio inteligente com monitoramento diário.', '299.90', 8], ['Hub USB', 'Hub com quatro portas USB.', '79.90', 11], ['Power Bank', 'Bateria portátil de 10000 mAh.', '119.90', 0]] },
  { ownerEmail: 'kowalski@example.com', category: 'Eletrônico', store: 'Kowalski Labs', products: [['Teclado Mecânico', 'Teclado mecânico compacto para computador.', '249.90', 9], ['Mouse Óptico', 'Mouse óptico com ajuste de sensibilidade.', '99.90', 18], ['Webcam HD', 'Webcam para chamadas e gravações.', '159.90', 7], ['Microfone USB', 'Microfone USB para reuniões e streaming.', '219.90', 5], ['Suporte para Notebook', 'Suporte ajustável para notebook.', '89.90', 13]] },
  { ownerEmail: 'rico@example.com', category: 'Mercado', store: 'Rico Snacks', products: [['Batata Chips', 'Batata chips crocante sabor original.', '8.90', 30], ['Pipoca Temperada', 'Pipoca pronta com tempero especial.', '7.50', 22], ['Amendoim Torrado', 'Amendoim torrado e levemente salgado.', '6.90', 26], ['Mix de Snacks', 'Mix crocante de salgadinhos.', '12.90', 15], ['Biscoito Salgado', 'Biscoito salgado para lanches.', '5.90', 0]] },
  { ownerEmail: 'skipper@example.com', category: 'Mercado', store: 'Operação Café', products: [['Café em Grãos', 'Café especial em grãos, torra média.', '42.90', 12], ['Café Moído', 'Café especial moído na hora.', '36.90', 18], ['Cappuccino', 'Mistura para cappuccino cremoso.', '19.90', 16], ['Caneca Térmica', 'Caneca térmica para bebidas quentes.', '49.90', 8], ['Cookie de Chocolate', 'Cookie artesanal com gotas de chocolate.', '7.90', 25]] },
  { ownerEmail: 'naruto@example.com', category: 'Mercado', store: 'Ichiraku Ramen', products: [['Ramen Shoyu', 'Lámen com caldo à base de shoyu.', '32.90', 10], ['Ramen Missô', 'Lámen com caldo de missô.', '34.90', 9], ['Ramen Picante', 'Lámen com caldo apimentado.', '36.90', 7], ['Guioza', 'Porção de guioza preparada no vapor.', '22.90', 14], ['Chá Verde', 'Chá verde servido gelado.', '9.90', 20]] },
  { ownerEmail: 'itachi@example.com', category: 'Moda', store: 'Akatsuki Store', products: [['Camiseta Akatsuki', 'Camiseta estampada de algodão.', '69.90', 15], ['Moletom Nuvem', 'Moletom confortável com estampa temática.', '159.90', 8], ['Boné Preto', 'Boné preto ajustável.', '59.90', 12], ['Bolsa Transversal', 'Bolsa compacta para uso diário.', '89.90', 6], ['Chaveiro Colecionável', 'Chaveiro temático colecionável.', '19.90', 0]] },
  { ownerEmail: 'optimus@example.com', category: 'Eletrônico', store: 'Prime Cybertron Store', products: [['Robô Programável', 'Kit de robô programável para montagem.', '399.90', 5], ['Kit de Sensores', 'Conjunto de sensores eletrônicos.', '129.90', 12], ['Placa de Desenvolvimento', 'Placa para projetos de eletrônica.', '189.90', 9], ['Carregador Inteligente', 'Carregador com múltiplas proteções.', '99.90', 16], ['Luminária LED', 'Luminária LED com ajuste de intensidade.', '79.90', 14]] },
  { ownerEmail: 'baymax@example.com', category: 'Farmácia', store: 'Baymax Care', products: [['Massageador Portátil', 'Massageador portátil para relaxamento.', '149.90', 8], ['Almofada Térmica', 'Almofada térmica para conforto e bem-estar.', '89.90', 11], ['Balança Digital', 'Balança digital para acompanhamento diário.', '69.90', 7], ['Máscara de Dormir', 'Máscara macia para auxiliar no descanso.', '29.90', 20], ['Garrafa Térmica', 'Garrafa térmica para água e infusões.', '59.90', 0]] },
] as const;

const STORE_REVIEW_TEXTS = [
  'Atendimento rápido e produtos conforme o anúncio.',
  'Boa experiência de compra. Voltarei a comprar.',
  'Entrega dentro do prazo e produto bem embalado.',
];

const PRODUCT_REVIEW_TEXTS = [
  'Produto de ótima qualidade.',
  'Atendeu às minhas expectativas.',
  'Bom custo-benefício.',
];

const AVATAR_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'] as const;
const AVATAR_CONTENT_TYPES: Record<(typeof AVATAR_EXTENSIONS)[number], string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};
const AVATARS_DIRECTORY = resolve(process.cwd(), 'prisma/seed-assets/avatars');
const AVATARS_BUCKET = process.env.SUPABASE_PRODUCT_IMAGES_BUCKET?.trim() || 'product-images';
let avatarStorageClient: SupabaseClient | null = null;

function getAvatarStorageClient(): SupabaseClient {
  if (avatarStorageClient) return avatarStorageClient;
  const url = process.env.SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceRoleKey) {
    throw new Error('Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY para enviar os avatares da seed.');
  }
  avatarStorageClient = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return avatarStorageClient;
}

async function uploadSeedAvatar(username: string): Promise<string | null> {
  for (const extension of AVATAR_EXTENSIONS) {
    const filePath = resolve(AVATARS_DIRECTORY, `${username}${extension}`);
    let file: Buffer;
    try {
      file = await readFile(filePath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
      throw error;
    }

    const objectPath = `users/seed/${username}${extension}`;
    const bucket = getAvatarStorageClient().storage.from(AVATARS_BUCKET);
    const { error } = await bucket.upload(objectPath, file, {
      contentType: AVATAR_CONTENT_TYPES[extension],
      upsert: true,
      cacheControl: '3600',
    });
    if (error) throw new Error(`Falha ao enviar o avatar de ${username}: ${error.message}`);
    return bucket.getPublicUrl(objectPath).data.publicUrl;
  }
  return null;
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('Defina DATABASE_URL antes de executar o seed.');

  const pool = new Pool({ connectionString });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
  const passwordHash = await bcrypt.hash(TEST_PASSWORD, 10);

  try {
    const users = [];
    let avatarsUploaded = 0;
    for (const data of TEST_USERS) {
      const profilePictureUrl = await uploadSeedAvatar(data.username);
      if (profilePictureUrl) avatarsUploaded += 1;
      users.push(await prisma.user.upsert({
        where: { email: data.email },
        update: {
          username: data.username,
          name: data.name,
          passwordHash,
          ...(profilePictureUrl ? { profilePictureUrl } : {}),
        },
        create: {
          ...data,
          passwordHash,
          ...(profilePictureUrl ? { profilePictureUrl } : {}),
        },
      }));
    }

    const usersByEmail = new Map(users.map((user) => [user.email, user]));
    const categories = new Map<string, number>();

    for (const fixture of CHARACTER_FIXTURES) {
      let category = await prisma.category.findFirst({
        where: { name: { equals: fixture.category, mode: 'insensitive' }, parentCategoryId: null },
      });
      if (!category) {
        category = await prisma.category.create({ data: { name: fixture.category } });
      }
      categories.set(fixture.category, category.id);
    }

    let storesCreated = 0;
    let productsCreated = 0;
    let storeRatingsCreated = 0;
    let productRatingsCreated = 0;
    let commentsCreated = 0;

    for (const fixture of CHARACTER_FIXTURES) {
      const categoryId = categories.get(fixture.category);
      if (!categoryId) throw new Error(`Categoria não encontrada: ${fixture.category}`);
      const owner = usersByEmail.get(fixture.ownerEmail);
      if (!owner) throw new Error(`Proprietário não encontrado: ${fixture.ownerEmail}`);
      const reviewers = users.filter((user) => user.id !== owner.id).slice(0, 3);

      let store = await prisma.store.findFirst({ where: { userId: owner.id, name: fixture.store } });
      if (!store) {
        store = await prisma.store.create({
          data: {
            userId: owner.id,
            categoryId,
            name: fixture.store,
            description: `Loja de demonstração da categoria ${fixture.category}.`,
          },
        });
        storesCreated += 1;
      }

      const storeRatings = [];
      for (const [index, user] of reviewers.entries()) {
        let rating = await prisma.storeRating.findFirst({ where: { storeId: store.id, userId: user.id } });
        if (!rating) {
          rating = await prisma.storeRating.create({
            data: {
              storeId: store.id,
              userId: user.id,
              rating: [5, 4, 3][index],
              comment: STORE_REVIEW_TEXTS[index],
            },
          });
          storeRatingsCreated += 1;
        }
        storeRatings.push(rating);
      }

      for (const [index, rating] of storeRatings.entries()) {
        const replyUser = reviewers[(index + 1) % reviewers.length];
        const content = index === 0 ? 'Obrigado por compartilhar sua experiência!' : 'Também tive uma boa experiência nesta loja.';
        const existingComment = await prisma.ratingComment.findFirst({
          where: { userId: replyUser.id, storeRatingId: rating.id, content },
        });
        if (!existingComment) {
          await prisma.ratingComment.create({
            data: { userId: replyUser.id, storeRatingId: rating.id, content },
          });
          commentsCreated += 1;
        }
      }

      for (const [index, [name, description, price, stock]] of fixture.products.entries()) {
        let product = await prisma.product.findFirst({ where: { storeId: store.id, name } });
        if (!product) {
          product = await prisma.product.create({
            data: { storeId: store.id, categoryId, name, description, price, stock },
          });
          productsCreated += 1;
        }

        for (const [reviewerIndex, reviewer] of reviewers.entries()) {
          if (reviewerIndex === 2) continue;
          const existingRating = await prisma.productRating.findFirst({
            where: { productId: product.id, userId: reviewer.id },
          });
          if (!existingRating) {
            await prisma.productRating.create({
              data: {
                productId: product.id,
                userId: reviewer.id,
                rating: 5 - ((index + reviewerIndex) % 2),
                comment: PRODUCT_REVIEW_TEXTS[(index + reviewerIndex) % PRODUCT_REVIEW_TEXTS.length],
              },
            });
            productRatingsCreated += 1;
          }
        }
      }
    }

    console.log(JSON.stringify({
      storesCreated,
      productsCreated,
      storeRatingsCreated,
      productRatingsCreated,
      commentsCreated,
      avatarsUploaded,
      accounts: TEST_USERS.map(({ email }) => email),
      password: TEST_PASSWORD,
    }, null, 2));
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
