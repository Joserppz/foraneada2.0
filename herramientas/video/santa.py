"""Convierte el video en versión Papá Noel: gorro, bigote, barba, traje rojo,
nieve, luces navideñas y corrección de color.

Uso:
  python santa.py ENTRADA SALIDA.mp4            # video completo
  python santa.py ENTRADA carpeta --frames 30,200,400   # solo PNGs de prueba
"""
import argparse
import math
import subprocess
import sys
from pathlib import Path

import cv2
import mediapipe as mp
import numpy as np

HERE = Path(__file__).resolve().parent
ASSETS = HERE.parent / "assets"
MODELS = HERE.parent / "models"
W, H, FPS = 720, 1280, 30

rng = np.random.default_rng(12)

# ---------------------------------------------------------------- assets


def load_rgba(name):
    im = cv2.imread(str(ASSETS / name), cv2.IMREAD_UNCHANGED)  # BGRA
    return im.astype(np.float32) / 255.0


HAT = load_rgba("hat.png")        # 900x760, ancla del ala en (450, 598), ancho de ala 760
MUS = load_rgba("mus.png")        # 600x260, ancla en (300, 95)
FUR = cv2.imread(str(ASSETS / "fur.png"), cv2.IMREAD_COLOR).astype(np.float32) / 255.0

# textura de piel que cubre todo el cuadro (para cuello y franja del traje)
FUR_BIG = cv2.resize(np.tile(FUR, (3, 2, 1)), None, fx=0.55, fy=0.55)
FUR_BIG = FUR_BIG[:H + 200, :W + 200] if FUR_BIG.shape[0] >= H + 200 else cv2.resize(FUR_BIG, (W + 200, H + 200))

# ruido de alta frecuencia para bordes "peludos"
NOISE = cv2.GaussianBlur(rng.random((H + 200, W + 200)).astype(np.float32), (0, 0), 1.2)
NOISE = (NOISE - NOISE.min()) / (NOISE.max() - NOISE.min())

# ---------------------------------------------------------------- utilidades


def overlay_affine(dst, rgba, M, opacity=1.0):
    """Pega una imagen BGRA transformada con la matriz afín M sobre dst (float BGR 0..1)."""
    warped = cv2.warpAffine(rgba, M, (dst.shape[1], dst.shape[0]), flags=cv2.INTER_LINEAR,
                            borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0, 0))
    a = warped[..., 3:4] * opacity
    dst[:] = dst * (1 - a) + warped[..., :3] * a
    return a[..., 0]


def similarity(src_pt, dst_pt, scale, angle_rad):
    """Matriz que escala/rota alrededor de src_pt y lo lleva a dst_pt."""
    c, s = math.cos(angle_rad) * scale, math.sin(angle_rad) * scale
    tx = dst_pt[0] - (c * src_pt[0] - s * src_pt[1])
    ty = dst_pt[1] - (s * src_pt[0] + c * src_pt[1])
    return np.float32([[c, -s, tx], [s, c, ty]])


def fuzzy(mask, sigma=3.0, amount=0.45, shift=(0, 0), sharp=3.5):
    """Convierte una máscara dura en una con borde de pelaje."""
    b = cv2.GaussianBlur(mask, (0, 0), sigma)
    ox, oy = int(shift[0]) % 200, int(shift[1]) % 200
    n = NOISE[oy:oy + H, ox:ox + W]
    a = (b - 0.5 + amount * (n - 0.5)) * sharp + 0.5
    return np.clip(a, 0, 1)


def fur_at(shift):
    ox, oy = int(shift[0]) % 200, int(shift[1]) % 200
    return FUR_BIG[oy:oy + H, ox:ox + W]


class Smooth:
    """Filtro exponencial simple para que los accesorios no tiemblen."""

    def __init__(self, a):
        self.a, self.v = a, None

    def __call__(self, x):
        x = np.asarray(x, dtype=np.float32)
        self.v = x if self.v is None else self.v * (1 - self.a) + x * self.a
        return self.v


# ---------------------------------------------------------------- landmarks

JAW = [93, 132, 58, 172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397, 288, 361, 323]
LOWER_LIP = [375, 321, 405, 314, 17, 84, 181, 91, 146]  # de 291 hacia 61


# ---------------------------------------------------------------- efectos globales

