// Постройки фермы: корзины, резервуары и фонтан (отрисовка, покупка воды, накопление).
import { AnimatedSprite, Container } from "pixi.js";
import { sprite } from "./anim";
import { sfx } from "./sound";
import type { BuildingKind, Rules } from "./rules";
import type { Game } from "./state";
import { toast } from "./ui";
import { buyWaterDuringDay } from "./domain/water";
import { collectWellWater } from "./domain/water";
import { updateWellWater } from "./domain/water";
import { BUILDING } from "./farmIcons";

export interface FarmBuildingsHost {
  readonly rules: Rules;
  readonly game: Game;
  readonly ui: Container;
  readonly location: number;
  readonly mode: "shop" | "day";
  openShopItem(kind: BuildingKind): void;
  burst(anim: string, x: number, y: number): void;
}

export class FarmBuildings {
  readonly layer = new Container();
  private wellWater = 0;
  private wellFull = false;
  private wellView: AnimatedSprite | null = null;

  constructor(private readonly host: FarmBuildingsHost) {}

  render() {
    this.layer.removeChildren().forEach((c) => c.destroy());
    this.wellView = null;
    for (const kind of ["water_storage", "product_storage", "well"] as BuildingKind[]) {
      const level = this.host.game.levels[kind];
      const levels = this.host.rules.buildings[kind];
      // корзины и резервуары стоят все купленные; фонтан один, текущего уровня (all_in_one)
      const shown = kind === "well" ? (level ? [level] : []) : Array.from({ length: level }, (_, i) => i + 1);
      for (const lv of shown) {
        const buildingLoc = this.host.location >= 3 ? 1 : this.host.location;
        const s = sprite(BUILDING(buildingLoc, kind, lv));
        const lb = s.getLocalBounds();
        s.position.set(levels[lv].position[0] - lb.x, levels[lv].position[1] - lb.y);
        s.eventMode = "static";
        s.cursor = "pointer";
        s.on("pointertap", () => void this.tap(kind));
        this.layer.addChild(s);
        if (kind === "well") this.wellView = s;
      }
    }
  }

  private async tap(kind: BuildingKind) {
    const { game, rules, ui } = this.host;
    if (this.host.mode === "shop") {
      this.host.openShopItem(kind);
      return;
    }
    if (kind === "water_storage") {
      // «во время дня — только по 1 литру»
      const result = buyWaterDuringDay(game, rules.prices.water);
      if (result === "full") {
        sfx.play("noRoomWater");
        return toast(ui, "Резервуар полон");
      }
      if (result === "noMoney") {
        sfx.play("miss");
        return toast(ui, rules.texts.not_enough_money);
      }
      sfx.play("buyWaterOne");
      this.host.burst("prize_items_a3d/water", 900, 360);
      return;
    }
    if (kind === "well") {
      const result = collectWellWater(game, this.wellWater);
      if (result.kind === "noWater") {
        sfx.play("miss");
        return toast(ui, "Фонтан ещё набирает воду");
      }
      if (result.kind === "noRoom") {
        sfx.play("noRoomWater");
        return toast(ui, "Резервуар полон");
      }
      sfx.play("wellUse");
      this.wellWater = result.remaining;
      this.wellFull = false;
      this.host.burst("prize_items_a3d/water", 720, 200);
    }
  }

  /**
   * Фонтан: интерпретация полей delay / fill_time / max_capacity (точный смысл в XML не описан) —
   * набирает max_capacity литров за delay + fill_time секунд, вода забирается нажатием.
   */
  update(dt: number) {
    const lv = this.host.game.levels.well;
    if (!lv) return;
    const def = this.host.rules.buildings.well[lv];
    const result = updateWellWater(this.wellWater, def, dt);
    const becameFull = result.full && !this.wellFull;
    this.wellWater = result.water;
    if (becameFull) sfx.play("recharged");
    this.wellFull = result.full;
    if (this.wellView) this.wellView.alpha = 0.75 + 0.25 * (this.wellWater / def.max_capacity);
  }
}
