# Zombieland

Supervivencia zombi en 3D vista desde arriba, en el navegador, con ratón y teclado. Three.js, TypeScript y Vite.

```
npm install
npm run dev      # jugar en local
npm test         # reglas del juego
npm run build    # versión para publicar, en dist/
```

- `shared/`: mapa y reglas, sin nada de pantalla. Un jugador; el multijugador del juego anterior sigue en el historial de git.
- `src/`: lo que se ve y se oye.
- `modelos/`: objetos 3D como código (Sculta). Para regenerar uno:
  `npx -y -p sculta-3d@0.4.7 sculta eval --scene --out public/modelos/coche.glb modelos/coche.sculta`
- `Dockerfile`, `docker-compose.yml` y `nginx.conf`: la web publicada en https://zombieland.mvasl.net
- `docs/diseno.md`: qué se está construyendo y en qué orden. `DESIGN.md`: aspecto de la interfaz.
- `CREDITOS.md`: licencias.
