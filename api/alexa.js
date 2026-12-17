// Skill "Regina Himika" per l'Echo Spot (08/12/2026), funzione di Vercel: https://<progetto>.vercel.app/api/alexa.
// Himika, sul PC, quando commenta un evento del canale delle attivita' fa suonare un campanello di URL Routine Trigger;
// il campanello fa partire una routine di Alexa che dice "chiedi a regina himika chiusura in utile" (o un altro evento),
// Alexa manda la richiesta qui, e la risposta mostra il medaglione e fa dire la frase registrata di Himika, poi chiude
// (il microfono non resta aperto). I file statici (media/: i medaglioni e le frasi, fatti da
// python himika/alexa/prepara.py) li serve Vercel accanto a questa funzione.
// Perche' Vercel (09/12/2026): dall'08/12/2026 Amazon non crea piu' skill ospitate da Alexa, e Cloudflare (pages.dev,
// workers.dev) usa solo certificati della nuova catena di Let's Encrypt (Root YE), che Amazon non accetta; Vercel ha un
// certificato RSA della catena di Google. Sorgente in FL444, himika/alexa/vercel; si pubblica nel repository privato
// fl444-regina-himika con python himika/alexa/pubblica.py, e Vercel lo prende da li'.
// Variabile dell'ambiente SKILL_ID (impostazioni del progetto Vercel): l'id della skill (amzn1.ask.skill....); senza,
// o con un altro id, la richiesta si rifiuta. Non e' la verifica completa della firma di Amazon (serve solo per
// pubblicare la skill): con l'id e l'ora della richiesta risponde solo alla nostra skill e a richieste fresche.

// frase dell'evento (id dello slot) -> medaglione con il nome dell'operazione; senza frase himika.jpg, senza scritta
const IMMAGINE = {
    frase_24: 'himika_24', frase_25: 'himika_25', frase_26: 'himika_26',
    frase_27: 'himika_27', frase_28: 'himika_28', frase_29: 'himika_29',
};
const CODA = '<break time="5s"/>';     // il medaglione resta ancora qualche secondo dopo la frase
const MAX_ETA_SEC = 150;               // come chiede Amazon: una richiesta piu' vecchia si rifiuta

const DOCUMENTO = {
    type: 'APL',
    version: '1.4',
    mainTemplate: {
        parameters: ['himika'],
        items: [{
            type: 'Frame',
            width: '100vw',
            height: '100vh',
            backgroundColor: '#1E1A30',
            items: [{
                type: 'Image',
                source: '${himika.immagine}',
                width: '100vw',
                height: '100vh',
                scale: 'best-fit',
                align: 'center',
            }],
        }],
    },
};

// la frase dal valore dello slot (prima apertura, chiusura in utile...), null se non riconosciuta
function fraseDelloSlot(req) {
    const slot = req.intent && req.intent.slots && req.intent.slots.tipo;
    const per = slot && slot.resolutions && slot.resolutions.resolutionsPerAuthority;
    if (!per) return null;
    for (const a of per) {
        if (a.status && a.status.code === 'ER_SUCCESS_MATCH' && a.values && a.values.length) return a.values[0].value.id;
    }
    return null;
}

function risposta(base, haSchermo, frase) {
    const directives = [];
    if (haSchermo) {
        directives.push({
            type: 'Alexa.Presentation.APL.RenderDocument',
            token: 'himika',
            document: DOCUMENTO,
            datasources: { himika: { immagine: base + '/media/' + (IMMAGINE[frase] || 'himika') + '.jpg' } },
        });
    }
    const voce = frase ? '<audio src="' + base + '/media/' + frase + '.mp3"/>' : '';
    return {
        version: '1.0',
        response: {
            outputSpeech: { type: 'SSML', ssml: '<speak>' + voce + CODA + '</speak>' },
            directives: directives,
            shouldEndSession: true,
        },
    };
}

