# Спрайти «Гуцульської ґражди»

Шляхи наведено від `public/assets/`. Реєстр для PixiJS і HUD міститься в [src/render/assetPaths.ts](src/render/assetPaths.ts). Він охоплює всі 212 файлів PNG, включно з текстурою схилу.

## Карта й природа

| Вузол | Файли | Стани |
| --- | --- | --- |
| Сезонні схили | `terrain/slope_spring.png`, `terrain/slope_summer.png`, `terrain/slope_autumn.png`, `terrain/slope_winter.png` | Чотири карти 2720 × 1530 з однаковими координатами і потічком праворуч. Файли мають розширення `.png`, вміст закодовано як JPEG. |
| Смереки | `nature/spruce_1.png`, `nature/spruce_2.png`, `nature/spruce_1_winter.png`, `nature/spruce_2_winter.png`, `nature/stump.png` | Узимку завантажуються засніжені варіанти. Після рубки лишається пень. |
| Листяний ліс | `nature/beech_<season>.png`, `nature/maple_<season>.png`, `nature/birch_<season>.png`, `nature/birch_grove_<season>.png` | `summer` навесні й улітку, `autumn` восени, `winter` узимку. |
| Валуни | `nature/boulder.png` | Зникають після розчищення, дають камінь. |
| Афини й трави | `nature/berries_herbs.png` → `nature/berries_herbs_empty.png` | Улітку кущ відновлюється через 32 год і дає 4 порції ягід. В інші пори відновлюється за 60 год. Восени дає 2 порції ягід, навесні й узимку ягід немає. |
| Білі гриби | `nature/porcini_mushrooms.png` | Три затінені точки на узліссі з травня до листопада. За сухої погоди відростають за 48 год, після збору впродовж доби від опадів за 12 год. Новий дощ може скоротити очікування до 6–10 год. |
| Яблуня | `nature/apple_tree_blossom.png`, `nature/apple_tree_empty.png`, `nature/apple_tree.png` | Цвіт, дерево без яблук, стиглі плоди. Взимку дерево без плодів. |

## Житло

| Рівень | Файли в `buildings/` |
| --- | --- |
| 0 · Табір | `tent_military.png`, `campfire.png` |
| 1 · Лісовий курінь | `kuren_stage_1.png` → `kuren_stage_2.png` |
| 2 · Зрубна колиба | `hut_stage_0a.png` → `hut_stage_0b.png` → `hut_stage_1.png` → `hut_stage_2.png` → `hut_stage_3.png` → `hut_stage_4.png` |
| 3 · Ґражда | `grazhda_fortress.png` |

Вогнище зберігається біля житла. Коли воно горить, PixiJS малює полум’я, іскри, дим і тепле світло.

## Господарство

| Вузол | Файли в `buildings/` | Стани |
| --- | --- | --- |
| Город | `garden_empty.png` → `garden_plot.png` → `garden_ripe.png` | Кожна з трьох грядок окремо показує, чи землю скопано, засаджено або врожай уже достиг. |
| Дровітня | `drovitnia_empty.png` ↔ `drovitnia.png` | Повний спрайт від чотирьох одиниць дерева. |
| Стіг | `haystack_base.png` → `haystack_half.png` → `haystack.png` | Порожній, до половини включно, понад половину. Місткість 108 одиниць. |
| Водозабір | `stream_bridge.png`, `well_lvl1_zhuravel.png` → `well.png` | Кладка, журавель, крита криниця. Попередній спрайт `well_stage_1.png` є в реєстрі. |
| Зберігання | `cellar_stage_1.png` → `cellar.png`, `komora.png` | Дві фази льоху, одна фаза комори. |
| Пасіка | `apiary_lvl1.png` → `apiary.png` | Один і три вулики. |
| Кошара і стайня | `koshara_stage_1.png` → `koshara_lvl1.png` → `barn_stable.png` | Загорожа, крита кошара, стайня. |
| Курник і будка | `chicken_coop.png`, `dog_kennel_empty.png` | Після будівництва можна придбати птицю та взяти пса із цуценям. |
| Сушарня і коптильня | `drying_rack_lvl1.png` → `smokehouse_stage_1.png` → `smokehouse.png` | Сушарня, стіни майбутньої коптильні, готова коптильня. |
| Майстерні й лазня | `carpentry_bench.png`, `syrovarnia.png`, `forge.png`, `banya.png` | По одній фазі. |
| Дворові вузли | `hand_mill.png`, `wooden_cart.png`, `chopping_block.png`, `yard_bench.png`, `rain_barrel.png` | Жорна, віз, колода для гостріння сокири, лавка й діжка під ринвою. |
| Огорожа | `fence_segment_lvl1.png`, `fence_segment_lvl2.png`, `fence_segment_lvl3.png` | Секції відповідають рівню воріт. |
| Ворота · рівень 1 | `fence_gate_lvl1_closed.png` ↔ `fence_gate_lvl1_open.png` | Тин. |
| Ворота · рівень 2 | `fence_gate_lvl1.png` ↔ `fence_gate_lvl2_open.png` | Частокіл. Файл із суцільною стулкою на диску має назву `fence_gate_lvl1.png`. |
| Ворота · рівень 3 | `gate_fence.png` ↔ `gate_fence_open.png` | Крита брама. |
| Придорожній хрест | `shrine_cross.png` | Дає 3 одиниці Честі після зведення. |

