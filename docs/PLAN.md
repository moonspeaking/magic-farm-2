# План полного переноса Magic Farm 2

Статус по итогам текущей итерации.

## P0 — ресурсы и звук ✅

- Выгружены все недостающие звуки из `extracted/data/sounds` → `web/public/audio` (303 файла: 79 прежних + 124 новых игровых/амбиентных/декорных и др.).
- `web/src/sound.ts`: дополнен картой `SFX` (криты, уровень, босс, оружие, HOS, квестовые предметы, мухоловка); подключены звуки в `bugView.ts`, `boss.ts`, `perksUi.ts`, `hos.ts`.
- `web/e2e/smoke.py` проверяет, что каждый путь в `SFX` существует в `web/public/audio`.
- Перенесены 58 недостающих атласов из `export_all` → `web/public/assets` (эффекты HOS, переходы, кнопки/курсоры); 28 из них добавлены в группу `hos` манифеста (не увеличивают офлайн-precache).

## P1 — мини-игры и оружие ✅

- `web/src/hos.ts`: подсказка (3 шт., `gui/game/anim/hint/star`), ложный клик (`click_penalty/cursor_dissapear` + `hosWrong`), поиск по названию в списке (`name_strike_out` + `found_object_fog` + `hosFoundByName`), эффект находки. Источник полей — `mini_games.xml`, `properties.xml`, эффекты из `export_all`.
- Оружие из `locations/items.xml` (`weapons`: 9 видов, `attack`/`cursor`/`price`): экспорт в `rules.json`, панель кнопок на ферме при `add_weapon`, множитель урона по жукам и боссу, собственные звуки и курсор `cursors/<cursor>.png` (добавлены в precache).

## Локации 3–5 убраны из рантайма (решение пользователя)

- В игре остались только локации 1 и 2. `tools/export_rules.py` больше не пишет `location3`–`location5` в `rules.json`; из `rules.ts` удалены поля `location3/4/5`; карта, выбор локации, фон фермы, постройки и пересчёт декора ограничены `1..2` (`global_map.ts`, `session.ts`, `farm.ts`, `farmBuildings.ts`, `domain/decor.ts`).
- Старые сохранения с `location: 3…5` при загрузке приводятся к 2; данные/заметки по 3–5 остались только в `docs/` и XML оригинала.

## P1 — локации 3–5 (данные из IDA/XML, из рантайма убраны)

- IDA `sub_4A7AE0` и `sub_4A9F70`-reading явно работают с `location_3`, `location_4`, `location_5` (флаги открытия городов/ферм и конфиги из `properties.xml`), но в `main.pak` **нет** `.a3d` фонов фермы/города для 3–5 и **нет** `quests_location_3..5.xml`; строка `quests_location_3` в EXE отсутствует.
- Исправлен экспортёр: `quests_export` теперь выгружает `quest_holders` даже без файла квестов, `bouquet_location` не падает на пустом `dropped_bug_items`, тексты читаются из `properties_ru.xml/locations/location_N/common`. В `rules.json` для локаций 3–5 теперь есть **держатели 6/9/10**, **букеты** и **множители цен** (`product_price_multipler`, `water_price_multipler`), а также декор локации 5.
- Сюжетных деревьев и отдельных фонов для 3–5 в этой сборке нет — порт использует фон локации 1 и не выдумывает квесты.

## P2 — полировка звуков и эффектов ✅

- `web/src/sound.ts`: добавлен `playPath()` для ленивого проигрывания эффектов по пути из `public/audio`. Подключены покупки декора (`sounds/decorations/location_N/on_buy_<name>`), `perksScreen`, `night`, `flycatcherSelectBug`/`flycatcherEatBug`/`flycatcherEatWrongBug`, `dropBugPrize`/`dropBugItems`, состояния кнопок `simple_button_*` (`ui.ts`).
- `web/src/sceneManager.ts`: подтверждённый в `sub_725460` эффект `data/change_screen_effect/animation.a3d` показывается при смене оверлея/модалки (0.23 с), `change_loading_a3d/loading` добавлен в группу `quests` манифеста.
- Фоновые звуки: экспортированы все 6 плейлистов `xml/ambients/ambients_*.xml` (`sub_68ED90`/`sub_690880`/`sub_5AB280`/`sub_5AFB50`); `sound.ts` заменил выдуманный таймер «птиц каждые 10–25 с» на расписание `start_delay_interval`/`time_interval` с режимами `random`/`sequence`, `session.ts` переключает плейлист под экран (ферма/город/карта/мухоловка).
- `web/src/hos.ts`: добавлена переходная заставка `Animations/transition/hos_N` (1.5 с по `meta.duration` из оригинала).
- `web/src/town.ts`: `loadTownTalkers` и `buildNpcs` стали учитывать локацию игрока и использовать `locationRules(rules, location).holders` (для локаций 3–5 держатели и их позиции теперь берутся из `properties.xml`).

