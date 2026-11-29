/**
 * SISTEMA DE ASISTENCIAS Y MENSUALIDADES
 * Base de datos: Google Sheets.
 * Si publicas en Google necesitas además el archivo "Index".
 * Si publicas la página en Hostinger, basta con este archivo.
 *
 * PARA INSTALAR: elige la función "instalar" arriba y presiona ▶ Ejecutar.
 * SI OLVIDAS LA CLAVE: ejecuta la función "restablecerAdmin".
 */

var HOJAS = {
  Jugadores: ['id', 'nombre', 'categoria', 'dorsal', 'nacimiento', 'apoderado', 'telefono', 'cuota', 'becado', 'ingreso', 'baja', 'activo', 'foto'],
  Asistencias: ['id', 'fecha', 'jugadorId', 'estado', 'usuario', 'actualizado'],
  Pagos: ['id', 'jugadorId', 'mes', 'monto', 'cuota', 'fechaPago', 'metodo', 'nota', 'usuario', 'anulado'],
  Usuarios: ['usuario', 'nombre', 'rol', 'sal', 'hash', 'activo', 'debeCambiar'],
  Config: ['clave', 'valor']
};
var COLUMNAS_NUMERO = ['cuota', 'monto'];
var SESION_SEGUNDOS = 21600; // 6 horas sin uso cierra la sesión
var MAX_INTENTOS = 5;
var BLOQUEO_SEGUNDOS = 900; // 15 minutos
var VUELTAS_HASH = 1000;

/* ───────────── Página web ───────────── */
function doGet() {
  try {
    return HtmlService.createHtmlOutputFromFile('Index')
      .setTitle('Asistencias y Mensualidades')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
  } catch (e) { // sin archivo "Index": la página está en Hostinger
    return json_({ ok: true, mensaje: 'Conexión activa. Abre tu sistema desde tu dominio.' });
  }
}

/* Recibe las peticiones de la página publicada en Hostinger */
function doPost(e) {
  var p;
  try {
    var texto = e.postData.contents;
    if (texto.length > 200000) throw new Error('Petición demasiado grande');
    p = JSON.parse(texto);
    if (!p || typeof p.accion !== 'string') throw new Error('Petición incompleta');
  } catch (err) {
    return json_({ ok: false, error: 'Petición no válida.' });
  }
  return json_(api(p.accion, p.token, p.datos));
}
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ───────────── Instalación (solo el dueño de la planilla) ───────────── */
function instalar() {
  soloDueno_();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone('America/Santiago');
  Object.keys(HOJAS).forEach(function (nombre) {
    var cab = HOJAS[nombre];
    var h = ss.getSheetByName(nombre) || ss.insertSheet(nombre);
    if (h.getLastRow() === 0) {
      h.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight('bold').setBackground('#111827').setFontColor('#ffffff');
      h.setFrozenRows(1);
      cab.forEach(function (c, i) {
        h.getRange(2, i + 1, h.getMaxRows() - 1, 1).setNumberFormat(COLUMNAS_NUMERO.indexOf(c) >= 0 ? '0' : '@');
      });
    }
  });
  if (!leer_('Config').length) {
    guardarConfig_({
      nombreClub: 'Mi Club',
      cuota: 20000,
      diaVence: 10,
      inicioCobros: hoy_().slice(0, 7),
      categorias: 'Sub 11, Sub 13, Sub 15, Sub 17, Adultos'
    });
  }
  if (!leer_('Usuarios').length) {
    var clave = claveTemporal_();
    agregar_('Usuarios', nuevoUsuario_('admin', 'Administrador', 'admin', clave));
    Logger.log('✅ INSTALADO.  Usuario: admin   Clave temporal: ' + clave);
    Logger.log('Anota la clave. El sistema te pedirá cambiarla al ingresar.');
  } else {
    Logger.log('✅ Ya estaba instalado. No se cambió ningún dato. Si olvidaste la clave ejecuta "restablecerAdmin".');
  }
}

