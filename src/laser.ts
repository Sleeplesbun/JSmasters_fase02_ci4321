// src/laser.ts
// Puntero láser balístico: proyecta desde el emisor coaxial la parábola exacta
// del proyectil y marca el punto de impacto con detección de blanco fijado.

import { mat4, vec3 } from 'gl-matrix';
import { NodoEscena } from './arbol';
import { AABB, colisionEsferaAABB } from './colisiones';

type ColorRGBA = [number, number, number, number];
type DibujadorFactory = (obtenerColor: () => ColorRGBA) => (m: mat4) => void;

export interface ObjetivoLaser {
  pos: [number, number, number];
  vivo: boolean;
}

export interface ObstaculoLaser {
  caja: AABB;
  destructible: boolean;
  activo: boolean;
}

export interface DatosLaserFrame {
  matrizPuntaCanon: mat4;
  matrizPuntaLaser: mat4;
  fuerza: number;
  gravedad: number;
  radioBala: number;
  radioObjetivo: number;
  mitadTerreno: number;
  objetivos: ObjetivoLaser[];
  obstaculos: ObstaculoLaser[];
  colorBase: ColorRGBA;
  reloj: number;
  visible: boolean;
  // En primera persona la cámara está en la punta del cañón: el haz sale desde ahí (no desde
  // el emisor coaxial, que queda detrás de la cámara) y se oculta el tramo pegado al lente
  primeraPersona: boolean;
}

// Distancia a la cámara por debajo de la cual no se dibujan segmentos en primera persona
const DISTANCIA_MIN_PRIMERA_PERSONA = 4;

type TipoImpacto = 'NINGUNO' | 'SUELO' | 'MURO' | 'DESTRUCTIBLE' | 'OBJETIVO';

const COLOR_LOCK_DRON: ColorRGBA = [1.0, 0.12, 0.30, 1.0];
const COLOR_LOCK_CAJA: ColorRGBA = [0.98, 0.90, 0.08, 1.0];

