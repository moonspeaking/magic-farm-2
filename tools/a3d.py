"""Парсер .a3d (Magic Farm 2, движок Meridian'93, merid::popcap::a3d).

Формат восстановлен по коду magic_farm_2.exe (адреса функций — в docs/a3d_format.md).
Всё little-endian, без выравнивания.

Запуск:
  python3 a3d.py file.a3d            — краткое дерево сцены
  python3 a3d.py --json file.a3d     — полный дамп в JSON
  python3 a3d.py --check <папка>     — прогнать все .a3d и проверить, что файл прочитан до конца
"""
import json
import struct
import sys
from pathlib import Path

MAGIC = b"merid::io::Stream"
CLASS_PREFIX = "class merid::"


class ParseError(Exception):
    pass


class Reader:
    def __init__(self, data):
        self.d = data
        self.o = 0
        self.refs = {}  # id указателя при сохранении -> уже прочитанный объект
        self.types = []  # имена классов в порядке появления; type_id = индекс + 1

    def need(self, n):
        if self.o + n > len(self.d):
            raise ParseError(f"конец файла: нужно {n} байт на {self.o:#x}")

    def u8(self):
        self.need(1)
        v = self.d[self.o]
        self.o += 1
        return v

    def u16(self):
        self.need(2)
        v = struct.unpack_from("<H", self.d, self.o)[0]
        self.o += 2
        return v

    def u32(self):
        self.need(4)
        v = struct.unpack_from("<I", self.d, self.o)[0]
        self.o += 4
        return v

    def peek_u32(self):
        self.need(4)
        return struct.unpack_from("<I", self.d, self.o)[0]

    def f32(self):
        self.need(4)
        v = struct.unpack_from("<f", self.d, self.o)[0]
        self.o += 4
        return v

    def vec(self, n):
        self.need(4 * n)
        v = list(struct.unpack_from(f"<{n}f", self.d, self.o))
        self.o += 4 * n
        return v

    def string(self):
        n = self.u32()
        if n > 1 << 20:
            raise ParseError(f"слишком длинная строка {n} на {self.o - 4:#x}")
        self.need(n)
        s = self.d[self.o:self.o + n].decode("cp1251")
        self.o += n
        return s

    def count(self):
        """Длина std::vector: u32, значение 0xFFFFFFFE означает «следом настоящая длина»."""
        n = self.u32()
        if n == 0xFFFFFFFE:
            n = self.u32()
        if n > 1 << 22:
            raise ParseError(f"неправдоподобная длина {n} на {self.o - 4:#x}")
        return n

    def list(self, item):
        return [item() for _ in range(self.count())]


# ---------------------------------------------------------------- интерполяторы

def _keys_v01(r, value):
    """Ключи нового формата: u32 count, затем (значение, время)."""
    out = []
    for _ in range(r.u32()):
        v = value(r)
        t = r.f32()
        out.append([t, v])
    return out


def _keys_raw(r, value):
    """Ключи старого формата (сырой struct): u32 count, затем (время, значение)."""
    out = []
    for _ in range(r.u32()):
        t = r.f32()
        out.append([t, value(r)])
    return out


def linear_interpolator(r, value):
    # 0x8e4b50 / 0x8e2580 / 0x8e2a30
    marker = r.peek_u32()
    if 0xFFFFFF00 <= marker <= 0xFFFFFF01:
        r.u32()
    else:
        marker = None
    begin, end = r.f32(), r.f32()
    keys = _keys_v01(r, value) if marker == 0xFFFFFF01 else _keys_raw(r, value)
    return {"interp": "linear", "begin": begin, "end": end, "keys": keys}


def discrete_interpolator(r, value):
    # 0x8e3330 / 0x8e2ef0 / 0x8e3180 / 0x8ea9b0
    flag = r.u8()
    begin, end = r.f32(), r.f32()
    return {"interp": "discrete", "flag": flag, "begin": begin, "end": end, "keys": _keys_v01(r, value)}


V_INT = lambda r: r.u32()
V_FLOAT = lambda r: r.f32()
V_VEC3 = lambda r: r.vec(3)
V_VEC4 = lambda r: r.vec(4)  # Quaternion (x, y, z, w) или RgbaF (r, g, b, a)
V_STR = lambda r: r.string()

