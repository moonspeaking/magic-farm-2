// Звук оригинала: короткие эффекты — через Web Audio, музыка — плейлист HTMLAudio.
// Файлы лежат в public/audio с теми же именами, что внутри main.pak (data/...).
// Плейлист музыки — data/music/game_list.txt оригинала (музыка фермы).

const BASE = "audio/";

/** Имя → файл внутри public/audio (без .ogg). */
const SFX = {
  button: "sounds/buttons/simple_button_selected",
  buySeed: "sounds/vegetation_buy",
  buyRidge: "sounds/ridge_install",
  buyProductStorage: "sounds/change_capacity/location_1/buy_product_storage",
  buyWaterStorage: "sounds/change_capacity/location_1/buy_water_storage",
  buyWell: "sounds/change_capacity/location_1/buy_well",
  buyWaterAll: "sounds/buy_water_all",
  buyWaterOne: "sounds/buy_water_in_game",
  wellUse: "sounds/well_use",
  recharged: "sounds/recharged",
  pour: "sounds/vegetation_pour",
  harvest: "sounds/product_harvest",
  productAppear: "sounds/product_appear",
  upgradePlant: "sounds/vegetation_upgrade",
  sellPlant: "sounds/vegetation_sell",
  sellAll: "sounds/sell_all",
  die: "sounds/vegetation_die",
  hunger: "sounds/vegetation_hunger",
  dayStart: "sounds/day_start",
  dayEnd: "sounds/day_end",
  result: "sounds/result_screen",
  money: "sounds/gather_prize_items/money",
  noWater: "sounds/no_water",
  noRoom: "sounds/no_room",
  noRoomWater: "sounds/no_room_water",
  miss: "sounds/miss_click",
  hint: "sounds/hint",
  bugHit: "sounds/bug_hit",
  bugAttackAnt: "sounds/bug_attack_ant",
  bugAttackButterfly: "sounds/bug_attack_butterfly",
  bugAttackCockroach: "sounds/bug_attack_cockroach",
  bugAttackSlug: "sounds/bug_attack_slug",
  bugAttackCentipede: "sounds/bug_attack_centipede",
  bugAttackBat: "sounds/bug_attack_bat",
  bugDieAnt: "sounds/bug_ant_die",
  bugDieAntHole: "sounds/bug_ant_hole_die",
  bugDieButterfly: "sounds/bug_butterfly_die",
  bugDieCockroach: "sounds/bug_cockroach_die",
  bugDieSlug: "sounds/bug_slug_die",
  bugDieCentipede: "sounds/bug_centipede_die",
  bugDieBat: "sounds/bug_bat_die",
  gather: "sounds/gather_dropped_item",
  helperClick: "sounds/helper_click",
  whistle: "sounds/whistle_to_helper",
  helperPour: "sounds/helper_targets_pour",
  helperBug: "sounds/helper_targets_bug",
  helperProduct: "sounds/helper_targets_product",
  fireAttack: "sounds/robin_fire_attack",
  fireHit: "sounds/robin_fire_breath_hit",
  bird_1: "sounds/amb/bird_1",
  bird_2: "sounds/amb/bird_2",
  bird_3: "sounds/amb/bird_3",
  bird_4: "sounds/amb/bird_4",
  bird_5: "sounds/amb/bird_5",
  bird_6: "sounds/amb/bird_6",
  bird_7: "sounds/amb/bird_7",
  bird_8: "sounds/amb/bird_8",
  bird_9: "sounds/amb/bird_9",
} as const;

export type SfxName = keyof typeof SFX;

/** Музыка фермы — содержимое data/music/game_list.txt оригинала. */
const MUSIC = ["game1", "game2", "game3", "game5", "game6", "game7", "game10", "game11", "game12", "game13"];

const MUSIC_VOLUME = 0.45;
const AMBIENT_VOLUME = 0.25;
const KEY = "magicfarm2-sound";

class Sound {
  private ctx: AudioContext | null = null;
  private readonly buffers = new Map<SfxName, AudioBuffer>();
  private music: HTMLAudioElement | null = null;
  private track = Math.floor(Math.random() * MUSIC.length);
  private musicWanted = false;
  private ambientIn = 6;
  muted = localStorage.getItem(KEY) === "off";

  /** Загружает и декодирует все эффекты. Вызывается один раз при старте. */
  async load() {
    this.ctx ??= new AudioContext();
    await Promise.all(
      (Object.keys(SFX) as SfxName[]).map(async (name) => {
        try {
          const res = await fetch(`${BASE}${SFX[name]}.ogg`);
          this.buffers.set(name, await this.ctx!.decodeAudioData(await res.arrayBuffer()));
        } catch {
          // нет файла или не декодировался — этот звук просто не играем
        }
      }),
    );
  }

  /** Браузер разрешает звук только после жеста пользователя — вызывается на pointerdown. */
  unlock() {
    if (!this.ctx) return;
    if (this.ctx.state === "suspended") void this.ctx.resume();
    if (this.musicWanted) this.startMusic();
  }

  playMusic() {
    this.musicWanted = true;
    this.startMusic();
  }

  setMuted(m: boolean) {
    this.muted = m;
    localStorage.setItem(KEY, m ? "off" : "on");
    if (m) this.music?.pause();
    else {
      void this.ctx?.resume();
      if (this.musicWanted) this.startMusic();
    }
  }

  play(name: SfxName, volume = 1) {
    const buf = this.buffers.get(name);
    if (!buf || this.muted || !this.ctx || this.ctx.state !== "running") return;
    const src = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    gain.gain.value = volume;
    src.buffer = buf;
    src.connect(gain).connect(this.ctx.destination);
    src.start();
  }

  /** Птицы на ферме: случайные звуки фона, как amb/bird_* в оригинале. */
  ambient(dt: number) {
    this.ambientIn -= dt;
    if (this.ambientIn > 0) return;
    this.ambientIn = 10 + Math.random() * 15;
    this.play(`bird_${1 + Math.floor(Math.random() * 9)}` as SfxName, AMBIENT_VOLUME);
  }

  private startMusic() {
    if (this.music || this.muted || !this.musicWanted) return;
    const a = new Audio();
    a.volume = MUSIC_VOLUME;
    a.addEventListener("ended", () => {
      this.track = (this.track + 1) % MUSIC.length;
      this.playTrack();
    });
    this.music = a;
    this.playTrack();
  }

  private playTrack() {
    const a = this.music;
    if (!a) return;
    a.src = `${BASE}music/${MUSIC[this.track]}.ogg`;
    a.play().catch(() => {
      // autoplay ещё не разрешён — музыка начнёт играть после первого клика (unlock)
    });
  }
}

export const sfx = new Sound();