export function crearSistemaLaser(
  raiz3D: NodoEscena,
  dibujarCaja: DibujadorFactory,
  dibujarEsfera: DibujadorFactory,
) {
  const MAX_SEGMENTOS = 36;
  const nodoRaiz = raiz3D.agregarHijo(new NodoEscena('sistema_laser'));

  let activo = true;
  let colorActual: ColorRGBA = [0.0, 0.94, 1.0, 1.0];

  // Segmentos punteados que forman el haz curvo del láser
  const segmentos: NodoEscena[] = [];
  for (let i = 0; i < MAX_SEGMENTOS; i++) {
    const seg = nodoRaiz.agregarHijo(new NodoEscena(`laser_seg_${i}`));
    seg.visible = false;
    seg.dibujar = dibujarCaja(() => colorActual);
    segmentos.push(seg);
  }

  // Marcador 3D en el punto exacto de impacto (esfera central + cruz táctica)
  const nodoImpacto = nodoRaiz.agregarHijo(new NodoEscena('laser_impacto'));
  nodoImpacto.visible = false;

  const centroImpacto = nodoImpacto.agregarHijo(new NodoEscena('laser_impacto_centro'));
  centroImpacto.escala = [0.22, 0.22, 0.22];
  centroImpacto.dibujar = dibujarEsfera(() => colorActual);

  const cruzX = nodoImpacto.agregarHijo(new NodoEscena('laser_impacto_x'));
  cruzX.escala = [1.1, 0.07, 0.07];
  cruzX.dibujar = dibujarCaja(() => colorActual);

  const cruzZ = nodoImpacto.agregarHijo(new NodoEscena('laser_impacto_z'));
  cruzZ.escala = [0.07, 0.07, 1.1];
  cruzZ.dibujar = dibujarCaja(() => colorActual);

  // Vectores reutilizables para evitar asignaciones en cada cuadro
  const p0 = vec3.create();
  const pEmisor = vec3.create();
  const offsetEmisor = vec3.create();
  const dir = vec3.create();
  const v0 = vec3.create();
  const posSim = vec3.create();
  const posImpacto = vec3.create();
  const posA = vec3.create();
  const posB = vec3.create();

  function evaluarVisual(t: number, tBlend: number, out: vec3, gravedad: number) {
    // Mezcla suave desde el emisor coaxial (t=0) hasta la trayectoria real exacta de la bala
    const k = tBlend > 0 ? Math.max(0, 1 - t / tBlend) : 0;
    out[0] = p0[0] + v0[0] * t + offsetEmisor[0] * k;
    out[1] = p0[1] + v0[1] * t - 0.5 * gravedad * t * t + offsetEmisor[1] * k;
    out[2] = p0[2] + v0[2] * t + offsetEmisor[2] * k;
  }

  function alternar() {
    activo = !activo;
  }

  function actualizar(datos: DatosLaserFrame) {
    if (!activo || !datos.visible) {
      nodoRaiz.visible = false;
      return;
    }
    nodoRaiz.visible = true;

    // 1. Posición y velocidad inicial exactas del proyectil
    const m = datos.matrizPuntaCanon;
    mat4.getTranslation(p0, m);
    vec3.set(dir, -m[8], -m[9], -m[10]);
    vec3.normalize(dir, dir);
    vec3.scale(v0, dir, datos.fuerza);

    // Posición del emisor en la punta del tubo coaxial
    mat4.getTranslation(pEmisor, datos.matrizPuntaLaser);
    if (datos.primeraPersona) {
      vec3.zero(offsetEmisor); // el haz arranca en la punta del cañón, justo en la mira
    } else {
      vec3.subtract(offsetEmisor, pEmisor, p0);
    }

    // 2. Simular vuelo para hallar el tiempo y tipo de impacto exactos
    const DT_SIM = 1 / 60;
    const T_MAX = 4.5;
    const sumaRadios2 = (datos.radioBala + datos.radioObjetivo) ** 2;

    let tImpacto = T_MAX;
    let tipoImpacto: TipoImpacto = 'NINGUNO';

    for (let t = DT_SIM; t <= T_MAX; t += DT_SIM) {
      posSim[0] = p0[0] + v0[0] * t;
      posSim[1] = p0[1] + v0[1] * t - 0.5 * datos.gravedad * t * t;
      posSim[2] = p0[2] + v0[2] * t;

      // Choque contra drones
      let choco = false;
      for (const obj of datos.objetivos) {
        if (!obj.vivo) continue;
        if (vec3.squaredDistance(posSim, obj.pos) <= sumaRadios2) {
          tipoImpacto = 'OBJETIVO';
          vec3.copy(posImpacto, posSim);
          tImpacto = t;
          choco = true;
          break;
        }
      }
      if (choco) break;

      // Choque contra obstáculos 3D
      for (const obs of datos.obstaculos) {
        if (!obs.activo) continue;
        if (colisionEsferaAABB(posSim, datos.radioBala, obs.caja)) {
          tipoImpacto = obs.destructible ? 'DESTRUCTIBLE' : 'MURO';
          vec3.copy(posImpacto, posSim);
          tImpacto = t;
          choco = true;
          break;
        }
      }
      if (choco) break;

      // Choque contra suelo o caída fuera del terreno
      const sobreTerreno =
        Math.abs(posSim[0]) <= datos.mitadTerreno &&
        Math.abs(posSim[2]) <= datos.mitadTerreno;

      if (sobreTerreno && posSim[1] - datos.radioBala <= 0) {
        tipoImpacto = 'SUELO';
        vec3.set(posImpacto, posSim[0], 0.08, posSim[2]);
        tImpacto = t;
        break;
      }
      if (posSim[1] < -20) {
        tipoImpacto = 'NINGUNO';
        tImpacto = t;
        break;
      }
    }

    // 3. Elegir color según el blanco detectado
    if (tipoImpacto === 'OBJETIVO') {
      colorActual = COLOR_LOCK_DRON;
    } else if (tipoImpacto === 'DESTRUCTIBLE') {
      colorActual = COLOR_LOCK_CAJA;
    } else {
      colorActual = datos.colorBase;
    }

    // 4. Distribuir los segmentos del haz a lo largo de [0, tImpacto]
    const numSegs = Math.min(MAX_SEGMENTOS, Math.max(6, Math.ceil(tImpacto * 16)));
    const tBlend = Math.min(0.28, tImpacto * 0.45);

    for (let i = 0; i < MAX_SEGMENTOS; i++) {
      const seg = segmentos[i];
      if (i >= numSegs) {
        seg.visible = false;
        continue;
      }

      const tA = (i / numSegs) * tImpacto;
      const tB = ((i + 1) / numSegs) * tImpacto;
      evaluarVisual(tA, tBlend, posA, datos.gravedad);
      evaluarVisual(tB, tBlend, posB, datos.gravedad);

      const dx = posB[0] - posA[0];
      const dy = posB[1] - posA[1];
      const dz = posB[2] - posA[2];
      const largo = Math.hypot(dx, dy, dz);

      if (largo < 0.001) {
        seg.visible = false;
        continue;
      }

      // En primera persona, un segmento a centímetros del lente cubriría media pantalla
      if (datos.primeraPersona && vec3.distance(posB, p0) < DISTANCIA_MIN_PRIMERA_PERSONA) {
        seg.visible = false;
        continue;
      }

      seg.visible = true;
      seg.posicion[0] = (posA[0] + posB[0]) * 0.5;
      seg.posicion[1] = (posA[1] + posB[1]) * 0.5;
      seg.posicion[2] = (posA[2] + posB[2]) * 0.5;

      // Orientar el eje -Z local del segmento en la dirección tangente a la parábola
      seg.rotacion[1] = Math.atan2(-dx, -dz);
      seg.rotacion[0] = Math.atan2(dy, Math.hypot(dx, dz));
      seg.rotacion[2] = 0;

      seg.escala[0] = 0.045;
      seg.escala[1] = 0.045;
      seg.escala[2] = largo * 0.62;
    }

    // 5. Actualizar marcador del punto de impacto
    if (tipoImpacto !== 'NINGUNO') {
      nodoImpacto.visible = true;
      nodoImpacto.posicion[0] = posImpacto[0];
      nodoImpacto.posicion[1] = posImpacto[1];
      nodoImpacto.posicion[2] = posImpacto[2];
      nodoImpacto.rotacion[1] = datos.reloj * 2.8;
      const pulso = tipoImpacto === 'OBJETIVO' ? 1.15 + Math.sin(datos.reloj * 12) * 0.25 : 0.9;
      nodoImpacto.escala[0] = pulso;
      nodoImpacto.escala[1] = pulso;
      nodoImpacto.escala[2] = pulso;
    } else {
      nodoImpacto.visible = false;
    }

    // Recalcular solo la rama del láser dentro del árbol 3D
    nodoRaiz.actualizarMatrices();
  }

  return {
    actualizar,
    alternar,
  };
}