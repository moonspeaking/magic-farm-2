"""Рендер сцены .a3d в момент времени t (запекание кадров для атласов).

Модель (восстановлена по данным, см. docs/a3d_format.md, раздел «Как это рисуется»):
- вершины лежат в мировых координатах позы покоя; анимация узла применяется как разница
  поз: world = TM(t) * TM_покоя^-1 * v, где TM собирается из P/R/S трека или значений покоя;
- экран — плоскость XY, y вверх; у спрайтов, экспортированных с масштабом y = -1, y вниз;
- вершины берутся из кадра MeshMorph (номер кадра — ступенчатый трек от morph_time),
  иначе из Mesh; UV сдвигаются и масштабируются TextureTransformationController;
- текстура: кадр атласа (TextureSwitcher + кадры Map) или целая текстура Map;
- прозрачность: set_alpha, цвет: set_diffuse_color, видимость: VisibilityController.
"""
import math
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image

import a3d

INF_TIME = 1e9


# ---------------------------------------------------------------- треки

def _is_empty(track):
    return not track or not track.get("keys")


def sample(track, t, default=None):
    """Значение трека в момент t (линейный — с интерполяцией, дискретный — ступенькой)."""
    if _is_empty(track):
        return default
    keys = track["keys"]
    if t <= keys[0][0] or len(keys) == 1:
        return keys[0][1]
    if t >= keys[-1][0]:
        return keys[-1][1]
    lo, hi = 0, len(keys) - 1
    while hi - lo > 1:
        mid = (lo + hi) // 2
        if keys[mid][0] <= t:
            lo = mid
        else:
            hi = mid
    (t0, v0), (t1, v1) = keys[lo], keys[hi]
    if track["interp"] == "discrete" or isinstance(v0, int) or isinstance(v0, str):
        return v0
    k = (t - t0) / (t1 - t0) if t1 > t0 else 0.0
    if isinstance(v0, list):
        if len(v0) == 4 and track.get("quat"):
            return _nlerp(v0, v1, k)
        return [a + (b - a) * k for a, b in zip(v0, v1)]
    return v0 + (v1 - v0) * k


def _nlerp(q0, q1, k):
    dot = sum(a * b for a, b in zip(q0, q1))
    if dot < 0:
        q1 = [-c for c in q1]
    q = [a + (b - a) * k for a, b in zip(q0, q1)]
    n = math.sqrt(sum(c * c for c in q)) or 1.0
    return [c / n for c in q]


def _f(u):
    """u32 из timing контроллера как float."""
    import struct
    return struct.unpack("<f", struct.pack("<I", u))[0]


def frame_index(m, t):
    """Номер кадра атласа Map в момент t: TextureSwitcher (дискретный трек) или
    TextureSequence (start, длительность кадра, _, количество) через
    TextureAnimationController."""
    for c in m.get("controllers") or []:
        anim = (c or {}).get("animation") or {}
        if anim.get("class") == "popcap::a3d::TextureSwitcher":
            return sample(anim["track"], local_time(c, t), 0) or 0
        if anim.get("class") == "popcap::a3d::TextureSequence":
            lt = local_time(c, t)
            start, fdur, _, count = anim["values"]
            fdur = _f(fdur)  # длительность кадра хранится битами float32
            if fdur <= 0:
                return start
            fi = start + int(lt / fdur)
            return fi % count if (c.get("timing") or [0])[0] else min(fi, count - 1)
    return 0


def local_time(ctrl, t):
    """Время контроллера: timing = [цикл, начало, конец, фаза, скорость]."""
    timing = ctrl.get("timing")
    if not timing:
        return t
    loop, begin, end, phase, speed = timing[0], _f(timing[1]), _f(timing[2]), _f(timing[3]), _f(timing[4])
    lt = t * (speed or 1.0) + phase
    if end > begin and end < INF_TIME:
        length = end - begin
        if loop:
            lt = begin + (lt - begin) % length if lt >= begin else lt
        else:
            lt = min(lt, end)
    return lt


def controller_end(ctrl):
    timing = ctrl.get("timing") if ctrl else None
    if not timing:
        return 0.0
    end = _f(timing[2])
    return end if 0 < end < INF_TIME else 0.0


def method_value(controllers, method, t, default):
    for c in controllers:
        if c and c.get("method") == method and c.get("enabled", True) and c.get("interpolator"):
            return sample(c["interpolator"], local_time(c, t), default)
    return default


# ---------------------------------------------------------------- математика

