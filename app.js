var WORKER = "https://radar-bridge.miguelcidyevenes.workers.dev";
var RADIO_NM = 54;
var ALT_MAX = 18000;

var AEROPUERTOS = {
  SCEL: {
    nombreCorto: "Santiago (SCL)",
    codigo: "SCEL",
    lat: -33.3930,
    lon: -70.7858,
    elevacionFt: 1555,
    umbralAproxFt: 5500,
    umbralFinalFt: 4500
  },
  SCFA: {
    nombreCorto: "Antofagasta (ANF)",
    codigo: "SCFA",
    lat: -23.4445,
    lon: -70.4451,
    elevacionFt: 455,
    umbralAproxFt: 4800,
    umbralFinalFt: 3500
  },
  SCIE: {
    nombreCorto: "Concepción (CCP)",
    codigo: "SCIE",
    lat: -36.7727,
    lon: -73.0631,
    elevacionFt: 26,
    umbralAproxFt: 4500,
    umbralFinalFt: 3000
  },
  SCTE: {
    nombreCorto: "Puerto Montt (PMC)",
    codigo: "SCTE",
    lat: -41.4389,
    lon: -73.0940,
    elevacionFt: 294,
    umbralAproxFt: 4500,
    umbralFinalFt: 3200
  },
  SCCI: {
    nombreCorto: "Punta Arenas (PUQ)",
    codigo: "SCCI",
    lat: -53.0026,
    lon: -70.8546,
    elevacionFt: 139,
    umbralAproxFt: 4500,
    umbralFinalFt: 3000
  }
};

var aptActual = AEROPUERTOS.SCEL;

var AEROLINEAS = {
  LAN: "LATAM Airlines", LXP: "LATAM Express", LPE: "LATAM Perú",
  LAE: "LATAM Cargo", TAM: "LATAM Brasil", SKU: "SKY Airline",
  SKX: "SKY Perú", JAT: "JetSMART", JES: "JetSMART Arg",
  JAP: "JetSMART Perú", DAP: "Aerovías DAP", ARG: "Aerolíneas Arg",
  AVA: "Avianca", CMP: "Copa Airlines", AAL: "American",
  DAL: "Delta", UAL: "United", IBE: "Iberia",
  AFR: "Air France", KLM: "KLM", BAW: "British Airways",
  LVL: "LEVEL", QFA: "Qantas", AZU: "Azul",
  GLO: "GOL", BOA: "BoA", FACH: "FACH"
};

var MODELOS = {
  A319: "Airbus A319", A320: "Airbus A320", A20N: "Airbus A320neo",
  A321: "Airbus A321", A21N: "Airbus A321neo", B738: "Boeing 737-800",
  B38M: "Boeing 737 MAX", B763: "Boeing 767-300", B77W: "Boeing 777-300",
  B788: "Boeing 787-8", B789: "Boeing 787-9", A359: "Airbus A350-900",
  E190: "Embraer E190", C172: "Cessna 172", DHC6: "Twin Otter"
};

var audioOn = false;
var audioCtx = null;
var notificados = new Set();
var hexSeleccionado = null;
var ultimosArr = [];
var ultimosDep = [];
var cacheRutas = new Map();
var rutasEnCurso = new Set();

function cambiarAeropuerto() {
  var sel = document.getElementById("select-aeropuerto").value;
  aptActual = AEROPUERTOS[sel] || AEROPUERTOS.SCEL;
  document.getElementById("label-centro").textContent = aptActual.codigo;
  hexSeleccionado = null;
  notificados.clear();
  ultimosArr = [];
  ultimosDep = [];
  document.getElementById("estado").textContent = "Conectando...";
  document.getElementById("capa-aviones").innerHTML = "";
  document.getElementById("list-arr").innerHTML =
    '<div class="vacio">Buscando llegadas en ' + aptActual.nombreCorto + '...</div>';
  document.getElementById("list-dep").innerHTML =
    '<div class="vacio">Buscando salidas en ' + aptActual.nombreCorto + '...</div>';
  actualizar();
}

