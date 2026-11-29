INSERT INTO "categories" ("name", "parent_category_id")
SELECT category."name", NULL
FROM (VALUES
  ('Mercado'),
  ('Farmácia'),
  ('Beleza'),
  ('Moda'),
  ('Eletrônico'),
  ('Jogos'),
  ('Brinquedos'),
  ('Casa')
) AS category("name")
WHERE NOT EXISTS (
  SELECT 1
  FROM "categories" existing
  WHERE lower(existing."name") = lower(category."name")
    AND existing."parent_category_id" IS NULL
);
