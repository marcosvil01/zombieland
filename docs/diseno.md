# Zombieland 3D: diseño

**Qué es:** supervivencia zombi en el navegador, en 3D y vista desde arriba (cámara a unos 55°). Sustituye al juego 2D de Phaser, que sigue en `master` y en producción hasta que Marcos apruebe el cambio.

**Lo primero:** que disparar sea divertido. Si eso falla, el resto no importa.

## Decisiones
| Tema | Decisión | Descartado |
|---|---|---|
| Cámara | Desde arriba, inclinada | Primera y tercera persona (Marcos) |
| Motor | Three.js + TypeScript + Vite | Seguir con Phaser |
| Personajes | Modelos CC0 con esqueleto, retocados en Blender por script | Modelarlos a mano: animar es lo caro |
| Objetos rígidos | Sculta (antes Forma) → `.glb` | Blender para todo: gasta más |
| Lógica | `shared/sim.ts`, pura, igual en navegador y servidor | Lógica en el cliente (el juego viejo no compartía zombis) |
| Física | Círculos y cajas en 2D | Motor de física: no hace falta |

## Disparo
- Ratón apunta; clic derecho cierra la mira y frena al jugador. Correr y disparar la abren.
- Retroceso, casquillos, fogonazo, recarga interrumpible y munición por arma.
- Las balas chocan con paredes y coches. Tiro centrado = crítico. Los impactos empujan.
- Cada disparo hace ruido: los zombis cercanos van a investigarlo.

## Zombis
Caminante, corredor y bruto. Oyen, ven con línea de visión y rodean obstáculos.

## Modo zombis
- **Puntos:** 10 por acertar, 60 por baja, 100 si es crítica, 130 con el bate. Se empieza con 500. Ver también «Ritmo».
- **Caja misteriosa:** 950 puntos. Sortea un arma que no lleves; tienes 9 s para cogerla o dejarla. Tras 3-6 usos se va a otro de sus 9 sitios.
- **Armas:** dos huecos y el bate. Pistola de salida; en la caja, 9 más (`WEAPONS` en `shared/sim.ts`, con su probabilidad en `odds`).
- **Oleadas:** cada una trae más zombis y un 13 % más duros. Aparecen fuera de la vista, y quien queda lejos reaparece cerca.
- **Ciudad:** 216 × 168 m, 16 manzanas (casas, almacenes, aparcamientos, parques), con semilla fija en `shared/map.ts`. La pantalla monta solo los trozos a menos de 30 m y los suelta a 38 m.

## Ritmo (2026-12-22)
- Medido antes: entre el 35 y el 55 % del tiempo sin zombis cerca, y retroceder disparando bastaba para no recibir golpes.
- Ahora los zombis salen a 16-23 m, van siempre a por ti y son más rápidos cada oleada.
- **Espacio** esquiva (0,24 s sin que te toquen, una cada 1,1 s). **Q** aparta con el bate sin soltar el arma; apenas hace daño.
- La vida vuelve sola a los 4 s sin golpes, pero cada golpe duele más.
- Diez bajas seguidas doblan los puntos. Hasta dos premios por oleada: furia, puntos dobles, zona limpia y munición.

## Entregas
1. **Disparo** (hecho).
2. **Modo zombis** (hecho): ciudad por zonas, puntos, caja misteriosa y 11 armas.
3. **Modo historia** (misión 1 jugable, con piezas provisionales): ver `docs/historia.md`.
4. **Multijugador:** 1-4, servidor con la misma simulación. Todo mensaje se valida y se limita.
5. **Móvil.**

## No queremos
Pantalla llena de barras, sprites de estilos mezclados, lógica fiada al cliente ni recursos sin licencia clara (`CREDITOS.md`).

## Medidas
60 FPS con 60 zombis en el PC de Marcos; menos de 200 draw calls; `npm test` y `npm run build` en verde.