function seleccionarVuelo(hex) {
  hexSeleccionado = (hexSeleccionado === hex) ? null : hex;
  renderizarTodo();
  if (hexSeleccionado) {
    var box = document.getElementById("radar-contenedor");
    if (box && box.scrollIntoView) {
      box.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }
}

async function buscarRutaVuelo(callsign) {
  if (!callsign || callsign.length < 4 || callsign.indexOf("CC-") === 0) return;
  if (cacheRutas.has(callsign) || rutasEnCurso.has(callsign)) return;

  rutasEnCurso.add(callsign);
  try {
    var res = await fetch("https://api.adsbdb.com/v0/callsign/" + callsign);
    if (res.ok) {
      var json = await res.json();
      var r = (json && json.response) ? json.response.flightroute : null;
      if (r && (r.origin || r.destination)) {
        var orig = "Origen desc.";
        if (r.origin) {
          var cityO = r.origin.municipality || r.origin.name || "";
          var codeO = r.origin.iata_code || r.origin.icao_code || "";
          orig = cityO + " (" + codeO + ")";
        }
        var dest = "Destino desc.";
        if (r.destination) {
          var cityD = r.destination.municipality || r.destination.name || "";
          var codeD = r.destination.iata_code || r.destination.icao_code || "";
          dest = cityD + " (" + codeD + ")";
        }
        var aero = (r.airline && r.airline.name) ? r.airline.name : null;
        cacheRutas.set(callsign, { orig: orig, dest: dest, aero: aero });
        renderizarTodo();
      } else {
        cacheRutas.set(callsign, null);
      }
    }
  } catch (e) {
  } finally {
    rutasEnCurso.delete(callsign);
  }
}

function alternarAudio() {
  var btn = document.getElementById("btn-audio");
  audioOn = !audioOn;
  if (audioOn) {
    if (!audioCtx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AC();
    }
    if (audioCtx.state === "suspended") audioCtx.resume();
    btn.textContent = "🔊 Alerta ON";
    btn.classList.add("activo");
    sonarChime();
  } else {
    btn.textContent = "🔇 Alerta";
    btn.classList.remove("activo");
  }
}

function sonarChime() {
  if (!audioOn || !audioCtx) return;
  var t = audioCtx.currentTime;
  [880, 659].forEach(function(f, i) {
    var osc = audioCtx.createOscillator();
    var g = audioCtx.createGain();
    osc.frequency.setValueAtTime(f, t + i * 0.22);
    g.gain.setValueAtTime(0.2, t + i * 0.22);
    g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.22 + 0.35);
    osc.connect(g);
    g.connect(audioCtx.destination);
    osc.start(t + i * 0.22);
    osc.stop(t + i * 0.22 + 0.35);
  });
}

function coordsAKm(lat, lon) {
  var dy = -(lat - aptActual.lat) * 111.32;
  var dx = (lon - aptActual.lon) * 111.32 * Math.cos(aptActual.lat * Math.PI / 180);
  var dist = Math.sqrt(dx * dx + dy * dy);
  return { dx: dx, dy: dy, dist: dist };
}

function getAero(vuelo, rutaInfo) {
  if (rutaInfo && rutaInfo.aero) return rutaInfo.aero;
  var p = vuelo.slice(0, 3).toUpperCase();
  if (AEROLINEAS[p]) return AEROLINEAS[p];
  if (vuelo.indexOf("CC-") === 0) return "Aviación Civil";
  return "Vuelo Privado";
}

function mapear(a, esArr) {
  var pos = coordsAKm(a.lat, a.lon);
  var tierra = a.alt_baro === "ground";
  var alt = tierra ? aptActual.elevacionFt : a.alt_baro;
  var vuelo = (a.flight || a.r || "SIN ID").trim();
  var mod = a.t ? (MODELOS[a.t.toUpperCase()] || a.t) : "Aeronave";
  var rutaInfo = cacheRutas.get(vuelo);

  if (!cacheRutas.has(vuelo)) {
    buscarRutaVuelo(vuelo);
  }

  var origen = rutaInfo ? rutaInfo.orig : (esArr ? "En ruta" : aptActual.nombreCorto);
  var destino = rutaInfo ? rutaInfo.dest : (esArr ? aptActual.nombreCorto : "En ascenso");

  return {
    hex: a.hex,
    dx: pos.dx,
    dy: pos.dy,
    dist: pos.dist,
    rumbo: a.track || 0,
    vuelo: vuelo,
    aero: getAero(vuelo, rutaInfo),
    origen: origen,
    destino: destino,
    mod: mod,
    mat: a.r || "",
    tierra: tierra,
    vel: Math.round(a.gs || 0),
    alt: alt,
    altM: Math.round(alt * 0.3048),
    vs: a.baro_rate || 0
  };
}