INTERPOLATORS = {
    "g::LinearInterpolator<struct merid::g::LinearKey<int> >": (linear_interpolator, V_INT),
    "g::LinearInterpolator<struct merid::g::LinearKey<float> >": (linear_interpolator, V_FLOAT),
    "g::LinearInterpolator<struct merid::g::LinearFloatKey>": (linear_interpolator, V_FLOAT),
    "g::LinearInterpolator<struct merid::g::LinearKey<class merid::math::Vector3<float> > >": (linear_interpolator, V_VEC3),
    "g::LinearInterpolator<struct merid::g::LinearKey<class merid::math::Quaternion<float> > >": (linear_interpolator, V_VEC4),
    "g::LinearInterpolator<struct merid::g::LinearKey<struct merid::popcap::a3d::RgbaF> >": (linear_interpolator, V_VEC4),
    "g::DiscreteInterpolator<struct merid::g::DiscreteKey<int> >": (discrete_interpolator, V_INT),
    "g::DiscreteInterpolator<struct merid::g::DiscreteKey<float> >": (discrete_interpolator, V_FLOAT),
    "g::DiscreteInterpolator<struct merid::g::DiscreteFloatKey>": (discrete_interpolator, V_FLOAT),
    "g::DiscreteInterpolator<struct merid::g::DiscreteKey<class merid::math::Vector3<float> > >": (discrete_interpolator, V_VEC3),
    "g::DiscreteInterpolator<struct merid::g::DiscreteKey<class merid::math::Quaternion<float> > >": (discrete_interpolator, V_VEC4),
    "g::DiscreteInterpolator<struct merid::g::DiscreteKey<class std::basic_string<char,struct std::char_traits<char>,class std::allocator<char> > > >": (discrete_interpolator, V_STR),
}


# ---------------------------------------------------------------- указатели

def ref(r):
    """Полиморфный указатель (0x97cbf0 -> Registry::read_ref 0x993720 -> 0x97ca80)."""
    marker = r.peek_u32()
    if 0xFFFFFF00 <= marker <= 0xFFFFFF02:
        r.u32()
    else:
        marker = 0xFFFFFF00
    pid = r.u32()
    if marker == 0xFFFFFF01:
        r.u32()  # старшая половина 64-битного id
    if pid == 0:
        return None
    if pid in r.refs:
        return {"ref": pid}
    type_id = r.u32()
    if type_id == 0:
        name = r.string()
        r.types.append(name)
    elif type_id <= len(r.types):
        name = r.types[type_id - 1]
    else:
        raise ParseError(f"type_id={type_id} на {r.o - 4:#x}, известно типов: {len(r.types)}")
    cls = name[len(CLASS_PREFIX):] if name.startswith(CLASS_PREFIX) else name
    size = r.u32()  # длина тела объекта в байтах
    start = r.o
    r.refs[pid] = cls
    obj = load_class(r, cls)
    if r.o - start != size:
        raise ParseError(f"{cls}: прочитано {r.o - start} из {size} байт (начало {start:#x})")
    obj["id"] = pid
    return obj


def sptr(r):
    """Умный указатель merid::Ptr: ссылка на объект + ссылка на счётчик ссылок (класс long)."""
    obj = ref(r)
    ref(r)  # счётчик ссылок, для данных не нужен
    return obj


def load_class(r, cls):
    if cls in INTERPOLATORS:
        fn, value = INTERPOLATORS[cls]
        out = fn(r, value)
    elif cls.startswith("g::MethodLinearController<"):
        out = linear_controller(r, V_VEC4 if "RgbaF," in cls else V_FLOAT)
        out["method"] = cls.split("::")[-1].split("(")[0]
    elif cls in LOADERS:
        out = LOADERS[cls](r)
    else:
        raise ParseError(f"неизвестный класс {cls!r} на {r.o:#x}")
    out["class"] = cls
    return out


# ---------------------------------------------------------------- контроллеры

def controller_base(r):
    # 0x8fa200
    ver = r.u16()
    if ver < 0xFF00:
        r.o -= 2
        ver = 0xFF00
    if ver == 0xFF00:
        return {"enabled": r.u32() != 0, "target": ref(r)}
    out = {"enabled": bool(r.u8())}
    if ver >= 0xFF02:
        out["flag2"] = r.u8()
    out["target"] = ref(r)
    out["timing"] = [r.u32() for _ in range(5)]
    return out


def linear_controller(r, value):
    # 0x8dce30 / 0x8dcc10: база, u8, интерполятор, пользовательские данные, значение по умолчанию
    out = controller_base(r)
    out["flag"] = r.u8()
    out["interpolator"] = sptr(r)
    out["default"] = value(r)
    return out


