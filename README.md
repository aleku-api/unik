# Unik · Ropa a tu medida

App web para celular: escanea tu cuerpo en 3D con la cámara, diseña tu prenda, recibe recomendaciones de corte y materiales, pruébate distintos estilos en 3D y genera una ficha de confección.

- Escaneo con MediaPipe Pose (todo se procesa en el teléfono; ninguna imagen se guarda ni se envía).
- Modelo 3D paramétrico con Three.js.
- Inclusiva: adaptaciones para silla de ruedas, extremidades ausentes o parciales y prótesis, con lenguaje siempre positivo.

Abrir: https://aleku-api.github.io/unik/

## Créditos
- Cuerpo 3D: malla base, formas y pesos del esqueleto de [MakeHuman](http://www.makehumancommunity.org) (CC0 1.0). `tools/build_body.py` genera `assets/body.bin` a partir de esos datos.
- Fotos de referencia de estilos: imágenes con licencia Creative Commons (CC0, CC BY, CC BY-SA) o dominio público, obtenidas mediante [Openverse](https://openverse.org). El autor y la licencia de cada foto se muestran en la app y están en `assets/styles/credits.json`.
