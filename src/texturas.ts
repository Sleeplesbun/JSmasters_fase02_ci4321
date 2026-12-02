// src/texturas.ts
// Creación y carga de texturas para la FixedFunction v1.2.
// La FF nunca crea ni enlaza texturas: solo muestrea la que esté enlazada en TEXTURE_UNIT
// al momento de dibujar. Este módulo se encarga de crearlas, subirlas a la GPU y enlazarlas.

import { TEXTURE_UNIT } from './vendor/ff/ff';

export interface OpcionesTextura {
  // gl.LINEAR (suave, para fotos/materiales) o gl.NEAREST (nítido, para pixel art y fuentes)
  filtro?: number;
  // true: gl.REPEAT (mosaico, UV fuera de [0,1] repiten la imagen). false: gl.CLAMP_TO_EDGE
  repetir?: boolean;
  // true: genera mipmaps (versiones reducidas de la imagen) para que de lejos no "parpadee"
  mipmaps?: boolean;
}

/**
 * Entrada: contexto WebGL2, la textura y las opciones de filtro/repetición.
 * Salida: ninguna.
 * Qué hace: configura cómo se muestrea la textura enlazada actualmente.
 * El MIN_FILTER por defecto de WebGL necesita mipmaps; sin ellos la textura se ve negra,
 * por eso siempre se fija explícitamente.
 */
function configurarMuestreo(gl: WebGL2RenderingContext, opciones: OpcionesTextura): void {
  const filtro = opciones.filtro ?? gl.LINEAR;
  const envoltura = opciones.repetir ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  // Con mipmaps, al alejarse se mezclan los dos niveles más cercanos (filtrado trilineal).
  // MAG_FILTER solo acepta NEAREST o LINEAR, por eso los mipmaps van únicamente en MIN_FILTER.
  const filtroMin = opciones.mipmaps ? gl.LINEAR_MIPMAP_LINEAR : filtro;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filtroMin);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filtro);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, envoltura);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, envoltura);
}

/**
 * Entrada: contexto WebGL2 y un color RGBA con valores en [0, 255].
 * Salida: una textura de 1×1 píxel de ese color.
 * Qué hace: crea una textura mínima. Con blanco (255,255,255,255) la FF calcula
 * texel × color = color, así que los objetos sin imagen se ven exactamente igual que sin texturas.
 */
export function crearTexturaColor(
  gl: WebGL2RenderingContext,
  rgba: [number, number, number, number] = [255, 255, 255, 255],
): WebGLTexture {
  gl.activeTexture(gl.TEXTURE0 + TEXTURE_UNIT);
  const textura = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, textura);
  gl.texImage2D(
    gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba),
  );
  configurarMuestreo(gl, { filtro: gl.NEAREST });
  return textura;
}

/**
 * Entrada: contexto WebGL2, la URL de la imagen y las opciones de muestreo.
 * Salida: la textura, lista para usarse de inmediato.
 * Qué hace: devuelve al instante una textura blanca de 1×1 y, cuando la imagen termina
 * de descargarse, reemplaza su contenido con la imagen real. Así el juego arranca sin
 * esperar (no hace falta async/await en iniciarJuego) y nunca se dibuja una textura vacía.
 */
export function cargarTextura(
  gl: WebGL2RenderingContext,
  url: string,
  opciones: OpcionesTextura = {},
): WebGLTexture {
  const textura = crearTexturaColor(gl, [255, 255, 255, 255]);

  const imagen = new Image();
  imagen.onload = () => {
    gl.activeTexture(gl.TEXTURE0 + TEXTURE_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, textura);
    // Las filas de una imagen empiezan arriba, pero en GL t = 0 es abajo: se voltean al subirla.
    // Es estado global de WebGL, por eso se fija antes de cada subida.
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, imagen);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    if (opciones.mipmaps) gl.generateMipmap(gl.TEXTURE_2D);
    configurarMuestreo(gl, opciones);
  };
  imagen.onerror = () => {
    // Solo ocurre si la ruta está mal: sirve para detectarlo mientras se desarrolla.
    console.error(`No se pudo cargar la textura: ${url}`);
  };
  imagen.src = url;

  return textura;
}

/**
 * Entrada: contexto WebGL2 y la textura a usar.
 * Salida: ninguna.
 * Qué hace: enlaza la textura en la unidad que muestrea la FF. Se llama justo antes de dibujar.
 */
export function usarTextura(gl: WebGL2RenderingContext, textura: WebGLTexture): void {
  gl.activeTexture(gl.TEXTURE0 + TEXTURE_UNIT);
  gl.bindTexture(gl.TEXTURE_2D, textura);
}