// Взаимодействие игрока с фермой: выбор места для растения/лунки, покупка лунки и клики по грядкам.
import { Container, Text } from "pixi.js";
import { sprite } from "./anim";
import type { Perks } from "./perks";
import { type RidgeDef, type Rules, text } from "./rules";
import type { Game } from "./state";
import type { RidgeView } from "./ridge";
import type { Placing } from "./farmShop";
import { sfx } from "./sound";
import { dialog, frame, imageButton, label, price, toast } from "./ui";
import { plantIcon } from "./farmIcons";
import { dayRidgeTap, placingPlantTap } from "./domain/ridge";
import { availableSeeds, emptyRidgePlantAction } from "./domain/plantCare";
import { buyRidge } from "./domain/ridge";
import { plantUpgradePrice, sellPlant, upgradePlant } from "./domain/plantCare";

export interface FarmInteractionHost {
  readonly rules: Rules;
  readonly game: Game;
  readonly ui: Container;
  readonly perks?: Perks;
  ridges(): RidgeView[];
  readonly mode: "shop" | "day";
  addRidge(def: RidgeDef): void;
  setShopVisible(visible: boolean): void;
  buildShop(): void;
  hintEmptyRidges(): void;
  persist(): void;
  plantSeed(ridge: RidgeView, seed: string): void;
  chooseSeed(seeds: string[]): Promise<string | null>;
  waterRidge(ridge: RidgeView): boolean;
}

export class FarmInteraction {
  placing: Placing = null;
  readonly ghostLayer = new Container();
  readonly banner = new Container();
  private readonly bannerText: Text;

  constructor(private readonly host: FarmInteractionHost) {
    // ---------------- баннер режима размещения
    const bannerBg = frame("frame_blue", 720, 70);
    bannerBg.position.set(-360, -35);
    this.bannerText = label("", 21);
    this.bannerText.anchor.set(0.5);
    this.bannerText.x = -70;
    const cancel = imageButton("medium", "Отмена", () => this.setPlacing(null), 20);
    cancel.scale.set(0.62);
    cancel.x = 280;
    this.banner.addChild(bannerBg, this.bannerText, cancel);
    this.banner.position.set(512, 150);
    this.banner.visible = false;
  }

  setPlacing(p: Placing) {
    this.placing = p;
    this.ghostLayer.removeChildren().forEach((c) => c.destroy());
    this.banner.visible = !!p;
    this.host.setShopVisible(!p);
    if (!p) return;
    if (p.kind === "plant") {
      this.bannerText.text = `Выберите свободную лунку для «${this.host.rules.texts.names[p.seed] ?? p.seed}»`;
      return;
    }
    this.bannerText.text = "Выберите место для новой лунки";
    this.host.rules.ridges_for_sale.forEach((def, i) => {
      if (this.host.game.boughtRidges.includes(i)) return;
      const g = sprite(`obstacles_a3d/${def.image}`, { loop: false });
      g.position.set(def.position[0], def.position[1]);
      g.alpha = 0.55;
      g.tint = 0xb8ffb0;
      g.eventMode = "static";
      g.cursor = "pointer";
      g.on("pointertap", () => void this.buyRidgeAt(i));
      this.ghostLayer.addChild(g);
    });
  }

  private async buyRidgeAt(i: number) {
    const { game, rules, ui } = this.host;
    const cost = rules.prices.ridge;
    const shownCost = game.discounted(cost);
    const res = await dialog(ui, {
      title: rules.texts.names.ridge ?? "Лунка",
      body: text(rules.texts.apply_buy_ridge),
      extra: price(shownCost),
      buttons: [{ text: rules.texts.buy || "Купить", value: "ok" }, { text: "Отмена", value: "cancel" }],
    });
    if (res !== "ok") return;
    const result = buyRidge(game, i, cost);
    if (result === "noMoney") {
      sfx.play("miss");
      return toast(ui, rules.texts.not_enough_money);
    }
    sfx.play("buyRidge");
    this.host.addRidge(rules.ridges_for_sale[i]);
    this.setPlacing(null);
    this.host.buildShop();
    this.host.hintEmptyRidges();
    this.host.persist();
  }

  async tapRidge(r: RidgeView) {
    const { game, rules, ui, perks } = this.host;
    if (this.host.mode === "day") {
      const action = dayRidgeTap(!!r.plant);
      if (action.kind === "blocked") return toast(ui, action.message);
      this.host.waterRidge(r);
      return;
    }
    if (this.placing?.kind === "plant") {
      const action = placingPlantTap(!!r.plant);
      if (action.kind === "occupied") return toast(ui, action.message);
      this.host.plantSeed(r, this.placing.seed);
      return;
    }
    if (!r.plant) {
      const action = emptyRidgePlantAction(availableSeeds(game.seeds));
      if (action.kind === "noSeeds") return toast(ui, action.message);
      const seed = action.kind === "plant" ? action.seed : await this.host.chooseSeed(action.seeds);
      if (seed) this.host.plantSeed(r, seed);
      return;
    }
    const p = r.plant;
    const names = rules.texts.names;
    if (r.canUpgrade()) {
      const next = p.def.upgrade_to_vegetation;
      // трофей «Истинный алхимик»: −% к цене апгрейда
      const upPrice = plantUpgradePrice(game, p.def.upgrade_price);
      const ok = game.gold >= upPrice;
      const res = await dialog(ui, {
        title: names[p.name] ?? p.name,
        body: `Можно вырастить «${names[next] ?? next}».`,
        image: plantIcon(next, 120),
        extra: price(upPrice),
        buttons: [{ text: "Улучшить", value: "up", red: !ok }, { text: "Продать", value: "sell" }, { text: "Отмена", value: "cancel" }],
      });
      if (res === "up") {
        const result = upgradePlant(game, r, (action, times) => perks?.grow(action, times));
        if (result === "noMoney") {
          sfx.play("miss");
          return toast(ui, rules.texts.not_enough_money);
        }
        if (result === "upgraded") {
          sfx.play("upgradePlant");
          this.host.persist();
        }
        return;
      }
      if (res !== "sell") return;
    }
    const res = await dialog(ui, {
      title: names[p.name] ?? p.name,
      body: `Вы действительно хотите продать ${names[p.name] ?? p.name}?`,
      image: plantIcon(p.name, 120),
      extra: price(p.def.price_sell),
      buttons: [{ text: "Продать", value: "sell" }, { text: "Отмена", value: "cancel" }],
    });
    if (res !== "sell") return;
    const soldPrice = sellPlant(game, r);
    if (soldPrice > 0) {
      sfx.play("sellPlant");
      this.host.hintEmptyRidges();
      this.host.persist();
    }
  }
}