def quat_matrix(q):
    x, y, z, w = q
    n = math.sqrt(x * x + y * y + z * z + w * w)
    if n < 1e-9:
        return np.eye(3)
    x, y, z, w = x / n, y / n, z / n, w / n
    return np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ])


def node_transform(tc, t):
    """(R*S как 3x3, P) узла в момент t."""
    lt = local_time(tc, t)
    if tc.get("rotation"):
        tc["rotation"]["quat"] = True
    p = sample(tc.get("position"), lt, tc["rest_position"])
    q = sample(tc.get("rotation"), lt, tc["rest_rotation"])
    s = sample(tc.get("scale"), lt, tc["rest_scale"])
    m = quat_matrix(q) @ np.diag(s)
    return m, np.array(p, dtype=float)


# ---------------------------------------------------------------- текстуры

@lru_cache(maxsize=256)
def load_texture(path):
    p = Path(path)
    rgb = Image.open(p).convert("RGB")
    mask = p.with_name(p.stem + "_.gif")
    img = rgb.convert("RGBA")
    if mask.exists():
        img.putalpha(Image.open(mask).convert("L").resize(rgb.size))
    return np.asarray(img, dtype=np.float32) / 255.0


TEXTURE_EXTS = (".webp", ".jpg", ".png")


def find_texture(a3d_path, name):
    stem = Path(name).stem
    for folder in [a3d_path.parent, *a3d_path.parents]:
        for ext in TEXTURE_EXTS:
            f = folder / f"{stem}{ext}"
            if f.exists():
                return str(f)
        for ext in TEXTURE_EXTS:
            hits = sorted(folder.glob(f"**/{stem}{ext}"))
            if hits:
                return str(hits[0])
        if folder.name == "data":
            break
    return None


def atlas_frame_texture(tex, frame, pivot):
    """Кадр атласа как отдельная текстура холста w×h."""
    h, w = tex.shape[:2]
    u0, v0, u1, v1 = frame["uv"]
    crop = tex[round(v0 * h):round(v1 * h), round(u0 * w):round(u1 * w)]
    cw, ch = frame["size"]
    canvas = np.zeros((ch, cw, 4), np.float32)
    if abs(crop.shape[1] - cw) <= 2 and abs(crop.shape[0] - ch) <= 2:
        px = py = 0  # необрезанный кадр занимает весь холст
    else:
        # обрезанный кадр: смещение от pivot меша (у спрайтов персонажей это центр холста)
        px, py = (round(c) if abs(c) < 1e6 else 0 for c in pivot[:2])
    x0, y0 = px + frame["offset"][0], py + frame["offset"][1]
    ys, xs = slice(max(y0, 0), min(y0 + crop.shape[0], ch)), slice(max(x0, 0), min(x0 + crop.shape[1], cw))
    canvas[ys, xs] = crop[ys.start - y0:ys.stop - y0, xs.start - x0:xs.stop - x0]
    return canvas


# ---------------------------------------------------------------- сцена

