import { describe, expect, it, vi } from "vitest";
import type { Container } from "pixi.js";
import { SceneManager, type ManagedScene } from "./sceneManager";

function fakeView() {
  return {
    destroyed: false,
    destroy: vi.fn(function (this: { destroyed: boolean }) {
      this.destroyed = true;
    }),
  } as unknown as Container & { destroyed: boolean; destroy: ReturnType<typeof vi.fn> };
}

function fakeRoot() {
  const children: Container[] = [];
  return { children, addChild: vi.fn((c: Container) => children.push(c)) };
}

describe("SceneManager", () => {
  it("заменяет оверлей, уничтожая предыдущий (dispose + destroy)", () => {
    const root = fakeRoot();
    const manager = new SceneManager(root as unknown as Container);
    const first = fakeView();
    const dispose1 = vi.fn();
    const second = fakeView();
    manager.showOverlay("town", { view: first, dispose: dispose1 });
    manager.showOverlay("map", { view: second });
    expect(dispose1).toHaveBeenCalledTimes(1);
    expect(first.destroy).toHaveBeenCalledTimes(1);
    expect(manager.overlayKind).toBe("map");
    expect(root.children).toEqual([first, second]);
  });

  it("закрывает оверлей только указанного типа и не трогает модалку", () => {
    const manager = new SceneManager(fakeRoot() as unknown as Container);
    const overlay = fakeView();
    const modal = fakeView();
    manager.showOverlay("shop", { view: overlay });
    manager.showModal("hos", { view: modal });
    manager.closeOverlay("town");
    expect(overlay.destroyed).toBe(false);
    manager.closeOverlay("shop");
    expect(overlay.destroyed).toBe(true);
    expect(modal.destroyed).toBe(false);
    expect(manager.hasModal).toBe(true);
    manager.closeModal("flycatcher");
    expect(modal.destroyed).toBe(false);
    manager.closeModal("hos");
    expect(modal.destroyed).toBe(true);
  });

  it("обновляет активные сцены и не падает от dispose, который уже уничтожил view", () => {
    const manager = new SceneManager(fakeRoot() as unknown as Container);
    const view = fakeView();
    const scene: ManagedScene = {
      view,
      update: vi.fn(),
      dispose: () => view.destroy(),
    };
    const modal = fakeView();
    const modalUpdate = vi.fn();
    manager.showOverlay("bouquets", scene);
    manager.showModal("flycatcher", { view: modal, update: modalUpdate });
    manager.update(0.5);
    expect(scene.update).toHaveBeenCalledWith(0.5);
    expect(modalUpdate).toHaveBeenCalledWith(0.5);
    expect(() => manager.closeOverlay("bouquets")).not.toThrow();
    expect(view.destroy).toHaveBeenCalledTimes(1);
  });
});
