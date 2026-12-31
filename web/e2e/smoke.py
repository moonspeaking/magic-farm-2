"""E2E-проверки UI и офлайн-PWA через Playwright (Chromium).

Запуск (из web/):
  python3 e2e/smoke.py            # dev-smoke (Vite) + офлайн-проверка (нужен npm run build)
  python3 e2e/smoke.py --dev      # только dev-smoke
  python3 e2e/smoke.py --offline  # только офлайн-проверка dist/preview

Скрипт сам поднимает и гасит Vite dev/preview серверы.
"""
from __future__ import annotations

import argparse
import os
import shutil
import signal
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

WEB = Path(__file__).resolve().parents[1]
DEV_PORT = 5174
PREVIEW_PORT = 4174
DEV_URL = f"http://localhost:{DEV_PORT}/"
PREVIEW_URL = f"http://localhost:{PREVIEW_PORT}/"


class Server:
    def __init__(self, args: list[str], url: str):
        self.args = args
        self.url = url
        self.proc: subprocess.Popen | None = None

    def __enter__(self):
        self.proc = subprocess.Popen(
            self.args, cwd=WEB, stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT,
            start_new_session=True,
        )
        deadline = time.time() + 30
        while time.time() < deadline:
            if self.proc.poll() is not None:
                raise RuntimeError(f"сервер {self.args} завершился с кодом {self.proc.returncode}")
            try:
                with urllib.request.urlopen(self.url, timeout=1) as res:
                    if res.status < 500:
                        return self
            except Exception:
                time.sleep(0.15)
        raise RuntimeError(f"сервер не поднялся: {self.url}")

    def __exit__(self, *_):
        if not self.proc:
            return
        try:
            os.killpg(os.getpgid(self.proc.pid), signal.SIGTERM)
            self.proc.wait(timeout=5)
        except Exception:
            try:
                os.killpg(os.getpgid(self.proc.pid), signal.SIGKILL)
            except Exception:
                pass


def watch(page):
    logs: list[tuple[str, str]] = []
    page.on("console", lambda m: logs.append((m.type, m.text)))
    page.on("pageerror", lambda e: logs.append(("pageerror", str(e))))
    return logs


def bad_logs(logs):
    ignored = ("GL Driver Message", "GPU stall due to ReadPixels", "ERR_ABORTED")
    out = []
    for typ, text in logs:
        if typ == "pageerror":
            out.append((typ, text))
        elif typ in ("error", "warning") and not any(x in text for x in ignored):
            out.append((typ, text))
    return out


def check(cond: bool, message: str, details=None):
    if not cond:
        raise AssertionError(message + (f"\n{details}" if details else ""))