class Scene:
    def __init__(self, path):
        self.path = Path(path)
        self.data = a3d.parse(self.path.read_bytes())
        self.objects = self.data["objects"]
        self.by_name = {o.get("name"): o for o in self.objects if o.get("name")}
        self.helpers = {h["name"]: h["transform"] for h in self.data.get("helpers", [])}

    def duration(self):
        """Длительность = самый поздний из концов контроллеров, длительностей TextureSwitcher
        и времён последних ключей треков (у многих контроллеров конец записан как бесконечность)."""
        ends = [0.0]

        def walk(x):
            if isinstance(x, dict):
                if "timing" in x:
                    ends.append(controller_end(x))
                if x.get("class") == "popcap::a3d::TextureSwitcher" and 0 < x.get("duration", 0) < INF_TIME:
                    ends.append(x["duration"])
                keys = x.get("keys")
                if keys and isinstance(keys, list) and isinstance(keys[-1], list):
                    t = keys[-1][0]
                    if isinstance(t, float) and 0 < t < INF_TIME:
                        ends.append(t)
                for v in x.values():
                    walk(v)
            elif isinstance(x, list):
                for v in x:
                    walk(v)
        walk(self.objects)
        return max(ends)

    def delta(self, obj, t):
        """Смещение узла относительно позы покоя: world = m @ v + p."""
        tc = obj["transform"]
        m_t, p_t = node_transform(tc, t)
        m_r = quat_matrix(tc["rest_rotation"]) @ np.diag(tc["rest_scale"])
        p_r = np.array(tc["rest_position"], float)
        try:
            inv = np.linalg.inv(m_r)
        except np.linalg.LinAlgError:
            return np.eye(3), np.zeros(3)
        m = m_t @ inv
        return m, p_t - m @ p_r

    def visible(self, obj, t):
        for c in obj.get("controllers") or []:
            if c and c.get("class", "").endswith("VisibilityController") and c.get("interpolator"):
                v = sample(c["interpolator"], local_time(c, t), 1)
                if isinstance(v, (int, float)) and v <= 0:
                    return False
        return method_value(obj["material"].get("controllers", []), "set_alpha", t, 1.0) > 0.001

    def geometry(self, obj, t):
        """Треугольники объекта: экранные координаты (N,3,2), UV (N,3,2), текстура, альфа, цвет."""
        morph, mesh, mat = obj["morph"], obj["mesh"], obj["material"]
        verts = mesh["vertices"]
        indices = mesh["indices"]
        maps = [m for m in mat.get("maps", []) if m.get("texture") or m.get("frames")]
        if morph.get("frames"):
            mt = method_value(morph.get("controllers", []), "set_morph_time", t, t)
            fi = sample(morph.get("time"), mt, 0) or 0
            verts = morph["frames"][min(int(fi), len(morph["frames"]) - 1)]
            indices = morph.get("indices") or indices
        if not verts and maps and maps[0].get("frames"):
            return self.billboard(obj, mat, maps, t)
        if not verts:
            return None
        tex_name = maps[0]["texture"] if maps else mat.get("texture")
        if not tex_name and maps and maps[0].get("frames"):
            # атлас без базовой текстуры: имя берём из первого кадра
            tex_name = maps[0]["frames"][0].get("texture")
        if not tex_name:
            return None
        tex_path = find_texture(self.path, tex_name)
        if not tex_path:
            return None
        tex = load_texture(tex_path)
        if maps and maps[0]["frames"]:
            frames = maps[0]["frames"]
            fi = frame_index(maps[0], t)
            fr = frames[min(int(fi), len(frames) - 1)]
            fpath = find_texture(self.path, fr["texture"]) if fr["texture"] else tex_path
            tex = atlas_frame_texture(load_texture(fpath), fr, mesh.get("pivot", [0, 0, 0]))
        if tex.shape[0] == 0 or tex.shape[1] == 0:  # пустой кадр атласа (бывает у аур жуков)
            return None
        pos = np.array([v["pos"] for v in verts], float)
        uv = np.array([v["uv"] for v in verts], float)
        # сдвиг UV: треки TextureTransformationController (u, v, масштаб u, масштаб v, поворот)
        for c in mat.get("controllers", []) + [x for m in maps for x in m["controllers"]]:
            if c and c.get("class", "").endswith("TextureTransformationController") and "tracks" in c:
                lt = local_time(c, t)
                du, dv = (sample(c["tracks"][i], lt, 0.0) for i in (0, 1))
                su, sv = (sample(c["tracks"][i], lt, 1.0) for i in (2, 3))
                uv = uv * [su, sv] + [du, dv]
        m, p = self.delta(obj, t)
        world = pos @ m.T + p
        flip = obj["transform"]["rest_scale"][1] < 0
        screen = np.stack([world[:, 0], world[:, 1] if flip else -world[:, 1]], axis=1)
        idx = np.array(indices if indices else range(len(verts)), int).reshape(-1, 3)
        alpha = method_value(mat.get("controllers", []), "set_alpha", t, 1.0) * (obj.get("opacity") or 1.0)
        color = method_value(mat.get("controllers", []), "set_diffuse_color", t, [1, 1, 1, 1])
        return screen[idx], uv[idx], tex, float(alpha), color

    def draw_list(self, t):
        out = []
        for o in self.objects:
            if not self.visible(o, t):
                continue
            g = self.geometry(o, t)
            if g:
                out.append(g)
        return out

    def billboard(self, obj, mat, maps, t):
        """Объект без меша: кадр-спрайт из атласа (size/offset), точка привязки —
        позиция объекта; offset — положение точки внутри кадра от левого верхнего угла."""
        frames = maps[0]["frames"]
        fi = frame_index(maps[0], t)
        fr = frames[min(int(fi), len(frames) - 1)]
        if not fr.get("texture"):
            return None
        fpath = find_texture(self.path, fr["texture"])
        if not fpath:
            return None
        tex = load_texture(fpath)
        w, h = (float(x) for x in fr["size"])
        ox, oy = (float(x) for x in fr["offset"])
        m, p = self.delta(obj, t)
        pos = np.array(obj["transform"]["rest_position"][:2], float)
        px, py = (pos @ m[:2, :2].T + p[:2])
        # локальные вершины квада: y вверх положителен, верх кадра — на oy выше точки
        x0, x1 = px - ox, px - ox + w
        ytop, ybot = py + oy, py + oy - h
        verts = np.array([[x0, ytop], [x1, ytop], [x1, ybot], [x0, ybot]], float)
        u0, v0, u1, v1 = fr["uv"]
        uvs = np.array([[u0, v0], [u1, v0], [u1, v1], [u0, v1]], float)
        flip = obj["transform"]["rest_scale"][1] < 0
        screen = np.stack([verts[:, 0], verts[:, 1] if flip else -verts[:, 1]], axis=1)
        idx = np.array([[0, 1, 2], [0, 2, 3]], int)
        alpha = method_value(mat.get("controllers", []), "set_alpha", t, 1.0) * (obj.get("opacity") or 1.0)
        color = method_value(mat.get("controllers", []), "set_diffuse_color", t, [1, 1, 1, 1])
        return screen[idx], uvs[idx], tex, float(alpha), color


