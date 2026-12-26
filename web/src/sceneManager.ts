// Владелец активных экранов: один оверлей поверх фермы (букеты/город/карта/магазин)
// и одна модальная мини-игра. Создание и уничтожение экранов — только здесь.
import type { Container } from "pixi.js";

export interface ManagedScene {
  view: Container;
  update?(dt: number): void;
  dispose?(): void;
}

interface Entry {
  kind: string;
  scene: ManagedScene;
}

export class SceneManager {
  private overlay: Entry | null = null;
  private modal: Entry | null = null;

  constructor(private readonly root: Container) {}

  get overlayKind(): string | null {
    return this.overlay?.kind ?? null;
  }

  get modalKind(): string | null {
    return this.modal?.kind ?? null;
  }

  get hasOverlay(): boolean {
    return this.overlay !== null;
  }

  get hasModal(): boolean {
    return this.modal !== null;
  }

  showOverlay(kind: string, scene: ManagedScene): void {
    this.closeOverlay();
    this.overlay = { kind, scene };
    this.root.addChild(scene.view);
  }

  closeOverlay(kind?: string): void {
    const entry = this.overlay;
    if (!entry || (kind !== undefined && entry.kind !== kind)) return;
    this.overlay = null;
    this.destroyScene(entry.scene);
  }

  showModal(kind: string, scene: ManagedScene): void {
    this.closeModal();
    this.modal = { kind, scene };
    this.root.addChild(scene.view);
  }

  closeModal(kind?: string): void {
    const entry = this.modal;
    if (!entry || (kind !== undefined && entry.kind !== kind)) return;
    this.modal = null;
    this.destroyScene(entry.scene);
  }

  update(dt: number): void {
    this.overlay?.scene.update?.(dt);
    this.modal?.scene.update?.(dt);
  }

  closeAll(): void {
    this.closeModal();
    this.closeOverlay();
  }

  private destroyScene(scene: ManagedScene) {
    try {
      scene.dispose?.();
    } finally {
      if (!scene.view.destroyed) scene.view.destroy({ children: true });
    }
  }
}
