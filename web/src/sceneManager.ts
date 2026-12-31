// Владелец активных экранов: один оверлей поверх фермы (букеты/город/карта/магазин)
// и одна модальная мини-игра. Создание и уничтожение экранов — только здесь.
import { AnimatedSprite, Container } from "pixi.js";
import { anim, isAnimLoaded, sprite } from "./anim";

export interface ManagedScene {
  view: Container;
  update?(dt: number): void;
  dispose?(): void;
}

interface Entry {
  kind: string;
  scene: ManagedScene;
}

const SCREEN_FX = "change_screen_effect/animation";

export class SceneManager {
  private overlay: Entry | null = null;
  private modal: Entry | null = null;
  private transition: AnimatedSprite | null = null;
  private transitionLeft = 0;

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

  /** Эффект смены экрана data/change_screen_effect/animation.a3d (sub_725460). */
  private playTransition() {
    if (!isAnimLoaded(SCREEN_FX)) return;
    if (this.transition) {
      this.transition.destroy();
      this.transition = null;
    }
    const view = sprite(SCREEN_FX);
    view.width = 1024;
    view.height = 768;
    view.eventMode = "none";
    this.root.addChild(view);
    this.transition = view;
    this.transitionLeft = anim(SCREEN_FX).meta.duration;
  }

  showOverlay(kind: string, scene: ManagedScene): void {
    this.closeOverlay();
    this.overlay = { kind, scene };
    this.root.addChild(scene.view);
    this.playTransition();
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
    this.playTransition();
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
    if (this.transition) {
      this.transitionLeft -= dt;
      if (this.transitionLeft <= 0) {
        this.transition.destroy();
        this.transition = null;
      }
    }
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