def bbox(draws):
    pts = np.concatenate([d[0].reshape(-1, 2) for d in draws]) if draws else np.zeros((1, 2))
    return pts.min(0), pts.max(0)


def rasterize(draws, origin, size, scale=1.0):
    """Рисует треугольники в RGBA (премультипликации нет, «over» с альфой)."""
    w, h = size
    img = np.zeros((h, w, 4), np.float32)
    for tri, uvs, tex, alpha, color in draws:
        th, tw = tex.shape[:2]
        for (a, b, c), (ua, ub, uc) in zip((tri - origin) * scale, uvs):
            x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int)
            x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int)
            x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, w), min(y1, h)
            if x1 <= x0 or y1 <= y0:
                continue
            ys, xs = np.mgrid[y0:y1, x0:x1].astype(np.float32) + 0.5
            d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
            if abs(d) < 1e-9:
                continue
            l0 = ((b[1] - c[1]) * (xs - c[0]) + (c[0] - b[0]) * (ys - c[1])) / d
            l1 = ((c[1] - a[1]) * (xs - c[0]) + (a[0] - c[0]) * (ys - c[1])) / d
            l2 = 1 - l0 - l1
            inside = (l0 >= -1e-4) & (l1 >= -1e-4) & (l2 >= -1e-4)
            if not inside.any():
                continue
            u = l0 * ua[0] + l1 * ub[0] + l2 * uc[0]
            v = l0 * ua[1] + l1 * ub[1] + l2 * uc[1]
            src = _bilinear(tex, u * tw - 0.5, v * th - 0.5)
            src[..., :3] *= np.array(color[:3], np.float32)
            src[..., 3] *= alpha * (color[3] if len(color) > 3 else 1.0)
            src[~inside] = 0
            dst = img[y0:y1, x0:x1]
            sa = src[..., 3:4]
            out_a = sa + dst[..., 3:4] * (1 - sa)
            rgb = (src[..., :3] * sa + dst[..., :3] * dst[..., 3:4] * (1 - sa)) / np.maximum(out_a, 1e-6)
            img[y0:y1, x0:x1] = np.concatenate([rgb, out_a], axis=-1)
    return img


def _bilinear(tex, x, y):
    th, tw = tex.shape[:2]
    x = np.clip(x, 0, tw - 1)
    y = np.clip(y, 0, th - 1)
    x0 = np.floor(x).astype(int)
    y0 = np.floor(y).astype(int)
    x1 = np.minimum(x0 + 1, tw - 1)
    y1 = np.minimum(y0 + 1, th - 1)
    fx = (x - x0)[..., None]
    fy = (y - y0)[..., None]
    top = tex[y0, x0] * (1 - fx) + tex[y0, x1] * fx
    bot = tex[y1, x0] * (1 - fx) + tex[y1, x1] * fx
    return (top * (1 - fy) + bot * fy).copy()


def to_image(arr):
    return Image.fromarray((np.clip(arr, 0, 1) * 255).astype(np.uint8), "RGBA")


if __name__ == "__main__":
    import sys
    sc = Scene(sys.argv[1])
    t = float(sys.argv[3]) if len(sys.argv) > 3 else 0.0
    draws = sc.draw_list(t)
    lo, hi = bbox(draws)
    size = (int(math.ceil(hi[0] - lo[0])) + 2, int(math.ceil(hi[1] - lo[1])) + 2)
    to_image(rasterize(draws, lo - 1, size)).save(sys.argv[2])
    print(f"длительность {sc.duration():.2f} с, объектов {len(draws)}, размер {size}")
