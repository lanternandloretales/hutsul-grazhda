# Ґражда · реєстр графіки після хвилі 7

У поточній грі є **дві процедурні постаті**, **три наймити з підписами** й **сім позицій запасів без іконки**. Решта прогалин стосується карток, повторного використання спрайтів і дрібних деталей. Усі запропоновані нижче назви стосуються майбутніх оригіналів у `public/assets/`. Чинні файли описані в [ASSET_MANIFEST.md](ASSET_MANIFEST.md).

## 1. Люди

Для кожної основи в таблицях потрібна пара `characters/<основа>_<варіант>_full.png` та `characters/<основа>_<варіант>_portrait.png`. Рекомендований формат обох кадрів — PNG RGBA 1752 × 2336 (3:4). Для `full` залишити прозоре тло, видимі стопи й головний убір, однакову лінію опори в усіх варіантах. Для `portrait` — погруддя з полями для вертикальної рамки. Напрям погляду повної постаті прописати в `nativeFacing`.

* `daily` охоплює весну, літо й осінь, `winter` — зиму. `festive` та `work` потрібні для свят і праці там, де це вказано.
* Наприклад, мандрівний купець матиме `merchant_daily_full.png`, `merchant_daily_portrait.png`, `merchant_winter_full.png` і `merchant_winter_portrait.png`.
* Для текстових подій пріоритет має портрет. Повна постать знадобиться, якщо учасник з’явиться на карті.

### Карта й найм

| Хто | Що видно зараз | Основа | Варіанти |
| --- | --- | --- | --- |
| Купець, `merchant` | Pixi Graphics, спільне обличчя, торба і капелюх. Торгівля без портрета | `merchant` | daily, winter |
| Сусід Петро Бойчук, `guest` | Pixi Graphics, ноги та `portrait(g, true)`. У розмові лише текст | `petro_boichuk` | daily, winter, festive |
| Семен, `seasonal` | Підпис біля роботи, сезонний наймит | `worker_semen` | daily, work, winter |
| Катерина, `servant` | Підпис у дворі або хаті, постійна наймичка | `worker_kateryna` | daily, work, winter |
| Василь, `shepherd` | Підпис вівчаря або ватага | `worker_vasyl` | daily, work, winter |

Джерела — [scene.ts](src/render/scene.ts) (`animatePerson`, `drawMerchant`, `workerPosition`), [art.ts](src/render/art.ts), [worldOverlay.ts](src/ui/worldOverlay.ts), [контракти](src/entities/dynasty.ts). Старий-наставник уже має `elder_idle`, `elder_portrait` і обидва зимові PNG. Коли він сідає на лавку, змінюється позиція тієї ж постаті. Додаткові пози — `elder_seated_full.png`, `elder_seated_winter_full.png`.

### Діти, родичі й передання господарства

У [картці родини](src/ui/hud.ts) нащадок до успадкування має порожню рамку, ім’я, вік і навички. На карті та в хаті діти не мають постатей. PNG самої колиски існує. Межі нижче узгоджено з [колискою](src/systems/interior.ts), розмовою від 6 років, вибором шляху від 12, працею від 14 і [повноліттям](src/systems/dynasty.ts). Це пропозиція для художника.

| Вік / роль | Основа для доньки або жінки | Основа для сина або чоловіка | Варіанти |
| --- | --- | --- | --- |
| До року, немовля в сповитку | `baby_girl` | `baby_boy` | daily, winter, festive |
| 1–5 років | `toddler_girl` | `toddler_boy` | daily, winter, festive |
| 6–11 років | `child_girl` | `child_boy` | daily, winter, festive |
| 12–13 років | `youth_girl` | `youth_boy` | daily, winter, festive |
| 14–17 років | `teen_girl` | `teen_boy` | daily, winter, festive, work |
| Дорослі діти, родичі й спадкоємці | `heir_female` | `heir_male` | daily, winter, festive, work |
| Старші родичі від 70 років | `relative_elder_female` | `relative_elder_male` | daily, winter, festive |
| Партнер дорослої дитини, у картці є лише ім’я | `partner_female` | `partner_male` | daily, winter, festive, work |

[Вибір одягу](src/render/variants.ts) вже використовує `hero_{daily,work,festive,winter}_*` і `bride_{carpathian,polissia,steppe}_{daily,festive,winter}_*`. Після успадкування син використовує героя, донька — карпатську наречену, її чоловік — героя. Окремого робочого вбрання трьох типажів дружини немає. Додати пари `bride_carpathian_work_*`, `bride_polissia_work_*`, `bride_steppe_work_*`. Весілля вже показує наявні святкові портрети.

### Персонажі текстових подій

[Сценарії громади](src/systems/community.ts) показують картки пергаменту. Згадані в оповіді люди не мають окремих вузлів PixiJS. У поминках із ключем `elder` уже є портрет Діда.

