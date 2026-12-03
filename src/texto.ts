// src/texto.ts
// Font mapping: dibuja texto en la interfaz con un atlas de fuente (spritesheet de glifos).
// La FF no tiene API de texto: por cada carácter se arma un quad texturizado cuyas UV
// recortan solo el rectángulo de su glifo dentro del atlas.

import { mat4 } from 'gl-matrix';
import { ATTRIB, FixedFunction, RGBA } from './vendor/ff/ff';
import { usarTextura } from './texturas';

// ─── Distribución del atlas BoldPixels (medida en píxeles de la imagen) ───
// Rejilla de 16 columnas; cada glifo mide 8×16 px y entre celdas hay una línea de 1 px,
// por eso las celdas se repiten cada 9×17 px y el primer glifo empieza en (1, 1).
const ATLAS_W = 145;
const ATLAS_H = 1412;
const CELDA_W = 8;
const CELDA_H = 16;
const PASO_X = 9;
const PASO_Y = 17;
const BORDE = 1;
const COLUMNAS = 16;
const PRIMER_CODIGO = 32; // la celda de arriba a la izquierda es ' ' (ASCII 32)
const ULTIMO_CODIGO = 126; // '~': último carácter ASCII imprimible
const CODIGO_RESPALDO = 63; // '?': se dibuja en lugar de caracteres que no están (p. ej. tildes)
const ESPACIADO = 1; // píxeles del atlas entre un glifo y el siguiente

// 4 floats por vértice, intercalados: x, y (posición) y s, t (UV)
const FLOATS_POR_VERTICE = 4;
const BYTES_POR_VERTICE = FLOATS_POR_VERTICE * 4;
const DESPLAZAMIENTO_UV = 2 * 4;

/**
 * Entrada: código del carácter (por ejemplo 'A'.charCodeAt(0) = 65).
 * Salida: [s0, t0, s1, t1], las esquinas inferior izquierda y superior derecha del glifo en UV.
 * Qué hace: ubica la celda del carácter en la rejilla (fila y columna) y pasa sus píxeles a [0, 1].
 * Como las texturas se suben con UNPACK_FLIP_Y_WEBGL = true, la fila 0 de la imagen queda en t = 1:
 * por eso t se calcula como 1 − y / ATLAS_H.
 */
function uvGlifo(codigo: number): [number, number, number, number] {
  if (codigo < PRIMER_CODIGO || codigo > ULTIMO_CODIGO) codigo = CODIGO_RESPALDO;
  const indice = codigo - PRIMER_CODIGO;
  const columna = indice % COLUMNAS;
  const fila = Math.floor(indice / COLUMNAS); // la fila 0 es la de arriba en la imagen

  const x0 = BORDE + columna * PASO_X; // píxel izquierdo del glifo
  const y0 = BORDE + fila * PASO_Y; // píxel superior del glifo

  const s0 = x0 / ATLAS_W;
  const s1 = (x0 + CELDA_W) / ATLAS_W;
  const t1 = 1 - y0 / ATLAS_H;
  const t0 = 1 - (y0 + CELDA_H) / ATLAS_H;
  return [s0, t0, s1, t1];
}

export interface TextoHUD {
  /** Cambia el texto. Solo vuelve a subir los buffers a la GPU si el texto es distinto. */
  setTexto(texto: string): void;
  /** Cambia la escala entera del texto. Solo reconstruye la malla si la escala es distinta. */
  setEscala(escala: number): void;
  /** Ancho del texto actual en píxeles de pantalla (sirve para centrar o alinear a la derecha). */
  readonly ancho: number;
  /** Alto del texto en píxeles de pantalla. */
  readonly alto: number;
  /** Dibuja el texto. Se asigna como `nodo.dibujar` en el árbol de la interfaz. */
  dibujar(matrizMundo: mat4): void;
}

/**
 * Entrada: contexto WebGL2, la FF, la textura del atlas (cargada con NEAREST), la escala entera
 * (2 = cada píxel del atlas ocupa 2×2 píxeles de pantalla) y una función que da el color.
 * Salida: un TextoHUD listo para usarse como dibujador de un nodo.
 * Qué hace: crea el VAO y los buffers del texto. La malla se arma en coordenadas locales con el
 * origen en la esquina superior izquierda del texto; como la cámara de la interfaz tiene y hacia
 * arriba, el texto crece hacia y negativa. El nodo solo tiene que colocarse en esa esquina.
 */