class Snow:
    def __init__(self, n=170):
        self.x = rng.random(n) * W
        self.y = rng.random(n) * H
        self.z = rng.random(n) ** 1.6       # profundidad: 0 lejos, 1 cerca
        self.ph = rng.random(n) * 6.28

    def draw(self, img, t):
        layer = np.zeros((H, W), np.float32)
        big = np.zeros((H, W), np.float32)
        self.y += 1.0 + self.z * 4.2
        self.x += np.sin(t * 1.3 + self.ph) * (0.4 + self.z * 0.9)
        wrap = self.y > H + 10
        self.y[wrap] = -10
        self.x[wrap] = rng.random(wrap.sum()) * W
        for x, y, z in zip(self.x, self.y, self.z):
            r = 1.2 + z * 4.5
            target = big if z > 0.75 else layer
            cv2.circle(target, (int(x), int(y)), int(round(r)), 0.55 + 0.45 * z, -1, cv2.LINE_AA)
        layer = cv2.GaussianBlur(layer, (0, 0), 0.9)
        big = cv2.GaussianBlur(big, (0, 0), 3.0)
        a = np.clip(layer + big * 0.8, 0, 1)[..., None]
        img[:] = img * (1 - a * 0.9) + a * 0.9 * np.float32([1.0, 0.98, 0.96])


class Lights:
    """Guirnalda de luces colgando en la parte superior del cuadro."""
    COLORS = [(0.25, 0.25, 1.0), (0.3, 0.95, 0.35), (0.15, 0.8, 1.0), (1.0, 0.55, 0.3), (0.85, 0.35, 1.0)]

    def __init__(self):
        self.bulbs = []
        for row, (y0, sag, n) in enumerate([(-8, 70, 9)]):
            for i in range(n + 1):
                t = i / n
                x = t * W
                y = y0 + sag * 4 * t * (1 - t) + 18
                self.bulbs.append((x, y, self.COLORS[i % len(self.COLORS)], rng.random() * 6.28))
        xs = np.linspace(0, W, 200)
        self.wire = np.int32([[x, -8 + 70 * 4 * (x / W) * (1 - x / W) + 12] for x in xs])

    def draw(self, img, t):
        glow = np.zeros_like(img)
        cv2.polylines(img, [self.wire], False, (0.08, 0.12, 0.08), 2, cv2.LINE_AA)
        for x, y, col, ph in self.bulbs:
            on = 0.55 + 0.45 * math.sin(t * 3.2 + ph)
            c = np.float32(col)
            cv2.line(img, (int(x), int(y - 9)), (int(x), int(y - 2)), (0.1, 0.15, 0.1), 3)
            cv2.ellipse(img, (int(x), int(y + 6)), (6, 10), 0, 0, 360, tuple(float(v) for v in (c * (0.5 + 0.5 * on) + 0.25 * on).clip(0, 1)), -1, cv2.LINE_AA)
            cv2.circle(glow, (int(x), int(y + 6)), 16, tuple(float(v) for v in c * on), -1, cv2.LINE_AA)
        glow = cv2.GaussianBlur(glow, (0, 0), 14)
        img[:] = 1 - (1 - img) * (1 - np.clip(glow * 1.3, 0, 1))  # screen


def grade(img):
    # tono cálido navideño + un poco de contraste + viñeta
    img = np.clip(img, 0, 1)
    img = img * np.float32([0.94, 0.99, 1.06])  # BGR: menos azul, más rojo
    img = np.clip((img - 0.5) * 1.06 + 0.5 + 0.01, 0, 1)
    return img


YY, XX = np.mgrid[0:H, 0:W].astype(np.float32)
VIG = 1 - 0.42 * np.clip(((XX - W / 2) / (W * 0.62)) ** 2 + ((YY - H * 0.47) / (H * 0.62)) ** 2, 0, 1.2)
VIG = VIG[..., None].astype(np.float32)

# ---------------------------------------------------------------- principal