| Роль і подія | Основа | Варіанти |
| --- | --- | --- |
| Сусіди-ґазди на толоці, `boundary1–3` | `neighbor_farmer_a`, `neighbor_farmer_b` | daily, winter, work |
| Сусідка й гості двору, `christmas`, `harvestFeast`, `wedding`, `memorial` | `neighbor_woman`, `neighbor_man` | daily, winter, festive |
| Сусідська вдова, `easter` | `neighbor_widow` | daily, festive, winter |
| Колядники, `christmas` | `caroler_female`, `caroler_male` | festive, winter |
| Ватаг і вівчар з полонини, `polonyna`, `forest2–3` | `mountain_vatah`, `mountain_shepherd` | daily, winter, work |
| Голодний опришок і його товариші, `forest1–2` | `opryshok`, `opryshok_companion` | daily, winter |
| Знахарка, `whisper1–3` | `healer` | daily, winter |
| Священник, `whisper1–3` | `priest` | daily, winter, festive |
| Старші оповідачі й учасники плетіння вінків, `kupala` | `storyteller`, `wreath_maker` | daily, festive |
| Хресна та хресний, `christening` | `godmother`, `godfather` | festive, winter |

Окремого мольфара в коді немає. У «Шепоті гір» діють знахарка та священник. `molfar_{daily,winter}_{full,portrait}.png` можна зарезервувати для майбутньої ролі. Імен інших сусідів сценарії не задають.

## 2. Запаси і страви

Джерела — [goods, tableFoods, edibleGoods](src/entities/inventory.ts), [itemArt](src/render/itemArt.ts), [реєстр файлів](src/render/assetPaths.ts). Рівно 7 із 40 ключів `Good` мають `itemArt[id] === null`. У коморі, торбі й доступних торгових пропозиціях видно назву та кількість у рамці. Для `items/` рекомендовано PNG RGBA 512 × 512 або більший квадрат із прозорим тлом та полями близько 10 %.

| ID | Підпис | Файл у `public/assets/items/` | Що розрізнити |
| --- | --- | --- | --- |
| `kulesha` | Кулеша | `kulesha.png` | Густа кукурудзяна каша на дерев’яній тарілці |
| `banosh` | Банош | `banosh.png` | Миска з бринзою, окремо від хліба й кулеші |
| `hardwood` | Тверда деревина | `hardwood.png` | Темні кряжі з виразним зрізом. У верхньому HUD стоїть ▥ |
| `tiles` | Косівські кахлі | `kosiv_tiles.png` | Стос розписаних кахлів |
| `meat` | Свіже м’ясо | `meat_fresh.png` | Сирий шматок, відмінний від `smoked_meat.png` |
| `boards` | Дошки | `boards.png` | Стос тесаних дощок. Також порожня картка столярні в ремеслах |
| `budz` | Будз | `budz.png` | Ціла голівка сиру, окремо від `cheese_bryndza.png` |

* `bread` уже відображається через `item_bread_banosh` → `items/bread_banosh.png`. Для окремої хлібини рекомендовано `items/bread.png`. `banosh` цього файлу не використовує. [Сервірування](src/render/interior.ts) пропускає кулешу й банош через відсутні іконки. У списку «Готова їжа» всі порції є текстовими кнопками незалежно від PNG.
* `cookPotatoes`, `cookMushrooms`, `cookEggs` — [дії](src/systems/actions.ts) з негайним споживанням, без окремих запасів. Для ілюстрацій готових страв підійдуть `potatoes_baked.png`, `mushrooms_cooked.png`, `eggs_boiled.png`. Сировина має іконки.
* Якість `axe` показано текстом. Є `axe.png`, бракує окремих `axe_rusty.png`, `axe_sharp.png`, `axe_forged.png`. Дідова бартка — прапорець `elder.heirloom` та рядок у родині. Запропоновано `bartka_heirloom.png` і `interior/gear_rack_heirloom.png` для вішака.
* Валюти мають власні три PNG. `brush`, `brushwood`, `wetWood`, `firewood` — старі ключі міграції. Чинний запас дров — `wood` з іконкою `firewood.png`.

## 3. Інші деталі світу й інтерфейсу

### Об’єкти та стани без окремого малюнка

| Де | Поточний вигляд | Можливі файли в `public/assets/` |
| --- | --- | --- |
| `torchHours` у [Scene.effects](src/render/scene.ts) | Скіпка освітлює руку героя радіальним світлом. Окремого ліхтаря в механіці немає | `items/torch_lit.png`, `items/torch_unlit.png` |
| `empty`, ділянка саду, незбудовані споруди | Два кілочки з мотузкою, `plotArt` | `buildings/plot_stakes.png`, `nature/orchard_site.png` |
| Погасле багаття | Затемнений `campfire.png` | `buildings/campfire_out.png` |
| Добротна хата, `roof` з `houseLevel=2` | Зовні той самий `hut_stage_4.png`, друга оболонка кімнати вже є | `buildings/hut_upgraded.png` |
| Пошкодження й ремонт | Звичайний спрайт споруди, текст про ремонт | `buildings/damage_overlay_{1,2,3}.png` |
| Зимовий сад, кущі та пні | `apple_tree_empty`, `berries_herbs[_empty]`, `stump` із сезонним відтінком | `nature/apple_tree_winter.png`, `nature/berries_herbs_winter.png`, `nature/berries_herbs_empty_winter.png`, `nature/stump_winter.png` |
| Торба `bag`, берег `bridge` до будівництва | Текстові цілі. `bagArt` не викликається, готова кладка має PNG | `ui/bag.png`, `nature/riverbank_stones.png` |
| Кімната | Двері входять до оболонки, запаси висять групою `hanging_provisions`, стіл накривається іконками | `ui/door_exit.png`, за потреби окремі підвіси для `smokedMeat`, `driedApples`, `mushrooms`, `potato`, `herbs` |
| [Дика природа](src/systems/wildlife.ts) | На картках є тварини. Сліди й зграя показані одним ведмедем або вовком | `nature/bear_tracks.png`, `animals/wolf_pack.png` |

