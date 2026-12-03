// src/camaras.ts
// Gestión de las 3 cámaras del juego: Tercera Persona, Cenital (GTA I) y Primera Persona (cañón).

import { mat4, vec3 } from 'gl-matrix';

export type TipoCamara = 'TERCERA_PERSONA' | 'CENITAL' | 'PRIMERA_PERSONA';

export const ORDEN_CAMARAS: TipoCamara[] = [
  'TERCERA_PERSONA',
  'CENITAL',
  'PRIMERA_PERSONA',
];

// Nombre de cada cámara, tal como se muestra en la interfaz (font mapping)
export const NOMBRE_CAMARA: Record<TipoCamara, string> = {
  TERCERA_PERSONA: 'CAM: 3RA PERSONA',
  CENITAL: 'CAM: CENITAL',
  PRIMERA_PERSONA: 'CAM: 1RA PERSONA',
};

export interface EstadoTanqueCamara {
  x: number;
  y: number;
  z: number;
  anguloCuerpo: number;
}

export function siguienteCamara(actual: TipoCamara): TipoCamara {
  const idx = ORDEN_CAMARAS.indexOf(actual);
  return ORDEN_CAMARAS[(idx + 1) % ORDEN_CAMARAS.length];
}

/**
 * Calcula la matriz de vista (view) según la cámara activa y escribe en `outPosicion`
 * las coordenadas del mundo de la cámara (útil luego para los billboards cilíndricos).
 */
export function calcularVistaCamara(
  tipo: TipoCamara,
  tanque: EstadoTanqueCamara,
  matrizPuntaCanon: mat4,
  outView: mat4,
  outPosicion: vec3,
): void {
  const target = vec3.create();
  const up = vec3.create();

  if (tipo === 'TERCERA_PERSONA') {
    const distAtras = 14;
    const altura = 7;

    vec3.set(
      outPosicion,
      tanque.x + Math.sin(tanque.anguloCuerpo) * distAtras,
      Math.max(2, tanque.y + altura),
      tanque.z + Math.cos(tanque.anguloCuerpo) * distAtras,
    );

    // Apunta un poco por delante del chasis para mejor visibilidad del terreno
    vec3.set(
      target,
      tanque.x - Math.sin(tanque.anguloCuerpo) * 4,
      tanque.y + 1.8,
      tanque.z - Math.cos(tanque.anguloCuerpo) * 4,
    );
    vec3.set(up, 0, 1, 0);
  } else if (tipo === 'CENITAL') {
    // Vista fija desde arriba estilo GTA I: el norte (-Z) siempre queda arriba en pantalla
    vec3.set(outPosicion, tanque.x, Math.max(20, tanque.y + 38), tanque.z);
    vec3.set(target, tanque.x, tanque.y, tanque.z);
    // Vector up = -Z evita la singularidad de lookAt cuando se mira verticalmente hacia abajo
    vec3.set(up, 0, 0, -1);
  } else {
    // Primera persona: anclada a la matriz mundo de la punta del cañón
    mat4.getTranslation(outPosicion, matrizPuntaCanon);

    // Dirección de disparo (-Z local del cañón) y eje arriba local (+Y del cañón)
    const forward = vec3.fromValues(
      -matrizPuntaCanon[8],
      -matrizPuntaCanon[9],
      -matrizPuntaCanon[10],
    );
    vec3.normalize(forward, forward);

    vec3.set(up, matrizPuntaCanon[4], matrizPuntaCanon[5], matrizPuntaCanon[6]);
    vec3.normalize(up, up);

    vec3.scaleAndAdd(target, outPosicion, forward, 10);
  }

  mat4.lookAt(outView, outPosicion, target, up);
}