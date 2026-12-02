// src/audio.ts
// Reproducción de música de fondo respetando las políticas de autoplay del navegador
// (cero errores en consola y sin elementos HTML visibles).

let musica: HTMLAudioElement | null = null;
let iniciada = false;
let silenciada = false;

export function iniciarMusica(ruta = './audio/musica.mp3', volumen = 0.35) {
  musica = new Audio(ruta);
  musica.loop = true;
  musica.volume = volumen;

  const arrancar = () => {
    if (!musica || iniciada) return;
    musica
      .play()
      .then(() => {
        iniciada = true;
        window.removeEventListener('keydown', arrancar);
        window.removeEventListener('pointerdown', arrancar);
      })
      .catch(() => {
        // Si el navegador aún bloquea la reproducción, se reintenta en la próxima interacción
        // sin ensuciar la consola con errores.
      });
  };

  window.addEventListener('keydown', arrancar);
  window.addEventListener('pointerdown', arrancar);
}

export function alternarMusica() {
  if (!musica) return;
  silenciada = !silenciada;
  musica.muted = silenciada;
}