// src/geometria.ts
export interface Geometry {
  vertices: Float32Array;
  uvs: Float32Array;
  indices: Uint16Array;
}

// Plano horizontal en Y = 0 (el suelo). uvRepeat permite repetir la textura en mosaico.
export function buildPlane(width: number, depth: number, uvRepeat = 1): Geometry {
  const x = width / 2;
  const z = depth / 2;

  const vertices = new Float32Array([
    -x, 0,  z, // 0: abajo-izq
     x, 0,  z, // 1: abajo-der
     x, 0, -z, // 2: arriba-der
    -x, 0, -z, // 3: arriba-izq
  ]);

  const uvs = new Float32Array([
    0,        0,
    uvRepeat, 0,
    uvRepeat, uvRepeat,
    0,        uvRepeat,
  ]);

  const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);
  return { vertices, uvs, indices };
}

// Quad vertical en el plano XY mirando hacia +Z (para billboards y elementos 2D del HUD).
export function buildQuad(width: number, height: number): Geometry {
  const x = width / 2;
  const y = height / 2;

  const vertices = new Float32Array([
    -x, -y, 0,
     x, -y, 0,
     x,  y, 0,
    -x,  y, 0,
  ]);

  const uvs = new Float32Array([
    0, 0,
    1, 0,
    1, 1,
    0, 1,
  ]);

  const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);
  return { vertices, uvs, indices };
}

// Caja con 24 vértices (4 por cara) para que cada cara tenga su propio mapeo UV sin deformarse.
export function buildBox(w: number, h: number, d: number): Geometry {
  const x = w / 2, y = h / 2, z = d / 2;

  const vertices = new Float32Array([
    // Frente (+Z)
    -x, -y,  z,   x, -y,  z,   x,  y,  z,  -x,  y,  z,
    // Atrás (-Z)
     x, -y, -z,  -x, -y, -z,  -x,  y, -z,   x,  y, -z,
    // Izquierda (-X)
    -x, -y, -z,  -x, -y,  z,  -x,  y,  z,  -x,  y, -z,
    // Derecha (+X)
     x, -y,  z,   x, -y, -z,   x,  y, -z,   x,  y,  z,
    // Arriba (+Y)
    -x,  y,  z,   x,  y,  z,   x,  y, -z,  -x,  y, -z,
    // Abajo (-Y)
    -x, -y, -z,   x, -y, -z,   x, -y,  z,  -x, -y,  z,
  ]);

  const uvs = new Float32Array([
    0, 0,  1, 0,  1, 1,  0, 1, // Frente
    0, 0,  1, 0,  1, 1,  0, 1, // Atrás
    0, 0,  1, 0,  1, 1,  0, 1, // Izquierda
    0, 0,  1, 0,  1, 1,  0, 1, // Derecha
    0, 0,  1, 0,  1, 1,  0, 1, // Arriba
    0, 0,  1, 0,  1, 1,  0, 1, // Abajo
  ]);

  const indices = new Uint16Array([
     0,  1,  2,   0,  2,  3, // Frente
     4,  5,  6,   4,  6,  7, // Atrás
     8,  9, 10,   8, 10, 11, // Izquierda
    12, 13, 14,  12, 14, 15, // Derecha
    16, 17, 18,  16, 18, 19, // Arriba
    20, 21, 22,  20, 22, 23, // Abajo
  ]);

  return { vertices, uvs, indices };
}

// Caja para muros: mismos vértices que buildBox, pero con UV en unidades del mundo a lo largo.
// En las caras laterales, u va de 0 a (largo de esa cara / anchoTile), así la textura se repite
// en mosaico en vez de estirarse en muros largos; v va de 0 (abajo) a 1 (arriba) en toda la altura.
// Arriba y abajo se repite en ambos ejes. Requiere la textura con gl.REPEAT.
export function buildMuro(w: number, h: number, d: number, anchoTile: number): Geometry {
  const caja = buildBox(w, h, d);
  const uw = w / anchoTile; // repeticiones a lo largo de X
  const ud = d / anchoTile; // repeticiones a lo largo de Z

  caja.uvs = new Float32Array([
    0, 0,  uw, 0,  uw, 1,  0, 1, // Frente (+Z): largo en X
    0, 0,  uw, 0,  uw, 1,  0, 1, // Atrás (-Z): largo en X
    0, 0,  ud, 0,  ud, 1,  0, 1, // Izquierda (-X): largo en Z
    0, 0,  ud, 0,  ud, 1,  0, 1, // Derecha (+X): largo en Z
    0, 0,  uw, 0,  uw, ud, 0, ud, // Arriba
    0, 0,  uw, 0,  uw, ud, 0, ud, // Abajo
  ]);
  return caja;
}

// Esfera con coordenadas UV equirectangulares (objetivos, proyectil y skybox esférico si se usa).
export function buildSphere(radius: number, latBands: number, lonBands: number): Geometry {
  const vertices: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let lat = 0; lat <= latBands; lat++) {
    const v = lat / latBands;
    const theta = v * Math.PI;
    const sinTheta = Math.sin(theta);
    const cosTheta = Math.cos(theta);

    for (let lon = 0; lon <= lonBands; lon++) {
      const u = lon / lonBands;
      const phi = u * 2 * Math.PI;
      const sinPhi = Math.sin(phi);
      const cosPhi = Math.cos(phi);

      const x = cosPhi * sinTheta;
      const y = cosTheta;
      const z = sinPhi * sinTheta;

      vertices.push(radius * x, radius * y, radius * z);
      uvs.push(u, 1 - v);
    }
  }

  for (let lat = 0; lat < latBands; lat++) {
    for (let lon = 0; lon < lonBands; lon++) {
      const first = lat * (lonBands + 1) + lon;
      const second = first + lonBands + 1;

      indices.push(first, second, first + 1);
      indices.push(second, second + 1, first + 1);
    }
  }

  return {
    vertices: new Float32Array(vertices),
    uvs: new Float32Array(uvs),
    indices: new Uint16Array(indices),
  };
}


// Cuña/rampa blindada de 8 triángulos: alta atrás (+Z) y afilada al frente (-Z).
export function buildWedge(w: number, h: number, d: number): Geometry {
  const x = w / 2, y = h / 2, z = d / 2;

  const vertices = new Float32Array([
    // Base (-Y)
    -x, -y, -z,   x, -y, -z,   x, -y,  z,  -x, -y,  z,
    // Cara trasera (+Z)
    -x, -y,  z,   x, -y,  z,   x,  y,  z,  -x,  y,  z,
    // Pendiente superior/frontal
    -x, -y, -z,  -x,  y,  z,   x,  y,  z,   x, -y, -z,
    // Triángulo izquierdo (-X)
    -x, -y, -z,  -x, -y,  z,  -x,  y,  z,
    // Triángulo derecho (+X)
     x, -y,  z,   x, -y, -z,   x,  y,  z,
  ]);

  const uvs = new Float32Array([
    0, 0,  1, 0,  1, 1,  0, 1, // Base
    0, 0,  1, 0,  1, 1,  0, 1, // Trasera
    0, 0,  0, 1,  1, 1,  1, 0, // Pendiente
    0, 0,  1, 0,  1, 1,        // Izquierda
    0, 0,  1, 0,  0, 1,        // Derecha
  ]);

  const indices = new Uint16Array([
     0,  1,  2,   0,  2,  3, // Base
     4,  5,  6,   4,  6,  7, // Trasera
     8,  9, 10,   8, 10, 11, // Pendiente
    12, 13, 14,              // Izquierda
    15, 16, 17,              // Derecha
  ]);

  return { vertices, uvs, indices };
}