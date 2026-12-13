/* global cast */
/* Snackado-Kochreceiver. Kein Speicher, keine Portionen-Änderung, keine Suche, kein Timer. */

const NAMESPACE = "urn:x-cast:snackado.app.kochen";
const EINHEIT = { G: "g", ML: "ml", STUECK: "Stück", EL: "EL", TL: "TL" };

/** @type {object | null} */
let stand = null;

const app = document.getElementById("app");

app.addEventListener("click", (event) => {
  const ziel = event.target.closest("[data-aktion]");
  if (!ziel || ziel.disabled) return;
  const aktion = ziel.dataset.aktion;
  if (aktion === "weiter") senden({ typ: "befehl", befehl: "weiter" });
  else if (aktion === "zurueck") senden({ typ: "befehl", befehl: "zurueck" });
  else if (aktion === "abhaken") {
    const index = Number(ziel.dataset.index);
    if (!Number.isInteger(index) || index < 0) return;
    senden({ typ: "befehl", befehl: "abhaken", index });
  }
});

function esc(wert) {
  return String(wert ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function portionenText(anzahl) {
  const n = Number(anzahl) || 0;
  return n === 1 ? "1 Portion" : `${n} Portionen`;
}

function zutatText(zutat) {
  if (zutat.text) return zutat.text;
  const einheit = EINHEIT[zutat.einheit] || zutat.einheit || "";
  const menge = String(zutat.menge ?? "").replace(".", ",");
  return `${menge} ${einheit} ${zutat.name}`.replace(/\s+/g, " ").trim();
}

function senden(nachricht) {
  const context = cast.framework.CastReceiverContext.getInstance();
  const senders = context.getSenders ? context.getSenders() : [];
  if (!senders || senders.length === 0) return;
  senders.forEach((sender) => {
    try {
      context.sendCustomMessage(NAMESPACE, sender.id, nachricht);
    } catch (err) {
      console.error("Senden fehlgeschlagen", err);
    }
  });
}

function zustandSetzen(text) {
  try {
    cast.framework.CastReceiverContext.getInstance().setApplicationState(text);
  } catch (err) {
    console.error(err);
  }
}

function zeichnen() {
  if (!stand) {
    app.innerHTML = `
      <main class="leer">
        <p class="marke">Snackado</p>
        <h1>Warte auf das Rezept …</h1>
      </main>`;
    zustandSetzen("Snackado");
    return;
  }

  const schritte = Array.isArray(stand.schritte) ? stand.schritte : [];
  const index = Number.isInteger(stand.schrittIndex) ? stand.schrittIndex : null;
  const hatSchritt = index !== null && index >= 0 && index < schritte.length;
  const zutaten = Array.isArray(stand.zutaten) ? stand.zutaten : [];
  const zutatenHtml = zutaten.length
    ? zutaten
        .map((zutat) => {
          const zIndex = Number(zutat.index);
          if (!Number.isInteger(zIndex) || zIndex < 0) return "";
          const an = zutat.abgehakt ? " zutat--an" : "";
          const pressed = zutat.abgehakt ? "true" : "false";
          return `<button type="button" class="zutat${an}" data-aktion="abhaken" data-index="${zIndex}" aria-pressed="${pressed}"><span class="kasten" aria-hidden="true"></span><span>${esc(zutatText(zutat))}</span></button>`;
        })
        .join("")
    : `<p class="leer-hinweis">Keine Zutaten.</p>`;

  const schrittHtml = hatSchritt
    ? `<section class="schritt" aria-live="polite"><div class="nummer">${index + 1}</div><p class="anweisung">${esc(schritte[index])}</p></section>`
    : "";

  const navHtml = hatSchritt
    ? `<footer class="nav">
        <button type="button" data-aktion="zurueck" ${index === 0 ? "disabled" : ""}>Zurück</button>
        <p class="fortschritt">Schritt ${index + 1} von ${schritte.length}</p>
        <button type="button" class="primaer" data-aktion="weiter" ${index === schritte.length - 1 ? "disabled" : ""}>Weiter</button>
      </footer>`
    : "";

  app.innerHTML = `
    <div class="shell">
      <header class="kopf">
        <div>
          <p class="marke">Snackado</p>
          <h1>${esc(stand.titel || "Ohne Titel")}</h1>
        </div>
        <p class="portionen">${esc(portionenText(stand.portionen))}</p>
      </header>
      <div class="inhalt ${hatSchritt ? "" : "inhalt--nur-zutaten"}">
        ${schrittHtml}
        <section class="zutaten">
          <h2>Zutaten</h2>
          <div class="liste">${zutatenHtml}</div>
        </section>
      </div>
      ${navHtml}
    </div>`;
  zustandSetzen(stand.titel || "Snackado");
}

function anwenden(nachricht) {
  if (!nachricht || typeof nachricht !== "object") return;
  if (nachricht.typ === "ende") {
    stand = null;
    zeichnen();
    return;
  }
  if (nachricht.typ === "stand" && nachricht.stand && typeof nachricht.stand === "object") {
    stand = nachricht.stand;
    zeichnen();
  }
}

function starten() {
  const context = cast.framework.CastReceiverContext.getInstance();
  context.addCustomMessageListener(NAMESPACE, (event) => {
    try {
      const data = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
      anwenden(data);
    } catch (err) {
      console.error("Cast-Nachricht unlesbar", err);
    }
  });

  const options = new cast.framework.CastReceiverOptions();
  options.disableIdleTimeout = true;
  options.statusText = "Snackado";
  options.customNamespaces = {};
  options.customNamespaces[NAMESPACE] = cast.framework.system.MessageType.JSON;

  try {
    const typ = cast.framework.system.EventType;
    if (typ && typ.SENDER_CONNECTED) {
      context.addEventListener(typ.SENDER_CONNECTED, () => senden({ typ: "bereit" }));
    }
  } catch (err) {
    console.error(err);
  }

  context.start(options);
  zeichnen();
  senden({ typ: "bereit" });
}

starten();
