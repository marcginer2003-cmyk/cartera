# Cartera

Versión para el móvil de la app Cartera. La publica la app del PC.

Todo lo que hay en `datos/` está cifrado con AES-256-GCM: las carteras, con una
contraseña que solo conoce su dueño; los precios, con una clave aparte que también
tiene GitHub Actions para actualizarlos cada día laborable (`nube/actualizar.py`).
Sin la contraseña no se puede ver nada.