### Картки та кнопки

[HUD](src/ui/hud.ts), [накладки світу](src/ui/worldOverlay.ts) й [стилі](src/style.css) використовують такі замінники. Для піктограм рекомендовано `ui/`, 128 × 128 RGBA. Для ілюстрацій подій — `ui/events/`, 768 × 1024.

* Меню — ⌂ `build.png`, ▤ `store.png`, ⚒ `craft.png`, ◇ `travel.png`, △ `home.png`, ♧ `family.png`, ▣ `saves.png`. Текстові переходи — `household.png`, `chronicle.png`, `calendar.png`, `fair.png`, `barter.png`, `yard_swap.png`, `yard_reset.png`, `export.png`, `import.png`.
* Статус — ❖ `brand_mark.png`, ✦ `honor.png`, ♨ `meals.png`, ☀ / ☾ `day.png` і `night.png`, ◇ `location.png`, прогноз `weather_{clear,rain,snow,fog,wind}.png` та `season_{spring,summer,autumn,winter}.png`. Потреби підписані над CSS-шкалами — `satiety.png`, `warmth.png`, `rest.png`, `health.png`.
* Керування — Ⅱ `pause.png`, `speed_{1,2,4}.png`, ♫ / ♪̸ `sound_on.png` і `sound_off.png`, ⚙ `settings.png`, ◎ `focus_hero.png`, ? `help.png`, ✎ `edit.png`, × `close.png`, ↻ `rotate.png`, 💬 `talk.png`, стрілка `expand.png`. Черга й сон мають текст, смуги та затемнення — `queue.png`, `cancel_order.png`, `sleep.png`, `wake.png`.
* Майстерність, риси, шлях дитини та обов’язки мають назви й числові показники. Основи для піктограм — `skill_{axe,land,hearth,trade}`, `trait_{swift,sturdy,patient,careful}`, `path_{work,craft,literacy,traditions}`, `duty_{cooking,garden,animals,textiles,gathering}`.
* Ремесла показують продукт або ресурс замість зображення станції. Для `fire`, `bridge`, `chopping`, `mill`, `apiary`, `dairy`, `smokehouse`, `forge`, `carpentry`, `stove`, `wheel`, `loom` придатні вже наявні світові спрайти. Торг худобою, будівництво, облаштування, подорожі й черга — текстові списки, відповідні тварини, меблі та споруди вже мають PNG.
* Для подій відсутні окремі сценки `christmas.png`, `easter.png`, `polonyna.png`, `kupala.png`, `harvestFeast.png`, `wedding.png`, `christening.png`, `memorial.png`, `boundary{1,2,3}.png`, `forest{1,2,3}.png`, `whisper{1,2,3}.png`. Використовуються текст і наявна вертикальна рамка.
* Обидві пергаментні рамки й PWA-іконки існують. Фони дерева та пергаменту панелей, підказки, плашки етапів, зворотний відлік, сповіщення й підсумки праці робить CSS. Можливі дев’ятисегментні основи `wood_panel.png`, `parchment_panel.png`, `world_label.png`.

### Свідомо процедурні шари

Залишити динамічними. Окремих PNG для них не потрібно.

* [Scene](src/render/scene.ts) і [Atmosphere](src/render/atmosphere.ts) — контактні та вечірні тіні, контури й кільця вибору, маркер кроку, точки перестановки, полум’я, іскри, тріски, пил, дим, відблиски, вікна, світло печі, кузні, коптильні й скіпки, віньєтка, туман, опади, поземка, листя, світлячки та пилинки.
* [SlopeClutter](src/render/slopeClutter.ts), [SlopeTexture](src/render/slopeTexture.ts) і фільтр схилу — рельєф, трава, папороть, квіти, мох, камінці й осипи, хвоя, гілки, опале листя, снігові плями, брижі, піна й пороги.
* [Резервна карта](src/render/terrain.ts) у разі відсутності схилів малює землю, стежки, річку, траву, квіти, сосни, каміння й написи «Дальній ліс», «Верхня полонина». Наявність давніх функцій `stump`, `bush`, `tentArt`, `fireArt` та інших фаз `plotArt` у `art.ts` не означає пропущених PNG основної сцени.
