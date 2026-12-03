"""
generar_texturas.py
Genera las texturas propias del escenario con estética cyberpunk:
  - suelo.png: asfalto mojado con cuadrícula de neón cian (se repite en mosaico)
  - muro.png:  muro blindado sucio con franja de peligro, rejilla y tira de neón
  - caja.png:  caja de carga industrial con marco de peligro y neón magenta
  - palmera.png y arbusto.png: sprites con fondo transparente para los billboards
  - cielo_lados.png y cielo_arriba.png: skybox con skyline nocturno (lados) y cielo estrellado (tapa)
  - blindaje.png: textura NEUTRA (escala de grises) del tanque; el color lo pone la paleta (tecla V)

Son texturas a color: en el juego se dibujan con ff.setColor([1, 1, 1, 1]) para verlas tal cual
(la FF multiplica texel x color, y blanco no cambia nada).
suelo.png y muro.png empatan borde con borde en horizontal (y el suelo también en vertical),
así se pueden repetir con gl.REPEAT sin que se noten las costuras.

Uso:     python generar_texturas.py <carpeta_salida>
Requiere numpy y Pillow. La semilla es fija: siempre genera las mismas imágenes.
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

rng = np.random.default_rng(4321)

CIAN = np.array([0.10, 0.95, 1.00])
MAGENTA = np.array([1.00, 0.10, 0.55])
AMARILLO = np.array([0.98, 0.80, 0.08])


def ruido_suave(h, w, sigma):
    """Ruido suavizado con desenfoque gaussiano circular (FFT): empata en los bordes (tileable)."""
    r = rng.standard_normal((h, w))
    fy, fx = np.meshgrid(np.fft.fftfreq(h), np.fft.fftfreq(w), indexing='ij')
    filtro = np.exp(-((fx * w) ** 2 / w ** 2 + (fy * h) ** 2 / h ** 2) * (2 * np.pi * sigma) ** 2 / 2)
    s = np.real(np.fft.ifft2(np.fft.fft2(r) * filtro))
    return (s - s.mean()) / (s.std() + 1e-9)


def color_base(h, w, rgb):
    return np.ones((h, w, 3)) * np.array(rgb)


def resplandor(img, mascara_dist, color, nucleo, alcance, intensidad=1.0):
    """Suma un brillo de neón: núcleo sólido y caída exponencial según la distancia a la línea."""
    d = mascara_dist
    brillo = np.where(d <= nucleo, 1.0, np.exp(-(d - nucleo) / alcance)) * intensidad
    img += brillo[..., None] * color
    # El centro del núcleo tiende a blanco, como un tubo de neón real
    img += (d <= nucleo * 0.5)[..., None] * 0.35


def franjas_peligro(h, w, x, y, ancho=22):
    """Máscara booleana de franjas diagonales (para pintar amarillo/negro)."""
    return ((x + y) // ancho) % 2 == 0


def guardar(img, ruta):
    Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8), 'RGB').save(ruta)


def suelo(n=512):
    y, x = np.mgrid[0:n, 0:n]
    # Asfalto: base muy oscura con manchas grandes, grano fino y "charcos" azulados
    manchas = ruido_suave(n, n, 30)
    img = color_base(n, n, (0.075, 0.08, 0.10))
    img += (0.02 * manchas + 0.018 * rng.standard_normal((n, n)))[..., None]
    charcos = np.clip((ruido_suave(n, n, 45) - 0.9) * 2.0, 0, 1)
    img = img * (1 - 0.5 * charcos[..., None]) + charcos[..., None] * np.array([0.05, 0.09, 0.14])

    # Grietas: caminatas aleatorias oscuras
    for _ in range(7):
        px, py = rng.uniform(0, n, 2)
        ang = rng.uniform(0, 2 * np.pi)
        for _ in range(int(rng.uniform(60, 160))):
            ang += rng.normal(0, 0.35)
            px, py = (px + np.cos(ang) * 1.5) % n, (py + np.sin(ang) * 1.5) % n
            img[int(py), int(px)] *= 0.35

    # Cuadrícula de neón en el borde de la baldosa (al repetirse forma la retícula)
    dist_borde = np.minimum(np.minimum(x, n - 1 - x), np.minimum(y, n - 1 - y)).astype(float)
    resplandor(img, dist_borde, CIAN, nucleo=1.5, alcance=7, intensidad=0.9)

    # Líneas guía tenues a la mitad
    dist_mitad = np.minimum(np.abs(x - n // 2), np.abs(y - n // 2)).astype(float)
    discontinua = ((x // 24) % 2 == 0) | ((y // 24) % 2 == 0)
    resplandor(img, np.where(discontinua, dist_mitad, 99.0), CIAN, nucleo=0.6, alcance=3, intensidad=0.18)

    # Marcadores magenta en las esquinas de las sub-placas
    for cx in (n // 4, 3 * n // 4):
        for cy in (n // 4, 3 * n // 4):
            d = np.maximum(np.abs(x - cx), np.abs(y - cy)).astype(float)
            # Cuadrito hueco de 14 px: distancia al contorno del cuadrado
            resplandor(img, np.abs(d - 7), MAGENTA, nucleo=0.8, alcance=2.5, intensidad=0.55)
    return img


def muro(w=512, h=512):
    """Se mapea con u repetido a lo largo del muro y v de 0 (abajo) a 1 (arriba) en toda la altura."""
    y, x = np.mgrid[0:h, 0:w]
    img = color_base(h, w, (0.13, 0.14, 0.17))
    cepillado = np.repeat(rng.standard_normal((h, 1)), w, axis=1)
    img += (0.025 * ruido_suave(h, w, 20) + 0.012 * cepillado + 0.012 * rng.standard_normal((h, w)))[..., None]

    # Paneles verticales con juntas oscuras y bisel claro
    for cx in range(0, w, 128):
        img[np.abs(((x - cx + 64) % 128) - 64) <= 2] *= 0.45
        img[(x % 128) == 4] += 0.06

    # Remaches
    for cx in range(0, w, 128):
        for cy in (150, 330):
            for dx in (14, 114):
                d = np.hypot(x - (cx + dx), y - cy)
                img[d <= 3.5] = (0.35, 0.36, 0.40)
                img[(d > 3.5) & (d <= 5)] *= 0.5

    # Rejilla de ventilación en un panel de cada dos
    for cx in range(0, w, 256):
        rx0, rx1, ry0, ry1 = cx + 24, cx + 104, 190, 290
        en = (x >= rx0) & (x < rx1) & (y >= ry0) & (y < ry1)
        img[en] = (0.05, 0.05, 0.06)
        img[en & ((y - ry0) % 10 < 4)] = (0.22, 0.23, 0.27)

    # Bloque de "código de barras" y luces de aviso magenta en el otro panel
    for cx in range(128, w, 256):
        en = (x >= cx + 22) & (x < cx + 80) & (y >= 210) & (y < 240)
        barras = rng.integers(0, 2, w).astype(bool)
        img[en & barras[x]] = (0.75, 0.76, 0.78)
        for k in range(3):
            d = np.hypot(x - (cx + 92 + k * 12), y - 225).astype(float)
            resplandor(img, d, MAGENTA, nucleo=2.5, alcance=3, intensidad=0.8)

    # Tira de neón cian horizontal en la parte alta
    resplandor(img, np.abs(y - 95).astype(float), CIAN, nucleo=3, alcance=9, intensidad=0.95)

    # Suciedad: chorreones verticales desde arriba y oscurecimiento hacia el suelo
    chorreo = np.clip(np.repeat(ruido_suave(1, w, 3), h, axis=0), 0, None) * (y / h) * 0.25
    img *= (1 - chorreo)[..., None]
    img *= (1 - 0.35 * (y / h) ** 2)[..., None]

    # Franja de peligro amarilla/negra en la base
    base = y >= h - 70
    img[base] = np.where(franjas_peligro(h, w, x, y, 26)[base][..., None], AMARILLO * 0.85, (0.04, 0.04, 0.05))
    img[base] *= (0.85 + 0.15 * ruido_suave(h, w, 6)[base].clip(-1, 1))[..., None]
    img[(y >= h - 76) & (y < h - 70)] = (0.05, 0.05, 0.06)
    return img


def caja(n=512):
    """Se mapea completa en cada cara de la caja (UV de 0 a 1)."""
    y, x = np.mgrid[0:n, 0:n]
    img = color_base(n, n, (0.17, 0.18, 0.22))
    img += (0.03 * ruido_suave(n, n, 14) + 0.015 * rng.standard_normal((n, n)))[..., None]

    # Refuerzo en X
    for d in (np.abs(x - y), np.abs(x + y - n)):
        img[d <= 18] = (0.26, 0.27, 0.32)
        img[(d > 18) & (d <= 21)] = (0.06, 0.06, 0.08)

    # Panel central con tira de neón magenta y número de lote
    centro = (np.abs(x - n // 2) <= 70) & (np.abs(y - n // 2) <= 34)
    img[centro] = (0.08, 0.08, 0.10)
    resplandor(img, np.where(np.abs(x - n // 2) <= 58, np.abs(y - (n // 2 - 14)), 99).astype(float),
               MAGENTA, nucleo=2.5, alcance=4, intensidad=0.95)
    barras = rng.integers(0, 2, n).astype(bool)
    img[(np.abs(x - n // 2) <= 56) & (y >= n // 2 + 6) & (y < n // 2 + 22) & barras[x]] = (0.8, 0.8, 0.82)

    # Marco con franjas de peligro
    m = 56
    marco = (x < m) | (x >= n - m) | (y < m) | (y >= n - m)
    img[marco] = np.where(franjas_peligro(n, n, x, y, 30)[marco][..., None], AMARILLO, (0.05, 0.05, 0.06))
    img[marco] *= (0.8 + 0.2 * ruido_suave(n, n, 5)[marco].clip(-1, 1))[..., None]
    filo_int = ~marco & ((x < m + 5) | (x >= n - m - 5) | (y < m + 5) | (y >= n - m - 5))
    img[filo_int] = (0.03, 0.03, 0.04)
    img[(x < 5) | (x >= n - 5) | (y < 5) | (y >= n - 5)] = (0.03, 0.03, 0.04)

    # Tornillos en las esquinas
    for cx in (28, n - 28):
        for cy in (28, n - 28):
            d = np.hypot(x - cx, y - cy)
            img[d <= 10] = (0.30, 0.31, 0.35)
            img[(d > 10) & (d <= 13)] = (0.03, 0.03, 0.04)
    return img


# ─── Sprites para billboards (RGBA, fondo transparente) ──────────────────────
# Se dibujan a 4x de resolución y se reducen al final para suavizar los bordes (antialiasing).
SUPER = 4


def silueta_neon(mascara, relleno, color_borde, grosor_borde=3, alcance_brillo=10):
    """Convierte una máscara (L, 0-255, a 4x) en un sprite RGBA: interior oscuro, borde de neón
    y un halo de brillo semitransparente alrededor. Devuelve (rgb float, alfa float) a 4x."""
    m = np.asarray(mascara, dtype=float) / 255.0
    interior = np.asarray(mascara.filter(ImageFilter.MinFilter(grosor_borde * 2 * SUPER // 2 * 2 + 1)), dtype=float) / 255.0
    borde = np.clip(m - interior, 0, 1)
    halo = np.asarray(Image.fromarray((borde * 255).astype(np.uint8)).filter(
        ImageFilter.GaussianBlur(alcance_brillo * SUPER)), dtype=float) / 255.0
    halo = np.clip(halo * 2.5, 0, 1)

    rgb = np.ones(m.shape + (3,)) * np.array(relleno)
    rgb = rgb * (1 - borde[..., None]) + borde[..., None] * np.array(color_borde)
    # Fuera de la silueta, el color es el del neón (así el filtrado lineal no deja orillas negras)
    rgb = np.where(m[..., None] > 0, rgb, np.array(color_borde))
    alfa = np.maximum(m, halo * 0.55)
    return rgb, alfa


def componer(capas, w, h):
    """Mezcla capas (rgb, alfa) de atrás hacia adelante y reduce de 4x al tamaño final."""
    rgb = np.zeros((h * SUPER, w * SUPER, 3))
    alfa = np.zeros((h * SUPER, w * SUPER))
    for c_rgb, c_a in capas:
        rgb = c_rgb * c_a[..., None] + rgb * (1 - c_a[..., None])
        alfa = c_a + alfa * (1 - c_a)
    # Color "sin premultiplicar" para guardar en PNG
    rgb = np.where(alfa[..., None] > 1e-4, rgb / np.maximum(alfa[..., None], 1e-4) * 1.0, rgb)
    img = np.dstack([np.clip(rgb, 0, 1), np.clip(alfa, 0, 1)])
    grande = Image.fromarray((img * 255).astype(np.uint8), 'RGBA')
    return grande.resize((w, h), Image.LANCZOS)


def bezier(p0, p1, p2, n=40):
    t = np.linspace(0, 1, n)[:, None]
    return (1 - t) ** 2 * np.array(p0) + 2 * (1 - t) * t * np.array(p1) + t ** 2 * np.array(p2)


def palmera(w=256, h=512):
    """Palmera de neón: tronco anillado con borde cian y hojas oscuras con borde magenta."""
    W, H = w * SUPER, h * SUPER
    tronco = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(tronco)
    base = np.array([W * 0.5, H * 0.99])
    copa = np.array([W * 0.56, H * 0.30])
    pts = bezier(base, (W * 0.40, H * 0.62), copa, 60)
    for i, (x, y) in enumerate(pts):
        r = (0.045 - 0.018 * i / len(pts)) * W  # se adelgaza hacia arriba
        d.ellipse([x - r, y - r * 0.55, x + r, y + r * 0.55], fill=255)
    rgb_t, a_t = silueta_neon(tronco, (0.10, 0.08, 0.16), (0.10, 0.95, 1.00), 2, 6)
    # Anillos del tronco
    yy = np.arange(H)[:, None]
    anillos = ((yy // (H // 40)) % 2 == 0) & (a_t > 0.99)
    rgb_t[anillos] *= 0.6

    hojas = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(hojas)
    cx, cy = copa
    # (ángulo de salida, largo, cuánto cae la punta): las hojas salen hacia arriba y se doblan
    for ang, largo, caida in [(-172, 0.46, 0.26), (-145, 0.44, 0.30), (-112, 0.30, 0.16), (-68, 0.30, 0.16),
                              (-35, 0.44, 0.30), (-8, 0.46, 0.26), (-160, 0.34, 0.40), (-20, 0.34, 0.40)]:
        a = np.radians(ang)
        fin = (cx + np.cos(a) * largo * W, cy + np.sin(a) * largo * H * 0.25 + caida * H)
        ctrl = (cx + np.cos(a) * largo * W * 0.6, cy + np.sin(a) * largo * H * 0.45 - 0.04 * H)
        arco = bezier((cx, cy), ctrl, fin, 50)
        for i in range(len(arco) - 1):
            p, q = arco[i], arco[i + 1]
            t = i / len(arco)
            ancho = (0.035 * np.sin(np.pi * min(1, t * 1.2)) + 0.004) * W
            dx, dy = q - p
            nrm = np.array([-dy, dx]) / (np.hypot(dx, dy) + 1e-9)
            d.polygon([tuple(p + nrm * ancho), tuple(q + nrm * ancho), tuple(q - nrm * ancho), tuple(p - nrm * ancho)], fill=255)
            # Foliolos: dientes que salen hacia ambos lados
            if i % 2 == 0 and 0.12 < t < 0.92:
                largo_f = ancho * 1.3
                for sgn in (1, -1):
                    # El foliolo se inclina hacia la punta de la hoja y cuelga un poco
                    punta = p + nrm * sgn * (ancho + largo_f) + (q - p) * 3.0 + np.array([0, 0.012 * H])
                    d.polygon([tuple(p + nrm * sgn * ancho * 0.5), tuple(punta), tuple(q + nrm * sgn * ancho * 0.5)], fill=255)
    rgb_h, a_h = silueta_neon(hojas, (0.05, 0.10, 0.12), (1.00, 0.12, 0.60), 2, 8)
    return componer([(rgb_t, a_t), (rgb_h, a_h)], w, h)


def arbusto(w=256, h=192):
    """Arbusto de neón: hojas en abanico con borde cian y pequeños focos magenta."""
    W, H = w * SUPER, h * SUPER
    m = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(m)
    base = np.array([W * 0.5, H * 0.98])
    for ang in np.linspace(-165, -15, 13):
        a = np.radians(ang + rng.uniform(-6, 6))
        largo = rng.uniform(0.38, 0.5) * W * (0.75 + 0.25 * np.sin(np.radians(-ang)))
        punta = base + np.array([np.cos(a) * largo, np.sin(a) * largo * 1.6])
        punta[1] = max(punta[1], H * 0.04)
        ctrl = base + (punta - base) * 0.5 + np.array([0, -0.08 * H])
        arco = bezier(base, ctrl, punta, 30)
        for i in range(len(arco) - 1):
            p, q = arco[i], arco[i + 1]
            t = i / len(arco)
            ancho = 0.035 * W * (1 - t) * (0.4 + t * 2) + 1
            dx, dy = q - p
            nrm = np.array([-dy, dx]) / (np.hypot(dx, dy) + 1e-9)
            d.polygon([tuple(p + nrm * ancho), tuple(q + nrm * ancho), tuple(q - nrm * ancho), tuple(p - nrm * ancho)], fill=255)
    rgb, a = silueta_neon(m, (0.04, 0.12, 0.12), (0.10, 0.95, 1.00), 2, 7)

    focos = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(focos)
    for _ in range(6):
        x, y = rng.uniform(0.25, 0.75) * W, rng.uniform(0.25, 0.7) * H
        r = rng.uniform(0.012, 0.02) * W
        d.ellipse([x - r, y - r, x + r, y + r], fill=255)
    rgb_f, a_f = silueta_neon(focos, (1.0, 0.75, 0.9), (1.00, 0.12, 0.60), 2, 5)
    return componer([(rgb, a), (rgb_f, a_f)], w, h)


# ─── Skybox ───────────────────────────────────────────────────────────────────
CIELO_ALTO = np.array([0.025, 0.02, 0.07])  # color del cielo en el borde superior de los lados


def cielo_lados(w=1024, h=512):
    """Lados del skybox: el horizonte queda a la mitad (v = 0.5, a la altura de la cámara).
    Arriba, degradado magenta → azul noche con estrellas; en el horizonte, tres capas de
    edificios con ventanas encendidas y letreros de neón; abajo, la ciudad se pierde en la bruma.
    Se repite en horizontal sin costura (las cuatro caras del cubo usan la misma imagen)."""
    y, x = np.mgrid[0:h, 0:w]
    horizonte = h // 2
    # Altura sobre el horizonte normalizada: 0 en el horizonte, 1 arriba
    alt = np.clip((horizonte - y) / horizonte, 0, 1)

    resplandor_h = np.array([0.55, 0.10, 0.42])
    medio = np.array([0.16, 0.05, 0.22])
    img = np.where(alt[..., None] < 0.35,
                   resplandor_h + (medio - resplandor_h) * (alt[..., None] / 0.35),
                   medio + (CIELO_ALTO - medio) * ((alt[..., None] - 0.35) / 0.65))
    # Estrellas en la parte alta
    estrellas = (rng.random((h, w)) > 0.9985) & (alt > 0.45)
    img[estrellas] = rng.uniform(0.5, 1.0, (estrellas.sum(), 1)) * np.array([0.9, 0.9, 1.0])

    # Tres capas de edificios: lejos (claros, bajos de contraste), medio y cerca (oscuros)
    capas = [((0.20, 0.08, 0.26), 0.10, 0.30, 18, 40, 0.15),
             ((0.10, 0.05, 0.16), 0.08, 0.45, 26, 60, 0.35),
             ((0.035, 0.03, 0.06), 0.05, 0.62, 34, 90, 0.7)]
    for color, h_min, h_max, ancho_min, ancho_max, prob_ventana in capas:
        cx = 0
        while cx < w:
            ancho = int(rng.integers(ancho_min, ancho_max))
            alto = int(rng.uniform(h_min, h_max) * horizonte)
            top = horizonte - alto
            cols = (np.arange(cx, cx + ancho) % w)
            img[top:, cols] = color
            # Ventanas encendidas (amarillo cálido, cian o magenta)
            for wy in range(top + 6, h - 4, 7):
                for wx in range(cx + 3, cx + ancho - 3, 6):
                    if rng.random() < prob_ventana * (1.0 if wy < horizonte + 60 else 0.5):
                        c = [np.array([1.0, 0.82, 0.45]), np.array([0.2, 0.9, 1.0]),
                             np.array([1.0, 0.25, 0.65])][int(rng.choice(3, p=[0.6, 0.25, 0.15]))]
                        brillo = rng.uniform(0.35, 0.9) * (0.5 + 0.5 * (prob_ventana))
                        img[wy:wy + 2, np.arange(wx, wx + 3) % w] = c * brillo
            # Antena con luz roja y letrero vertical de neón en algunos edificios cercanos
            if prob_ventana > 0.5 and rng.random() < 0.35:
                ax = (cx + ancho // 2) % w
                img[max(0, top - 18):top, ax] = color
                img[max(0, top - 20):max(0, top - 17), (np.arange(ax - 1, ax + 2)) % w] = (1.0, 0.15, 0.15)
            if prob_ventana > 0.5 and rng.random() < 0.3:
                lx = np.arange(cx + 2, cx + 5) % w
                l_top, l_bot = top + 10, min(h - 1, top + 10 + int(rng.integers(30, 70)))
                neon = [np.array([0.1, 0.95, 1.0]), np.array([1.0, 0.12, 0.6])][int(rng.integers(0, 2))]
                img[l_top:l_bot, lx] = neon
            cx += ancho + int(rng.integers(0, 6))

    # Bruma: debajo del horizonte la ciudad se oscurece hacia abajo; un brillo tenue en el horizonte
    abajo = np.clip((y - horizonte) / (h - horizonte), 0, 1)
    img = img * (1 - 0.85 * abajo[..., None]) + abajo[..., None] * np.array([0.01, 0.01, 0.02])
    bruma = np.exp(-np.abs(y - horizonte) / 18.0)
    img = img + bruma[..., None] * np.array([0.25, 0.05, 0.22]) * 0.6
    # Fila superior exactamente del color de la tapa, para que no se note la unión
    img[:3] = CIELO_ALTO
    return img


def cielo_arriba(n=256):
    """Tapa del skybox: cielo oscuro del mismo color que el borde superior de los lados, con estrellas."""
    img = np.ones((n, n, 3)) * CIELO_ALTO
    estrellas = rng.random((n, n)) > 0.997
    img[estrellas] = rng.uniform(0.4, 1.0, (estrellas.sum(), 1)) * np.array([0.9, 0.9, 1.0])
    return img


# ─── Textura neutra del tanque ────────────────────────────────────────────────
def blindaje(n=256):
    """Blindaje en escala de grises: camuflaje digital (bloques de 3 tonos), juntas de panel,
    remaches y rayones. Se guarda en gris para que ff.setColor la tiña con la paleta actual
    (texel x color): gris claro = casi el color de la paleta, gris oscuro = una versión oscura."""
    y, x = np.mgrid[0:n, 0:n]
    # Camuflaje digital: ruido suave cuantizado en 3 niveles y pixelado en bloques de 16 px
    bloque = 16
    r = ruido_suave(n // bloque, n // bloque, 1.2)
    niveles = np.digitize(r, [-0.45, 0.45])  # 0, 1 o 2
    tono = np.array([0.74, 0.86, 0.97])[niveles]
    img = np.kron(tono, np.ones((bloque, bloque)))
    img = img + 0.03 * ruido_suave(n, n, 6) + 0.015 * rng.standard_normal((n, n))

    # Juntas de panel: marco cerca del borde y una división horizontal
    m = 10
    junta = ((np.abs(x - m) <= 1) | (np.abs(x - (n - 1 - m)) <= 1)) & (y >= m) & (y <= n - 1 - m)
    junta |= ((np.abs(y - m) <= 1) | (np.abs(y - (n - 1 - m)) <= 1)) & (x >= m) & (x <= n - 1 - m)
    junta |= (np.abs(y - n // 2) <= 1) & (x >= m) & (x <= n - 1 - m)
    img[junta] = 0.42
    # Bisel claro junto a cada junta
    img[(y == m + 2) & (x > m) & (x < n - m)] += 0.08
    img[(y == n // 2 + 2) & (x > m) & (x < n - m)] += 0.08

    # Remaches en las esquinas de cada medio panel
    for cy in (m + 8, n // 2 - 8, n // 2 + 8, n - 1 - m - 8):
        for cx in (m + 8, n - 1 - m - 8):
            d = np.hypot(x - cx, y - cy)
            img[d <= 3] = 1.0
            img[(d > 3) & (d <= 4.5)] = 0.5

    # Rayones finos
    for _ in range(14):
        px, py = rng.uniform(0, n, 2)
        ang = rng.uniform(0, np.pi)
        for t in range(int(rng.uniform(10, 40))):
            xx, yy = int(px + np.cos(ang) * t) % n, int(py + np.sin(ang) * t) % n
            img[yy, xx] = min(1.0, img[yy, xx] + 0.12)
    gris = np.clip(img, 0, 1)
    return np.dstack([gris, gris, gris])


if __name__ == '__main__':
    salida = sys.argv[1] if len(sys.argv) > 1 else '.'
    os.makedirs(salida, exist_ok=True)
    guardar(suelo(), os.path.join(salida, 'suelo.png'))
    guardar(muro(), os.path.join(salida, 'muro.png'))
    guardar(caja(), os.path.join(salida, 'caja.png'))
    palmera().save(os.path.join(salida, 'palmera.png'))
    arbusto().save(os.path.join(salida, 'arbusto.png'))
    guardar(cielo_lados(), os.path.join(salida, 'cielo_lados.png'))
    guardar(cielo_arriba(), os.path.join(salida, 'cielo_arriba.png'))
    guardar(blindaje(), os.path.join(salida, 'blindaje.png'))
    print('Texturas generadas en', salida)