function solo(testo) {
    return {
        version: '1.0',
        response: testo ? { outputSpeech: { type: 'PlainText', text: testo }, shouldEndSession: true } : { shouldEndSession: true },
    };
}

// la risposta a una richiesta di Alexa: [stato HTTP, oggetto]
function rispondi(body, base, skillId) {
    if (!body || typeof body !== 'object') return [400, { errore: 'richiesta non leggibile' }];
    const ctx = body.context && body.context.System;
    const appId = (ctx && ctx.application && ctx.application.applicationId)
        || (body.session && body.session.application && body.session.application.applicationId);
    if (!skillId || appId !== skillId) return [403, { errore: 'skill sconosciuta' }];
    const req = body.request || {};
    const quando = Date.parse(req.timestamp);
    if (!quando || Math.abs(Date.now() - quando) > MAX_ETA_SEC * 1000) return [400, { errore: 'richiesta scaduta' }];

    const sup = ctx && ctx.device && ctx.device.supportedInterfaces;
    const haSchermo = !!(sup && sup['Alexa.Presentation.APL']);

    if (req.type === 'LaunchRequest') return [200, risposta(base, haSchermo, null)];
    if (req.type === 'IntentRequest') {
        const nome = req.intent && req.intent.name;
        if (nome === 'EventoIntent') return [200, risposta(base, haSchermo, fraseDelloSlot(req))];
        if (nome === 'AMAZON.HelpIntent') {
            return [200, solo('Mi chiamano le routine di Himika, quando il canale delle attività annuncia un\'operazione.')];
        }
        return [200, solo(null)];      // Stop, Cancel, Home, Fallback
    }
    return [200, solo(null)];          // SessionEndedRequest e il resto: nessuna risposta da dare
}

// diagnosi (17/12/2026, segnalazione di Marco: con gli eventi si sente la frase ma l'immagine non compare, con la Prova
// della tray si'): una riga nel log di Vercel per richiesta, con quello che Alexa dice dello schermo. Niente id della
// skill, dell'utente o del dispositivo, niente token.
function diagnosi(body, stato) {
    try {
        const ctx = (body && body.context) || {};
        const sys = ctx.System || {};
        const req = (body && body.request) || {};
        const sup = (sys.device && sys.device.supportedInterfaces) || {};
        const vp = ctx.Viewport;
        const apl = ctx['Alexa.Presentation.APL'];
        const slot = req.intent && req.intent.slots && req.intent.slots.tipo;
        return JSON.stringify({
            diagnosi: 'regina-himika',
            http: stato,
            tipo: req.type,
            intent: req.intent && req.intent.name,
            frase: req.type === 'IntentRequest' ? fraseDelloSlot(req) : null,
            detto: slot ? slot.value : null,
            eta_ms: Date.now() - Date.parse(req.timestamp),
            schermo: !!sup['Alexa.Presentation.APL'],
            interfacce: Object.keys(sup),
            viewport: vp ? { forma: vp.shape, larghezza: vp.pixelWidth, altezza: vp.pixelHeight, modo: vp.mode,
                             esperienze: vp.experiences, tocco: vp.touch } : null,
            a_video: apl ? (apl.token || 'documento senza token') : null,
            motivo_fine: req.reason || null,
        });
    } catch (e) {
        return 'diagnosi non riuscita: ' + e;
    }
}

module.exports = function handler(req, res) {
    if (req.method !== 'POST') {
        res.status(200).setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.send('Regina Himika: endpoint della skill Alexa.');
        return;
    }
    let esito;
    try {
        let body = req.body;
        if (typeof body === 'string') body = JSON.parse(body);
        esito = rispondi(body, 'https://' + req.headers.host, process.env.SKILL_ID);
        console.log(diagnosi(body, esito[0]));
    } catch (e) {
        console.log('Errore: ' + (e && e.stack ? e.stack : e));
        esito = [200, solo(null)];
    }
    res.status(esito[0]).json(esito[1]);
};

module.exports.rispondi = rispondi;    // per le prove
module.exports.diagnosi = diagnosi;