export function crearTextoHUD(
  gl: WebGL2RenderingContext,
  ff: FixedFunction,
  texturaFuente: WebGLTexture,
  escala: number,
  obtenerColor: () => RGBA,
): TextoHUD {
  // Medidas en pantalla: dependen de la escala, por eso se recalculan si esta cambia
  let anchoGlifo = 0;
  let altoGlifo = 0;
  let avance = 0; // distancia de un glifo al siguiente
  function calcularMedidas(): void {
    anchoGlifo = CELDA_W * escala;
    altoGlifo = CELDA_H * escala;
    avance = (CELDA_W + ESPACIADO) * escala;
  }
  calcularMedidas();

  const bufferVertices = gl.createBuffer()!;
  const bufferIndices = gl.createBuffer()!;
  const vao = gl.createVertexArray()!;

  // El VAO recuerda el formato: posición en los primeros 2 floats, UV en los 2 siguientes
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, bufferVertices);
  gl.enableVertexAttribArray(ATTRIB.POSITION);
  gl.vertexAttribPointer(ATTRIB.POSITION, 2, gl.FLOAT, false, BYTES_POR_VERTICE, 0);
  gl.enableVertexAttribArray(ATTRIB.UV);
  gl.vertexAttribPointer(ATTRIB.UV, 2, gl.FLOAT, false, BYTES_POR_VERTICE, DESPLAZAMIENTO_UV);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufferIndices);
  gl.bindVertexArray(null);

  let textoActual: string | null = null;
  let cantidadIndices = 0;
  let ancho = 0;

  function setTexto(texto: string): void {
    if (texto === textoActual) return; // sin cambios: no se toca la GPU
    textoActual = texto;

    // Cada carácter aporta 4 vértices y 6 índices (dos triángulos)
    const vertices = new Float32Array(texto.length * 4 * FLOATS_POR_VERTICE);
    const indices = new Uint16Array(texto.length * 6);

    for (let i = 0; i < texto.length; i++) {
      const [s0, t0, s1, t1] = uvGlifo(texto.charCodeAt(i));
      const izq = i * avance;
      const der = izq + anchoGlifo;
      const arriba = 0;
      const abajo = -altoGlifo;

      vertices.set([
        izq, abajo, s0, t0, // inferior izquierdo
        der, abajo, s1, t0, // inferior derecho
        der, arriba, s1, t1, // superior derecho
        izq, arriba, s0, t1, // superior izquierdo
      ], i * 4 * FLOATS_POR_VERTICE);

      const v = i * 4;
      indices.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, bufferVertices);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
    // El buffer de índices pertenece al VAO: hay que enlazar el VAO antes de subirlo
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufferIndices);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.DYNAMIC_DRAW);
    gl.bindVertexArray(null);

    cantidadIndices = indices.length;
    // El último glifo no lleva espacio a su derecha
    ancho = texto.length > 0 ? texto.length * avance - ESPACIADO * escala : 0;
  }

  function setEscala(nuevaEscala: number): void {
    if (nuevaEscala === escala) return;
    escala = nuevaEscala;
    calcularMedidas();
    // Se fuerza a reconstruir la malla del texto actual con las nuevas medidas
    const texto = textoActual;
    textoActual = null;
    if (texto !== null) setTexto(texto);
  }

  function dibujar(matrizMundo: mat4): void {
    if (cantidadIndices === 0) return;
    ff.setModelMatrix(matrizMundo);
    ff.setColor(obtenerColor());
    usarTextura(gl, texturaFuente);
    gl.bindVertexArray(vao);
    ff.drawElements(gl.TRIANGLES, cantidadIndices, gl.UNSIGNED_SHORT, 0);
  }

  return {
    setTexto,
    setEscala,
    get ancho() { return ancho; },
    get alto() { return altoGlifo; },
    dibujar,
  };
}
