# Число букетов: сведения из оригинального EXE

Адреса относятся к исследованному `magic_farm_2.exe` и могут отличаться в другой сборке.
Анализ выполнен на копии файла в IDA 9.5.

- Привязка Lua `set_bouquets_count_action` ведёт к `0x7197C0`, которая вызывает
  установку поля фермы через `0x430900`.
- `0x430370` возвращает значение этого поля плюс дополнительное количество из бонусов.
- `0x443C60` сравнивает текущее количество объектов букетов с этой суммой перед созданием
  нового; `0x443E60` использует ту же сумму при подготовке списка.
- В конструкторе фермы поле получает начальное значение 4. Сценарии могут устанавливать
  0, 2 или 4, а перк добавляет дополнительные места.

Расположение дополнительных заказов в порте пока приближено. При уменьшении числа заказов
порт возвращает зарезервированные цветы и декор, чтобы не терять предметы игрока.

## Срочные (таймерные) букеты

- `0x5968F0` (конструктор/обновление `BouquetsScreen`) читает из
  `root/bouquets_screen/bouquets_control/timed_bouquet` поля `min_size` (default 6),
  `max_size` (default 7), `min_products_in_busket` (default 15), `min_time_for_one`
  (default 1.0), `max_time_for_one` (default 3.0), `probability` (default 1.0),
  `bouquets_bonus` и вызывает `0x5948B0`, если активна метка `timed_bouquet_enabled`
  (или флаг `sub_430930`) и число продуктов в корзине (`0x478220`) больше
  `min_products_in_busket`.
- `0x5948B0`: при `rand(0,1) < probability` берётся `size = rand(min_size, max_size)`
  (целое 6 или 7) и `time = rand(min_time_for_one, max_time_for_one) * size` минут;
  создаётся `TimedBouquet` (`0x4CE0E0`) с классом `c<size>` из
  `root/bouquets_screen/bouquet_points/timed_bouquet` и fills `size` цветов из случайного набора.
- `0x4CE0E0`: итоговый таймер `total = time * (1 + bonus("percent_add_time_to_timed_bouquet"))`,
  отсчёт ведёт `bouquets_shop/stopwatch/stopwatch.a3d`, фон таймера —
  `bouquets_control/timed_bouquet/timer_back`.
- Цена срочного букета (`0x5948B0`, `bouquetOrderPrice` в порте):
  `sum * (0.5 + 0.5 * timeLeft / total) * (1 + bouquets_bonus)`.

Ранее в порте использовались приближения «с 3-го дня, шанс 0.5, 3–4 минуты»; теперь
`spawnBouquetOrder` в `web/src/domain/bouquet.ts` следует поля из XML.
