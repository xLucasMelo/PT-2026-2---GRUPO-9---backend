-- Subcategorias de produto, iguais aos filtros das páginas de categoria do
-- front-end (app/dados/categorias.ts), na mesma ordem. A ordem de inserção
-- define a ordem exibida nos modais de produto.
INSERT INTO "categories" ("name", "parent_category_id")
SELECT sub."name", parent."id"
FROM (VALUES
  ('Mercado', 1, 'Padaria'), ('Mercado', 2, 'Frutas'), ('Mercado', 3, 'Bebidas'), ('Mercado', 4, 'Limpeza'), ('Mercado', 5, 'Outros'),
  ('Farmácia', 1, 'Medicamentos'), ('Farmácia', 2, 'Higiene'), ('Farmácia', 3, 'Vitaminas'), ('Farmácia', 4, 'Bem-estar'), ('Farmácia', 5, 'Outros'),
  ('Beleza', 1, 'Maquiagem'), ('Beleza', 2, 'Cabelo'), ('Beleza', 3, 'Pele'), ('Beleza', 4, 'Perfumes'), ('Beleza', 5, 'Outros'),
  ('Moda', 1, 'Feminino'), ('Moda', 2, 'Masculino'), ('Moda', 3, 'Calçados'), ('Moda', 4, 'Acessórios'), ('Moda', 5, 'Outros'),
  ('Eletrônico', 1, 'Celulares'), ('Eletrônico', 2, 'Notebooks'), ('Eletrônico', 3, 'TVs'), ('Eletrônico', 4, 'Acessórios'), ('Eletrônico', 5, 'Outros'),
  ('Jogos', 1, 'Consoles'), ('Jogos', 2, 'PC'), ('Jogos', 3, 'Acessórios'), ('Jogos', 4, 'Jogos'), ('Jogos', 5, 'Outros'),
  ('Brinquedos', 1, 'Bonecas'), ('Brinquedos', 2, 'Carrinhos'), ('Brinquedos', 3, 'Educativos'), ('Brinquedos', 4, 'Jogos'), ('Brinquedos', 5, 'Outros'),
  ('Casa', 1, 'Decoração'), ('Casa', 2, 'Cozinha'), ('Casa', 3, 'Quarto'), ('Casa', 4, 'Banheiro'), ('Casa', 5, 'Outros')
) AS sub("parent", "position", "name")
JOIN "categories" parent
  ON lower(parent."name") = lower(sub."parent")
 AND parent."parent_category_id" IS NULL
WHERE NOT EXISTS (
  SELECT 1
  FROM "categories" existing
  WHERE existing."parent_category_id" = parent."id"
    AND lower(existing."name") = lower(sub."name")
)
ORDER BY parent."id", sub."position";
