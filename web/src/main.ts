// Magic Farm 2 на PixiJS: точка входа. Меню, ферма и переходы экранов — в GameSession.
import { Application, Container, Graphics } from "pixi.js";
import { loadAssetManifest } from "./assetManifest";
import { initBugDefs, setAvailableBugAnims } from "./bugDefs";
import { loadGlobalShop } from "./global_map";
import { loadHelperIcons } from "./helper";
import { loadMenu } from "./menu";
import { options } from "./options";
import { loadPerksUi } from "./perksUi";
import { loadQuestUi } from "./quests";
import { loadRules } from "./rules";
import { GameSession } from "./session";
import { sfx } from "./sound";
import { loadUi } from "./ui";
import { watchUpdates } from "./update";
import { offerInstall } from "./install";

/** Логический размер экрана оригинала. */
const WIDTH = 1024;
const HEIGHT = 768;

async function main() {
  const app = new Application();
  await app.init({ background: 0x10140c, resizeTo: window, antialias: true, autoDensity: true, resolution: devicePixelRatio });
  document.getElementById("game")!.appendChild(app.canvas);

  const rules = await loadRules();
  const manifest = await loadAssetManifest();
  setAvailableBugAnims(manifest.anims.bugs);
  initBugDefs(rules);
  // Заставка и главное меню: грузим только их (ассеты экранов — лениво при открытии).
  await Promise.all([loadGlobalShop(), loadUi(), loadMenu(), sfx.load(), loadHelperIcons(), loadQuestUi(), loadPerksUi()]);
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

  // громкости из сохранённых настроек экрана «Опции»
  sfx.setVolumes(options.music / 100, options.sound / 100);

  const session = new GameSession(world, rules);
  // музыка меню — menu.ogg; музыка фермы включится при старте фермы; звук — после первого клика
  sfx.playMusic("menu");
  window.addEventListener("pointerdown", () => sfx.unlock());
  watchUpdates({ idle: () => session.idle(), beforeReload: () => session.persist() });
  offerInstall();
  if (import.meta.env.DEV) Object.assign(window, { __game: session.debug(app) });

  // ?speed=10 ускоряет игровые таймеры (для отладки), анимации идут как обычно
  const speed = Number(new URLSearchParams(location.search).get("speed")) || 1;
  app.ticker.add((t) => {
    const dt = (Math.min(t.deltaMS, 100) / 1000) * speed;
    session.update(dt);
  });
}

main().catch((e) => {
  document.getElementById("loading")!.textContent = `Ошибка: ${e}`;
  console.error(e);
});