function restablecerAdmin() {
  soloDueno_();
  var clave = claveTemporal_();
  var u = nuevoUsuario_('admin', 'Administrador', 'admin', clave);
  conBloqueo_(function () {
    if (buscar_('Usuarios', 'usuario', 'admin')) actualizar_('Usuarios', 'usuario', 'admin', u);
    else agregar_('Usuarios', u);
  });
  CacheService.getScriptCache().remove('f_admin');
  Logger.log('Usuario: admin   Nueva clave temporal: ' + clave);
}

function soloDueno_() {
  var activo = Session.getActiveUser().getEmail();
  if (!activo || activo !== Session.getEffectiveUser().getEmail()) {
    throw new Error('Solo el dueño de la planilla puede ejecutar esta función.');
  }
}

/* ───────────── Única puerta de entrada desde la web ───────────── */
function api(accion, token, datos) {
  try {
    datos = datos || {};
    var conocidas = datos._fotos || {}; // fotos que la página ya tiene
    if (accion === 'login') return { ok: true, data: login_(datos) };
    if (accion === 'marca') return { ok: true, data: { nombreClub: config_().nombreClub } };

    var yo = sesion_(token);
    if (!yo) return { ok: false, sesion: false, error: 'Tu sesión terminó. Ingresa nuevamente.' };

    if (accion === 'salir') { CacheService.getScriptCache().remove('s_' + token); return { ok: true, data: {} }; }
    if (accion === 'cambiarClave') return { ok: true, data: conBloqueo_(function () { return cambiarClave_(yo, token, datos); }) };
    if (yo.debeCambiar) {
      if (accion === 'datos') return { ok: true, data: { yo: publico_(yo) } };
      throw new Error('Primero debes cambiar tu clave temporal.');
    }
    if (accion === 'datos') return { ok: true, data: datos_(yo, conocidas) };

    var acciones = {
      asistencia: { fn: guardarAsistencia_, roles: ['admin', 'entrenador'] },
      jugador: { fn: guardarJugador_, roles: ['admin'] },
      estadoJugador: { fn: estadoJugador_, roles: ['admin'] },
      eliminarJugador: { fn: eliminarJugador_, roles: ['admin'] },
      pago: { fn: registrarPago_, roles: ['admin'] },
      anularPago: { fn: anularPago_, roles: ['admin'] },
      config: { fn: cambiarConfig_, roles: ['admin'] },
      crearUsuario: { fn: crearUsuario_, roles: ['admin'] },
      editarUsuario: { fn: editarUsuario_, roles: ['admin'] }
    };
    if (!acciones.hasOwnProperty(accion)) throw new Error('Acción no válida.');
    var a = acciones[accion];
    if (a.roles.indexOf(yo.rol) < 0) throw new Error('No tienes permiso para hacer esto.');
    var extra = conBloqueo_(function () { return a.fn(datos, yo); });
    var res = datos_(yo, conocidas);
    if (extra) res.extra = extra;
    return { ok: true, data: res };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
}

/* ───────────── Seguridad ───────────── */
function hash_(clave, sal) {
  var bytes = Utilities.computeHmacSha256Signature(String(clave), sal);
  var llave = Utilities.newBlob(sal).getBytes();
  for (var i = 1; i < VUELTAS_HASH; i++) bytes = Utilities.computeHmacSha256Signature(bytes, llave);
  return Utilities.base64Encode(bytes);
}
function claveTemporal_() {
  return 'Cl-' + Utilities.getUuid().replace(/-/g, '').slice(0, 9);
}
function nuevoUsuario_(usuario, nombre, rol, clave) {
  var sal = Utilities.getUuid();
  return { usuario: usuario, nombre: nombre, rol: rol, sal: sal, hash: hash_(clave, sal), activo: 'SI', debeCambiar: 'SI' };
}
function login_(d) {
  var usuario = String(d.usuario || '').trim().toLowerCase().slice(0, 30);
  var cache = CacheService.getScriptCache();
  var llaveFallos = 'f_' + usuario;
  var fallos = Number(cache.get(llaveFallos) || 0);
  if (fallos >= MAX_INTENTOS) throw new Error('Demasiados intentos. Espera 15 minutos.');
  var u = buscar_('Usuarios', 'usuario', usuario);
  if (!u || u.activo !== 'SI' || hash_(String(d.clave || ''), u.sal) !== u.hash) {
    cache.put(llaveFallos, String(fallos + 1), BLOQUEO_SEGUNDOS);
    throw new Error('Usuario o clave incorrectos.');
  }
  cache.remove(llaveFallos);
  return { token: abrirSesion_(u) };
}
function abrirSesion_(u) {
  var token = Utilities.getUuid() + Utilities.getUuid();
  CacheService.getScriptCache().put('s_' + token, JSON.stringify({ u: u.usuario, v: u.hash }), SESION_SEGUNDOS);
  return token;
}
function sesion_(token) {
  if (!token || typeof token !== 'string' || token.length > 100) return null;
  var cache = CacheService.getScriptCache();
  var crudo = cache.get('s_' + token);
  if (!crudo) return null;
  var s = JSON.parse(crudo);
  var u = buscar_('Usuarios', 'usuario', s.u);
  if (!u || u.activo !== 'SI' || u.hash !== s.v) return null; // usuario desactivado o clave cambiada
  cache.put('s_' + token, crudo, SESION_SEGUNDOS);
  u.debeCambiar = u.debeCambiar === 'SI';
  return u;
}
function publico_(u) {
  return { usuario: u.usuario, nombre: u.nombre, rol: u.rol, debeCambiar: u.debeCambiar };
}
function validarClave_(c) {
  c = String(c || '');
  if (c.length < 8 || !/[A-Za-z]/.test(c) || !/[0-9]/.test(c)) throw new Error('La clave debe tener mínimo 8 caracteres, con letras y números.');
  if (c.length > 100) throw new Error('La clave es demasiado larga.');
  return c;
}
function cambiarClave_(yo, token, d) {
  if (hash_(String(d.actual || ''), yo.sal) !== yo.hash) throw new Error('La clave actual no es correcta.');
  var nueva = validarClave_(d.nueva);
  if (nueva === d.actual) throw new Error('La clave nueva debe ser distinta.');
  var sal = Utilities.getUuid();
  var h = hash_(nueva, sal);
  actualizar_('Usuarios', 'usuario', yo.usuario, { sal: sal, hash: h, debeCambiar: 'NO' });
  CacheService.getScriptCache().remove('s_' + token);
  return { token: abrirSesion_({ usuario: yo.usuario, hash: h }) };
}

/* ───────────── Lectura de datos ───────────── */
function datos_(yo, conocidas) {
  var admin = yo.rol === 'admin';
  var desde = Utilities.formatDate(new Date(Date.now() - 400 * 86400000), zona_(), 'yyyy-MM-dd');
  var res = {
    yo: publico_(yo),
    hoy: hoy_(),
    config: config_(),
    jugadores: leer_('Jugadores').map(function (j) {
      j.activo = j.activo !== 'NO';
      j.becado = j.becado === 'SI';
      if (j.foto) { // si la página ya tiene esta foto, no se vuelve a enviar
        j.fotoVer = j.foto.length + ':' + j.foto.slice(-24);
        if (conocidas && conocidas[j.id] === j.fotoVer) delete j.foto;
      }
      j.cuota = j.cuota === '' ? '' : Number(j.cuota);
      if (!admin) { delete j.cuota; delete j.becado; }
      return j;
    }),
    asistencias: leer_('Asistencias').filter(function (a) { return a.estado && a.fecha >= desde; })
      .map(function (a) { return [a.fecha, a.jugadorId, a.estado]; }),
    pagos: [],
    usuarios: []
  };
  if (admin) {
    res.pagos = leer_('Pagos').filter(function (p) { return p.anulado !== 'SI'; }).map(function (p) {
      p.monto = Number(p.monto); p.cuota = Number(p.cuota); delete p.anulado; return p;
    });
    res.usuarios = leer_('Usuarios').map(function (u) {
      return { usuario: u.usuario, nombre: u.nombre, rol: u.rol, activo: u.activo === 'SI' };
    });
  }
  return res;
}
function config_() {
  var c = { nombreClub: 'Mi Club', cuota: 0, diaVence: 10, inicioCobros: hoy_().slice(0, 7), categorias: 'General' };
  leer_('Config').forEach(function (f) { c[f.clave] = f.valor; });
  c.cuota = Number(c.cuota); c.diaVence = Number(c.diaVence);
  return c;
}

/* ───────────── Jugadores ───────────── */
function guardarJugador_(d) {
  var j = {
    nombre: texto_(d.nombre, 80), categoria: texto_(d.categoria, 40), dorsal: texto_(d.dorsal, 4),
    nacimiento: d.nacimiento ? fecha_(d.nacimiento) : '', apoderado: texto_(d.apoderado, 80),
    telefono: String(d.telefono || '').replace(/[^0-9+ ]/g, '').slice(0, 20),
    cuota: d.cuota === '' || d.cuota == null ? '' : entero_(d.cuota, 0, 100000000, 'Cuota'),
    becado: d.becado ? 'SI' : 'NO', ingreso: fecha_(d.ingreso || hoy_())
  };
  if (!j.nombre) throw new Error('Escribe el nombre del jugador.');
  if (!j.categoria) throw new Error('Elige una categoría.');
  if (d.foto !== undefined) { // solo se cambia la foto si viene en el envío
    var foto = String(d.foto || '');
    if (foto && (foto.length > 48000 || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(foto))) throw new Error('La foto no es válida.');
    j.foto = foto;
  }
  if (d.id) {
    if (!actualizar_('Jugadores', 'id', d.id, j)) throw new Error('Jugador no encontrado.');
  } else {
    j.id = 'J' + Utilities.getUuid().slice(0, 12);
    j.activo = 'SI'; j.baja = ''; j.foto = j.foto || '';
    agregar_('Jugadores', j);
  }
}
function estadoJugador_(d) {
  var cambios = d.activo ? { activo: 'SI', baja: '' } : { activo: 'NO', baja: hoy_() };
  if (!actualizar_('Jugadores', 'id', d.id, cambios)) throw new Error('Jugador no encontrado.');
}
function eliminarJugador_(d) {
  var usa = function (hoja) { return leer_(hoja).some(function (f) { return f.jugadorId === d.id; }); };
  if (usa('Pagos') || usa('Asistencias')) throw new Error('Este jugador tiene historial. Usa "Desactivar" para no perder datos.');
  var h = hoja_('Jugadores');
  var fila = leer_('Jugadores').map(function (j) { return j.id; }).indexOf(d.id);
  if (fila < 0) throw new Error('Jugador no encontrado.');
  h.deleteRow(fila + 2);
}

/* ───────────── Asistencias ───────────── */
function guardarAsistencia_(d, yo) {
  var f = fecha_(d.fecha);
  if (f > hoy_()) throw new Error('No puedes registrar asistencia en una fecha futura.');
  var marcas = d.marcas || {};
  var validos = {};
  leer_('Jugadores').forEach(function (j) { validos[j.id] = true; });
  var h = hoja_('Asistencias'), cab = HOJAS.Asistencias;
  var filas = leer_('Asistencias');
  var indice = {};
  filas.forEach(function (a, i) { indice[a.id] = i; });
  var ahora = Utilities.formatDate(new Date(), zona_(), 'yyyy-MM-dd HH:mm');
  var cambio = false, nuevas = [];
  Object.keys(marcas).forEach(function (jid) {
    var e = marcas[jid];
    if (!validos[jid] || ['P', 'A', 'J', ''].indexOf(e) < 0) throw new Error('Datos de asistencia no válidos.');
    var id = f + '_' + jid;
    var reg = { id: id, fecha: f, jugadorId: jid, estado: e, usuario: yo.usuario, actualizado: ahora };
    if (indice.hasOwnProperty(id)) {
      if (filas[indice[id]].estado !== e) { filas[indice[id]] = reg; cambio = true; }
    } else if (e) nuevas.push(reg);
  });
  var aFila = function (r) { return cab.map(function (c) { return seguro_(r[c]); }); };
  if (cambio) h.getRange(2, 1, filas.length, cab.length).setValues(filas.map(aFila));
  if (nuevas.length) escribirAlFinal_(h, nuevas.map(aFila), cab);
}

/* ───────────── Pagos ───────────── */
function registrarPago_(d, yo) {
  var j = buscar_('Jugadores', 'id', d.jugadorId);
  if (!j) throw new Error('Jugador no encontrado.');
  var mes = mes_(d.mes), c = config_();
  if (mes < c.inicioCobros || mes < j.ingreso.slice(0, 7) || (j.baja && mes > j.baja.slice(0, 7))) {
    throw new Error('Ese mes no corresponde cobrarlo a este jugador.');
  }
  var previos = leer_('Pagos').filter(function (p) { return p.jugadorId === j.id && p.mes === mes && p.anulado !== 'SI'; });
  var cuota = previos.length ? Number(previos[0].cuota) : (j.becado === 'SI' ? 0 : (j.cuota === '' ? c.cuota : Number(j.cuota)));
  var pagado = previos.reduce(function (s, p) { return s + Number(p.monto); }, 0);
  var saldo = cuota - pagado;
  if (saldo <= 0) throw new Error('Ese mes ya está pagado o el jugador está exento.');
  var monto = entero_(d.monto, 1, saldo, 'Monto (máximo ' + saldo + ')');
  var fp = fecha_(d.fechaPago || hoy_());
  if (fp > hoy_()) throw new Error('La fecha de pago no puede ser futura.');
  agregar_('Pagos', {
    id: 'P' + Utilities.getUuid().slice(0, 12), jugadorId: j.id, mes: mes, monto: monto, cuota: cuota,
    fechaPago: fp, metodo: texto_(d.metodo, 30), nota: texto_(d.nota, 150), usuario: yo.usuario, anulado: 'NO'
  });
}
function anularPago_(d, yo) {
  var p = buscar_('Pagos', 'id', d.id);
  if (!p || p.anulado === 'SI') throw new Error('Pago no encontrado.');
  var nota = (p.nota + ' [Anulado por ' + yo.usuario + ' el ' + hoy_() + ']').trim();
  actualizar_('Pagos', 'id', d.id, { anulado: 'SI', nota: nota });
}

/* ───────────── Ajustes y usuarios ───────────── */
function cambiarConfig_(d) {
  var cats = String(d.categorias || '').split(',').map(function (x) { return texto_(x, 40); }).filter(String);
  if (!cats.length) throw new Error('Escribe al menos una categoría.');
  var nombre = texto_(d.nombreClub, 60);
  if (!nombre) throw new Error('Escribe el nombre del club.');
  guardarConfig_({
    nombreClub: nombre, cuota: entero_(d.cuota, 0, 100000000, 'Cuota'),
    diaVence: entero_(d.diaVence, 1, 28, 'Día de vencimiento'),
    inicioCobros: mes_(d.inicioCobros), categorias: cats.join(', ')
  });
}
function guardarConfig_(obj) {
  Object.keys(obj).forEach(function (k) {
    if (!actualizar_('Config', 'clave', k, { valor: obj[k] })) agregar_('Config', { clave: k, valor: obj[k] });
  });
}
function crearUsuario_(d) {
  var usuario = String(d.usuario || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) throw new Error('Usuario: 3 a 30 letras o números, sin espacios.');
  if (buscar_('Usuarios', 'usuario', usuario)) throw new Error('Ese usuario ya existe.');
  var rol = d.rol === 'admin' ? 'admin' : 'entrenador';
  var clave = claveTemporal_();
  agregar_('Usuarios', nuevoUsuario_(usuario, texto_(d.nombre, 60) || usuario, rol, clave));
  return { usuario: usuario, clave: clave };
}
function editarUsuario_(d, yo) {
  var u = buscar_('Usuarios', 'usuario', d.usuario);
  if (!u) throw new Error('Usuario no encontrado.');
  if (u.usuario === yo.usuario) throw new Error('No puedes modificar tu propia cuenta desde aquí.');
  if (d.operacion === 'clave') {
    var clave = claveTemporal_(), sal = Utilities.getUuid();
    actualizar_('Usuarios', 'usuario', u.usuario, { sal: sal, hash: hash_(clave, sal), debeCambiar: 'SI' });
    CacheService.getScriptCache().remove('f_' + u.usuario);
    return { usuario: u.usuario, clave: clave };
  }
  actualizar_('Usuarios', 'usuario', u.usuario, { activo: d.activo ? 'SI' : 'NO' });
}

/* ───────────── Ayudantes de la planilla ───────────── */
function hoja_(nombre) {
  var h = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nombre);
  if (!h) throw new Error('Falta la hoja "' + nombre + '". Ejecuta la función "instalar".');
  return h;
}
function zona_() { return SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(); }
function hoy_() { return Utilities.formatDate(new Date(), zona_(), 'yyyy-MM-dd'); }
function leer_(nombre) {
  var h = hoja_(nombre), cab = HOJAS[nombre], n = h.getLastRow() - 1;
  if (n < 1) return [];
  var zona = zona_();
  return h.getRange(2, 1, n, cab.length).getValues().map(function (fila) {
    var o = {};
    cab.forEach(function (c, i) {
      var v = fila[i];
      // Por si alguien edita la planilla a mano y Sheets convierte el texto en fecha
      if (v instanceof Date) v = Utilities.formatDate(v, zona, c === 'mes' || c === 'inicioCobros' ? 'yyyy-MM' : 'yyyy-MM-dd');
      o[c] = String(v);
    });
    return o;
  });
}
function buscar_(nombre, campo, valor) {
  return leer_(nombre).filter(function (f) { return f[campo] === String(valor); })[0] || null;
}
function seguro_(v) { // evita que un texto se ejecute como fórmula
  if (typeof v === 'string' && /^[=+\-@]/.test(v)) return "'" + v;
  return v == null ? '' : v;
}
function escribirAlFinal_(h, valores, cab) {
  var inicio = h.getLastRow() + 1, faltan = inicio + valores.length - 1 - h.getMaxRows();
  if (faltan > 0) h.insertRowsAfter(h.getMaxRows(), faltan + 200);
  cab.forEach(function (c, i) {
    h.getRange(inicio, i + 1, valores.length, 1).setNumberFormat(COLUMNAS_NUMERO.indexOf(c) >= 0 ? '0' : '@');
  });
  h.getRange(inicio, 1, valores.length, cab.length).setValues(valores);
}
function agregar_(nombre, obj) {
  var cab = HOJAS[nombre];
  escribirAlFinal_(hoja_(nombre), [cab.map(function (c) { return seguro_(obj[c]); })], cab);
}
function actualizar_(nombre, campo, valor, cambios) {
  var filas = leer_(nombre), cab = HOJAS[nombre];
  for (var i = 0; i < filas.length; i++) {
    if (filas[i][campo] === String(valor)) {
      var f = filas[i];
      Object.keys(cambios).forEach(function (k) { f[k] = cambios[k]; });
      hoja_(nombre).getRange(i + 2, 1, 1, cab.length).setValues([cab.map(function (c) { return seguro_(f[c]); })]);
      return true;
    }
  }
  return false;
}
function conBloqueo_(fn) { // evita que dos personas graben al mismo tiempo
  var l = LockService.getScriptLock();
  l.waitLock(20000);
  try { var r = fn(); SpreadsheetApp.flush(); return r; } finally { l.releaseLock(); }
}

/* ───────────── Validaciones ───────────── */
function texto_(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max); }
function fecha_(v) {
  var s = String(v || '');
  var d = new Date(s + 'T12:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(d) || d.toISOString().slice(0, 10) !== s) throw new Error('Fecha no válida.');
  return s;
}
function mes_(v) {
  var s = String(v || '');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(s)) throw new Error('Mes no válido.');
  return s;
}
function entero_(v, min, max, nombre) {
  var n = Number(v);
  if (v === '' || v == null || !isFinite(n) || Math.floor(n) !== n || n < min || n > max) throw new Error(nombre + ': valor no válido.');
  return n;
}