`hut_stage_2.png` і `garden_ripe.png` створено з наявних візуальних зразків для відсутніх фаз. Майбутня виїзна локація «Млин у долині» зарезервована для `watermill.png`. Цього файлу немає в поточному наборі.

## Тварини

| Зона | Файли в `animals/` |
| --- | --- |
| Кошара | `sheep.png` / `lamb.png`, `goat.png` / `kid_goat.png` |
| Стайня | `cow.png` / `calf.png`, `pig.png` / `piglet.png`, `hutsul_horse.png` / `foal.png` |
| Курник і двір | `hen.png`, `rooster.png`, `chicks.png`, `goose.png` / `goslings.png` |
| Будка й ворота | `shepherd_dog.png` / `puppy.png` |
| Комора, хата й подвір’я | `cat_walk.png`, `cat_sleep.png`, `cat_hunt.png`, `cat_ward.png` |
| Дикі тварини | `deer.png`, `wild_boar.png`, `bear.png`, `wolf.png` для карток подій. Решта спрайтів дикої фауни зберігається в бібліотеці. |

## Персонажі та інтер’єр

| Вузол | Файли |
| --- | --- |
| Герой | `characters/hero_<daily\|work\|festive\|winter>_<full\|portrait>.png` |
| Наречені й ґаздиня | `characters/bride_<polissia\|steppe\|carpathian>_<festive\|daily\|winter>_<full\|portrait>.png` |
| Оболонка кімнати | `interior/interior_shell_lvl1.png`, `interior/interior_shell_lvl2.png` |
| Піч | `interior/stove_lvl<1–4>_<off\|lit>.png` |
| Меблі | `interior/bed_lvl<1–2>.png`, `interior/table_lvl<1–2>_empty.png`, `interior/mysnyk_lvl<1–2>.png`, `interior/chest_lvl<1–2>_<closed\|open>.png` |
| Ремесла й декор | `interior/spinning_wheel.png`, `interior/loom_empty.png`, `interior/loom_weaving.png`, `interior/pokut.png`, `interior/cradle.png`, `interior/interior_rug.png`, `interior/zherdka.png`, `interior/hanging_provisions.png`, `interior/hutsul_gear_rack.png` |
| Їжа на столі | `items/bread_banosh.png`, `items/milk.png`, `items/cheese_bryndza.png`, `items/honey.png`, `items/smoked_meat.png` |

## Інтерфейс і товари

Квадратні слоти використовують `ui/card_frame_parchment.png`, портрети й події використовують `ui/card_frame_parchment_vertical.png`. Запаси, ремесла й ярмарок беруть іконки з `items/`. Для дерева використано `items/logs.png`, для столярні й дощок `buildings/carpentry_bench.png`. Усі товари мають зображення в [itemArt.ts](src/render/itemArt.ts). Гарячі страви без власного спрайта позначені зображенням складника та значком тепла. Гаманцю відповідають `items/cut_coins.png`, `items/kreuzers.png` та `items/florins.png`. Дід використовує `characters/elder_idle.png` та `characters/elder_portrait.png` і відповідні варіанти із суфіксом `_winter`.

## Завантаження

Перед запуском і збіркою `optimize-assets.mjs` готує 208 WebP у службовому каталозі. Довша сторона предметів обмежена 192 пікселями, персонажів і портретів 384, будівель 768. Чотири сезонні карти зберігають вихідний формат. Після переходу до нового сезону лишається одна карта в кеші. Оригінали в `public/assets/` не змінюються.

PixiJS v8 завантажує спрайти через відносні URL `./assets/…` за потреби. Карта, кімната й HUD використовують спільний кеш оброблених спрайтів. Обробка обмежує роздільність текстури, видаляє майже біле тло, з’єднане з краями, і обрізає прозорі поля. Спрайти карти сортуються за вертикальною координатою опори. Вона ж задає центр еліпса вибору й контактної тіні.

## Походження двох спрайтів із попередньої версії

Обидва спрайти створено вбудованим ImageGen із прозорим тлом.

[buildings/hut_stage_2.png](public/assets/buildings/hut_stage_2.png)

> Generate one transparent PNG game sprite, hut_stage_2, for a hand-painted realistic isometric 1840s Hutsul settlement. Image 1 is the existing rectangular stone foundation and Image 2 is the same log cabin with exposed roof rafters. Create the intermediate stage: finished dark weathered stacked log walls with interlocked corners and restrained doorway on the SAME low stone footing, completely open top, no roof or rafters yet. Closely match roof-stage facade orientation, camera/footprint, light, subdued colors, and detail; visible bare interior on top. Sprite fills frame with clear padding, neutral true transparent alpha, no scene, no lettering, no separate cast shadow.

[buildings/garden_ripe.png](public/assets/buildings/garden_ripe.png)

> Generate one transparent PNG sprite garden_ripe for this hand-painted realistic isometric 1840s Hutsul game. Use reference garden_plot as visual guide. Match same slightly imperfect rectangular dark earth footprint, camera angle, warm soil, short rustic twig fence, lighting and subtle painterly realism exactly. Replace the low green seedlings with dense mature bushy potato plants ready for harvest, dark green foliage with occasional yellowing leaves and subtle white blossoms, rows still readable at small game scale. No pumpkins, sky, terrain backdrop, people, text or separately cast shadows. True transparent alpha, entire footprint visible, generous clear padding.
