import { describe, expect, it } from "vitest";
import roomAnim from "../public/assets/trophy_room/room_anim.json";
import { trophyLayer } from "./trophyRoom";

describe("слои комнаты трофеев", () => {
  const layer = (src: string, visible = true) => ({
    src, visible, position: [0, 0] as [number, number], dimensions: [10, 10] as [number, number], depth: 0,
  });

  it("выбирает ближайшее доступное изображение, не открывая будущие уровни", () => {
    const layers = { "0": layer("locked"), "1": layer("unlocked"), "3": layer("gold") };
    expect(trophyLayer(layers, 0)?.src).toBe("locked");
    expect(trophyLayer(layers, 2)?.src).toBe("unlocked");
    expect(trophyLayer(layers, 3)?.src).toBe("gold");
    expect(trophyLayer({ "1": layer("unlocked") }, 0)).toBeNull();
  });

  it("не рисует скрытый в оригинале слой", () => {
    expect(trophyLayer({ "0": layer("hidden", false) }, 0)).toBeNull();
  });

  it("анимация комнаты экспортирована из trophyroom.a3d отдельным атласом", () => {
    const frames = roomAnim.animations.room_anim;
    expect(frames.length).toBeGreaterThan(20);
    expect(roomAnim.meta.region).toHaveLength(4);
    expect(roomAnim.meta.fps).toBeGreaterThanOrEqual(10);
    for (const name of frames) expect(roomAnim.frames[name as keyof typeof roomAnim.frames]).toBeTruthy();
  });
});
