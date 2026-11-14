// Настройки игрока с экрана «Опции» главного меню. Хранятся отдельно от фермы:
// «Новая игра» их не сбрасывает, как в оригинале.
export interface OptionsData {
  /** Громкость музыки, 0..100. */
  music: number;
  /** Громкость звуков, 0..100. */
  sound: number;
  /** Галочка «Предупреждения» — показывать игровые предупреждения. */
  warnings: boolean;
}

const KEY = "magicfarm2-options-v1";
const DEFAULTS: OptionsData = { music: 100, sound: 100, warnings: true };

const clamp = (v: number) => Math.min(100, Math.max(0, Math.round(v)));

class Options implements OptionsData {
  music = DEFAULTS.music;
  sound = DEFAULTS.sound;
  warnings = DEFAULTS.warnings;

  constructor() {
    try {
      const data = JSON.parse(localStorage.getItem(KEY) ?? "") as Partial<OptionsData>;
      if (typeof data.music === "number") this.music = clamp(data.music);
      if (typeof data.sound === "number") this.sound = clamp(data.sound);
      if (typeof data.warnings === "boolean") this.warnings = data.warnings;
    } catch {
      // сохранённых настроек нет — остаются значения по умолчанию
    }
  }

  save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ music: this.music, sound: this.sound, warnings: this.warnings }));
    } catch {
      // без хранилища настройки просто не сохраняются
    }
  }
}

export const options = new Options();
