// Magic Farm 2 на PixiJS: ферма первой локации с подготовкой к дню и игровыми днями.
import { Application, Container, Graphics } from "pixi.js";
import { loadAnims } from "./anim";
import { BUG_ANIMS, BUGS } from "./bugs";
import { Farm } from "./farm";
import { HELPER_ANIMS, loadHelperIcons } from "./helper";
import { offerInstall } from "./install";
import { loadRules } from "./rules";
import { sfx } from "./sound";
import { Game } from "./state";
import { loadUi } from "./ui";
import { watchUpdates } from "./update";

/** Логический размер экрана оригинала. */
const WIDTH = 1024;
const HEIGHT = 768;

const B = "game/farms/ChangeCapacity/location_1";
const ANIMS = [
  "game/farms/a3d/location_1/location_1",
  "obstacles_a3d/ridge_01",
  ...["fialka_1", "fialka_2_1", "orhideya_1", "lotos_1"].map((v) => `vegetations_a3d/${v}/${v}`),
  ...["p_fialka_1", "p_fialka_2_1", "p_orhideya_1", "p_lotos_1"].map((p) => `products_a3d/${p}/${p}`),
  ...[1, 2, 3, 4].map((i) => `${B}/product_storage/product_storage_${i}`),
  ...[1, 2, 3].map((i) => `${B}/water_storage/water_storage_${i}`),
  ...[1, 2, 3].map((i) => `${B}/well/well_${i}`),
  "effects/vegetation/without_water_take",
  "effects/vegetation/without_water_lose",
  "progress_a3d/progress",
  "game/whether_time_ctrl/a3dtimer/timer",
  "prize_items_a3d/gold",
  "prize_items_a3d/water",
  ...HELPER_ANIMS,
  ...BUG_ANIMS,
];

async function main() {
  const app = new Application();
  await app.init({ background: 0x10140c, resizeTo: window, antialias: true, autoDensity: true, resolution: devicePixelRatio });
  document.getElementById("game")!.appendChild(app.canvas);

  const [rules] = await Promise.all([loadRules(), loadAnims(ANIMS), loadUi(), sfx.load(), loadHelperIcons()]);
  document.getElementById("loading")!.remove();

  // сцена 1024×768 вписывается в окно с полями
  const world = new Container();
  world.eventMode = "static";
  app.stage.addChild(world);
  const fit = () => {
    const k = Math.min(app.screen.width / WIDTH, app.screen.height / HEIGHT);
    world.scale.set(k);
    world.position.set((app.screen.width - WIDTH * k) / 2, (app.screen.height - HEIGHT * k) / 2);
  };
  fit();
  app.renderer.on("resize", fit);

  // за краем экрана оригинала лежат части сцены (блики, декор) — обрезаем по 1024×768
  const frame = new Graphics().rect(0, 0, WIDTH, HEIGHT).fill(0xffffff);
  frame.eventMode = "none";
  world.addChild(frame);
  world.mask = frame;

  const game = new Game(rules);
  const farm = new Farm(rules, game);
  world.addChild(farm);

  // музыка фермы — плейлист game_list.txt оригинала; браузер разрешает звук после первого клика
  sfx.playMusic();
  window.addEventListener("pointerdown", () => sfx.unlock());
  watchUpdates({ idle: () => farm.idle(), beforeReload: () => farm.persist() });
  offerInstall();
  if (import.meta.env.DEV) Object.assign(window, { __game: { app, farm, game, sfx, BUGS } });

  // ?speed=10 ускоряет игровые таймеры (для отладки), анимации идут как обычно
  const speed = Number(new URLSearchParams(location.search).get("speed")) || 1;
  app.ticker.add((t) => farm.update((Math.min(t.deltaMS, 100) / 1000) * speed));
}

main().catch((e) => {
  document.getElementById("loading")!.textContent = `Ошибка: ${e}`;
  console.error(e);
});