function dibujarRadar(lista, colorTipo) {
  var html = "";
  lista.forEach(function(v) {
    if (v.dist > 105) return;
    var sel = (v.hex === hexSeleccionado);
    var col = colorTipo;
    if (sel) col = "#38bdf8";
    else if (v.tierra) col = "#a855f7";
    else if (colorTipo === "#22c55e" && v.dist < 15 && v.alt < aptActual.umbralFinalFt) col = "#ef4444";

    var escala = sel ? 1.5 : 1;

    // Vector de proyección a 1 minuto (1 nudo = 1.852 km/h -> km en 1 min = vel * 1.852 / 60)
    var kmEn1Min = (v.vel * 1.852) / 60;
    var rad = (v.rumbo * Math.PI) / 180;
    var px = Math.sin(rad) * kmEn1Min;
    var py = -Math.cos(rad) * kmEn1Min;

    html += '<g transform="translate(' + v.dx.toFixed(1) + ',' + v.dy.toFixed(1) + ')" style="cursor:pointer" onclick="seleccionarVuelo(\'' + v.hex + '\')">';

    // Línea de trayectoria proyectada (1 minuto)
    if (v.vel > 20) {
      html += '<line x1="0" y1="0" x2="' + px.toFixed(1) + '" y2="' + py.toFixed(1) + '" stroke="' + col + '" stroke-width="' + (sel ? '1.1' : '0.7') + '" stroke-dasharray="1.5,1.5" opacity="' + (sel ? '0.95' : '0.65') + '" />';
      html += '<circle cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="' + (sel ? '1.2' : '0.8') + '" fill="' + col + '" opacity="0.8" />';
    }

    if (sel) {
      html += '<circle cx="0" cy="0" r="8" fill="none" stroke="#38bdf8" stroke-width="1.2" class="anillo-pulso" />';
      html += '<circle cx="0" cy="0" r="7" fill="rgba(56,189,248,0.18)" stroke="#38bdf8" stroke-width="0.8" />';
    }

    html += '<polygon points="0,-4.5 3.2,3.2 0,1.5 -3.2,3.2" fill="' + col + '" transform="rotate(' + v.rumbo + ') scale(' + escala + ')" />';
    html += '<text x="5" y="2" fill="' + (sel ? '#38bdf8' : '#f8fafc') + '" font-size="' + (sel ? '6.8' : '5.5') + '" font-weight="bold">' + v.vuelo + '</text>';
    html += '</g>';
  });
  return html;
}

function renderizarTodo() {
  var arrOrd = ultimosArr.slice().sort(function(a, b) {
    return a.hex === hexSeleccionado ? 1 : -1;
  });
  var depOrd = ultimosDep.slice().sort(function(a, b) {
    return a.hex === hexSeleccionado ? 1 : -1;
  });

  document.getElementById("capa-aviones").innerHTML =
    dibujarRadar(arrOrd, "#22c55e") + dibujarRadar(depOrd, "#f59e0b");

  document.getElementById("cnt-arr").textContent = ultimosArr.length;
  document.getElementById("cnt-dep").textContent = ultimosDep.length;

  var listArr = document.getElementById("list-arr");
  if (ultimosArr.length === 0) {
    listArr.innerHTML = '<div class="vacio">Sin vuelos en aproximación</div>';
  } else {
    listArr.innerHTML = ultimosArr.map(function(v) {
      var final = !v.tierra && v.dist < 15 && v.alt < aptActual.umbralFinalFt;
      var sel = (v.hex === hexSeleccionado) ? "seleccionada" : "";
      var cls = v.tierra ? "pista" : (final ? "final" : "");
      var tag = v.tierra
        ? "🟣 EN PISTA (" + v.vel + " kts)"
        : (final ? "🔴 EN FINAL (" + v.vs + " ft/m)" : "🟢 DESCENDIENDO (" + v.vs + " ft/m)");
      var altTxt = v.tierra
        ? aptActual.elevacionFt.toLocaleString() + " ft (Pista)"
        : v.alt.toLocaleString() + " ft (" + v.altM + " m)";

      return '<div class="tarjeta ' + cls + ' ' + sel + '" onclick="seleccionarVuelo(\'' + v.hex + '\')">' +
        '<div class="info">' +
          '<h3>' + v.vuelo + ' <span class="aero">· ' + v.aero + '</span></h3>' +
          '<div class="ruta">📍 ' + v.origen + ' <span class="flecha">➔</span> ' + v.destino + '</div>' +
          '<div class="det">' + v.mod + (v.mat ? ' (' + v.mat + ')' : '') + ' · ' + v.vel + ' kts · Rumbo ' + Math.round(v.rumbo) + '°</div>' +
          '<span class="badge">' + tag + '</span>' +
        '</div>' +
        '<div class="tel">' +
          '<div class="dist">' + v.dist.toFixed(1) + ' km</div>' +
          '<div class="alt">' + altTxt + '</div>' +
        '</div>' +
      '</div>';
    }).join("");
  }

  var listDep = document.getElementById("list-dep");
  if (ultimosDep.length === 0) {
    listDep.innerHTML = '<div class="vacio">Sin vuelos despegando</div>';
  } else {
    listDep.innerHTML = ultimosDep.map(function(v) {
      var sel = (v.hex === hexSeleccionado) ? "seleccionada" : "";
      var tag = (v.dist < 12 && v.alt < aptActual.umbralAproxFt)
        ? "🟠 RECIÉN DESPEGADO"
        : "🟡 ASCENDIENDO";

      return '<div class="tarjeta despegue ' + sel + '" onclick="seleccionarVuelo(\'' + v.hex + '\')">' +
        '<div class="info">' +
          '<h3>' + v.vuelo + ' <span class="aero">· ' + v.aero + '</span></h3>' +
          '<div class="ruta">📍 ' + v.origen + ' <span class="flecha">➔</span> ' + v.destino + '</div>' +
          '<div class="det">' + v.mod + (v.mat ? ' (' + v.mat + ')' : '') + ' · ' + v.vel + ' kts · Rumbo ' + Math.round(v.rumbo) + '°</div>' +
          '<span class="badge">' + tag + ' (+' + v.vs + ' ft/m)</span>' +
        '</div>' +
        '<div class="tel">' +
          '<div class="dist">' + v.dist.toFixed(1) + ' km</div>' +
          '<div class="alt">' + v.alt.toLocaleString() + ' ft (' + v.altM + ' m)</div>' +
        '</div>' +
      '</div>';
    }).join("");
  }
}