def texture_transformation_controller(r, interp):
    # 0x8f0c10 / 0x8f0e40: пять встроенных интерполяторов float, пять u32
    out = controller_base(r)
    out["tracks"] = [interp(r, V_FLOAT) for _ in range(5)]
    out["values"] = [r.u32() for _ in range(5)]
    return out


def visibility_controller(r):
    # 0x8f5d40 / 0x8f62d0
    out = controller_base(r)
    out["mode"] = r.u32()
    out["interpolator"] = sptr(r)
    return out


def texture_animation_controller(r):
    # 0x8f1be0
    out = controller_base(r)
    out["animation"] = sptr(r)
    return out


def texture_sequence(r):
    # 0x8f0e00
    return {"values": [r.u32() for _ in range(4)]}


def texture_switcher(r):
    # 0x8f2d90
    ver = r.u8()
    out = {"ver": ver, "duration": r.f32()}
    out["textures"] = r.list(r.string)
    out["track"] = discrete_interpolator(r, V_INT)  # номер кадра по времени
    out["frame_count"] = r.u32()
    if ver >= 1:
        out["start"] = r.f32()
    return out


def camera(r):
    # 0x8ecc70: u8, контроллеры, трансформация, 16 байт, четыре u32/float
    out = {"ver": r.u8(), "controllers": controllers(r), "transform": transformation_controller(r)}
    out["params16"] = r.vec(4)
    out["fov_near_far"] = [r.f32() for _ in range(4)]
    return out


LOADERS = {
    "popcap::a3d::Camera": camera,
    "long": lambda r: {"value": r.u32()},
    "popcap::a3d::TextureTransformationController": lambda r: texture_transformation_controller(r, linear_interpolator),
    "popcap::a3d::DiscreteTextureTransformationController": lambda r: texture_transformation_controller(r, discrete_interpolator),
    "popcap::a3d::VisibilityController": visibility_controller,
    "popcap::a3d::DiscreteVisibilityController": visibility_controller,
    "popcap::a3d::TextureAnimationController": texture_animation_controller,
    "popcap::a3d::TextureSequence": texture_sequence,
    "popcap::a3d::TextureSwitcher": texture_switcher,
}


def controllers(r):
    # ControlledObjMixin::load 0x8fab10
    return [ref(r) for _ in range(r.u32())]


# ---------------------------------------------------------------- сцена

def vertex(r):
    # 0x8f8830
    r.u32()  # версия вершины
    return {"pos": r.vec(3), "uv": r.vec(2), "color": r.u32()}


def mesh(r):
    # 0x8f83c0
    ver = r.u32()
    indices = r.list(r.u16) if ver >= 2 else r.list(r.u32)  # до версии 2 индексы были u32
    out = {"ver": ver, "indices": indices, "vertices": r.list(lambda: vertex(r))}
    if ver >= 1:
        out["pivot"] = r.vec(3)
    return out


def mesh_morph(r):
    # 0x8f0280
    ver = r.u32()
    out = {"ver": ver}
    if ver >= 1:
        # 0x8f0150: кадр морфинга — полный список вершин
        out["frames"] = r.list(lambda: r.list(lambda: vertex(r)))
        out["time"] = linear_interpolator(r, V_INT)
    if ver >= 1:
        out["indices"] = r.list(r.u16) if ver >= 3 else r.list(r.u32)
    if ver >= 2:
        out["positions"] = r.list(lambda: r.vec(3))
    out["controllers"] = controllers(r)
    return out


def texture_map(r):
    # 0x8f5500
    ver = r.u32()
    out = {"ver": ver, "texture": r.string()}
    if ver >= 2:
        def frame():
            # кадр атласа: файл, UV-прямоугольник, размер и смещение в пикселях
            fver = r.u32()
            if fver != 2:
                raise ParseError(f"Map: кадр версии {fver} ({r.o:#x})")
            return {"texture": r.string(), "uv": r.vec(4),
                    "size": [r.u32(), r.u32()], "offset": list(struct.unpack("<2i", struct.pack("<2I", r.u32(), r.u32())))}
        out["frames"] = r.list(frame)
    if ver > 0:
        out["flags"] = [r.u8(), r.u8()]
    out["controllers"] = controllers(r)
    return out


