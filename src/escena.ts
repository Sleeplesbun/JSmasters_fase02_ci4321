// src/escena.ts
// Fase 2 - Etapa 1: Árbol de escena enario, movimiento completo del tanque (WASD + torreta)
// y gravedad al salir de los límites del terreno.

import { mat4, vec3 } from 'gl-matrix';
import { ATTRIB, createFixedFunction, LIGHTING } from './vendor/ff/ff';
import { buildPlane, buildBox, buildSphere } from './geometria';
import { teclado, iniciarControles, sePresiono, finDeCuadro } from './controles';
import { NodoEscena } from './arbol';

function createVAO(gl: WebGL2RenderingContext, vertices: Float32Array, indices: Uint16Array) {
  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);

  const vBuffer = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, vBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(ATTRIB.POSITION);
  gl.vertexAttribPointer(ATTRIB.POSITION, 3, gl.FLOAT, false, 0, 0);

  const iBuffer = gl.createBuffer()!;
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, iBuffer);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

  gl.bindVertexArray(null);
  return vao;
}

export function iniciarJuego(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('webgl2');
  if (!ctx) throw new Error('WebGL2 no está disponible.');
  const gl: WebGL2RenderingContext = ctx;

  const ff = createFixedFunction(gl, { debug: true });
  ff.disable(LIGHTING);
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(0.53, 0.81, 0.92, 1.0);

  // ─── Constantes del mundo ───────────────────────────────────────────
  const MITAD_TERRENO = 40; // El mapa mide 80x80 (-40 a +40 en X y Z)
  const RADIO_BALA = 0.3;
  const RADIO_OBJETIVO = 1.5;
  const GRAVEDAD = 9.8;
  const FUERZAS = [0, 14, 19, 24];
  const PASO_FISICA = 1 / 120;

  // ─── Geometrías en la GPU ───────────────────────────────────────────
  const planoGeom = buildPlane(MITAD_TERRENO * 2, MITAD_TERRENO * 2, 16);
  const vaoSuelo = createVAO(gl, planoGeom.vertices, planoGeom.indices);

  const cajaGeom = buildBox(1, 1, 1);
  const vaoCaja = createVAO(gl, cajaGeom.vertices, cajaGeom.indices);

  const esferaGeom = buildSphere(1, 20, 20);
  const vaoEsfera = createVAO(gl, esferaGeom.vertices, esferaGeom.indices);

  // Helper de dibujo reutilizable para nodos hoja
  type ColorRGBA = [number, number, number, number];
  function crearDibujador(vao: WebGLVertexArrayObject, count: number, obtenerColor: () => ColorRGBA) {
    return (matrizMundo: mat4) => {
      ff.setModelMatrix(matrizMundo);
      ff.setColor(obtenerColor());
      gl.bindVertexArray(vao);
      ff.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
    };
  }

  // ─── Estado del juego ───────────────────────────────────────────────
  let tanqueX = 0;
  let tanqueY = 0;
  let tanqueZ = 15;
  let anguloCuerpo = 0;    // radianes (0 apunta hacia -Z)
  let anguloTorreta = 0;   // radianes relativos al cuerpo
  let canonAngle = 25;     // grados (5° a 85°)

  // Estado de caída al salirse del terreno (punto extra)
  let cayendo = false;
  let velocidadY = 0;

  let nivelFuerza = 1;
  let balaDisponible = true;
  let puntaje = 0;
  let acumulador = 0;

  const BARRA_APAGADA: ColorRGBA = [0.0, 0.3, 0.0, 1.0];
  const BARRA_ENCENDIDA: ColorRGBA = [0.4, 1.0, 0.4, 1.0];

  const bala = {
    p0: vec3.create(),
    v0: vec3.create(),
    t: 0,
    pos: vec3.create(),
  };

  // ─── Construcción del Árbol de Escena 3D ────────────────────────────
  const raiz = new NodoEscena('raiz');

  // 1. Suelo
  const nodoSuelo = raiz.agregarHijo(new NodoEscena('suelo'));
  nodoSuelo.dibujar = crearDibujador(vaoSuelo, planoGeom.indices.length, () => [0.55, 0.27, 0.07, 1.0]);

  // 2. Objetivos flotantes
  const datosObjetivos: { pos: [number, number, number]; vivo: boolean; nodo: NodoEscena }[] = [
    { pos: [-12, 4, -5], vivo: true, nodo: new NodoEscena('objetivo_1') },
    { pos: [10, 6, -15], vivo: true, nodo: new NodoEscena('objetivo_2') },
    { pos: [0, 8, -28],  vivo: true, nodo: new NodoEscena('objetivo_3') },
  ];

  for (const obj of datosObjetivos) {
    obj.nodo.posicion = [...obj.pos];
    obj.nodo.escala = [RADIO_OBJETIVO, RADIO_OBJETIVO, RADIO_OBJETIVO];
    obj.nodo.dibujar = crearDibujador(vaoEsfera, esferaGeom.indices.length, () => [0.9, 0.3, 0.1, 1.0]);
    raiz.agregarHijo(obj.nodo);
  }

  // 3. Bala en vuelo (independiente del tanque)
  const nodoBalaVuelo = raiz.agregarHijo(new NodoEscena('bala_vuelo'));
  nodoBalaVuelo.escala = [RADIO_BALA, RADIO_BALA, RADIO_BALA];
  nodoBalaVuelo.visible = false;
  nodoBalaVuelo.dibujar = crearDibujador(vaoEsfera, esferaGeom.indices.length, () => [0.05, 0.05, 0.05, 1.0]);

  // 4. Tanque (jerarquía: tanque → chasis + torreta → cañón → puntaCanon → balaReposo)
  const nodoTanque = raiz.agregarHijo(new NodoEscena('tanque'));

  // Base del chasis (más larga en Z para distinguir frente/atrás)
  const mallaChasis = nodoTanque.agregarHijo(new NodoEscena('chasis_base'));
  mallaChasis.posicion = [0, 0.3, 0];
  mallaChasis.escala = [2.4, 0.6, 3.2];
  mallaChasis.dibujar = crearDibujador(vaoCaja, cajaGeom.indices.length, () => [0.2, 0.2, 0.2, 1.0]);

  // Detalle frontal (visor/parachoques para identificar el frente del chasis)
  const mallaFrente = nodoTanque.agregarHijo(new NodoEscena('chasis_frente'));
  mallaFrente.posicion = [0, 0.45, -1.55];
  mallaFrente.escala = [1.8, 0.25, 0.25];
  mallaFrente.dibujar = crearDibujador(vaoCaja, cajaGeom.indices.length, () => [0.45, 0.45, 0.45, 1.0]);

  // Indicador de fuerza en la parte trasera del chasis
  for (let i = 0; i < 3; i++) {
    const barra = nodoTanque.agregarHijo(new NodoEscena(`barra_chasis_${i}`));
    barra.posicion = [0.9, 0.68 + i * 0.2, 1.55];
    barra.escala = [0.4, 0.12, 0.06];
    barra.dibujar = crearDibujador(
      vaoCaja,
      cajaGeom.indices.length,
      () => (i < nivelFuerza ? BARRA_ENCENDIDA : BARRA_APAGADA),
    );
  }

  // Torreta / cabeza (gira 360° en Y independiente del chasis)
  const nodoTorreta = nodoTanque.agregarHijo(new NodoEscena('torreta'));
  nodoTorreta.posicion = [0, 0.95, 0];

  const mallaTorreta = nodoTorreta.agregarHijo(new NodoEscena('torreta_malla'));
  mallaTorreta.escala = [1.4, 0.7, 1.5];
  mallaTorreta.dibujar = crearDibujador(vaoCaja, cajaGeom.indices.length, () => [0.35, 0.35, 0.35, 1.0]);

  // Cañón (pivota en X en la cara frontal de la torreta)
  const nodoCanon = nodoTorreta.agregarHijo(new NodoEscena('canon'));
  nodoCanon.posicion = [0, 0.05, -0.75];

  const mallaCanon = nodoCanon.agregarHijo(new NodoEscena('canon_tubo'));
  mallaCanon.posicion = [0, 0, -1.5];
  mallaCanon.escala = [0.35, 0.35, 3.0];
  mallaCanon.dibujar = crearDibujador(vaoCaja, cajaGeom.indices.length, () => [0.15, 0.15, 0.15, 1.0]);

  // Barras de fuerza sobre el tubo del cañón
  for (let i = 0; i < 3; i++) {
    const barra = nodoCanon.agregarHijo(new NodoEscena(`barra_canon_${i}`));
    barra.posicion = [0, 0.22, -0.9 - i * 0.6];
    barra.escala = [0.1, 0.1, 0.4];
    barra.dibujar = crearDibujador(
      vaoCaja,
      cajaGeom.indices.length,
      () => (i < nivelFuerza ? BARRA_ENCENDIDA : BARRA_APAGADA),
    );
  }

  // Punta del cañón (escala 1:1 para leer posición y dirección exactas al disparar y en cámara 1ra persona)
  const nodoPuntaCanon = nodoCanon.agregarHijo(new NodoEscena('punta_canon'));
  nodoPuntaCanon.posicion = [0, 0, -3.0 - RADIO_BALA];

  const mallaBalaReposo = nodoPuntaCanon.agregarHijo(new NodoEscena('bala_reposo'));
  mallaBalaReposo.escala = [RADIO_BALA, RADIO_BALA, RADIO_BALA];
  mallaBalaReposo.dibujar = crearDibujador(vaoEsfera, esferaGeom.indices.length, () => [0.05, 0.05, 0.05, 1.0]);

  // ─── Lógica del juego ───────────────────────────────────────────────
  function sincronizarNodosTanque() {
    nodoTanque.posicion[0] = tanqueX;
    nodoTanque.posicion[1] = tanqueY;
    nodoTanque.posicion[2] = tanqueZ;
    nodoTanque.rotacion[1] = anguloCuerpo;

    nodoTorreta.rotacion[1] = anguloTorreta;
    nodoCanon.rotacion[0] = canonAngle * (Math.PI / 180);

    mallaBalaReposo.visible = balaDisponible;
    nodoBalaVuelo.visible = !balaDisponible;
  }

  function reiniciarJuego() {
    tanqueX = 0;
    tanqueY = 0;
    tanqueZ = 15;
    anguloCuerpo = 0;
    anguloTorreta = 0;
    canonAngle = 25;
    cayendo = false;
    velocidadY = 0;
    nivelFuerza = 1;
    balaDisponible = true;
    puntaje = 0;
    acumulador = 0;

    for (const obj of datosObjetivos) {
      obj.vivo = true;
      obj.nodo.visible = true;
    }
  }

  function posicionBala(t: number, out: vec3) {
    out[0] = bala.p0[0] + bala.v0[0] * t;
    out[1] = bala.p0[1] + bala.v0[1] * t - 0.5 * GRAVEDAD * t * t;
    out[2] = bala.p0[2] + bala.v0[2] * t;
  }

  function disparar() {
    // Usamos directamente la matrizMundo ya actualizada del nodo punta_canon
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

  // ─── Ciclo principal ────────────────────────────────────────────────
  let ultimo = performance.now();

  function loop(ahora: number) {
    const dt = Math.min((ahora - ultimo) / 1000, 0.1);
    ultimo = ahora;

    if (canvas.width !== canvas.clientWidth || canvas.height !== canvas.clientHeight) {
      canvas.width = canvas.clientWidth;
      canvas.height = canvas.clientHeight;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // ─── Controles del tanque ───
    const VEL_AVANCE = 14;         // unidades/s
    const VEL_GIRO_CUERPO = 1.8;   // rad/s
    const VEL_GIRO_TORRETA = 2.0;  // rad/s
    const VEL_ELEVACION = 75;      // grados/s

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

      // Verificar si salió del borde del terreno (punto extra de gravedad)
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

    // Rotación independiente de la torreta y elevación del cañón
    if (teclado.Izquierda) anguloTorreta += VEL_GIRO_TORRETA * dt;
    if (teclado.Derecha) anguloTorreta -= VEL_GIRO_TORRETA * dt;

    if (teclado.Arriba) canonAngle += VEL_ELEVACION * dt;
    if (teclado.Abajo) canonAngle -= VEL_ELEVACION * dt;
    canonAngle = Math.max(5, Math.min(85, canonAngle));

    if (sePresiono('Digit1')) nivelFuerza = 1;
    if (sePresiono('Digit2')) nivelFuerza = 2;
    if (sePresiono('Digit3')) nivelFuerza = 3;
    if (sePresiono('KeyF')) nivelFuerza = (nivelFuerza % 3) + 1;
    if (sePresiono('KeyR')) reiniciarJuego();

    // Actualizamos el árbol ANTES de disparar para que punta_canon tenga su matriz de este cuadro
    sincronizarNodosTanque();
    raiz.actualizarMatrices();

    if (sePresiono('Space') && balaDisponible && !cayendo) {
      disparar();
      sincronizarNodosTanque();
      raiz.actualizarMatrices();
    }

    actualizarBala(dt);
    // Actualizar matriz de la bala en vuelo si se movió
    if (!balaDisponible) nodoBalaVuelo.actualizarMatrices();

    // ─── Cámara temporal (en Etapa 3 implementamos las 3 cámaras con C) ───
    const aspect = canvas.width / canvas.height;
    const proj = mat4.create();
    mat4.perspective(proj, Math.PI / 4, aspect, 0.1, 1000.0);
    ff.setProjectionMatrix(proj);

    const view = mat4.create();
    // Seguimiento básico detrás del tanque para poder probar WASD cómodamente
    const camX = tanqueX + Math.sin(anguloCuerpo) * 14;
    const camY = Math.max(2, tanqueY + 7);
    const camZ = tanqueZ + Math.cos(anguloCuerpo) * 14;
    mat4.lookAt(view, [camX, camY, camZ], [tanqueX, tanqueY + 1.5, tanqueZ], [0, 1, 0]);
    ff.setViewMatrix(view);

    // ─── Dibujo completo desde la raíz del árbol ───
    raiz.renderizar();

    finDeCuadro();
    requestAnimationFrame(loop);
  }

  requestAnimationFrame(loop);
}