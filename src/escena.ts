// src/escena.ts
// Fase 2: Hovertank low-poly, paletas con V sobre textura neutra, 3 cámaras con C, HUD 2D
// ortográfico con font mapping, obstáculos 3D texturizados con colisiones AABB, billboards
// cilíndricos, skybox, música de fondo (M) y puntero láser balístico (L).

import { mat4, vec3 } from 'gl-matrix';
import { ATTRIB, createFixedFunction, LIGHTING, TEXTURE_2D } from './vendor/ff/ff';
import { Geometry, buildPlane, buildBox, buildSphere, buildQuad, buildWedge, buildMuro } from './geometria';
import { crearTexturaColor, cargarTextura, usarTextura } from './texturas';
// Vite convierte cada import de imagen en su URL final (también funciona al hacer build)
import urlSuelo from './assets/texturas/suelo.png';
import urlMuro from './assets/texturas/muro.png';
import urlCaja from './assets/texturas/caja.png';
import urlFuente from './assets/fuentes/BoldPixels-white.png';
import urlPalmera from './assets/texturas/palmera.png';
import urlArbusto from './assets/texturas/arbusto.png';
import urlCieloLados from './assets/texturas/cielo_lados.png';
import urlCieloArriba from './assets/texturas/cielo_arriba.png';
import urlBlindaje from './assets/texturas/blindaje.png';
import { crearTextoHUD } from './texto';
import { teclado, iniciarControles, sePresiono, finDeCuadro } from './controles';
import { NodoEscena } from './arbol';
import { TipoCamara, NOMBRE_CAMARA, siguienteCamara, calcularVistaCamara } from './camaras';
import { AABB, crearAABB, colisionAABB, colisionEsferaAABB } from './colisiones';
import { iniciarMusica, alternarMusica } from './audio';
import { crearSistemaLaser } from './laser';

type ColorRGBA = [number, number, number, number];

interface PaletaTanque {
  nombre: string;
  primario: ColorRGBA;
  primarioClaro: ColorRGBA;
  primarioOscuro: ColorRGBA;
  secundario: ColorRGBA;
  acento: ColorRGBA;
  neon: ColorRGBA;
  propulsor: ColorRGBA;
}

interface Obstaculo {
  centro: [number, number, number];
  tamano: [number, number, number];
  caja: AABB;
  destructible: boolean;
  activo: boolean;
  nodo: NodoEscena;
}

const PALETAS_TANQUE: PaletaTanque[] = [
  {
    nombre: 'TACTICO NOMADA',
    primario: [0.33, 0.40, 0.39, 1.0],
    primarioClaro: [0.43, 0.50, 0.48, 1.0],
    primarioOscuro: [0.22, 0.27, 0.27, 1.0],
    secundario: [0.13, 0.15, 0.17, 1.0],
    acento: [0.58, 0.50, 0.38, 1.0],
    neon: [0.08, 0.88, 0.96, 1.0],
    propulsor: [0.95, 0.45, 0.12, 1.0],
  },
  {
    nombre: 'MILITECH ARENA',
    primario: [0.43, 0.37, 0.30, 1.0],
    primarioClaro: [0.54, 0.47, 0.38, 1.0],
    primarioOscuro: [0.28, 0.24, 0.20, 1.0],
    secundario: [0.15, 0.15, 0.14, 1.0],
    acento: [0.76, 0.68, 0.52, 1.0],
    neon: [0.98, 0.72, 0.18, 1.0],
    propulsor: [0.95, 0.35, 0.10, 1.0],
  },
  {
    nombre: 'CALLEJERO NEON',
    primario: [0.92, 0.85, 0.08, 1.0],
    primarioClaro: [0.99, 0.93, 0.22, 1.0],
    primarioOscuro: [0.64, 0.58, 0.06, 1.0],
    secundario: [0.11, 0.12, 0.17, 1.0],
    acento: [0.20, 0.22, 0.28, 1.0],
    neon: [0.0, 0.94, 1.0, 1.0],
    propulsor: [1.0, 0.08, 0.45, 1.0],
  },
  {
    nombre: 'CORPO CARMESI',
    primario: [0.64, 0.10, 0.16, 1.0],
    primarioClaro: [0.78, 0.15, 0.21, 1.0],
    primarioOscuro: [0.40, 0.07, 0.11, 1.0],
    secundario: [0.10, 0.10, 0.12, 1.0],
    acento: [0.30, 0.31, 0.35, 1.0],
    neon: [1.0, 0.22, 0.22, 1.0],
    propulsor: [1.0, 0.52, 0.08, 1.0],
  },
];

function createVAO(gl: WebGL2RenderingContext, geom: Geometry) {
  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);

  // Posiciones (x, y, z) → ATTRIB.POSITION
  const vBuffer = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, vBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, geom.vertices, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(ATTRIB.POSITION);
  gl.vertexAttribPointer(ATTRIB.POSITION, 3, gl.FLOAT, false, 0, 0);

  // Coordenadas de textura (s, t) → ATTRIB.UV. Van en un buffer aparte, sin intercalar.
  const uvBuffer = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, uvBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, geom.uvs, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(ATTRIB.UV);
  gl.vertexAttribPointer(ATTRIB.UV, 2, gl.FLOAT, false, 0, 0);

  const iBuffer = gl.createBuffer()!;
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, iBuffer);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geom.indices, gl.STATIC_DRAW);

  gl.bindVertexArray(null);
  return vao;
}

