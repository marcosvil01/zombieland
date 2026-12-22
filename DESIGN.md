# DESIGN.md — Zombieland

Noche de lluvia, luz de sodio y casi nada en pantalla. La calle manda; la interfaz solo aparece donde ya estás mirando.

| Token | Valor | Uso |
|---|---|---|
| `--noche` | `#0b1416` | fondo, paneles |
| `--hueso` | `#e8e2d0` | texto y cifras |
| `--niebla` | `#9fb0b0` | texto secundario |
| `--sodio` | `#ffb454` | acento: solo el botón principal y lo que pide acción |
| `#a9e8ff` | azul de la caja | luz y flecha de la caja misteriosa, nada más |
| `--sangre` | `#ff6a55` | vida baja y daño |

- **Letra:** Barlow Condensed (OFL), 500 y 700. Nunca menos de 16 px. Cifras tabulares.
- **Dos detalles, no más:** la mira que se abre y se cierra con la puntería real (y hace de aro de recarga), y el borde rojo cuando queda poca vida.
- **Caja misteriosa:** columna de luz azul, flecha con distancia en el borde si no se ve, y una sola frase con lo que hace la E (o cuánto falta).
- **Historia:** el objetivo arriba, las acciones de quien está elegido abajo. Casillas claras: adonde llegas (más tenues, con dos acciones); rojas: donde te verían. El círculo ámbar es siempre ruido. Un botón apagado dice por qué.
- **Sin:** tarjetas, brillos, emojis, minimapa ni barras que no se usen en ese momento.
- **Botones:** 48 px de alto; responden al pasar y al pulsar. `prefers-reduced-motion` quita temblor y fundidos.
- **3D:** objetos con Sculta (`modelos/*.sculta`), colores apagados; lo único saturado es la luz.
