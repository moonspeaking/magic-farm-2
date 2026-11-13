# Magic Farm 2 → PWA (TypeScript + PixiJS)

https://moonspeaking.github.io/magic-farm-2

Личный порт «Волшебной фермы 2» (SmallGames, 2011). Графика, звук и правила берутся
из установленной игры, код пишется заново. Ресурсы принадлежат правообладателю,
поэтому сборка только для себя: в магазины не выкладывать.

## Что где

| Путь | Что это |
|---|---|
| `tools/unpak.py` | распаковка `main.pak` → `extracted/` |
| `tools/a3d.py` | парсер `.a3d` (`--check <папка>` читает все 595 файлов байт в байт) |
| `tools/a3d_render.py` | рендер сцены `.a3d` в момент времени t |
| `tools/export_pixi.py` | запекание `.a3d` в атласы PixiJS (`.webp` + `.json`) |
| `tools/export_rules.py` | правила, цены, уровни построек и русские тексты из `xml/` → `rules.json` |
| `tools/export_ui.py` | статичная графика интерфейса (кнопки, рамки, иконки магазина) → `web/public/ui` |
| `docs/a3d_format.md` | описание форматов `main.pak` и `.a3d` |
| `tools/make_icons.py` | значки PWA из кадра главного меню (`a3d_render.py main_menu.a3d кадр.png 20`) |
| `web/` | игра: Vite + TypeScript + PixiJS 8 + vite-plugin-pwa |

Python-инструментам нужны Pillow и numpy.

## Конвейер ресурсов

```bash
GAME="$HOME/Library/Application Support/CrossOver/Bottles/Farm/drive_c/Program Files/Farm2"
python3 tools/unpak.py "$GAME/main.pak" extracted
cd tools
python3 export_pixi.py ../extracted/data ../web/public/assets vegetations_a3d/fialka_1/fialka_1.a3d …
python3 export_rules.py "$GAME/xml" ../web/public/data/rules.json fialka_1 fialka_2_1 orhideya_1 lotos_1
python3 export_ui.py ../extracted/data ../web/public/ui
```

Каждая анимация становится одной страницей атласа `имя.webp` и файлом `имя.json` в формате
TexturePacker JSON Hash. `PIXI.Assets.load()` читает его как обычный Spritesheet. Сверх стандарта в JSON есть:
- `frames[*].anchor` — начало координат сцены оригинала, поэтому спрайт встаёт в ту же точку, что в игре;
- `a3d.fps`, `a3d.duration` — частота запекания (30 кадров/с) и длина;
- `a3d.points` — узлы-пустышки сцены: `pivot_point` (основание растения), `node_01`… (где растут цветы).

Если анимация не влезает в страницу 2048×2048, она уменьшается, и это записывается в `meta.scale`.
PixiJS учитывает его сам. `python3 export_pixi.py <data> <out> --all` экспортирует всё и пишет отчёт `export_report.json`.

## Игра: ферма первой локации

```bash
cd web
npm install
npm run dev            # http://localhost:5173, ?speed=10 ускоряет игровые таймеры
```

Цикл как в оригинале: **подготовка к дню (магазин) → игровой день → итоги**. Прогресс сохраняется
в `localStorage` (кнопка «Новая игра» сбрасывает его).

**Подготовка к дню** — ферма с панелью магазина внизу и кнопкой «Начать день» (позиция `start_day`
из `shop_screen_farm`). В магазине (цены и тексты — из XML и `ru.xml`):
- семена `buy_vegetation_set`: Фиалка 20, Орхидея 100, Лотос 50 → сажаются в свободную лунку;
- лунка: 50 (`items.xml`), место выбирается из 5 мест `not_installed`, подтверждение «Вы действительно хотите купить лунку?»;
- корзина (`product_storage`), резервуар для воды (`water_storage`), фонтан (`well`) — по уровням с ценами
  и вместимостями `change_capacity`; купленные уровни встают на ферме в свои позиции;
- вода: долить резервуары перед днём по 2 значка за литр.
Нажатие на растение между днями — улучшить (когда подросло) или продать за `price_sell`.

**День** длится `min_time` = 35 с, каждый следующий на `inc_time` = 1 с дольше, до `max_time` = 50 с
(так меняет длину дня код exe). Часы дня — анимация `timer.a3d`. Днём: полив тратит 1 литр,
нажатие на резервуар покупает 1 литр («во время дня — только по 1 литру»), фонтан копит воду сам.

**Старт новой игры** — `gold_at_start` = 30, `water_at_start` = 8, семя `vegetations_at_start` = фиалка,
5 лунок `at_start`. Перед стартом дня — предупреждения оригинала («Мало воды!…»).

Допущения (в XML этого нет или смысл поля не ясен):
- на старте уже стоят корзина и резервуар 1-го уровня (`water_at_start` = 8 — ровно вместимость резервуара 1-го уровня);
- цветы из корзины продаются в конце дня по `price` продукта (в оригинале продажа идёт через букеты в городе);
- растение без воды теряет 1 единицу `life` каждые 5 с;
- фонтан набирает `max_capacity` литров за `delay + fill_time` секунд, вода забирается нажатием;
- город, букеты, вредители, помощник и квесты пока не перенесены.

## PWA и публикация

Игра — PWA: `public/manifest.webmanifest`, значки, service worker (vite-plugin-pwa) кэширует всю игру, и она
работает без сети. Её можно установить на рабочий стол или экран «Домой» (`src/install.ts` предлагает это сам).
Новая версия скачивается в фоне при запуске; если игрок между днями, страница перезагружается сразу,
иначе новая версия включится при следующем запуске (`src/update.ts`).

```bash
cd web && npm run build && npm run preview   # проверка собранной версии с service worker
```

При пуше в `main` GitHub Actions (`.github/workflows/pages.yml`) собирает `web/dist` и публикует на GitHub Pages.
Сцена 1024×768 оригинала вписывается в окно с полями.