## Аудит геометрии окон ✅

Экспортированы **31 окно** из `properties.xml` (`windows` в `rules.json`: `<mf_screen_tooltip_control>` и кнопки экранов). Сверены и исправлены размеры/позиции:

| Окно | Было в порте | Стало (по XML) |
|---|---|---|
| «Опции» (`/root/options`) | рамка 620×520 по центру | полный экран 1024×768: ползунки `(221;319)`/`(221;440)`, метки `(221;265)`/`(221;392)`, галочка `(514;438)`, OK `(407;511 206×62)` |
| «Результаты» | 860×650 по центру, стрелки внизу | `(117;89) 840×680`, `prev (95;31)`/`next (733;30)` 41×39 |
| «Как играть» | 920×680 по центру | `(117;89) 840×650` |
| «Дополнительные квесты» | 900×660 по центру | `(130;159) 800×500` |
| «Новый уровень» | 760×600 по центру | `(220;96) 550×640` |
| Журнал заданий | 700×600 по центру | `(232;146) 570×500` |
| Списки перков/трофеев | 720×620 по центру | `(244;142) 565×590` |
| Город (верхние кнопки) | 3 medium в ряд y=50 | овалы `to_global_map (235;0 209×95)`, `shop_screen_farm (518;0 209×95)`, `product_trader (285;44 253×46)` |

Ферма, магазин букетов, мухоловка и HOS уже использовали точные прямоугольники из `rules.town`, `rules.bouquets.layout`, `rules.flycatcher` и XML HOS; главное меню — точные координаты из `properties_ru.xml` (сверено скриншотом).

## P2 — дополнительные эффекты интерфейса ✅

- Заставка загрузки `assets/change_loading_a3d/loading.webp` подключена к `#loading` в `web/index.html` и добавлена в precache.
- `cursors_a3d/buy`: анимированный курсор покупки в ферме при выборе семени/лунки; курсоры оружия предзагружаются через `Assets.load` (`loadWeaponCursors`), что убрало предупреждения PixiJS.
- `buttons/button_level_up_blinking`: мигающий индикатор у кнопки «Продолжить» на экране нового уровня.
- `gui/blinks/animations/small/small`: мигающий маркер новой задачи на кнопке квестов.
- `buttons/button_oval_big_reload`: анимированная кнопка «Новая игра» во внутриигровом меню.
- `buttons/button_oval_big_blinking`: анимированная подложка кнопки «Начать день» (`shop_screen_farm`) через общий `animatedOvalButton()` в `ui.ts`.
- `gather_quest_item` / `gather_quest_item_last_item` подключены к сбору предметов в HOS.
- Все перечисленные атласы добавлены в `CORE_ANIMS`, чтобы офлайн-режим (`anims("core")`) запускался без ошибок.

## Сколопендра: параметры из bugs.xml ✅

- `web/src/domain/boss.ts`: `bossParams(rules)` читает `bugs.xml/boss_bugs/boss_bigmama` (`total_life`, `speed`, `times_to_kill_veg`, `bug_attack_offset_x`, `off_screen_x_pos`, `hit_time`, `bug_hit_speed_decrase`, `exp`, `prize_count`, `prize_k`) и метки `if_mark_hit`/`kill_bug_mark`/`bug_run_away_mark`.
- `web/src/boss.ts` и `bugs.dropBossPrizes()` больше не используют жёсткие константы для урона, скорости, границы ухода, призов и меток; добавлен тест `bossParams` на реальных `rules.json` (272 теста).

## Поведения жуков: `pour_on_die` ✅

- Перепроверено по IDA: поведение `pour_on_die` (`0x5408b0`, vftable `0xd4bcbc`) при смерти жука (`0x540400`) перебирает растения сцены, считает расстояние от жука до растения и при `distance <= radius_pour * scale` вызывает полив (`0x504370`, строка `first_want_water`). У слизня `radius_pour=100`, у `slug_quest` — `70` (из `bugs.xml/behaviours`).
- В порте: `web/src/domain/bugBehaviours.ts` (`pourOnDieRadius`), `BugView.die()` вызывает `hooks.pourNearby`, `Bugs.pourNearby` поливает свободно (`RidgeView.water()`) растения в радиусе `radius_pour`. Добавлены тесты `bugBehaviours.test.ts`; проверено в браузере: слизень при смерти поливает растение рядом.

