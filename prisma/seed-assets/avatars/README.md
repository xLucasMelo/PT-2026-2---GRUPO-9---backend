# Avatares da seed

Coloque os arquivos de avatar nesta pasta usando o username como nome do arquivo: `leonardo.jpg`, `raphael.png` etc. Formatos aceitos: JPG, JPEG, PNG e WebP.

A seed envia os arquivos ao bucket configurado por `SUPABASE_PRODUCT_IMAGES_BUCKET` (padrão: `product-images`) para o caminho estável `users/seed/{username}.{ext}`, atualizando o objeto existente e salvando a URL pública em `User.profilePictureUrl`.

Sem um arquivo local para determinado username, a seed preserva a URL de avatar que já estiver cadastrada para esse usuário.