def material(r):
    # 0x8ed420
    ver = r.u32()
    out = {"ver": ver}
    if ver < 6:
        out["texture"] = r.string()  # старый формат: одна текстура строкой
    out["blend"] = r.u32()
    if ver >= 1:
        out["mode"] = r.u32()
    if 2 <= ver <= 5:
        out["textures"] = r.list(r.string)
    out["controllers"] = controllers(r)
    if ver >= 4:
        out["color"] = r.vec(4)
    if ver >= 5:
        out["flag"] = r.u8()
    if ver >= 6:
        out["maps"] = [texture_map(r), texture_map(r)]
    return out


def transformation_controller(r, discrete=False):
    # 0x8fcc40 (линейный) / 0x8fcf80 (дискретный): база, маркер, интерполяторы
    # позиции/поворота/масштаба, значения покоя, матрица 4x4
    out = controller_base(r)
    if discrete:
        out["marker"] = r.u32()
        marker = 0xFFFFFF00
    else:
        marker = r.peek_u32()
        if 0xFFFFFF00 <= marker <= 0xFFFFFF02:
            r.u32()
        else:
            marker = 0xFFFFFF00
    out["position"] = sptr(r)
    out["rotation"] = sptr(r)
    out["scale"] = sptr(r)
    out["rest_position"] = r.vec(3)
    out["rest_rotation"] = r.vec(4)
    out["rest_scale"] = r.vec(3)
    out["matrix"] = r.vec(16)
    return out


def scene_object(r):
    # 0x8f72c0
    ver = r.u32()
    out = {"ver": ver, "mesh": mesh(r), "morph": mesh_morph(r), "material": material(r)}
    out["transform"] = transformation_controller(r)
    if 1 <= ver < 7:
        out["discrete_transform"] = transformation_controller(r, discrete=True)
        out["use_discrete"] = r.u8()
    if 2 <= ver <= 5:
        raise ParseError(f"Object ver {ver} не поддержан")
    if ver >= 3:
        out["u46c"] = r.u32()
        out["name"] = r.string()
    if ver >= 4:
        out["parent"] = r.string()
    if ver >= 5:
        out["u4a8"] = r.u32()
    if ver >= 6:
        out["opacity"] = r.f32()
        out["controllers"] = controllers(r)
    return out


def parse(data):
    if not data.startswith(MAGIC):
        raise ParseError("нет сигнатуры merid::io::Stream")
    r = Reader(data)
    r.o = len(MAGIC)
    stream_ver = r.u32()
    ver = r.u32()
    out = {"stream_ver": stream_ver, "ver": ver}
    out["objects"] = [scene_object(r) for _ in range(r.u32())]
    if ver >= 1:
        # 0x8e93c0: именованные узлы-пустышки со своими трансформациями
        out["helpers"] = [{"name": r.string(), "transform": transformation_controller(r)} for _ in range(r.u32())]
    if ver == 2:
        raise ParseError("файл версии 2 не поддержан")
    if ver >= 3:
        # 0x8e3c30 и 0x8dc6e0
        out["cameras"] = [{"name": r.string(), "camera": sptr(r)} for _ in range(r.u32())]
        out["active_camera"] = sptr(r)
    if ver >= 4:
        out["flag"] = r.u8()
    if ver >= 6:
        out["size"] = r.vec(2)
    if ver >= 7:
        # 0x8f57d0: туман
        out["fog"] = {"ver": r.u32(), "controllers": controllers(r), "enabled": r.u8(),
                      "density": r.f32(), "color": r.u32()}
    if r.o != len(data):
        raise ParseError(f"после разбора осталось {len(data) - r.o} байт (с {r.o:#x})")
    return out


def main():
    args = sys.argv[1:]
    if args and args[0] == "--check":
        files = sorted(Path(args[1]).rglob("*.a3d"))
        ok = 0
        errors = {}
        for f in files:
            try:
                parse(f.read_bytes())
                ok += 1
            except (ParseError, struct.error, UnicodeDecodeError) as e:
                key = str(e).split(" (")[0].split(" на ")[0]
                errors.setdefault(key, []).append(f"{f}: {e}")
        print(f"прочитано целиком: {ok} из {len(files)}")
        for k, v in sorted(errors.items(), key=lambda kv: -len(kv[1])):
            print(f"{len(v):4}  {k}\n      пример: {v[0]}")
        return
    as_json = args and args[0] == "--json"
    path = args[-1]
    res = parse(Path(path).read_bytes())
    print(json.dumps(res, ensure_ascii=False, indent=1 if as_json else None))


if __name__ == "__main__":
    main()
