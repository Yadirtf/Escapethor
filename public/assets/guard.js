/* Red de seguridad para las experiencias 3D: si algo falla al arrancar
   (por ejemplo, el navegador no puede crear el contexto WebGL2), en vez de dejar
   un botón muerto mostramos qué pasó y cómo resolverlo. */
(function () {
  var shown = false;
  function show(detail, force) {
    if (window.etReady && !force) return;
    if (shown) return; shown = true;
    var gl = /webgl|context/i.test(detail || '');
    var box = document.createElement('div');
    box.className = 'et-fail'; box.setAttribute('role', 'alert');
    box.innerHTML =
      '<b>' + (gl ? 'Tu navegador no pudo encender los gráficos 3D.' : 'Algo falló al cargar esta experiencia.') + '</b>' +
      '<p>' + (gl
        ? 'Suele pasar cuando hay muchas pestañas abiertas o la aceleración por hardware está apagada. Cierra algunas pestañas y vuelve a intentarlo. Si sigue igual, abre <code>chrome://gpu</code> y revisa que WebGL2 diga «Hardware accelerated».'
        : 'Recarga la página. Si se repite, avísanos con el detalle de abajo.') + '</p>' +
      '<small>' + String(detail || '').replace(/[<>&]/g, '') + '</small>' +
      '<div class="row"><button type="button" class="et-btn pri">Reintentar</button><a class="et-btn" href="/">Volver al mazo</a></div>';
    box.querySelector('button').onclick = function () { location.reload(); };
    (document.body || document.documentElement).appendChild(box);
  }
  window.etFail = show;
  addEventListener('error', function (e) { if (e && e.message) show(e.message); });
  addEventListener('unhandledrejection', function (e) { var r = e && e.reason; show(r && r.message ? r.message : String(r)); });
  addEventListener('webglcontextlost', function () { show('WebGL context lost', true); }, true);
})();