def dev_smoke() -> None:
    with Server(["npx", "vite", "--port", str(DEV_PORT), "--strictPort"], DEV_URL):
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True)
            page = browser.new_page(viewport={"width": 1024, "height": 768})
            logs = watch(page)
            requests: list[str] = []
            page.on("request", lambda r: requests.append(r.url))

            page.goto(DEV_URL, wait_until="networkidle", timeout=60000)
            page.wait_for_function("!document.getElementById('loading')", timeout=60000)
            check(any("assets_manifest.json" in u for u in requests), "манифест ассетов не загружен")
            check(page.evaluate("!!window.__game"), "нет debug-моста __game в dev-режиме")

            # все эффекты из sound.ts должны лежать в public/audio
            import re
            sound_src = (WEB / "src" / "sound.ts").read_text(encoding="utf-8")
            sfx_paths = re.findall(r'^\s+[A-Za-z0-9_]+:\s+"(sounds/[^"]+)"', sound_src, re.M)
            missing_audio = [p for p in sfx_paths if not (WEB / "public" / "audio" / f"{p}.ogg").exists()]
            check(not missing_audio, "не хватает аудиофайлов из sound.ts", missing_audio)

            # 1) клик по кнопке «Игра» в главном меню (UI → сессия → ферма)
            page.mouse.click(508, 725)
            page.wait_for_function("window.__game && !!window.__game.farm", timeout=60000)
            farm = page.evaluate("""() => {
                const f = window.__game.farm;
                return { mode: f.debug().mode, ridges: f.debug().ridges.length, day: f.debug().game.day };
            }""")
            check(farm["mode"] == "shop" and farm["ridges"] >= 5 and farm["day"] == 1,
                  "ферма не запустилась из меню", farm)
            check(page.evaluate("!!localStorage.getItem('magicfarm2-save-v1')"), "ферма не сохранилась")

            # 2) иконки перков ленивые: до открытия журнала нет запросов assets/perks/*.webp
            perk_icons_before = [u for u in requests if "/assets/perks/" in u and u.endswith(".webp")]
            check(not perk_icons_before, "иконки перков загрузились до открытия экрана", perk_icons_before)
            page.evaluate("""async () => {
                const m = await import('/src/perksUi.ts');
                await m.showPerksScreen(window.__game.farm, window.__game.rules, window.__game.perks, window.__game.game);
            }""")
            perk_icons_after = [u for u in requests if "/assets/perks/" in u and u.endswith(".webp")]
            check(len(perk_icons_after) >= 34, "ленивая загрузка иконок перков не сработала", len(perk_icons_after))

            # 3) букеты и город открываются через хуки фермы
            bouquet_ok = page.evaluate("""async () => {
                window.__game.farm.hooks.onBouquets();
                for (let i = 0; i < 200; i++) {
                    if (window.__game.bouquet) return true;
                    await new Promise((r) => setTimeout(r, 50));
                }
                return false;
            }""")
            check(bouquet_ok, "экран букетов не открылся")
            bouquet_slots = page.evaluate("""() => {
                const { bouquet, game } = window.__game;
                const previous = game.flags.bouquets_count;
                game.flags.bouquets_count = 4;
                bouquet.syncOrders();
                const initial = bouquet.orders.length;
                const last = bouquet.orders.at(-1);
                game.basket.set('p_fialka_1', 1);
                game.reserve('p_fialka_1');
                last.flowers[0] = 'p_fialka_1';
                last.bug = 'q_dye';
                game.flags.bouquets_count = 3;
                bouquet.syncOrders();
                const result = { initial, after: bouquet.orders.length,
                                 reserved: game.reserved.get('p_fialka_1') ?? 0,
                                 returned: game.bugItems.q_dye ?? 0 };
                if (previous === undefined) delete game.flags.bouquets_count;
                else game.flags.bouquets_count = previous;
                return result;
            }""")
            check(bouquet_slots == {"initial": 4, "after": 3, "reserved": 0, "returned": 1},
                  "ограничение букетов потеряло предметы", bouquet_slots)
            town_ok = page.evaluate("""async () => {
                window.__game.farm.hooks.onTown();
                for (let i = 0; i < 200; i++) {
                    if (window.__game.town) return true;
                    await new Promise((r) => setTimeout(r, 50));
                }
                return false;
            }""")
            check(town_ok, "экран города не открылся")

            # 4) карта локаций и магазин (ассеты из манифеста, без Cache-предупреждений)
            page.evaluate("window.__game.openMap()")
            page.wait_for_function("!!window.__game.map", timeout=30000)
            page.mouse.click(322, 700)
            page.wait_for_function("!!window.__game.shop", timeout=30000)
            page.wait_for_timeout(300)

            # 5) мини-игра «Мухоловка» (запуск как из квеста)
            fly_ok = page.evaluate("""async () => {
                window.__game.quests.hooks.startMiniGame("flycathcer", "etap_4");
                for (let i = 0; i < 300; i++) {
                    if (window.__game.flycatcher) return true;
                    await new Promise((r) => setTimeout(r, 50));
                }
                return false;
            }""")
            check(fly_ok, "мини-игра Мухоловка не открылась")

            # 6) после перезагрузки — HOS и экран трофеев
            page.reload(wait_until="networkidle", timeout=60000)
            page.wait_for_function("!document.getElementById('loading')", timeout=60000)
            page.evaluate("window.__game.startFarm(false)")
            page.wait_for_function("!!window.__game.farm", timeout=60000)
            hos_ok = page.evaluate("""async () => {
                window.__game.quests.hooks.startMiniGame("hidden_object_hos_1");
                for (let i = 0; i < 300; i++) {
                    if (window.__game.hos) return true;
                    await new Promise((r) => setTimeout(r, 50));
                }
                return false;
            }""")
            check(hos_ok, "мини-игра HOS не открылась")
            trophies_ok = page.evaluate("""async () => {
                try {
                    const m = await import('/src/perksUi.ts');
                    m.showTrophiesScreen(window.__game.farm, window.__game.rules, window.__game.perks, window.__game.game);
                    return true;
                } catch (e) {
                    return String(e);
                }
            }""")
            check(trophies_ok is True, "экран трофеев не открылся", trophies_ok)
            page.wait_for_timeout(300)

            # 7) Сколопендра: настоящие атласы и обработчик нажатия в игровом дне.
            boss_page = browser.new_page(viewport={"width": 1024, "height": 768})
            boss_logs = watch(boss_page)
            boss_page.goto(DEV_URL, wait_until="networkidle", timeout=60000)
            boss_page.wait_for_function("!document.getElementById('loading')", timeout=60000)
            boss_page.evaluate("window.__game.startFarm(true)")
            boss_page.wait_for_function("!!window.__game.farm", timeout=60000)
            boss_result = boss_page.evaluate("""async () => {
                const { farm, game } = window.__game;
                farm.debug().ridges[0].setPlant('fialka_1');
                game.flags.boss_bug = 'boss_bigmama';
                game.flags.farm_day_loop = true;
                await farm.startDay();
                const boss = farm.boss;
                if (!boss) return { error: 'босс не появился' };
                const click = () => boss.view.emit('pointertap', { stopPropagation() {} });
                const before = boss.state.life;
                click();
                const lifeAfterHit = boss.state.life;
                game.marks.add('boss_bigmama_can_hit');
                boss.target = null;
                click();
                const slowAfterHit = boss.slowIn;
                for (let i = 0; i < 250 && boss.state.outcome === 'active'; i++) click();
                return { before, lifeAfterHit, slowAfterHit, outcome: boss.state.outcome,
                         killed: game.marks.has('boss_bigmama_killed'), prizes: farm.debug().bugs.droppedCount };
            }""")
            check(boss_result.get("before") == 225 and 0 < boss_result.get("lifeAfterHit", 225) < 225
                  and boss_result.get("slowAfterHit") == 0.75
                  and boss_result.get("outcome") == "killed" and boss_result.get("killed") is True
                  and boss_result.get("prizes", 0) >= 10,
                  "бой со сколопендрой не завершился победой", boss_result)
            room_result = boss_page.evaluate("""async () => {
                const { farm, game, rules, perks } = window.__game;
                const room = await import('/src/trophyRoom.ts');
                const before = game.modalLock;
                await room.showTrophyRoom(farm, rules, perks, game);
                const scene = farm.children.at(-1);
                const trophy = scene.children.find((child) => child.cursor === 'pointer' && child.texture);
                if (!trophy) return { error: 'нет изображений трофеев' };
                trophy.emit('pointertap', { stopPropagation() {} });
                const info = scene.children.find((child) => child.children?.length === 3 && child.visible);
                return { opened: game.modalLock === before + 1, items: scene.children.length, info: !!info };
            }""")
            check(room_result.get("opened") is True and room_result.get("info") is True and room_result.get("items", 0) > 5,
                  "комната трофеев не открылась", room_result)
            check(not bad_logs(boss_logs), "ошибки в бою со сколопендрой", bad_logs(boss_logs))

            # 8) Возобновление чемпионата после перезагрузки и независимые слоты.
            boss_page.reload(wait_until="networkidle", timeout=60000)
            boss_page.wait_for_function("!document.getElementById('loading')", timeout=60000)
            boss_page.evaluate("window.__game.startChampionship('first_champing')")
            boss_page.wait_for_function("window.__game.game?.championship === 'first_champing' && !!window.__game.farm", timeout=60000)
            boss_page.evaluate("""() => {
                window.__game.game.day = 4;
                window.__game.game.gold = 4321;
                window.__game.farm.persist();
            }""")
            boss_page.reload(wait_until="networkidle", timeout=60000)
            boss_page.wait_for_function("!document.getElementById('loading')", timeout=60000)
            resume_button = boss_page.evaluate("""async () => {
                const menu = window.__game.menu;
                const mod = await import('/src/championships.ts');
                mod.showChampionshipsScreen(menu, menu.rules,
                    (name, resume) => window.__game.startChampionship(name, resume));
                const panel = menu.children.at(-1).children[1];
                const button = panel.children.find((child) => child.children?.some((part) => part.text === 'Продолжить'));
                if (!button?.visible || button.cursor !== 'pointer') return false;
                button.emit('pointertap', { stopPropagation() {} });
                return true;
            }""")
            check(resume_button, "кнопка продолжения чемпионата недоступна")
            boss_page.wait_for_function("window.__game.game?.championship === 'first_champing' && !!window.__game.farm", timeout=60000)
            restored = boss_page.evaluate("""() => ({ day: window.__game.game.day, gold: window.__game.game.gold })""")
            check(restored == {"day": 4, "gold": 4321}, "чемпионат не восстановился", restored)
            boss_page.reload(wait_until="networkidle", timeout=60000)
            boss_page.wait_for_function("!document.getElementById('loading')", timeout=60000)
            boss_page.evaluate("window.__game.startChampionship('second_champing')")
            boss_page.wait_for_function("window.__game.game?.championship === 'second_champing' && !!window.__game.farm", timeout=60000)
            independent = boss_page.evaluate("""() => {
                const first = JSON.parse(localStorage.getItem('magicfarm2-champ-save-v1:first_champing'));
                const second = JSON.parse(localStorage.getItem('magicfarm2-champ-save-v1:second_champing'));
                return first?.day === 4 && first?.gold === 4321 && second?.championship === 'second_champing';
            }""")
            check(independent, "чемпионаты перезаписали друг друга")
            check(not bad_logs(boss_logs), "ошибки сохранения чемпионата", bad_logs(boss_logs))
            boss_page.close()

            bad = bad_logs(logs)
            check(not bad, "ошибки/предупреждения в консоли dev-smoke", bad)
            check(not any("[Cache]" in t for _, t in logs), "PixiJS Cache предупреждения", logs)
            browser.close()
    print("dev smoke: OK")


