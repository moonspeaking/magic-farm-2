// Обучающие подсказки оригинала: тексты из ru.xml/tutorial, очередь и облачко с кнопкой.
import { Container, Graphics, NineSliceSprite, Text, Texture } from "pixi.js";
import { sfx } from "./sound";
import type { Rules } from "./rules";
import type { Game } from "./state";
import { imageButton } from "./ui";

const W = 1024;
const H = 768;

/** Имена подсказок, встречающиеся в скриптах/квестах, → ключи текстов ru.xml. */
export const TUTORIAL_ALIASES: Record<string, string> = {
  buy_first_veg: "buy_veg",
  buy_first_veg_2: "buy_veg",
  first_vegetation: "first_veg",
  first_vegetation_1: "select_veg_in_list",
  first_need_buy_water: "first_need_buy_water",
  first_dieing_vegetation: "first_dieing_vegetation",
  first_bug: "first_bug",
  first_product: "first_product",
  first_want_water: "first_want_water",
  first_prize: "to_first_prize",
  first_dropped_bug_item: "to_first_prize",
  first_buy_water_tutor: "first_need_buy_water",
  start_day: "start_day",
  start_day_tutor: "start_day_tutor",
  helper_tutorial: "helper_tutorial",
  robin_tutorial: "helper_tutorial",
  go_to_town: "go_to_town",
  go_to_farm_tutor: "to_farm_tt",
  global_map_tutorial: "global_map_tutorial",
  global_shop_tutorial: "global_shop_tt",
  timed_bouquet: "timed_bouquet_tutorial",
  robin_fire: "robin_skill_tutorial",
  hero_skill: "hero_skill_tutorial",
  new_quest: "quest_button_tutorial",
  got_level_up: "got_level_up",
  level_up_screen: "got_level_up",
  in_game_level_up: "level_up_in_game",
  no_water_in_game: "buy_water_in_game_tutorial",
  storage_full_in_game: "sell_product_in_game_tutorial",
  town_screen_first_talk: "town_talker_tutorial",
  sell_dropped_bug_items_tutorial: "sell_dropped_bug_items_tutorial",
  bouquet_shop_sell_item_tutorial: "bouquet_shop_sell_item_tutorial",
  bouquet_shop_sell_item_tutorial_1: "bouquet_shop_sell_item_tutorial_1",
  need_sell_flowers: "first_sell_flowers_tutorial",
  first_sell_flowers_tutorial: "first_sell_flowers_tutorial",
};

/** Текст подсказки без подстановки имён предметов (для тестов и UI). */
export function tutorialText(rules: Rules, name: string): string {
  const texts = rules.texts.tutorials ?? {};
  const key = TUTORIAL_ALIASES[name] ?? name;
  const raw = texts[key] ?? texts[name] ?? "";
  return raw
    .replace(/%bug_name%/g, "муравей")
    .replace(/%product_name%/g, "цветок")
    .trim();
}

interface QueuedTutorial {
  name: string;
  text: string;
  force: boolean;
}

export class TutorialManager {
  private layer: Container | null = null;
  private queue: QueuedTutorial[] = [];
  private shown = new Set<string>();

  constructor(
    private readonly parent: Container,
    private readonly rules: Rules,
    private readonly game: Game,
  ) {}

  /** Показать подсказку; force показывает повторно (start_tutorial_force). */
  show(name: string, force = false) {
    if (!name) return;
    if (!force && this.shown.has(name)) return;
    const text = tutorialText(this.rules, name);
    if (!text) return;
    this.shown.add(name);
    this.queue.push({ name, text, force });
    if (!this.layer) this.drain();
  }

  hasVisible(): boolean {
    return this.layer !== null;
  }

  /** Облачко подсказки всегда поверх открытых экранов/диалогов. */
  bringToFront(): void {
    if (this.layer && this.layer.parent === this.parent && this.parent.children.at(-1) !== this.layer) {
      this.parent.addChild(this.layer);
    }
  }

  /** Сбросить все показанные подсказки (для новой игры). */
  reset() {
    this.queue = [];
    this.shown.clear();
    this.closeLayer();
    this.game.flags.tutorial_active = false;
  }

  private drain() {
    if (this.layer) return;
    const item = this.queue.shift();
    if (!item) {
      this.game.flags.tutorial_active = false;
      return;
    }
    this.render(item);
  }

  private render(item: QueuedTutorial) {
    if (this.parent.destroyed) return;
    this.game.flags.tutorial_active = true;
    const layer = new Container();
    // Не перекрываем ввод: подсказка не блокирует нажатия вне облачка.
    const shade = new Graphics().rect(0, 0, W, H).fill({ color: 0x000000, alpha: 0.12 });
    shade.eventMode = "none";
    layer.addChild(shade);

    const body = new Text({
      text: item.text,
      style: {
        fill: 0x402a0c, fontSize: 21, fontWeight: "600", fontFamily: "Georgia, 'Times New Roman', serif",
        wordWrap: true, wordWrapWidth: 500, lineHeight: 28, align: "center",
      },
    });
    body.anchor.set(0.5, 0);
    const bh = Math.max(170, body.height + 100);
    const baloon = new NineSliceSprite({
      texture: Texture.from("q:say_baloon2"), leftWidth: 73, rightWidth: 73, topHeight: 73, bottomHeight: 49,
      width: 580, height: bh,
    });
    const bx = (W - 580) / 2;
    const by = Math.max(80, H - bh - 170);
    baloon.position.set(bx, by);
    body.position.set(W / 2, by + 34);
    const close = () => {
      sfx.play("button");
      this.closeLayer();
      this.drain();
    };
    const ok = imageButton("medium", "Понятно", close, 20);
    ok.position.set(W / 2, by + bh - 40);
    layer.addChild(baloon, body, ok);
    this.parent.addChild(layer);
    this.layer = layer;
  }

  private closeLayer() {
    if (!this.layer) return;
    this.layer.destroy({ children: true });
    this.layer = null;
  }
}