async function actualizar() {
  var est = document.getElementById("estado");
  var aptConsulta = aptActual.codigo;
  var ctrl = new AbortController();
  var timer = setTimeout(function() { ctrl.abort(); }, 6000);

  try {
    est.textContent = "Conectando...";
    var url = WORKER + "?lat=" + aptActual.lat + "&lon=" + aptActual.lon + "&dist=" + RADIO_NM + "&_=" + Date.now();
    var res = await fetch(url, { cache: "no-store", signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error("HTTP " + res.status);
    var data = await res.json();

    if (aptConsulta !== aptActual.codigo) return;

    if (data.error) {
      est.textContent = "🟡 Red ocupada";
      return;
    }

    var hora = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    est.textContent = "🟢 " + hora;

    var activos = (data.ac || []).filter(function(a) {
      if (!a.lat || !a.lon) return false;
      if (a.alt_baro === "ground") return (a.gs || 0) > 15;
      return typeof a.alt_baro === "number" && a.alt_baro <= ALT_MAX;
    });

    ultimosArr = activos
      .filter(function(a) {
        return a.alt_baro === "ground" ||
          (a.baro_rate || 0) < -150 ||
          (a.alt_baro < aptActual.umbralAproxFt && (a.baro_rate || 0) <= 200);
      })
      .map(function(a) { return mapear(a, true); })
      .sort(function(a, b) { return a.dist - b.dist; });

    ultimosDep = activos
      .filter(function(a) {
        return a.alt_baro !== "ground" && (a.baro_rate || 0) > 250;
      })
      .map(function(a) { return mapear(a, false); })
      .sort(function(a, b) { return a.dist - b.dist; });

    var sonar = false;
    var enFinal = new Set();
    ultimosArr.forEach(function(v) {
      var final = !v.tierra && v.dist < 15 && v.alt < aptActual.umbralFinalFt;
      if (final || v.tierra) {
        enFinal.add(v.hex);
        if (!notificados.has(v.hex)) {
          notificados.add(v.hex);
          sonar = true;
        }
      }
    });

    notificados.forEach(function(h) {
      if (!enFinal.has(h)) notificados.delete(h);
    });
    if (sonar) sonarChime();

    renderizarTodo();

  } catch (e) {
    clearTimeout(timer);
    est.textContent = e.name === "AbortError" ? "⚠️ Sin resp. Worker" : "⚠️ " + e.message;
  }
}

actualizar();
setInterval(actualizar, 10000);