def offline_smoke() -> None:
    if not (WEB / "dist" / "index.html").exists():
        raise AssertionError("нет web/dist — сначала выполните npm run build")
    with Server(["npx", "vite", "preview", "--port", str(PREVIEW_PORT), "--strictPort"], PREVIEW_URL):
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True)
            context = browser.new_context(viewport={"width": 1024, "height": 768})
            page = context.new_page()
            logs = watch(page)

            page.goto(PREVIEW_URL, wait_until="networkidle", timeout=60000)
            page.wait_for_function("!document.getElementById('loading')", timeout=60000)
            page.evaluate("() => navigator.serviceWorker.ready.then((r) => !!r.active)")
            try:
                page.wait_for_function("!!navigator.serviceWorker.controller", timeout=15000)
            except Exception:
                page.reload(wait_until="networkidle", timeout=60000)
                page.wait_for_function("!!navigator.serviceWorker.controller", timeout=30000)
                page.wait_for_function("!document.getElementById('loading')", timeout=60000)
            cached = page.evaluate("""async () => {
                for (let i = 0; i < 100; i++) {
                    const names = await caches.keys();
                    for (const name of names) {
                        const cache = await caches.open(name);
                        const keys = await cache.keys();
                        if (keys.some((r) => r.url.includes('/assets/game/farms/a3d/location_1/location_1.webp'))) return keys.length;
                    }
                    await new Promise((r) => setTimeout(r, 100));
                }
                return 0;
            }""")
            check(cached > 0, "ядро фермы не попало в precache service worker")

            context.set_offline(True)
            logs.clear()
            page.reload(wait_until="domcontentloaded", timeout=60000)
            page.wait_for_function("!document.getElementById('loading')", timeout=60000)
            check(not page.evaluate("window.navigator.onLine"), "контекст не офлайн")

            page.mouse.click(508, 725)
            page.wait_for_function("!!localStorage.getItem('magicfarm2-save-v1')", timeout=60000)
            page.wait_for_timeout(800)
            bad = bad_logs(logs)
            check(not bad, "ошибки офлайн-запуска", bad)
            browser.close()
    print("offline smoke: OK")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dev", action="store_true")
    parser.add_argument("--offline", action="store_true")
    args = parser.parse_args()
    run_dev = args.dev or not (args.dev or args.offline)
    run_offline = args.offline or not (args.dev or args.offline)
    if not shutil.which("npx"):
        print("нужен Node.js/npx", file=sys.stderr)
        sys.exit(2)
    if run_dev:
        dev_smoke()
    if run_offline:
        offline_smoke()


if __name__ == "__main__":
    main()
