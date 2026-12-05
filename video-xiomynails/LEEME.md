# Video promocional Xiomy’nails

- `Xiomynails_video_promocional.mp4` – video final (1080x1920, 37,5 s, con música original).
- `Xiomynails_video_sin_musica.mp4` – mismo video sin audio, para ponerle un audio de moda en Instagram/TikTok.

## Cómo cambiar textos, precios o fotos
1. Precios y nombres de los trabajos: editar las listas `photos` y `prices` en `index.html`.
2. Fotos nuevas: ponerlas en `originales/` (nombre `0N-nombre.jpg`) y correr `python3 prep_images.py`.
3. Volver a generar:
   ```
   python3 make_music.py
   node render.cjs video-sin-audio.mp4
   ffmpeg -i video-sin-audio.mp4 -i musica.wav -c:v copy -c:a aac -b:a 192k -shortest Xiomynails_video_promocional.mp4
   ```
