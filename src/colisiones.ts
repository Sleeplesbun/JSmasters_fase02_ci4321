// src/colisiones.ts
// Detección y resolución de colisiones AABB (Axis-Aligned Bounding Box)
// y Esfera-AABB para el tanque, los obstáculos 3D y el proyectil.

import { vec3 } from 'gl-matrix';

export interface AABB {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

/**
 * Construye una caja AABB a partir de su centro y sus dimensiones totales (ancho, alto, profundo).
 */
export function crearAABB(
  centro: [number, number, number],
  tamano: [number, number, number],
): AABB {
  const hx = tamano[0] / 2;
  const hy = tamano[1] / 2;
  const hz = tamano[2] / 2;
  return {
    minX: centro[0] - hx,
    maxX: centro[0] + hx,
    minY: centro[1] - hy,
    maxY: centro[1] + hy,
    minZ: centro[2] - hz,
    maxZ: centro[2] + hz,
  };
}

/**
 * Verifica la colisión entre dos cajas AABB y retorna una tupla [hayColision, vectorEmpuje].
 *
 * El vectorEmpuje es el MTV (Minimum Translation Vector): el desplazamiento mínimo necesario
 * para sacar la caja `a` (tanque) fuera de la caja `b` (obstáculo) sin frenar el deslizamiento
 * lateral contra las paredes.
 */
export function colisionAABB(a: AABB, b: AABB): [boolean, vec3] {
  // 1. Calcular el solapamiento en cada eje
  const solapeX = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
  const solapeY = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
  const solapeZ = Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ);

  // Si en algún eje no hay solapamiento (<= 0), las cajas están separadas
  if (solapeX <= 0 || solapeY <= 0 || solapeZ <= 0) {
    return [false, vec3.fromValues(0, 0, 0)];
  }

  // 2. Elegir el eje con menor penetración (camino más corto para separarlas)
  const centroAX = (a.minX + a.maxX) * 0.5;
  const centroBX = (b.minX + b.maxX) * 0.5;
  const centroAY = (a.minY + a.maxY) * 0.5;
  const centroBY = (b.minY + b.maxY) * 0.5;
  const centroAZ = (a.minZ + a.maxZ) * 0.5;
  const centroBZ = (b.minZ + b.maxZ) * 0.5;

  const empuje = vec3.create();

  if (solapeX <= solapeY && solapeX <= solapeZ) {
    empuje[0] = centroAX < centroBX ? -solapeX : solapeX;
  } else if (solapeZ <= solapeX && solapeZ <= solapeY) {
    empuje[2] = centroAZ < centroBZ ? -solapeZ : solapeZ;
  } else {
    empuje[1] = centroAY < centroBY ? -solapeY : solapeY;
  }

  return [true, empuje];
}

/**
 * Verifica si una esfera (proyectil) colisiona contra una caja AABB (obstáculo).
 * Encuentra el punto más cercano de la caja al centro de la esfera y compara distancias al cuadrado.
 */
export function colisionEsferaAABB(centro: vec3, radio: number, caja: AABB): boolean {
  const cercanoX = Math.max(caja.minX, Math.min(centro[0], caja.maxX));
  const cercanoY = Math.max(caja.minY, Math.min(centro[1], caja.maxY));
  const cercanoZ = Math.max(caja.minZ, Math.min(centro[2], caja.maxZ));

  const dx = centro[0] - cercanoX;
  const dy = centro[1] - cercanoY;
  const dz = centro[2] - cercanoZ;

  return dx * dx + dy * dy + dz * dz <= radio * radio;
}