export function iniciarJuego(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('webgl2');
  if (!ctx) throw new Error('WebGL2 no está disponible.');
  const gl: WebGL2RenderingContext = ctx;

  const ff = createFixedFunction(gl, { debug: true });
  ff.disable(LIGHTING);
    // Texturizado siempre activo: lo que no tenga imagen usa una textura blanca de 1×1
  ff.enable(TEXTURE_2D);
  const texturaBlanca = crearTexturaColor(gl);
  
  // Texturas del escenario. Suelo y muros se repiten en mosaico; las cajas usan la imagen entera.
  const texSuelo = cargarTextura(gl, urlSuelo, { repetir: true, mipmaps: true });
  const texMuro = cargarTextura(gl, urlMuro, { repetir: true, mipmaps: true });
  const texCaja = cargarTextura(gl, urlCaja, { mipmaps: true });
  // Atlas de la fuente: NEAREST para que los glifos de pixel art se vean nítidos y sin
  // mezclarse con la celda vecina. Sin repetición ni mipmaps.
  const texFuente = cargarTextura(gl, urlFuente, { filtro: gl.NEAREST });
  // Sprites de los billboards: imágenes con fondo transparente (canal alfa)
  const texPalmera = cargarTextura(gl, urlPalmera, { mipmaps: true });
  const texArbusto = cargarTextura(gl, urlArbusto, { mipmaps: true });
  // Skybox: una imagen para los 4 lados (empata en horizontal) y otra para la tapa de arriba
  const texCieloLados = cargarTextura(gl, urlCieloLados, { mipmaps: true });
  const texCieloArriba = cargarTextura(gl, urlCieloArriba, { mipmaps: true });
  // Textura NEUTRA del tanque (escala de grises): el color lo pone la paleta, que cambia con V
  const texBlindaje = cargarTextura(gl, urlBlindaje, { mipmaps: true });

  // Blanco: la FF calcula texel × color, así las texturas a color se ven tal cual
  const BLANCO: ColorRGBA = [1, 1, 1, 1];
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(0.05, 0.06, 0.13, 1.0);

  // ─── Constantes del mundo ───────────────────────────────────────────
  const MITAD_TERRENO = 40;
  const RADIO_BALA = 0.28;
  const RADIO_OBJETIVO = 1.5;
  const GRAVEDAD = 9.8;
  const FUERZAS = [0, 14, 19, 24];
  const PASO_FISICA = 1 / 120;

  // Dimensiones de la caja AABB del tanque (base cuadrada para girar sin engancharse)
  const TANQUE_AABB_TAMANO: [number, number, number] = [3.6, 1.5, 3.6];

  // ─── Geometrías en la GPU ───────────────────────────────────────────
  // 10 repeticiones en 80 unidades: cada baldosa de la cuadrícula de neón mide 8 × 8
  const planoGeom = buildPlane(MITAD_TERRENO * 2, MITAD_TERRENO * 2, 10);
   const vaoSuelo = createVAO(gl, planoGeom);

  const cajaGeom = buildBox(1, 1, 1);
  const vaoCaja = createVAO(gl, cajaGeom);

  const cunaGeom = buildWedge(1, 1, 1);
  const vaoCuna = createVAO(gl, cunaGeom);

  const esferaGeom = buildSphere(1, 20, 20);
  const vaoEsfera = createVAO(gl, esferaGeom);

  const quadGeom = buildQuad(1, 1);
  const vaoQuad = createVAO(gl, quadGeom);

   function crearDibujador(
    vao: WebGLVertexArrayObject,
    count: number,
    obtenerColor: () => ColorRGBA,
    textura: WebGLTexture = texturaBlanca,
  ) {
    return (matrizMundo: mat4) => {
      ff.setModelMatrix(matrizMundo);
      ff.setColor(obtenerColor());
      usarTextura(gl, textura);
      gl.bindVertexArray(vao);
      ff.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
    };
  }

  const dibujarCaja = (obtenerColor: () => ColorRGBA, textura?: WebGLTexture) =>
    crearDibujador(vaoCaja, cajaGeom.indices.length, obtenerColor, textura);
  const dibujarCuna = (obtenerColor: () => ColorRGBA, textura?: WebGLTexture) =>
    crearDibujador(vaoCuna, cunaGeom.indices.length, obtenerColor, textura);
  const dibujarEsfera = (obtenerColor: () => ColorRGBA, textura?: WebGLTexture) =>
    crearDibujador(vaoEsfera, esferaGeom.indices.length, obtenerColor, textura);

  // ─── Estado del juego ───────────────────────────────────────────────
  let tanqueX = 0;
  let tanqueY = 0;
  let tanqueZ = 15;
  let anguloCuerpo = 0;
  let anguloTorreta = 0;
  let canonAngle = 20;

  let cayendo = false;
  let velocidadY = 0;

  let nivelFuerza = 1;
  let balaDisponible = true;
  let puntaje = 0;
  let acumulador = 0;
  let reloj = 0;

  let indicePaleta = 0;
  let camaraActual: TipoCamara = 'TERCERA_PERSONA';
  const posCamara = vec3.create();

  const paletaActual = () => PALETAS_TANQUE[indicePaleta];

  const COLOR_FUERZA_APAGADA: ColorRGBA = [0.12, 0.15, 0.24, 0.85];
  const COLORES_FUERZA_ACTIVA: ColorRGBA[] = [
    [0.0, 0.94, 1.0, 1.0],
    [0.98, 0.92, 0.06, 1.0],
    [1.0, 0.15, 0.35, 1.0],
  ];

  const bala = {
    p0: vec3.create(),
    v0: vec3.create(),
    t: 0,
    pos: vec3.create(),
  };

  // ─── Árbol de Escena 3D ─────────────────────────────────────────────
  const raiz = new NodoEscena('raiz_3d');

  // 1. Suelo
  const nodoSuelo = raiz.agregarHijo(new NodoEscena('suelo'));
  nodoSuelo.dibujar = crearDibujador(vaoSuelo, planoGeom.indices.length, () => BLANCO, texSuelo);

  // 2. Obstáculos 3D (muros blindados indestructibles + cajas de carga destructibles)
  const configuracionObstaculos: {
    x: number;
    z: number;
    tamano: [number, number, number];
    destructible: boolean;
  }[] = [
    // Muros tácticos indestructibles
    { x: -10, z: 5,   tamano: [8, 2.8, 1.8],  destructible: false },
    { x:  12, z: 4,   tamano: [1.8, 2.8, 9],  destructible: false },
    { x:   0, z: -8,  tamano: [10, 3.0, 2.0], destructible: false },
    { x: -20, z: -14, tamano: [2.2, 4.0, 12], destructible: false },
    { x:  22, z: -18, tamano: [12, 3.5, 2.2], destructible: false },
    { x: -16, z: 22,  tamano: [9, 2.6, 2.0],  destructible: false },
    { x:  18, z: 22,  tamano: [2.0, 2.6, 8],  destructible: false },

    // Cajas de suministros destructibles con el proyectil (+50 pts)
    { x:  -5, z: 5,   tamano: [2.4, 2.4, 2.4], destructible: true },
    { x:   6, z: 10,  tamano: [2.4, 2.4, 2.4], destructible: true },
    { x:  -9, z: -14, tamano: [2.6, 2.6, 2.6], destructible: true },
    { x:  10, z: -6,  tamano: [2.6, 2.6, 2.6], destructible: true },
    { x:   0, z: -18, tamano: [2.8, 2.8, 2.8], destructible: true },
  ];

  const obstaculos: Obstaculo[] = [];
  // Cada repetición de muro.png cubre 4 unidades de largo (la altura siempre la cubre entera)
  const ANCHO_TILE_MURO = 4;
  const nodoGrupoObstaculos = raiz.agregarHijo(new NodoEscena('obstaculos'));

    configuracionObstaculos.forEach((cfg, idx) => {
    const centro: [number, number, number] = [cfg.x, cfg.tamano[1] / 2, cfg.z];
    const nodoObs = nodoGrupoObstaculos.agregarHijo(new NodoEscena(`obstaculo_${idx}`));
    nodoObs.posicion = [...centro];

    const mallaCuerpo = nodoObs.agregarHijo(new NodoEscena(`obs_cuerpo_${idx}`));

    if (cfg.destructible) {
      // Caja de carga: cubo unitario escalado; la imagen completa va en cada cara
      mallaCuerpo.escala = [...cfg.tamano];
      mallaCuerpo.dibujar = dibujarCaja(() => BLANCO, texCaja);
    } else {
      // Muro: geometría propia con su tamaño real, para que la textura se repita sin estirarse
      const muroGeom = buildMuro(cfg.tamano[0], cfg.tamano[1], cfg.tamano[2], ANCHO_TILE_MURO);
      const vaoMuro = createVAO(gl, muroGeom);
      mallaCuerpo.dibujar = crearDibujador(vaoMuro, muroGeom.indices.length, () => BLANCO, texMuro);

      // Tapa de neón cian sobre el muro
      const mallaFranja = nodoObs.agregarHijo(new NodoEscena(`obs_franja_${idx}`));
      mallaFranja.posicion = [0, cfg.tamano[1] / 2 - 0.14, 0];
      mallaFranja.escala = [cfg.tamano[0] + 0.06, 0.14, cfg.tamano[2] + 0.06];
      mallaFranja.dibujar = dibujarCaja(() => [0.0, 0.82, 0.95, 1.0]);
    }

    obstaculos.push({
      centro,
      tamano: cfg.tamano,
      caja: crearAABB(centro, cfg.tamano),
      destructible: cfg.destructible,
      activo: true,
      nodo: nodoObs,
    });
  });

  // 3. Drones objetivo
  const datosObjetivos: {
    posBase: [number, number, number];
    pos: [number, number, number];
    vivo: boolean;
    nodo: NodoEscena;
  }[] = [
    { posBase: [-12, 4.5, -5], pos: [-12, 4.5, -5], vivo: true, nodo: new NodoEscena('dron_1') },
    { posBase: [14, 6.0, -15], pos: [14, 6.0, -15], vivo: true, nodo: new NodoEscena('dron_2') },
    { posBase: [0, 8.0, -28],  pos: [0, 8.0, -28],  vivo: true, nodo: new NodoEscena('dron_3') },
  ];

  for (const obj of datosObjetivos) {
    obj.nodo.posicion = [...obj.pos];
    obj.nodo.escala = [RADIO_OBJETIVO, RADIO_OBJETIVO, RADIO_OBJETIVO];
    obj.nodo.dibujar = dibujarEsfera(() => [1.0, 0.22, 0.26, 1.0]);
    raiz.agregarHijo(obj.nodo);
  }

  // 4. Proyectil en vuelo
  const nodoBalaVuelo = raiz.agregarHijo(new NodoEscena('bala_vuelo'));
  nodoBalaVuelo.escala = [RADIO_BALA, RADIO_BALA, RADIO_BALA];
  nodoBalaVuelo.visible = false;
  nodoBalaVuelo.dibujar = dibujarEsfera(() => paletaActual().neon);

  // 5. Hovertank
  const nodoTanque = raiz.agregarHijo(new NodoEscena('tanque'));

  function agregarPieza(
    padre: NodoEscena,
    nombre: string,
    forma: 'caja' | 'cuna',
    pos: [number, number, number],
    esc: [number, number, number],
    obtenerColor: () => ColorRGBA,
    rot: [number, number, number] = [0, 0, 0],
  ) {
    const n = padre.agregarHijo(new NodoEscena(nombre));
    n.posicion = pos;
    n.escala = esc;
    n.rotacion = rot;

    // Las piezas de carrocería (colores primario y secundario de la paleta) llevan la textura
    // neutra de blindaje; las de neón, propulsores y acentos quedan lisas para que sigan brillando.
    // Se reconoce comparando el color que devuelve la pieza con los de la paleta actual: los
    // obtenerColor devuelven el mismo arreglo de la paleta, así que basta comparar referencias.
    const p = paletaActual();
    const color = obtenerColor();
    const esCarroceria = color === p.primario || color === p.primarioClaro
      || color === p.primarioOscuro || color === p.secundario;
    const textura = esCarroceria ? texBlindaje : undefined;

    n.dibujar = forma === 'caja' ? dibujarCaja(obtenerColor, textura) : dibujarCuna(obtenerColor, textura);
    return n;
  }

  for (const lado of [-1, 1]) {
    agregarPieza(nodoTanque, `ponton_cuerpo_${lado}`, 'caja',
      [lado * 1.12, 0.46, -0.15], [1.02, 0.42, 3.4], () => paletaActual().primario);
    agregarPieza(nodoTanque, `ponton_punta_${lado}`, 'cuna',
      [lado * 1.12, 0.46, -2.35], [1.02, 0.42, 1.0], () => paletaActual().primarioClaro);
    agregarPieza(nodoTanque, `ponton_faldon_${lado}`, 'caja',
      [lado * 1.68, 0.40, -0.25], [0.16, 0.30, 3.1], () => paletaActual().primarioOscuro);
    agregarPieza(nodoTanque, `ponton_riel_${lado}`, 'caja',
      [lado * 1.77, 0.46, -0.25], [0.05, 0.07, 2.4], () => paletaActual().acento);
    agregarPieza(nodoTanque, `ponton_placa_${lado}`, 'caja',
      [lado * 1.10, 0.70, -0.35], [0.70, 0.06, 2.0], () => paletaActual().secundario);
    agregarPieza(nodoTanque, `faro_${lado}`, 'caja',
      [lado * 1.12, 0.31, -2.84], [0.38, 0.08, 0.08], () => paletaActual().neon);

    for (const zPod of [-1.25, 0.90]) {
      agregarPieza(nodoTanque, `hover_pod_${lado}_${zPod}`, 'caja',
        [lado * 1.12, 0.19, zPod], [0.76, 0.14, 0.95], () => paletaActual().secundario);
      agregarPieza(nodoTanque, `hover_glow_${lado}_${zPod}`, 'caja',
        [lado * 1.12, 0.11, zPod], [0.52, 0.04, 0.65], () => paletaActual().neon);
    }

    agregarPieza(nodoTanque, `escape_${lado}`, 'caja',
      [lado * 0.70, 0.76, 2.18], [0.62, 0.26, 0.10], () => paletaActual().propulsor);
  }

  agregarPieza(nodoTanque, 'casco_central', 'caja',
    [0, 0.42, 0.20], [1.32, 0.36, 3.2], () => paletaActual().primarioOscuro);
  agregarPieza(nodoTanque, 'nariz_central', 'cuna',
    [0, 0.40, -1.70], [1.04, 0.30, 0.65], () => paletaActual().secundario);
  agregarPieza(nodoTanque, 'glacis_central', 'cuna',
    [0, 0.80, -0.45], [1.26, 0.42, 2.05], () => paletaActual().primarioClaro);
  agregarPieza(nodoTanque, 'motor_trasero', 'caja',
    [0, 0.74, 1.55], [2.25, 0.54, 1.22], () => paletaActual().primarioOscuro);
  agregarPieza(nodoTanque, 'motor_tapa', 'caja',
    [0, 1.03, 1.60], [1.65, 0.08, 0.95], () => paletaActual().secundario);

  // Torreta
  const nodoTorreta = nodoTanque.agregarHijo(new NodoEscena('torreta'));
  nodoTorreta.posicion = [0, 1.16, 0.52];

  agregarPieza(nodoTorreta, 'torreta_base', 'caja',
    [0, 0, 0], [1.35, 0.42, 1.45], () => paletaActual().secundario);
  agregarPieza(nodoTorreta, 'torreta_frente', 'cuna',
    [0, -0.02, -1.00], [1.05, 0.38, 0.56], () => paletaActual().primario);
  agregarPieza(nodoTorreta, 'torreta_cupula', 'caja',
    [0.20, 0.27, 0.16], [0.60, 0.14, 0.60], () => paletaActual().primarioClaro);

  for (const lado of [-1, 1]) {
    agregarPieza(nodoTorreta, `torreta_pod_${lado}`, 'caja',
      [lado * 0.82, 0.02, 0.12], [0.30, 0.32, 1.08], () => paletaActual().primario);
  }
  agregarPieza(nodoTorreta, 'torreta_optica', 'caja',
    [-0.82, 0.04, -0.44], [0.16, 0.14, 0.08], () => paletaActual().neon);

  // Cañón + emisor láser coaxial
  const nodoCanon = nodoTorreta.agregarHijo(new NodoEscena('canon'));
  nodoCanon.posicion = [0, 0.02, -0.92];

  agregarPieza(nodoCanon, 'canon_base', 'caja',
    [0, 0, -0.45], [0.34, 0.30, 0.90], () => paletaActual().secundario);
  agregarPieza(nodoCanon, 'canon_tubo', 'caja',
    [0, 0, -1.70], [0.18, 0.18, 2.40], () => [0.12, 0.13, 0.15, 1.0]);
  agregarPieza(nodoCanon, 'canon_boca', 'caja',
    [0, 0, -2.90], [0.26, 0.24, 0.22], () => paletaActual().acento);
  agregarPieza(nodoCanon, 'canon_coaxial', 'caja',
    [0.22, -0.02, -1.15], [0.07, 0.07, 1.45], () => [0.18, 0.19, 0.22, 1.0]);

  // Lente luminoso en la punta del emisor coaxial
  const nodoPuntaLaser = nodoCanon.agregarHijo(new NodoEscena('punta_laser'));
  nodoPuntaLaser.posicion = [0.22, -0.02, -1.90];
  agregarPieza(nodoPuntaLaser, 'laser_lente', 'caja',
    [0, 0, 0], [0.08, 0.08, 0.06], () => paletaActual().neon);

  const laser = crearSistemaLaser(raiz, dibujarCaja, dibujarEsfera);

  for (let i = 0; i < 3; i++) {
    agregarPieza(nodoCanon, `barra_canon_${i}`, 'caja',
      [0, 0.16, -0.75 - i * 0.48], [0.10, 0.06, 0.34],
      () => (i < nivelFuerza ? COLORES_FUERZA_ACTIVA[i] : COLOR_FUERZA_APAGADA));
  }

  const nodoPuntaCanon = nodoCanon.agregarHijo(new NodoEscena('punta_canon'));
  nodoPuntaCanon.posicion = [0, 0, -3.05 - RADIO_BALA];

  const mallaBalaReposo = nodoPuntaCanon.agregarHijo(new NodoEscena('bala_reposo'));
  mallaBalaReposo.escala = [RADIO_BALA, RADIO_BALA, RADIO_BALA];
  mallaBalaReposo.dibujar = dibujarEsfera(() => paletaActual().neon);

  // ─── Skybox (cubo que sigue a la cámara) ────────────────────────────
  // Es un árbol aparte de un solo nodo: se dibuja primero, antes que el resto de la escena.
  // Usa la misma caja unitaria (cajaGeom) escalada; queda a ±400 de la cámara, dentro del plano
  // lejano de la proyección (1000), así que nunca se recorta.
  const TAMANO_SKYBOX = 800;
  const nodoSkybox = new NodoEscena('skybox');
  nodoSkybox.escala = [TAMANO_SKYBOX, TAMANO_SKYBOX, TAMANO_SKYBOX];
  nodoSkybox.dibujar = (matrizMundo: mat4) => {
    ff.setModelMatrix(matrizMundo);
    ff.setColor(BLANCO);
    gl.bindVertexArray(vaoCaja);
    // En buildBox las caras van en orden: frente, atrás, izquierda, derecha, arriba y abajo,
    // con 6 índices cada una. Los 4 lados son los primeros 24 índices.
    usarTextura(gl, texCieloLados);
    ff.drawElements(gl.TRIANGLES, 24, gl.UNSIGNED_SHORT, 0);
    // La tapa son los 6 índices siguientes: empiezan en el byte 24 × 2 (cada índice ocupa 2 bytes).
    // La cara de abajo no se dibuja: siempre la tapa el suelo.
    usarTextura(gl, texCieloArriba);
    ff.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 24 * 2);
  };

  // ─── Billboards cilíndricos (decoración, sin colisión) ──────────────
  // Van en un árbol aparte porque se dibujan en su propia pasada, después de todo lo opaco.
  const raizBillboards = new NodoEscena('raiz_billboards');

  interface Billboard {
    nodo: NodoEscena;
    x: number;
    z: number;
    distancia2: number; // distancia al cuadrado a la cámara, para ordenarlos
  }
  const billboards: Billboard[] = [];

  const TIPOS_BILLBOARD = {
    palmera: { ancho: 4.4, alto: 8.8, textura: texPalmera },
    arbusto: { ancho: 2.6, alto: 1.95, textura: texArbusto },
  };

  const configuracionBillboards: { x: number; z: number; tipo: keyof typeof TIPOS_BILLBOARD }[] = [
    // Palmeras de neón en las orillas del terreno
    { x: -33, z: -33, tipo: 'palmera' }, { x: 33, z: -33, tipo: 'palmera' },
    { x: -33, z: 33, tipo: 'palmera' },  { x: 33, z: 33, tipo: 'palmera' },
    { x: -35, z: 0, tipo: 'palmera' },   { x: 35, z: 6, tipo: 'palmera' },
    { x: 0, z: -35, tipo: 'palmera' },   { x: -9, z: 33, tipo: 'palmera' },
    { x: 10, z: 34, tipo: 'palmera' },
    // Algunas más adentro, para verlas de cerca
    { x: -27, z: 12, tipo: 'palmera' }, { x: 28, z: -6, tipo: 'palmera' },
    { x: -6, z: -27, tipo: 'palmera' },
    // Arbustos junto a los muros
    { x: -15, z: 8, tipo: 'arbusto' },   { x: 15, z: 2, tipo: 'arbusto' },
    { x: -6, z: -11, tipo: 'arbusto' },  { x: 25, z: -14, tipo: 'arbusto' },
    { x: -24, z: -12, tipo: 'arbusto' }, { x: -13, z: 25.5, tipo: 'arbusto' },
    { x: 21, z: 24, tipo: 'arbusto' },   { x: 5, z: -12, tipo: 'arbusto' },
  ];

  configuracionBillboards.forEach((cfg, idx) => {
    const tipo = TIPOS_BILLBOARD[cfg.tipo];
    const nodo = raizBillboards.agregarHijo(new NodoEscena(`billboard_${cfg.tipo}_${idx}`));
    // buildQuad está centrado en el origen: se sube medio alto para que la base toque el suelo
    nodo.posicion = [cfg.x, tipo.alto / 2, cfg.z];
    nodo.escala = [tipo.ancho, tipo.alto, 1];
    nodo.dibujar = crearDibujador(vaoQuad, quadGeom.indices.length, () => BLANCO, tipo.textura);
    billboards.push({ nodo, x: cfg.x, z: cfg.z, distancia2: 0 });
  });

  /**
   * Entrada: la posición actual de la cámara (posCamara).
   * Salida: ninguna.
   * Qué hace: gira cada billboard SOLO en Y para que su cara (+Z del quad) mire a la cámara
   * (por eso es cilíndrico: no se inclina hacia arriba ni hacia abajo) y los ordena del más
   * lejano al más cercano, para que la transparencia se mezcle en el orden correcto.
   */
  function orientarBillboards(camara: vec3) {
    for (const b of billboards) {
      const dx = camara[0] - b.x;
      const dz = camara[2] - b.z;
      // Girar θ en Y lleva el eje +Z a (sen θ, 0, cos θ): con θ = atan2(dx, dz) apunta a la cámara
      b.nodo.rotacion[1] = Math.atan2(dx, dz);
      b.distancia2 = dx * dx + dz * dz;
    }
    billboards.sort((a, b) => b.distancia2 - a.distancia2);
    raizBillboards.hijos = billboards.map((b) => b.nodo);
    raizBillboards.actualizarMatrices();
  }

  // ─── Árbol de Interfaz 2D (Cámara Ortográfica) ──────────────────────
  const raizHUD = new NodoEscena('raiz_hud');

  const nodoMira = raizHUD.agregarHijo(new NodoEscena('mira_crosshair'));
  const COLOR_MIRA_CRUZ: ColorRGBA = [0.0, 0.94, 1.0, 0.95];
  const COLOR_MIRA_CORCHETE: ColorRGBA = [0.98, 0.92, 0.06, 0.9];

  const partesCruz: { pos: [number, number, number]; esc: [number, number, number] }[] = [
    { pos: [0,  12, 0], esc: [2, 10, 1] },
    { pos: [0, -12, 0], esc: [2, 10, 1] },
    { pos: [-12, 0, 0], esc: [10, 2, 1] },
    { pos: [ 12, 0, 0], esc: [10, 2, 1] },
    { pos: [  0, 0, 0], esc: [3,  3, 1] },
  ];
  partesCruz.forEach((p, i) => {
    const n = nodoMira.agregarHijo(new NodoEscena(`mira_cruz_${i}`));
    n.posicion = p.pos;
    n.escala = p.esc;
    n.dibujar = crearDibujador(vaoQuad, quadGeom.indices.length, () => COLOR_MIRA_CRUZ);
  });

  const partesCorchete: { pos: [number, number, number]; esc: [number, number, number] }[] = [
    { pos: [-34,   0, 0], esc: [2, 34, 1] },
    { pos: [-29,  16, 0], esc: [10, 2, 1] },
    { pos: [-29, -16, 0], esc: [10, 2, 1] },
    { pos: [ 34,   0, 0], esc: [2, 34, 1] },
    { pos: [ 29,  16, 0], esc: [10, 2, 1] },
    { pos: [ 29, -16, 0], esc: [10, 2, 1] },
  ];
  partesCorchete.forEach((p, i) => {
    const n = nodoMira.agregarHijo(new NodoEscena(`mira_corchete_${i}`));
    n.posicion = p.pos;
    n.escala = p.esc;
    n.dibujar = crearDibujador(vaoQuad, quadGeom.indices.length, () => COLOR_MIRA_CORCHETE);
  });

  const nodoFuerzaHUD = raizHUD.agregarHijo(new NodoEscena('hud_potencia'));

  const hudPanelFondo = nodoFuerzaHUD.agregarHijo(new NodoEscena('hud_potencia_fondo'));
  hudPanelFondo.escala = [176, 66, 1];
  hudPanelFondo.dibujar = crearDibujador(vaoQuad, quadGeom.indices.length, () => [0.04, 0.05, 0.11, 0.72]);

  const hudBordeSup = nodoFuerzaHUD.agregarHijo(new NodoEscena('hud_potencia_borde_sup'));
  hudBordeSup.posicion = [0, 32, 0];
  hudBordeSup.escala = [176, 2, 1];
  hudBordeSup.dibujar = crearDibujador(vaoQuad, quadGeom.indices.length, () => [0.0, 0.94, 1.0, 0.95]);

  const hudBordeInf = nodoFuerzaHUD.agregarHijo(new NodoEscena('hud_potencia_borde_inf'));
  hudBordeInf.posicion = [0, -32, 0];
  hudBordeInf.escala = [176, 2, 1];
  hudBordeInf.dibujar = crearDibujador(vaoQuad, quadGeom.indices.length, () => [0.0, 0.94, 1.0, 0.95]);

  const hudAcentoIzq = nodoFuerzaHUD.agregarHijo(new NodoEscena('hud_potencia_acento_izq'));
  hudAcentoIzq.posicion = [-86, 0, 0];
  hudAcentoIzq.escala = [4, 66, 1];
  hudAcentoIzq.dibujar = crearDibujador(vaoQuad, quadGeom.indices.length, () => [0.98, 0.92, 0.06, 0.95]);

  const alturasBarrasHUD = [20, 31, 42];
  const xBarrasHUD = [-42, 4, 50];
  for (let i = 0; i < 3; i++) {
    const h = alturasBarrasHUD[i];
    const barraHUD = nodoFuerzaHUD.agregarHijo(new NodoEscena(`hud_barra_potencia_${i}`));
    barraHUD.posicion = [xBarrasHUD[i], -21 + h / 2, 0];
    barraHUD.escala = [36, h, 1];
    barraHUD.dibujar = crearDibujador(
      vaoQuad,
      quadGeom.indices.length,
      () => (i < nivelFuerza ? COLORES_FUERZA_ACTIVA[i] : COLOR_FUERZA_APAGADA),
    );
  }

    // ─── Etiquetas de texto de la interfaz (font mapping) ───────────────
  const MARGEN_HUD = 20; // separación de los bordes de la pantalla, en píxeles
  const SEPARACION_HUD = 12; // espacio mínimo entre dos etiquetas
  // Por debajo de este ancho de ventana, la interfaz se dibuja a la mitad de tamaño
  const ANCHO_MINIMO_HUD = 940;
  const RELLENO_HUD = 10; // espacio entre el texto y el borde de su panel
  const ANCHO_ACENTO_HUD = 4;
  const COLOR_PANEL_HUD: ColorRGBA = [0.04, 0.05, 0.11, 0.72];

  /**
   * Entrada: nombre del nodo, escala entera del texto, color del texto y color del acento de neón.
   * Salida: la etiqueta, con su nodo (para posicionarla) y la función actualizar(texto).
   * Qué hace: arma un subárbol de la interfaz con panel translúcido, barra de acento a la izquierda,
   * línea inferior y el texto. La posición del nodo es la esquina superior izquierda del panel.
   * Al cambiar el texto, el panel se ajusta a su ancho.
   */
  function crearEtiquetaHUD(nombre: string, escala: number, colorTexto: ColorRGBA, colorAcento: ColorRGBA) {
    const nodo = raizHUD.agregarHijo(new NodoEscena(nombre));

    // Los hijos se dibujan en orden: primero el panel, encima el acento y al final el texto
    const fondo = nodo.agregarHijo(new NodoEscena(`${nombre}_fondo`));
    fondo.dibujar = crearDibujador(vaoQuad, quadGeom.indices.length, () => COLOR_PANEL_HUD);
    const acento = nodo.agregarHijo(new NodoEscena(`${nombre}_acento`));
    acento.dibujar = crearDibujador(vaoQuad, quadGeom.indices.length, () => colorAcento);
    const lineaInferior = nodo.agregarHijo(new NodoEscena(`${nombre}_linea`));
    lineaInferior.dibujar = crearDibujador(vaoQuad, quadGeom.indices.length, () => colorAcento);

    const texto = crearTextoHUD(gl, ff, texFuente, escala, () => colorTexto);
    const nodoTexto = nodo.agregarHijo(new NodoEscena(`${nombre}_texto`));
    nodoTexto.posicion = [ANCHO_ACENTO_HUD + RELLENO_HUD, -RELLENO_HUD, 0];
    nodoTexto.dibujar = texto.dibujar;

    let ancho = 0;
    let alto = 0;

    function actualizar(contenido: string) {
      texto.setTexto(contenido);
      ancho = ANCHO_ACENTO_HUD + texto.ancho + 2 * RELLENO_HUD;
      alto = texto.alto + 2 * RELLENO_HUD;
      // buildQuad está centrado en el origen: se desplaza medio tamaño para que crezca hacia
      // la derecha y hacia abajo desde la esquina superior izquierda
      fondo.posicion = [ancho / 2, -alto / 2, 0];
      fondo.escala = [ancho, alto, 1];
      acento.posicion = [ANCHO_ACENTO_HUD / 2, -alto / 2, 0];
      acento.escala = [ANCHO_ACENTO_HUD, alto, 1];
      lineaInferior.posicion = [ancho / 2, -alto + 1, 0];
      lineaInferior.escala = [ancho, 2, 1];
    }

    return {
      nodo,
      actualizar,
      // Cambia el tamaño del texto; el panel se reajusta en el siguiente actualizar()
      setEscala: (e: number) => texto.setEscala(e),
      get ancho() { return ancho; },
      get alto() { return alto; },
    };
  }

  const COLOR_CIAN_HUD: ColorRGBA = [0.0, 0.94, 1.0, 1.0];
  const COLOR_AMARILLO_HUD: ColorRGBA = [0.98, 0.92, 0.06, 1.0];
  const COLOR_MAGENTA_HUD: ColorRGBA = [1.0, 0.1, 0.55, 1.0];

  const etiquetaCamara = crearEtiquetaHUD('hud_camara', 2, COLOR_CIAN_HUD, COLOR_CIAN_HUD);
  const etiquetaPuntaje = crearEtiquetaHUD('hud_puntaje', 3, COLOR_AMARILLO_HUD, COLOR_MAGENTA_HUD);
  const etiquetaFuerza = crearEtiquetaHUD('hud_fuerza', 2, COLOR_AMARILLO_HUD, COLOR_AMARILLO_HUD);

  // ─── Matrices reutilizables ─────────────────────────────────────────
  const proj3D = mat4.create();
  const view3D = mat4.create();
  const projHUD = mat4.create();
  const viewHUD = mat4.create();

  // ─── Lógica del juego ───────────────────────────────────────────────
  function resolverColisionesTanque() {
    for (const obs of obstaculos) {
      if (!obs.activo) continue;
      const cajaTanque = crearAABB(
        [tanqueX, tanqueY + TANQUE_AABB_TAMANO[1] / 2, tanqueZ],
        TANQUE_AABB_TAMANO,
      );
      const [hayColision, empuje] = colisionAABB(cajaTanque, obs.caja);
      if (hayColision) {
        tanqueX += empuje[0];
        tanqueZ += empuje[2];
      }
    }
  }

  function sincronizarNodosTanque() {
    const hoverOffset = cayendo ? 0 : Math.sin(reloj * 3.0) * 0.05;

    nodoTanque.posicion[0] = tanqueX;
    nodoTanque.posicion[1] = tanqueY + hoverOffset;
    nodoTanque.posicion[2] = tanqueZ;
    nodoTanque.rotacion[1] = anguloCuerpo;

    nodoTorreta.rotacion[1] = anguloTorreta;
    nodoCanon.rotacion[0] = canonAngle * (Math.PI / 180);

    mallaBalaReposo.visible = balaDisponible && camaraActual !== 'PRIMERA_PERSONA';
    nodoBalaVuelo.visible = !balaDisponible;
  }

  function actualizarDrones() {
    datosObjetivos.forEach((obj, idx) => {
      if (!obj.vivo) return;
      const offsetY = Math.sin(reloj * 2.2 + idx * 1.7) * 0.4;
      obj.pos[1] = obj.posBase[1] + offsetY;
      obj.nodo.posicion[1] = obj.pos[1];
      obj.nodo.rotacion[1] = reloj * 1.2 + idx;
    });
  }

  function reiniciarJuego() {
    tanqueX = 0;
    tanqueY = 0;
    tanqueZ = 15;
    anguloCuerpo = 0;
    anguloTorreta = 0;
    canonAngle = 20;
    cayendo = false;
    velocidadY = 0;
    nivelFuerza = 1;
    balaDisponible = true;
    puntaje = 0;
    acumulador = 0;

    for (const obj of datosObjetivos) {
      obj.vivo = true;
      obj.pos = [...obj.posBase];
      obj.nodo.posicion = [...obj.posBase];
      obj.nodo.visible = true;
    }

    for (const obs of obstaculos) {
      obs.activo = true;
      obs.nodo.visible = true;
    }
  }

  function posicionBala(t: number, out: vec3) {
    out[0] = bala.p0[0] + bala.v0[0] * t;
    out[1] = bala.p0[1] + bala.v0[1] * t - 0.5 * GRAVEDAD * t * t;
    out[2] = bala.p0[2] + bala.v0[2] * t;
  }

  function disparar() {
    const m = nodoPuntaCanon.matrizMundo;
    mat4.getTranslation(bala.p0, m);

    const direccion = vec3.fromValues(-m[8], -m[9], -m[10]);
    vec3.normalize(direccion, direccion);
    vec3.scale(bala.v0, direccion, FUERZAS[nivelFuerza]);

    bala.t = 0;
    vec3.copy(bala.pos, bala.p0);
    acumulador = 0;
    balaDisponible = false;
  }

  function actualizarBala(dt: number) {
    if (balaDisponible) return;
    acumulador += dt;
    while (acumulador >= PASO_FISICA && !balaDisponible) {
      acumulador -= PASO_FISICA;
      bala.t += PASO_FISICA;
      posicionBala(bala.t, bala.pos);

      // 1. Impacto contra drones objetivo (esfera vs esfera)
      for (const obj of datosObjetivos) {
        if (!obj.vivo) continue;
        const d2 = vec3.squaredDistance(bala.pos, obj.pos);
        const sumaRadios = RADIO_BALA + RADIO_OBJETIVO;
        if (d2 <= sumaRadios * sumaRadios) {
          obj.vivo = false;
          obj.nodo.visible = false;
          puntaje += 100;
          balaDisponible = true;
          break;
        }
      }

      // 2. Impacto contra obstáculos 3D (esfera vs AABB)
      if (!balaDisponible) {
        for (const obs of obstaculos) {
          if (!obs.activo) continue;
          if (colisionEsferaAABB(bala.pos, RADIO_BALA, obs.caja)) {
            if (obs.destructible) {
              obs.activo = false;
              obs.nodo.visible = false;
              puntaje += 50;
            }
            balaDisponible = true;
            break;
          }
        }
      }

      // 3. Impacto contra el suelo o caída fuera del terreno
      const sobreTerreno =
        Math.abs(bala.pos[0]) <= MITAD_TERRENO && Math.abs(bala.pos[2]) <= MITAD_TERRENO;

      if (!balaDisponible && ((sobreTerreno && bala.pos[1] - RADIO_BALA <= 0) || bala.pos[1] < -20)) {
        balaDisponible = true;
      }
    }

    nodoBalaVuelo.posicion[0] = bala.pos[0];
    nodoBalaVuelo.posicion[1] = bala.pos[1];
    nodoBalaVuelo.posicion[2] = bala.pos[2];
  }

  iniciarControles();
  // Si dejaste el mp3 directo en public/ en vez de public/audio/, cambia la ruta a './arasaka.mp3'
  iniciarMusica('./audio/arasaka.mp3', 0.35);

  // ─── Ciclo principal ────────────────────────────────────────────────
  let ultimo = performance.now();

  function loop(ahora: number) {
    const dt = Math.min((ahora - ultimo) / 1000, 0.1);
    ultimo = ahora;
    reloj += dt;

    if (canvas.width !== canvas.clientWidth || canvas.height !== canvas.clientHeight) {
      canvas.width = canvas.clientWidth;
      canvas.height = canvas.clientHeight;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // ─── Controles del tanque ───
    const VEL_AVANCE = 14;
    const VEL_GIRO_CUERPO = 1.8;
    const VEL_GIRO_TORRETA = 2.0;
    const VEL_ELEVACION = 75;

    if (!cayendo) {
      if (teclado.A) anguloCuerpo += VEL_GIRO_CUERPO * dt;
      if (teclado.D) anguloCuerpo -= VEL_GIRO_CUERPO * dt;

      const dirX = -Math.sin(anguloCuerpo);
      const dirZ = -Math.cos(anguloCuerpo);

      if (teclado.W) {
        tanqueX += dirX * VEL_AVANCE * dt;
        tanqueZ += dirZ * VEL_AVANCE * dt;
      }
      if (teclado.S) {
        tanqueX -= dirX * VEL_AVANCE * dt;
        tanqueZ -= dirZ * VEL_AVANCE * dt;
      }

      resolverColisionesTanque();

      if (Math.abs(tanqueX) > MITAD_TERRENO || Math.abs(tanqueZ) > MITAD_TERRENO) {
        cayendo = true;
        velocidadY = 0;
      }
    } else {
      velocidadY -= GRAVEDAD * 2 * dt;
      tanqueY += velocidadY * dt;
      if (tanqueY < -18) {
        reiniciarJuego();
      }
    }

    if (teclado.Izquierda) anguloTorreta += VEL_GIRO_TORRETA * dt;
    if (teclado.Derecha) anguloTorreta -= VEL_GIRO_TORRETA * dt;

    if (teclado.Arriba) canonAngle += VEL_ELEVACION * dt;
    if (teclado.Abajo) canonAngle -= VEL_ELEVACION * dt;
    canonAngle = Math.max(5, Math.min(85, canonAngle));

    if (sePresiono('Digit1')) nivelFuerza = 1;
    if (sePresiono('Digit2')) nivelFuerza = 2;
    if (sePresiono('Digit3')) nivelFuerza = 3;
    if (sePresiono('KeyF')) nivelFuerza = (nivelFuerza % 3) + 1;
    if (sePresiono('KeyC')) camaraActual = siguienteCamara(camaraActual);
    if (sePresiono('KeyV')) indicePaleta = (indicePaleta + 1) % PALETAS_TANQUE.length;
    if (sePresiono('KeyL')) laser.alternar();
    if (sePresiono('KeyM')) alternarMusica();
    if (sePresiono('KeyR')) reiniciarJuego();

    actualizarDrones();
    sincronizarNodosTanque();
    raiz.actualizarMatrices();

    if (sePresiono('Space') && balaDisponible && !cayendo) {
      disparar();
      sincronizarNodosTanque();
      raiz.actualizarMatrices();
    }

    actualizarBala(dt);
    if (!balaDisponible) nodoBalaVuelo.actualizarMatrices();

    laser.actualizar({
      matrizPuntaCanon: nodoPuntaCanon.matrizMundo,
      matrizPuntaLaser: nodoPuntaLaser.matrizMundo,
      fuerza: FUERZAS[nivelFuerza],
      gravedad: GRAVEDAD,
      radioBala: RADIO_BALA,
      radioObjetivo: RADIO_OBJETIVO,
      mitadTerreno: MITAD_TERRENO,
      objetivos: datosObjetivos,
      obstaculos,
      colorBase: paletaActual().neon,
      reloj,
      visible: !cayendo,
      primeraPersona: camaraActual === 'PRIMERA_PERSONA',
    });

    // ─── PASADA 1: Escena 3D ───
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    const aspect = canvas.width / canvas.height;
    mat4.perspective(proj3D, Math.PI / 4, aspect, 0.1, 1000.0);
    ff.setProjectionMatrix(proj3D);

    calcularVistaCamara(
      camaraActual,
      { x: tanqueX, y: tanqueY, z: tanqueZ, anguloCuerpo },
      nodoPuntaCanon.matrizMundo,
      view3D,
      posCamara,
    );
    ff.setViewMatrix(view3D);

    // ─── PASADA 0: Skybox ───
    // El cubo se centra en la cámara en cada cuadro: al moverse, el cielo parece infinitamente
    // lejano (no se acerca nunca). Con depthMask(false) no escribe profundidad, así que todo lo
    // que se dibuja después queda por delante aunque el cubo esté "más cerca" en el depth buffer.
    nodoSkybox.posicion = [posCamara[0], posCamara[1], posCamara[2]];
    nodoSkybox.actualizarMatrices();
    gl.depthMask(false);
    nodoSkybox.renderizar();
    gl.depthMask(true);

    raiz.renderizar();

    
    // ─── PASADA 1b: Billboards cilíndricos (transparentes) ───
    // Van después de lo opaco: así los muros y el tanque ya están en el depth buffer y los
    // tapan bien. Con depthMask(false) las zonas transparentes de un billboard no "borran"
    // lo que queda detrás; por eso además se dibujan del más lejano al más cercano.
    orientarBillboards(posCamara);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    raizBillboards.renderizar();
    gl.depthMask(true);

    // ─── PASADA 2: Interfaz 2D (Cámara Ortográfica) ───
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    mat4.ortho(projHUD, 0, canvas.width, 0, canvas.height, -1, 1);
    mat4.identity(viewHUD);
    ff.setProjectionMatrix(projHUD);
    ff.setViewMatrix(viewHUD);

    const enPrimeraPersona = camaraActual === 'PRIMERA_PERSONA';

    nodoMira.visible = enPrimeraPersona;
    nodoMira.posicion[0] = canvas.width / 2;
    nodoMira.posicion[1] = canvas.height / 2;

    // ─── Interfaz adaptable al ancho de la ventana ───
    // Escala base: 2 en ventanas normales y 1 (mitad de tamaño) en ventanas angostas
    const escalaHUD = canvas.width < ANCHO_MINIMO_HUD ? 1 : 2;
    const superiorHUD = canvas.height - MARGEN_HUD; // borde superior de la fila de etiquetas

    // Textos del cuadro: setTexto/setEscala solo tocan la GPU cuando algo cambia
    etiquetaCamara.setEscala(escalaHUD);
    etiquetaCamara.actualizar(NOMBRE_CAMARA[camaraActual]);
    etiquetaFuerza.setEscala(escalaHUD);
    etiquetaFuerza.actualizar(`FUERZA ${nivelFuerza}/3`);

    // Superior izquierda: cámara actual
    etiquetaCamara.nodo.posicion[0] = MARGEN_HUD;
    etiquetaCamara.nodo.posicion[1] = superiorHUD;
    // Superior derecha: etiqueta de fuerza
    etiquetaFuerza.nodo.posicion[0] = canvas.width - MARGEN_HUD - etiquetaFuerza.ancho;
    etiquetaFuerza.nodo.posicion[1] = superiorHUD;

    // Debajo de la etiqueta de fuerza, el panel de barras (siempre visible). Se escala el nodo
    // padre y, por la jerarquía, sus hijos (fondo, bordes y barras) se escalan con él.
    // El panel mide 176×66 a escala 1 del nodo y se posiciona por su centro.
    const escalaPanelFuerza = escalaHUD / 2;
    nodoFuerzaHUD.escala = [escalaPanelFuerza, escalaPanelFuerza, 1];
    nodoFuerzaHUD.posicion[0] = canvas.width - MARGEN_HUD - 88 * escalaPanelFuerza;
    nodoFuerzaHUD.posicion[1] = superiorHUD - etiquetaFuerza.alto - 8 - 33 * escalaPanelFuerza;

    // Superior central: puntaje. Hueco libre entre la etiqueta de la cámara y la de fuerza
    const textoPuntaje = `PUNTOS ${String(puntaje).padStart(5, '0')}`;
    const libreIzq = MARGEN_HUD + etiquetaCamara.ancho + SEPARACION_HUD;
    const libreDer = canvas.width - MARGEN_HUD - etiquetaFuerza.ancho - SEPARACION_HUD;
    const cabeEnFila = () => {
      const x = Math.round((canvas.width - etiquetaPuntaje.ancho) / 2);
      return x >= libreIzq && x + etiquetaPuntaje.ancho <= libreDer;
    };
    // Primero se intenta más grande que el resto; si no cabe en el hueco, a la escala base
    etiquetaPuntaje.setEscala(escalaHUD + 1);
    etiquetaPuntaje.actualizar(textoPuntaje);
    if (!cabeEnFila()) {
      etiquetaPuntaje.setEscala(escalaHUD);
      etiquetaPuntaje.actualizar(textoPuntaje);
    }
    // Si ni así cabe, baja a una segunda fila, centrado debajo de la etiqueta de la cámara
    etiquetaPuntaje.nodo.posicion[0] = Math.round((canvas.width - etiquetaPuntaje.ancho) / 2);
    etiquetaPuntaje.nodo.posicion[1] = cabeEnFila()
      ? superiorHUD
      : superiorHUD - etiquetaCamara.alto - SEPARACION_HUD;

    raizHUD.actualizarMatrices();
    raizHUD.renderizar();

    finDeCuadro();
    requestAnimationFrame(loop);
  }

  requestAnimationFrame(loop);
}