# Fase 02: Movilidad e interfaces

Juego de tanques en 3D con estética cyberpunk, hecho con WebGL2 y TypeScript para Computación Gráfica I (CI4321). Todo se dibuja con el módulo FixedFunction v1.2 del curso, incluida la interfaz.

## Integrantes

- Daniela Villalobos
- Enrique Thiers

## Cómo correrlo

Necesitas [Node.js](https://nodejs.org) 20.19 o más reciente.

1. Abre una terminal dentro de la carpeta del proyecto.
2. Instala las dependencias (solo la primera vez):

   ```
   npm install
   ```

3. Inicia el juego:

   ```
   npm run dev
   ```

4. Abre en el navegador la dirección que aparece en la terminal (normalmente `http://localhost:5173`).

## Controles

| Tecla | Qué hace |
|---|---|
| W / S | Avanza / retrocede el tanque |
| A / D | Gira la base del tanque a la izquierda / derecha |
| ← → | Gira la torreta a la izquierda / derecha |
| ↑ ↓ | Sube / baja el cañón (entre 5° y 85°) |
| 1, 2, 3 | Elige el nivel de fuerza del disparo |
| F | Pasa al siguiente nivel de fuerza (1 → 2 → 3 → 1) |
| Espacio | Dispara (solo si la bala está disponible en el cañón) |
| C | Cambia de cámara: tercera persona → cenital → primera persona |
| V | Cambia el color del tanque |
| L | Enciende / apaga el puntero láser que muestra la trayectoria |
| M | Enciende / apaga la música |
| R | Reinicia el juego |

Si el tanque sale del terreno, cae por gravedad y el juego se reinicia.

## Créditos

- **FixedFunction v1.2**: módulo del curso, del repositorio [computer-graphics-usb](https://github.com/jorge-codes/computer-graphics-usb).
- **Fuente**: *BoldPixels Font by Yūki (@YukiPixels)*, licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Disponible en [yukipixels.itch.io/boldpixels](https://yukipixels.itch.io/boldpixels).
- **Texturas y sprites** (suelo, muros, cajas, blindaje, palmeras, arbustos y cielo): creados por el equipo con el script `herramientas/generar_texturas.py` (Python, NumPy y Pillow). Para volver a generarlas: `python herramientas/generar_texturas.py src/assets/texturas`.
- **Música** (`public/audio/arasaka.mp3`): COMPLETAR con el nombre de la canción, el autor y el enlace.