class Santa:
    def __init__(self):
        BaseOptions = mp.tasks.BaseOptions
        vision = mp.tasks.vision
        self.face = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(
            base_options=BaseOptions(model_asset_path=str(MODELS / "face_landmarker.task")),
            running_mode=vision.RunningMode.VIDEO, num_faces=1,
            min_face_detection_confidence=0.4, min_tracking_confidence=0.4))
        self.seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(
            base_options=BaseOptions(model_asset_path=str(MODELS / "selfie_multiclass.tflite")),
            running_mode=vision.RunningMode.VIDEO, output_confidence_masks=True,
            output_category_mask=False))
        self.lm_s = Smooth(0.55)
        self.cloth_s = None
        self.last_lm = None
        self.lost = 0
        self.snow = Snow()
        self.lights = Lights()
        self.torso0 = None

    def process(self, rgb, idx):
        t = idx / FPS
        ts = int(idx * 1000 / FPS)
        mimg = mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(rgb))
        fres = self.face.detect_for_video(mimg, ts)
        sres = self.seg.segment_for_video(mimg, ts)
        masks = [np.squeeze(m.numpy_view()).astype(np.float32) for m in sres.confidence_masks]
        clothes = masks[4]
        skin = np.maximum(masks[2], masks[3])
        # suavizado temporal del traje para que no parpadee
        self.cloth_s = clothes if self.cloth_s is None else self.cloth_s * 0.35 + clothes * 0.65
        clothes = self.cloth_s

        img = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR).astype(np.float32) / 255.0

        lm = None
        if fres.face_landmarks:
            pts = np.float32([[p.x * W, p.y * H] for p in fres.face_landmarks[0]])
            lm = self.lm_s(pts)
            self.last_lm, self.lost = lm, 0
        elif self.last_lm is not None and self.lost < 12:
            lm, self.lost = self.last_lm, self.lost + 1

        # ---- traje rojo
        img = self.suit(img, clothes, skin, lm)

        if lm is not None:
            face_w = np.linalg.norm(lm[454] - lm[234])
            face_h = np.linalg.norm(lm[152] - lm[10])
            up = (lm[10] - lm[152]) / max(face_h, 1)
            ang = math.atan2(lm[263][1] - lm[33][1], lm[263][0] - lm[33][0])
            self.beard(img, lm, face_w, face_h, up)
            # bigote
            mouth_w = np.linalg.norm(lm[291] - lm[61])
            anchor = lm[2] * 0.30 + lm[0] * 0.70
            sc = (mouth_w * 1.9 + face_w * 0.42) / 560
            overlay_affine(img, MUS, similarity((300, 95), anchor, sc, ang))
            # gorro
            brim = lm[10] + up * face_h * 0.13
            sc = face_w * 1.62 / 760
            overlay_affine(img, HAT, similarity((450, 600), brim, sc, ang))

        img = grade(img)
        self.lights.draw(img, t)
        self.snow.draw(img, t)
        img = img * VIG
        # fundido de entrada/salida
        fade = min(1.0, t / 0.5)
        img *= fade
        return np.clip(img * 255, 0, 255).astype(np.uint8)

    # -------------------------------------------------------------------
    def suit(self, img, clothes, skin, lm):
        a = np.clip((clothes - 0.35) * 2.2, 0, 1)
        if a.sum() < 50:
            return img
        L = cv2.cvtColor((img * 255).astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32) / 255.0
        sel = a > 0.5
        ref = np.percentile(L[sel], 92) + 1e-3
        shade = np.clip(L / ref, 0, 1.25)
        shade = cv2.GaussianBlur(shade, (0, 0), 0.8)
        # terciopelo rojo: sombras profundas, brillos rosados
        base = np.float32([0.10, 0.06, 0.70])  # BGR
        red = base[None, None, :] * (0.38 + 0.95 * shade[..., None])
        red += np.float32([0.10, 0.10, 0.22]) * np.clip(shade - 0.85, 0, 1)[..., None] * 2
        red = np.clip(red, 0, 1)
        out = img * (1 - a[..., None]) + red * a[..., None]

        if lm is None:
            return out
        # ---- piel blanca: cuello y franja central
        face_w = np.linalg.norm(lm[454] - lm[234])
        cx = lm[152][0]
        ys, xs = np.nonzero(sel)
        torso_cx = float(np.median(xs)) if len(xs) else cx
        shift = (torso_cx, float(np.min(ys)) if len(ys) else 0)
        if self.torso0 is None:
            self.torso0 = shift
        sh = (shift[0] - self.torso0[0], shift[1] - self.torso0[1])

        trim = np.zeros((H, W), np.float32)
        # cuello: borde superior de la ropa cerca del mentón
        # cuello: un arco corto bajo el mentón (no sigue los hombros)
        col = np.nonzero(sel[:, int(np.clip(cx, 0, W - 1))])[0]
        if len(col):
            top = int(col[0])
            half = face_w * 0.58
            arc = []
            for k in range(-10, 11):
                u = k / 10
                arc.append((cx + u * half, top + face_w * 0.12 + (1 - u * u) * face_w * 0.16))
            pass  # el arco del cuello queda oculto por la barba
            mid = int(cx * 0.6 + torso_cx * 0.4)
            cv2.line(trim, (int(cx), top + int(face_w * 0.3)), (mid, H + 50), 1.0, int(face_w * 0.17), cv2.LINE_AA)
        # solo sobre la ropa (las manos tapan la piel blanca), dejando el cuello encima
        clip = np.clip(cv2.dilate(a, np.ones((int(face_w * 0.12) | 1,) * 2, np.uint8)) - skin * 0.9, 0, 1)
        ta = fuzzy(trim, sigma=2.5, shift=sh) * clip
        fur = fur_at(sh)
        # sombreado: más oscuro en los bordes de la franja
        soft = cv2.GaussianBlur(trim, (0, 0), face_w * 0.05)[..., None]
        fur_shaded = fur * (0.72 + 0.28 * np.clip(soft * 1.4, 0, 1))
        out = out * (1 - ta[..., None]) + fur_shaded * ta[..., None]
        return out

    def beard(self, img, lm, face_w, face_h, up):
        center = lm[1]
        down = -up
        n = len(JAW)
        outer = []
        for i, k in enumerate(JAW):
            p = lm[k]
            t = i / (n - 1)
            push = (p - center) * (0.16 + 0.10 * (1 - abs(t - 0.5) * 2))
            hang = face_h * 0.48 * (1 - abs(t - 0.5) * 2) ** 0.75
            outer.append(p + push + down * hang)
        inner = [lm[291] + (lm[291] - center) * 0.06]
        inner += [lm[k] + down * face_h * 0.025 for k in LOWER_LIP]
        inner += [lm[61] + (lm[61] - center) * 0.06]
        poly = np.int32(outer + inner)
        m = np.zeros((H, W), np.float32)
        cv2.fillPoly(m, [poly], 1.0, cv2.LINE_AA)
        # un poco de volumen en las mejillas
        a = fuzzy(m, sigma=face_w * 0.012 + 1.5, amount=0.6)
        # textura que se mueve con la cara
        ang = math.atan2(lm[263][1] - lm[33][1], lm[263][0] - lm[33][0])
        sc = face_w / 520
        M = similarity((360, 200), lm[152], sc, ang)
        tex = cv2.warpAffine(FUR, M, (W, H), borderMode=cv2.BORDER_REFLECT)
        # sombreado: sombra bajo el bigote/labio y en los bordes
        inner_m = np.zeros((H, W), np.float32)
        cv2.fillPoly(inner_m, [np.int32([lm[k] for k in LOWER_LIP])], 1.0)
        depth = cv2.GaussianBlur(m, (0, 0), face_w * 0.06)
        shade = 0.82 + 0.22 * np.clip(depth * 1.5, 0, 1)
        lipshadow = cv2.GaussianBlur(cv2.dilate(inner_m, np.ones((5, 5), np.uint8)), (0, 0), face_w * 0.03)
        shade = shade * (1 - 0.35 * np.clip(lipshadow * 2, 0, 1))
        beard = np.clip(tex * 1.06, 0, 1) * shade[..., None]
        img[:] = img * (1 - a[..., None]) + beard * a[..., None]


