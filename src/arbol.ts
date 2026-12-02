// src/arbol.ts
// Árbol enario genérico para jerarquías de transformaciones (escena 3D y HUD 2D).

import { mat4 } from 'gl-matrix';

export class NodoEscena {
  nombre: string;
  posicion: [number, number, number] = [0, 0, 0];
  // Ángulos de Euler en radianes [rx, ry, rz]. Se aplican en orden Y → X → Z.
  rotacion: [number, number, number] = [0, 0, 0];
  escala: [number, number, number] = [1, 1, 1];
  visible = true;

  hijos: NodoEscena[] = [];
  matrizMundo: mat4 = mat4.create();
  private matrizLocal: mat4 = mat4.create();

  // Función opcional que dibuja la malla de este nodo usando su matrizMundo
  dibujar?: (matrizMundo: mat4) => void;

  constructor(nombre: string) {
    this.nombre = nombre;
  }

  agregarHijo(hijo: NodoEscena): NodoEscena {
    this.hijos.push(hijo);
    return hijo;
  }

  /**
   * Recorre el árbol en preorden propagando las transformaciones desde la raíz.
   */
  actualizarMatrices(matrizPadre?: mat4): void {
    mat4.identity(this.matrizLocal);
    mat4.translate(this.matrizLocal, this.matrizLocal, this.posicion);

    if (this.rotacion[1] !== 0) mat4.rotateY(this.matrizLocal, this.matrizLocal, this.rotacion[1]);
    if (this.rotacion[0] !== 0) mat4.rotateX(this.matrizLocal, this.matrizLocal, this.rotacion[0]);
    if (this.rotacion[2] !== 0) mat4.rotateZ(this.matrizLocal, this.matrizLocal, this.rotacion[2]);

    if (this.escala[0] !== 1 || this.escala[1] !== 1 || this.escala[2] !== 1) {
      mat4.scale(this.matrizLocal, this.matrizLocal, this.escala);
    }

    if (matrizPadre) {
      mat4.multiply(this.matrizMundo, matrizPadre, this.matrizLocal);
    } else {
      mat4.copy(this.matrizMundo, this.matrizLocal);
    }

    for (const hijo of this.hijos) {
      hijo.actualizarMatrices(this.matrizMundo);
    }
  }

  /**
   * Dibuja este nodo y recursivamente todos sus hijos visibles.
   */
  renderizar(): void {
    if (!this.visible) return;
    if (this.dibujar) {
      this.dibujar(this.matrizMundo);
    }
    for (const hijo of this.hijos) {
      hijo.renderizar();
    }
  }
}