## Наборы звуков кнопок ✅

- `web/src/ui.ts`: `ButtonSoundSet` (`SIMPLE`/`DEFAULT`/`MAP`/`PERK`/`CHECKBOX`) — `imageButton` принимает набор звуков.
- Карта локаций (`global_map.ts`) использует `sounds/global_map/button_*`, экраны перков/трофеев (`perksUi.ts`) — `sounds/perks/perk_button_*`, чекбоксы «Опции» (`menu.ts`) — `sounds/checkbox_button/button_*`.
- В `sound.ts` добавлены ключи `default_button_*`, `global_map/button_*`, `checkbox_button/button_*`, `perks/perk_button_*` (все файлы на месте, проверяются smoke-тестом).

## Точечные звуки покупок и призов ✅

- Покупка построек в магазине использует оригинальные `box_buy`, `bochka_buy`, `well_buy` (`shopOffers.ts`, `sound.ts`), а не звуки `change_capacity`.
- Сбор призов из жуков проигрывает `gather_prize_items/money|water|exp` по типу приза (`bugView.ts`).

## Авто-букет (3 уровня) ✅

- По текстам `ru.xml/auto_bouquet` и порогам `auto_bouquet_level/location_N/levels_array`:
  1-й уровень — наведение на цветок в букете подсвечивает этот вид в корзинах (`bouquetCrates.ts`);
  2-й уровень — клик по пустому слоту букета автоматически добавляет доступный цветок из корзины;
  3-й уровень — короткий клик по букету (без перетаскивания) собирает все пустые слоты.
- `bouquet.ts`: `highlightProduct()`, `autoFillOrder()`, различение клика и перетаскивания (`moved` в `BouquetDrag`); проверено в браузере (2 ур. — 1 слот, 3 ур. — 4 слота).

## Мухоловка: параметры want_control из XML ✅

- `tools/export_rules.py` дополнительно выгружает из `mini_games.xml/flycathcer` поля `want_control`: `wantCounts` (count=3/4/5), `showTime` (0.85), `transparentTime` (1), `wantZoom` (2), `wantBugZoom` (0.5), `waysDelay` (3/3), `delayFlycatcherAnim` (2).
- `web/src/flycatcher.ts` использует пороги `wantCounts` (3, затем 3+4=7) для уровней замедления, время показа/затухания иконки и задержку спавна по маршрутам из XML; `flycatcherView.ts` берёт зум пузыря/иконки из XML вместо констант.

## P2 — уточнения по IDA ✅

- Перепроверено по IDA: `boss_bigfire`, `wave_loop`, `stole_products`, `quests_location_3/4/5` отсутствуют в бинарнике (ASCII + UTF-16 по всему файлу); `dec_miss_click_time=5`/`max_miss_clicks=5` (`sub_A78440`, RTTI `merid::unexpected_journey::NecessaryObjectsByNameSceneObject`) относятся к отдельной сцене `unexpected_journey`, а не к фермерским HOS, поэтому штраф времени в HOS не выдумывается.
- `next_person` и `move_to_center` подтверждены как диалоговые/камерные команды (`sub_71C6D0`), не влияющие на квестовое состояние.
- `highscores.dat` (`*.hs`) разобран и реализован кодеком (`domain/highscores.ts`).
- Формулы Робина восстановлены по IDA и внедрены (`docs/helper-ida.md`): урон огня
  `skill("helper_attack") * breath_attack * (1 + percent_helper_fire_attack_add)` каждый кадр в конусе
  `radius_breath=250`, `size_breath=80°`; кулдаун — линейное вычитание бонусов декора и перков/трофеев
  (`4B7CA0`); зум — интерполяция `0.80→1.0` по `level_robin` 0..20 (`455B50`, `4B89B0`);
  скорость — по навыкам/бонусам/декору и конфете (`+0.5` к множителю), голод casual ×10, отдых до
  нового дня/сцены, конфета 15 с → 5 с; выбор целей автоматический с весами `start_skill_prob` /
  `per_level_skill_prob`; направление взгляда — 8 направлений (`401D30/4B63C0`), атака с дистанции
  `attack_range=175`, крит клюва — мгновенное убийство; перк «Собиратель» собирает выпавшие
  из жуков предметы вместо выдуманной награды за цветок. Уточнены по IDA: контроллер выбора
  (`4BE4E0/4BE780`: 750 мс после сброса, бонус +1 к весам, 10-секундный запрет повтора типа
  прошлой цели), мгновенный сбор продукта/приза по прибытии без `PRODUCT_PERIOD`/`EAT_TIME`,
  отсутствие hover-смещений 60/70 px (цель — клетка `4533F0`), опыт за убийство
  (`5347F0`/`4BBC70`/`4B9EB0`: `percent_chance_multiple_exp_helper` только для клюва Робина,
  огонь даёт опыт герою); `percent_helper_attack_speed` не читается в EXE. Навигационная
  сетка 43×52 (клетки 24×15 px) с препятствиями из `obstacles` XML и грядок, поиск ближайшей
  проходимой клетки (`4533F0`) и следование по пути реализованы в `domain/helperNav.ts`.