# ---------------------------------------------------------------- IO

def reader(src):
    cmd = ["ffmpeg", "-v", "error", "-i", src, "-vf", f"scale={W}:{H}:flags=lanczos",
           "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE)
    size = W * H * 3
    while True:
        buf = p.stdout.read(size)
        if len(buf) < size:
            break
        yield np.frombuffer(buf, np.uint8).reshape(H, W, 3)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("out")
    ap.add_argument("--frames", default="")
    args = ap.parse_args()
    santa = Santa()
    want = {int(x) for x in args.frames.split(",") if x}
    if want:
        Path(args.out).mkdir(exist_ok=True, parents=True)
        for i, fr in enumerate(reader(args.src)):
            res = santa.process(fr, i)  # se procesan todos para mantener el tracking
            if i in want:
                cv2.imwrite(str(Path(args.out) / f"f{i:04d}.jpg"), res)
            if i >= max(want):
                break
        return
    enc = subprocess.Popen([
        "ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}",
        "-r", str(FPS), "-i", "-", "-i", args.src, "-map", "0:v", "-map", "1:a?",
        "-c:v", "libx264", "-preset", "slow", "-crf", "24", "-pix_fmt", "yuv420p",
        "-af", "afade=t=in:d=0.5", "-c:a", "aac", "-b:a", "128k",
        "-movflags", "+faststart", "-shortest", args.out], stdin=subprocess.PIPE)
    for i, fr in enumerate(reader(args.src)):
        enc.stdin.write(santa.process(fr, i).tobytes())
        if i % 60 == 0:
            print("frame", i, file=sys.stderr, flush=True)
    enc.stdin.close()
    enc.wait()


if __name__ == "__main__":
    main()
