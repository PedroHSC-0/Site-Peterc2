PASTA DE IMAGENS DA PÁGINA SOBRE (GALERIA COM SELETOR DE SHOWS)
================================================================

Shows organizados em subpastas:
1. confraterniza-soul/  -> Fotos do Show Confraterniza Soul (06/09/2026 - 10 fotos)
2. feira-astral/        -> Fotos do Show na Feira Astral (10/10/2026 - 16 fotos)
3. halloween-olimpo/    -> Fotos do Show Halloween Olimpo (06/11/2026 - 10 fotos)

Como funciona no site:
No arquivo content/sobre.json, a chave "aboutGalleries" gerencia todos os shows
(incluindo eventos futuros como "Heavy Chama" de 14/11/2026, ainda sem fotos).
Ao rodar `python scripts/build.py`, os dados são compilados para content/data.json
e assets/js/site-data.js. Na página Sobre, um seletor dinâmico permite ao visitante
alternar entre os shows no mesmo carrossel, com visualização ampliada (lightbox).