## Проверка квестовых цепочек от начала до конца ✅

- Добавлен интеграционный тест `web/src/questChains.integration.test.ts`: он проходит движком все
  корни и подквесты локаций 1–2 в обычном и хардкорном режимах (включая `for_cart`/`for_cart_hardcore`,
  `outro`, `global_shop`, `hidden_potential`, `hos_quest_1…6`, `cover`, `tablet`, `spire`,
  `skolopendra_2` и финал до `win_game`) и все 4 чемпионата; диалоги выбираются по условиям,
  мини-игры/HOS/босс и ресурсные условия задач имитируются как действия игрока. Проверяется отсутствие
  предупреждений движка и обращений к несуществующим диалогам.
- Исправлены найденные разрывы:
  - экспорт `quest_conds`: условия из строки-атрибута `conditions="..."` (`have_empty_ridge`,
    `have_not_empty_ridge`, `can_level_up`, `need_sell_flowers`) больше не теряются рядом с вложенными
    условиями (раньше пропадали `have_not_empty_ridge` у `etap_4/talk`, `have_empty_ridge` у
    `etap_7/talk` и т. п.);
  - `Quests.node(ref)` учитывает `sub` — диалоги подквестов снова находятся (`etap_1/wait`,
    `final_etap_1/talk` и др.);
  - `select_actions` исполняют все подходящие действия, а не останавливаются на первом условном
    (иначе `etap_7/talk` делал только `enable_quest wait`, не запуская задачу и диалог);
  - из нескольких `start_dialog*` выбирается первый существующий диалог: `cover/wait` и `tablet/wait`
    открывают свой `wait`, а не отсутствующий корневой, `talk_2` не перекрывается заглушкой `talk_1`;
  - `enable_quest`/`enable_sub_quest` разрешают вложенные имена от текущего узла (исправлен
    хардкорный путь `etap_5/talk_2 → trademan → trademan/talk → trademan/wait`);
  - активные `wait`-подквесты закрытых корней без незавершённой задачи корня больше не перекрывают
    клик по NPC (иначе `hidden_potential/wait` блокировал `etap_7/talk`);
  - добавлены условия `have_not_empty_ridge`, `can_level_up`, `need_sell_flowers`.
- Добавлены точечные тесты в `quests.integration.test.ts`, `questQueries.test.ts` и
  `tools/test_exporters.py`; всего 69 файлов / 286 тестов Vitest и 14 Python-тестов.

## Остаток (ограничен данными оригинала)

- `boss_bigfire` и 11 жуков из `<bugs>` без `.a3d` (всего 12 уникальных записей `bugs.xml` без ассетов: `boss_bigfire`, `dragonfly`, `fire`, `fly`, `golem`, `golem_small`, `grasschopper`, `octopus`, `phenix`, `phenix_egg`, `shell`, `wasp`) не имеют ассетов в `main.pak` — реализация без них была бы выдумыванием графики. Перепроверено по IDA: в сегментах EXE нет строк `boss_bigfire`, `wave_loop`, `stole_products` (ASCII/UTF-16), `xml/bugs.xml` читается в `0x726164`, атрибут `folder` — в `0x679313`; в распакованном `main.pak` (4318 файлов) папки этих 12 записей отсутствуют.
- Точный тайм-код/штрафы HOS и полный автомат `HelperTarget` не подтверждены разбором; текущие эффекты HOS визуально-звуковые без выдуманного штрафа времени.
- Импорт/экспорт `*.hs` из экрана «Результаты» опционален (кодек готов, UI пока работает с `localStorage`).
- 6 отключённых в XML трофеев (`bigmama_kill`, `cloud`, `fire_heart`, `flying_basket`, `lily`, `pump` — `enabled="false"`, пустые уровни без условий/бонусов) не включаются намеренно; IDA подтверждает чтение `xml/trophy.xml` (`0x7266b8`) и атрибутов `enabled` (`0x58f116`) и `max_level` (`0x58f062`).
