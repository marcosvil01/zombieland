# Modo historia: documento de diseño

**Concepto.** Táctica por turnos desde arriba con un grupo de 2 a 4 supervivientes. El peor enemigo es el ruido: disparar siempre se puede y siempre cuesta algo.

**Bucle.** Mirar dónde están → decidir cuánto ruido te permites → actuar → ver quién lo ha oído → turno de los zombis.

**Tono.** Serio en lo que pasa, con humor seco en lo que dicen. Frases cortas, dos o tres por conversación, siempre saltables.

**Arte.** La misma ciudad, lluvia y luz de sodio del modo zombis. Colores y normas en `DESIGN.md`.

## Referencias
Enlaces para mirar; no se copia nada de ellas.
- [Into the Breach, sobre su interfaz](https://gamedeveloper.com/design/-i-into-the-breach-i-dev-on-ui-design-sacrifice-cool-ideas-for-the-sake-of-clarity-every-time-): renunciar a ideas para que todo se entienda. De aquí sale enseñar las consecuencias antes del clic.
- [Into the Breach, entrevista](https://gamedeveloper.com/game-platforms/road-to-the-igf-subset-games-i-into-the-breach-i-): que cada derrota se sienta culpa tuya. Por eso los golpes no fallan y solo los disparos llevan azar.
- [Dead Season](https://store.steampowered.com/app/2666550/Dead_Season/): turnos y zombis que vienen con el ruido. El más parecido.
- [Urban Strife](https://pcgamer.com/urban-strife-sounds-like-jagged-alliance-2-but-its-infested-with-zombies): la horda se mueve toda a la vez. Aquí también, para que el turno enemigo sea corto.
- [Guía de Aashish Pahwa](https://aashishpahwa.com/bio/guides/make-games-like-this-claude-chatgpt): el orden de trabajo.

## Reglas (misión 1)
Los números están en `shared/tactics.ts`.
- 2 acciones por turno. Andar, 5 casillas por acción; agachado, 3.
- **Ruido:** agachado 2, andar 4, bate 5, botella 10, pistola 20, alarma 25, escopeta 30. El primer paso de Matt cada turno no suena.
- **Zombis:** quietos, atraídos por un ruido (`?`) o persiguiendo (`!`). Te ven a 4 casillas, y solo se comprueba en su turno. Si te pierden, van a donde te vieron.
- **Bate:** nunca falla; doble daño a quien no te ha visto. **Armas de fuego:** de 25 % a 95 % según la distancia.
- **Vigilar:** gasta lo que quede de turno y dispara al primero que se mueva a la vista.
- **Alerta:** sube con lo que suena a 15 o más, y 2 por turno. Al 100 % avisa, y la horda entra dos turnos después por el borde más lejano.
- **Caídos:** 3 turnos para levantarlos. En la misión 1, si alguien muere hay que repetirla.
- **Deshacer:** solo un movimiento que nadie ha oído y que no ha descubierto nada.
- **Guardado:** al empezar cada turno, en el navegador.

## Dificultad, medida con partidas automáticas
`test/bot.ts` juega con tres estilos; 1.000 partidas cada uno. No juega como una persona: sirve para comparar.
- Con señuelos y cuidado: gana el 90 %. A tiros: 83 %. Corriendo y a golpes: 0 %.

## Escenas del capítulo 1, «Cinco noches»
1. **El cruce** (jugable). Matt saca a Shaun de una tienda rodeada.
2. **El almacén.** Medicinas tras una persiana que despierta al barrio.
3. **El parque.** Medicinas o vecinos.
4. **El aparcamiento.** El coche lo tienen los saqueadores.
5. **La última noche.** Ocho turnos y tres finales.

## Todavía no está
Cobertura y saqueadores (misión 4), empujar muebles y barricadas (misión 2), mejoras, refugio, muerte permanente a elegir, modelo propio de Shaun, tutorial y música.
